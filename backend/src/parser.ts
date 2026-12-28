import { verifyQuote } from './verifier.js';

export type ProjectDomain = 'general' | 'web' | 'mobile' | 'uiux' | 'ecommerce';
export type RequirementCategory = 'deliverable' | 'feature' | 'constraint' | 'date' | 'responsibility';
export type RequirementStatus = 'Confirmed' | 'Unclear' | 'Missing';
export type BriefFieldKey =
  | 'timeline'
  | 'budget'
  | 'contentOwner'
  | 'hostingAndDomain'
  | 'targetAudience'
  | 'definitionOfDone'
  | 'none';

export interface RequirementItem {
  id: string;
  category: RequirementCategory;
  briefField?: BriefFieldKey;
  title: string;
  text: string;
  status: RequirementStatus;
  evidence: string;
  evidenceVerified: boolean;
  evidenceSource: 'original' | 'reply';
  evidenceSpan?: { start: number; end: number };
  vagueTerms: string[];
  note?: string;
}

export interface VagueTermHit {
  term: string;
  start: number;
  end: number;
  reason: string;
}

export interface ClientQuestion {
  id: string;
  priority: 'Critical' | 'Important' | 'Helpful';
  topic: string;
  text: string;
}

export interface BriefDraft {
  summary: string;
  deliverables: { item: string; status: 'Confirmed' | 'To be confirmed'; evidence?: string }[];
  features: { item: string; status: 'Confirmed' | 'To be confirmed'; evidence?: string }[];
  timeline: string;
  budget: string;
  contentOwner: string;
  hostingAndDomain: string;
  targetAudience: string;
  definitionOfDone: string;
}

export interface AnalysisResult {
  domain: ProjectDomain;
  analysisMode: 'ai-verified' | 'deterministic-verified' | 'local-fallback';
  model?: string;
  verifiedQuotesCount: number;
  downgradedQuotesCount: number;
  guardrailCatchesCount: number;
  clarityScore: number;
  items: RequirementItem[];
  missing: string[];
  vagueHits: VagueTermHit[];
  questions: ClientQuestion[];
  brief: BriefDraft;
}

export const DOMAIN_LABELS: Record<ProjectDomain, string> = {
  general: 'General Software',
  web: 'Web App / Website',
  mobile: 'Mobile App',
  uiux: 'UI/UX Design',
  ecommerce: 'E-Commerce Store',
};

export const VAGUE_LEXICON: Record<string, string> = {
  modern: 'Subjective visual style — needs reference links or brand guidelines',
  simple: 'Unclear scope boundary — specify exact pages/steps allowed',
  quick: 'Unquantified timeline — needs a calendar date',
  quickly: 'Unquantified timeline — needs a calendar date',
  asap: 'Urgency without a firm due date or launch milestone',
  soon: 'Unquantified timeline — needs a target week or date',
  nice: 'Subjective quality term — needs concrete design examples',
  clean: 'Subjective aesthetic — needs layout or reference clarity',
  professional: 'Subjective tone — needs brand/industry examples',
  some: 'Unbounded quantity — specify exact count',
  few: 'Unbounded quantity — specify exact count',
  etc: 'Open-ended scope — list every required item explicitly',
  fast: 'Unclear whether "fast" means delivery speed or page performance',
  affordable: 'No numeric budget range specified',
  cheap: 'No numeric budget range specified',
  userfriendly: 'Subjective UX goal — needs specific user flows',
  'user-friendly': 'Subjective UX goal — needs specific user flows',
  pop: 'Subjective visual direction — needs concrete examples',
  sleek: 'Subjective aesthetic — needs design references',
  basic: 'Unclear minimum feature set — list exact must-haves',
  standard: 'Assumed scope — clarify what "standard" includes',
  maybe: 'Tentative/unconfirmed requirement — needs a firm yes/no decision',
  around: 'Approximate figure — confirm exact number or range',
  approx: 'Approximate figure — confirm exact number or range',
  approximately: 'Approximate figure — confirm exact number or range',
  roughly: 'Approximate figure — confirm exact number or range',
  probably: 'Unconfirmed assumption — confirm whether it is in scope',
};

const VAGUE_REGEX = new RegExp(
  `\\b(${Object.keys(VAGUE_LEXICON)
    .map((k) => k.replace('-', '\\-'))
    .join('|')})\\b`,
  'gi'
);

