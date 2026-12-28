import { z } from 'zod';
import {
  AnalysisResult,
  AnalyzeOptions,
  ClientQuestion,
  DOMAIN_LABELS,
  HEDGING_RE,
  NEGATION_RE,
  RequirementItem,
  buildBriefDraft,
  computeClarityScore,
  findVagueHits,
  getRulesForDomain,
} from './parser.js';
import { verifyQuote } from './verifier.js';

const LlmResponseSchema = z.object({
  items: z.array(
    z.object({
      category: z.enum(['deliverable', 'feature', 'constraint', 'date', 'responsibility']),
      briefField: z
        .enum(['timeline', 'budget', 'contentOwner', 'hostingAndDomain', 'targetAudience', 'definitionOfDone', 'none'])
        .optional()
        .default('none'),
      title: z.string().min(1),
      text: z.string().min(1),
      status: z.enum(['Confirmed', 'Unclear', 'Missing']),
      evidence: z.string().default(''),
      vagueTerms: z.array(z.string()).default([]),
      note: z.string().optional(),
    })
  ),
  missing: z.array(z.string()).default([]),
  questions: z
    .array(
      z.object({
        priority: z.enum(['Critical', 'Important', 'Helpful']),
        topic: z.string().min(1),
        text: z.string().min(1),
      })
    )
    .max(8),
});

function buildSystemPrompt(domainLabel: string, expectedTopics: string[]): string {
  return `You are BriefReady, an Evidence-First, Zero-Assumption project brief reviewer for ${domainLabel} projects.
Analyze the client's original request in <client_request> and any follow-up replies in <follow_up_replies>.
Rules:
1. NEVER invent details, deadlines, page counts, budgets, or features that are not explicitly stated.
2. Extract granular deliverables, features, constraints, dates, and responsibilities. Set briefField to one of: timeline, budget, contentOwner, hostingAndDomain, targetAudience, definitionOfDone, or none.
3. For every Confirmed or Unclear item, provide an EXACT verbatim substring quote in "evidence" copied character-for-character from the original request or follow-up replies.
4. Label vague, hedged, or subjective phrasing (e.g. "modern", "simple", "quickly", "ASAP", "maybe", "around", "next month") as Unclear and list those words in "vagueTerms".
5. Check these domain-specific decisions and mark any unsettled ones as "Missing" with empty evidence "": ${expectedTopics.join(', ')}.
6. Produce up to 7 short, prioritised clarifying questions (Critical first, then Important).
Return strictly valid JSON matching the schema.`;
}

/**
 * Stage 1 (LLM Structured Extraction) + Stage 2 (Exact-Substring + Vague-Term Guardrail).
 * Returns null if no API key is configured or if the external call fails.
 */
export async function analyzeWithLlmAndVerify(
  sourceText: string,
  options: AnalyzeOptions = {}
): Promise<AnalysisResult | null> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (!geminiKey && !openaiKey) return null;

  const domain = options.domain ?? 'general';
  const replies = (options.followUpReplies ?? []).map((r) => r.trim()).filter(Boolean);
  const rules = getRulesForDomain(domain);
  const systemPrompt = buildSystemPrompt(
    DOMAIN_LABELS[domain],
    rules.map((r) => r.topic)
  );

  const userPayload = replies.length
    ? `<client_request>\n${sourceText}\n</client_request>\n\n<follow_up_replies>\n${replies.join('\n')}\n</follow_up_replies>`
    : `<client_request>\n${sourceText}\n</client_request>`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    let rawJsonText = '';
    let modelName = '';

    if (geminiKey) {
      modelName = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelName)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPayload }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as any;
      rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else if (openaiKey) {
      modelName = process.env.OPENAI_MODEL?.trim() || 'gpt-4o-mini';
      const resp = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${openaiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: modelName,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPayload },
          ],
        }),
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as any;
      rawJsonText = data?.choices?.[0]?.message?.content ?? '';
    }

    if (!rawJsonText) return null;
    const parsed = LlmResponseSchema.safeParse(JSON.parse(rawJsonText));
    if (!parsed.success) return null;

    // Stage 2: Exact-Substring Quote Verifier + Deterministic Vague-Term Guardrail
    let verifiedQuotesCount = 0;
    let downgradedQuotesCount = 0;
    let guardrailCatchesCount = 0;

    const items: RequirementItem[] = parsed.data.items.map((item, idx) => {
      if (item.status === 'Missing') {
        return {
          id: `ai-item-${idx + 1}`,
          ...item,
          evidence: '',
          evidenceVerified: false,
          evidenceSource: 'original',
        };
      }

      const origCheck = verifyQuote(sourceText, item.evidence);
      let matchedCheck = origCheck;
      let evidenceSource: 'original' | 'reply' = 'original';

      if (!origCheck.verified && replies.length > 0) {
        for (const r of replies) {
          const replyCheck = verifyQuote(r, item.evidence);
          if (replyCheck.verified) {
            matchedCheck = replyCheck;
            evidenceSource = 'reply';
            break;
          }
        }
      }

      if (!matchedCheck.verified) {
        downgradedQuotesCount++;
        return {
          id: `ai-item-${idx + 1}`,
          ...item,
          status: 'Unclear',
          evidence: '',
          evidenceVerified: false,
          evidenceSource: 'original',
          note: `${item.note ? item.note + ' ' : ''}(Guardrail: claimed quote not found verbatim in client text.)`,
        };
      }

      verifiedQuotesCount++;

      // Deterministic Vague/Hedging Guardrail: catch if LLM marked vague/hedged text as Confirmed
      const quoteVague = findVagueHits(matchedCheck.matchedQuote).map((h) => h.term.toLowerCase());
      const hasVagueOrHedge =
        quoteVague.length > 0 || HEDGING_RE.test(matchedCheck.matchedQuote) || NEGATION_RE.test(matchedCheck.matchedQuote);

      let finalStatus = item.status;
      let finalNote = item.note;
      if (item.status === 'Confirmed' && hasVagueOrHedge) {
        finalStatus = 'Unclear';
        guardrailCatchesCount++;
        finalNote = `${finalNote ? finalNote + ' ' : ''}(Guardrail: downgraded from Confirmed due to vague/hedged wording.)`;
      }

      return {
        id: `ai-item-${idx + 1}`,
        ...item,
        status: finalStatus,
        vagueTerms: [...new Set([...item.vagueTerms, ...quoteVague])],
        evidence: matchedCheck.matchedQuote,
        evidenceVerified: true,
        evidenceSource,
        evidenceSpan:
          evidenceSource === 'original' && matchedCheck.start >= 0
            ? { start: matchedCheck.start, end: matchedCheck.end }
            : undefined,
        note: finalNote,
      };
    });

    const missing = parsed.data.missing.length
      ? parsed.data.missing
      : items.filter((i) => i.status === 'Missing').map((i) => i.title);

    const questions: ClientQuestion[] = parsed.data.questions.map((q, idx) => ({
      id: `ai-q-${idx + 1}`,
      ...q,
    }));

    const vagueHits = findVagueHits(sourceText);
    const brief = buildBriefDraft(items, missing);
    const clarityScore = computeClarityScore(items, missing, rules.length);

    return {
      domain,
      analysisMode: 'ai-verified',
      model: modelName,
      verifiedQuotesCount,
      downgradedQuotesCount,
      guardrailCatchesCount,
      clarityScore,
      items,
      missing,
      vagueHits,
      questions,
      brief,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