export const NEGATION_RE = /\b(no|not|don'?t|do not|haven'?t|have not|without|tbd|unsure|uncertain|yet to decide|to be decided)\b/i;
export const HEDGING_RE = /\b(maybe|around|approx(?:imately)?|roughly|probably|hopefully|tbd)\b|~/i;
export const RELATIVE_DATE_RE = /\b(next\s+(?:week|month)|in\s+(?:a\s+few|some)\s+(?:days|weeks)|asap|soon|quickly)\b/i;
const GREETING_RE = /^(hi|hey|hello|dear\s+\w+|good\s+(?:morning|afternoon|evening)|thanks|thank you)[!.,\s]*$/i;

interface GapRule {
  topic: string;
  category: RequirementCategory;
  briefField: BriefFieldKey;
  domains?: ProjectDomain[];
  match: RegExp;
  question: string;
  extractValue: (clause: string) => boolean;
}

const GAP_RULES: GapRule[] = [
  {
    topic: 'Deadline',
    category: 'date',
    briefField: 'timeline',
    match:
      /\b(by|before|deadline|due|launch|deliver(?:y|ed)?)\b.{0,30}(\d{1,2}|tomorrow|tonight|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|\d+\s*(?:days?|weeks?|months?))/i,
    question: 'What exact calendar date do you need the final project delivered?',
    extractValue: (s) => !NEGATION_RE.test(s) && !HEDGING_RE.test(s) && !RELATIVE_DATE_RE.test(s),
  },
  {
    topic: 'Budget',
    category: 'constraint',
    briefField: 'budget',
    match: /(?:₹|\$|€|£|\bbudget\b|\brs\.?\s*\d|\binr\b|\busd\b)\s*[\d,kKmM]*/i,
    question: 'What is your approved budget range for this project?',
    extractValue: (s) => {
      if (NEGATION_RE.test(s) || HEDGING_RE.test(s)) return false;
      return /(?:₹|\$|€|£|\brs\.?\s*\d|\d[\d,]*\s*(?:k|inr|usd)?\b)/i.test(s) || /\bbudget\b/i.test(s);
    },
  },
  {
    topic: 'Pages or screens',
    category: 'deliverable',
    briefField: 'none',
    match: /\b(\d+\s*(?:pages?|screens?|views?|sections?)|home\s*page|landing\s*page|about|pricing|contact|dashboard|pages?|screens?|flows?)\b/i,
    question: 'Which exact pages or screens must be included in the first release?',
    extractValue: (s) => !NEGATION_RE.test(s) && !HEDGING_RE.test(s),
  },
  {
    topic: 'Content & assets owner',
    category: 'responsibility',
    briefField: 'contentOwner',
    match: /\b(content|copy|microcopy|text|images?|photos?|videos?|branding|logo|assets?)\b/i,
    question: 'Who will provide the final copy, images, and brand assets (client or builder)?',
    extractValue: (s) => /\b(we will|i will|client will|you will|provide|send|ready|have)\b/i.test(s) && !NEGATION_RE.test(s),
  },
  {
    topic: 'Core features',
    category: 'feature',
    briefField: 'none',
    domains: ['general', 'web', 'mobile', 'ecommerce'],
    match: /\b(login|auth|signup|payments?|checkout|stripe|razorpay|contact\s*form|form|search|booking|cart|dashboard|chat|gallery|admin|analytics|notifications?|cms|catalog)\b/i,
    question: 'Which specific functional features are must-haves vs. nice-to-haves?',
    extractValue: (s) => !NEGATION_RE.test(s) && !HEDGING_RE.test(s),
  },
  {
    topic: 'Target audience',
    category: 'constraint',
    briefField: 'targetAudience',
    match: /\b(audience|customers?|users?|students?|patients?|clients?|visitors?|b2b|b2c|shoppers?)\b/i,
    question: 'Who is the primary target audience for this product?',
    extractValue: (s) => !NEGATION_RE.test(s) && !HEDGING_RE.test(s),
  },
  {
    topic: 'Hosting & domain',
    category: 'responsibility',
    briefField: 'hostingAndDomain',
    domains: ['general', 'web', 'ecommerce'],
    match: /\b(hosting|domain|vercel|netlify|aws|render|server|deployment|deploy)\b/i,
    question: 'Do you already own a domain and hosting account, or should we set them up?',
    extractValue: (s) => !NEGATION_RE.test(s) && !s.trim().endsWith('?'),
  },
  {
    topic: 'App Store / Play Store publishing',
    category: 'responsibility',
    briefField: 'hostingAndDomain',
    domains: ['mobile'],
    match: /\b(app\s*store|play\s*store|ios|android|testflight|apk|publish(?:ing)?)\b/i,
    question: 'Will you provide Apple Developer & Google Play accounts for store publishing?',
    extractValue: (s) => !NEGATION_RE.test(s),
  },
  {
    topic: 'Design deliverables & handoff format',
    category: 'deliverable',
    briefField: 'hostingAndDomain',
    domains: ['uiux'],
    match: /\b(figma|prototype|wireframes?|design\s*system|handoff|components?)\b/i,
    question: 'Which design deliverables are expected (wireframes, Figma UI kit, interactive prototype)?',
    extractValue: (s) => !NEGATION_RE.test(s),
  },
  {
    topic: 'Payment gateway & shipping rules',
    category: 'feature',
    briefField: 'none',
    domains: ['ecommerce'],
    match: /\b(stripe|razorpay|paypal|payment\s*gateway|shipping|tax|gst|cod|inventory|sku)\b/i,
    question: 'Which payment gateway, shipping zones, and tax rules should be configured?',
    extractValue: (s) => !NEGATION_RE.test(s),
  },
  {
    topic: 'Definition of done',
    category: 'constraint',
    briefField: 'definitionOfDone',
    match: /\b(definition of done|acceptance|sign-?off|revisions?|handoff|handover|testing|approval)\b/i,
    question: 'What is the definition of done (approval criteria & included revision rounds)?',
    extractValue: (s) => !NEGATION_RE.test(s),
  },
];

export function getRulesForDomain(domain: ProjectDomain): GapRule[] {
  return GAP_RULES.filter((r) => !r.domains || r.domains.includes(domain));
}

export interface ClauseSpan {
  cleanText: string;
  rawText: string;
  start: number;
  end: number;
}

/**
 * Splits client text into granular clauses (newlines, sentences, semicolons, and non-numeric commas)
 * while preserving exact character offsets and stripping bullet prefixes from cleanText.
 */
export function splitClausesWithOffsets(text: string): ClauseSpan[] {
  const results: ClauseSpan[] = [];
  // Protect abbreviations and comma-formatted numbers (e.g. $1,500 or Rs. 5,000)
  const masked = text
    .replace(/\b(Rs|Mr|Ms|Mrs|Dr|vs|etc|e\.g|i\.e)\./gi, (m) => m.slice(0, -1) + '\u0000')
    .replace(/(\d),(?=\d)/g, '$1\u0001');

  let start = 0;
  const pushSlice = (rawEnd: number) => {
    const raw = text.slice(start, rawEnd).trim();
    if (!raw) return;
    const rawOffset = text.indexOf(raw, start);
    const cleanText = raw.replace(/^(?:[-*•]+|\d+[.)])\s+/, '').trim();
    if (!cleanText || GREETING_RE.test(cleanText)) return;
    results.push({
      cleanText,
      rawText: raw,
      start: rawOffset,
      end: rawOffset + raw.length,
    });
  };

  for (let i = 0; i < masked.length; i++) {
    const ch = masked[i];
    const next = masked[i + 1] ?? '';
    const isLineBreak = ch === '\n';
    const isClausePunct = (ch === ';' || ch === ',') && (next === '' || /\s/.test(next));
    const isSentenceEnd = (ch === '.' || ch === '!' || ch === '?') && (next === '' || /\s/.test(next));

    if (isLineBreak || isClausePunct || isSentenceEnd) {
      pushSlice(isLineBreak || isClausePunct ? i : i + 1);
      start = i + 1;
    }
  }
  pushSlice(text.length);
  return results;
}

export function findVagueHits(text: string): VagueTermHit[] {
  const hits: VagueTermHit[] = [];
  const re = new RegExp(VAGUE_REGEX.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const term = m[0];
    hits.push({
      term,
      start: m.index,
      end: m.index + term.length,
      reason: VAGUE_LEXICON[term.toLowerCase()] ?? 'Vague wording — needs concrete definition',
    });
  }
  return hits;
}

function classifyClause(clause: string, domain: ProjectDomain): { category: RequirementCategory; briefField: BriefFieldKey } {
  const rules = getRulesForDomain(domain);
  // Priority order: date -> budget -> responsibility -> feature -> deliverable
  const priorityOrder: RequirementCategory[] = ['date', 'constraint', 'responsibility', 'feature', 'deliverable'];
  for (const cat of priorityOrder) {
    for (const rule of rules) {
      if (rule.category === cat && rule.match.test(clause)) {
        return { category: rule.category, briefField: rule.briefField };
      }
    }
  }
  return { category: 'deliverable', briefField: 'none' };
}

function makeTitle(text: string): string {
  const clean = text.replace(/[.!?]+$/, '').trim();
  return clean.length <= 58 ? clean : clean.slice(0, 55).trimEnd() + '…';
}

export function buildBriefDraft(items: RequirementItem[], missing: string[]): BriefDraft {
  const confirmed = items.filter((i) => i.status === 'Confirmed');

  const pickField = (field: BriefFieldKey, fallbackMatcher: (i: RequirementItem) => boolean): string => {
    const hits = confirmed.filter((i) => (i.briefField && i.briefField !== 'none' ? i.briefField === field : fallbackMatcher(i)));
    if (!hits.length) return 'To be confirmed';
    return hits.map((h) => `${h.text} (Quote: "${h.evidence}")`).join(' | ');
  };

  const deliverables = items
    .filter((i) => i.category === 'deliverable' && i.status !== 'Missing')
    .map((i) => ({
      item: i.text,
      status: (i.status === 'Confirmed' ? 'Confirmed' : 'To be confirmed') as 'Confirmed' | 'To be confirmed',
      evidence: i.evidence || undefined,
    }));

  const features = items
    .filter((i) => i.category === 'feature' && i.status !== 'Missing')
    .map((i) => ({
      item: i.text,
      status: (i.status === 'Confirmed' ? 'Confirmed' : 'To be confirmed') as 'Confirmed' | 'To be confirmed',
      evidence: i.evidence || undefined,
    }));

  const summary =
    confirmed.length > 0
      ? `Confirmed scope covers ${confirmed.length} quote-verified requirement(s). ${missing.length} key decision(s) remain To be confirmed before work begins.`
      : `No unambiguous requirements confirmed yet. ${missing.length} key decision(s) must be clarified with the client before starting.`;

  return {
    summary,
    deliverables,
    features,
    timeline: pickField('timeline', (i) => i.category === 'date' || GAP_RULES[0].match.test(i.text)),
    budget: pickField('budget', (i) => GAP_RULES[1].match.test(i.text)),
    contentOwner: pickField('contentOwner', (i) => GAP_RULES[3].match.test(i.text)),
    hostingAndDomain: pickField('hostingAndDomain', (i) => GAP_RULES[6].match.test(i.text)),
    targetAudience: pickField('targetAudience', (i) => GAP_RULES[5].match.test(i.text)),
    definitionOfDone: pickField('definitionOfDone', (i) => GAP_RULES[10].match.test(i.text)),
  };
}

export function computeClarityScore(items: RequirementItem[], missing: string[], totalRules = 8): number {
  const activeItems = items.filter((i) => i.status !== 'Missing');
  const confirmedCount = activeItems.filter((i) => i.status === 'Confirmed').length;
  const itemRatio = activeItems.length > 0 ? confirmedCount / activeItems.length : 0;
  const gapRatio = 1 - Math.min(missing.length, totalRules) / Math.max(totalRules, 1);
  return Math.round(60 * gapRatio + 40 * itemRatio);
}

export interface AnalyzeOptions {
  domain?: ProjectDomain;
  followUpReplies?: string[];
}

export function analyzeDeterministic(originalText: string, options: AnalyzeOptions = {}): AnalysisResult {
  const domain = options.domain ?? 'general';
  const replies = (options.followUpReplies ?? []).map((r) => r.trim()).filter(Boolean);
  const rules = getRulesForDomain(domain);

  const originalClauses = splitClausesWithOffsets(originalText).map((c) => ({
    ...c,
    source: 'original' as const,
    sourceText: originalText,
  }));

  const replyClauses = replies.flatMap((replyText) =>
    splitClausesWithOffsets(replyText).map((c) => ({
      ...c,
      source: 'reply' as const,
      sourceText: replyText,
    }))
  );

  const allClauses = [...originalClauses, ...replyClauses];
  const vagueHits = findVagueHits(originalText);

  const items: RequirementItem[] = allClauses.map((c, idx) => {
    const clauseVague = [...new Set((c.cleanText.match(VAGUE_REGEX) ?? []).map((v) => v.toLowerCase()))];
    const hasQuestion = c.rawText.endsWith('?');
    const hasNegation = NEGATION_RE.test(c.cleanText);
    const hasHedging = HEDGING_RE.test(c.cleanText);
    const { category, briefField } = classifyClause(c.cleanText, domain);
    const hasRelativeDate = category === 'date' && RELATIVE_DATE_RE.test(c.cleanText);
    const verified = verifyQuote(c.sourceText, c.rawText);

    let status: RequirementStatus = 'Confirmed';
    let note: string | undefined;

    if (hasQuestion || clauseVague.length > 0 || hasNegation || hasHedging || hasRelativeDate) {
      status = 'Unclear';
      if (hasQuestion) note = 'Client asked an open question instead of stating a decision.';
      else if (hasNegation) note = 'Contains undecided or negative phrasing.';
      else if (hasRelativeDate) note = 'Relative timeline without an exact calendar date.';
      else if (hasHedging) note = 'Contains tentative/approximate phrasing.';
      else note = `Contains vague wording: ${clauseVague.map((v) => `"${v}"`).join(', ')}.`;
    }

    return {
      id: `req-${idx + 1}`,
      category,
      briefField,
      title: makeTitle(c.cleanText),
      text: c.cleanText,
      status,
      evidence: verified.verified ? verified.matchedQuote : c.rawText,
      evidenceVerified: verified.verified,
      evidenceSource: c.source,
      evidenceSpan: c.source === 'original' && verified.start >= 0 ? { start: verified.start, end: verified.end } : undefined,
      vagueTerms: clauseVague,
      note,
    };
  });

  const missing: string[] = [];
  const missingQuestions: ClientQuestion[] = [];

  for (const rule of rules) {
    const matching = allClauses.filter((c) => rule.match.test(c.cleanText));
    const satisfied = matching.some((c) => rule.extractValue(c.cleanText));
    if (!satisfied) {
      missing.push(rule.topic);
      items.push({
        id: `missing-${rule.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        category: rule.category,
        briefField: rule.briefField,
        title: `${rule.topic} — not specified`,
        text: `${rule.topic} is not settled in the request.`,
        status: 'Missing',
        evidence: '',
        evidenceVerified: false,
        evidenceSource: 'original',
        vagueTerms: [],
        note: rule.question,
      });
      missingQuestions.push({
        id: `q-${rule.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        priority: missingQuestions.length < 4 ? 'Critical' : 'Important',
        topic: rule.topic,
        text: rule.question,
      });
    }
  }

  // Only ask vague questions for terms not yet clarified in follow-up replies
  const replyLower = replies.join(' ').toLowerCase();
  const uniqueVague = [...new Set(vagueHits.map((h) => h.term.toLowerCase()))].filter(
    (term) => !replyLower.includes(`clarify "${term}"`) && !replyLower.includes(`${term}:`)
  );
  const vagueQuestions: ClientQuestion[] = uniqueVague.slice(0, 3).map((term) => ({
    id: `q-vague-${term}`,
    priority: 'Important',
    topic: `Clarify "${term}"`,
    text: `You mentioned "${term}" — could you share 1–2 concrete examples or measurable criteria for what that means to you?`,
  }));

  const questions = [...missingQuestions, ...vagueQuestions].slice(0, 7);
  const brief = buildBriefDraft(items, missing);
  const clarityScore = computeClarityScore(items, missing, rules.length);

  return {
    domain,
    analysisMode: 'deterministic-verified',
    verifiedQuotesCount: items.filter((i) => i.status !== 'Missing' && i.evidenceVerified).length,
    downgradedQuotesCount: 0,
    guardrailCatchesCount: 0,
    clarityScore,
    items,
    missing,
    vagueHits,
    questions,
    brief,
  };
}

export const analyze = analyzeDeterministic;
