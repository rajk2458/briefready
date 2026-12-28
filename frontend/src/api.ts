import {
  analyzeDeterministic,
  AnalysisResult,
  BriefDraft,
  ClientQuestion,
  DOMAIN_LABELS,
  ProjectDomain,
  RequirementCategory,
  RequirementItem,
  RequirementStatus,
  VagueTermHit,
  buildBriefDraft,
  computeClarityScore,
} from '../../backend/src/parser';

export type {
  AnalysisResult,
  BriefDraft,
  ClientQuestion,
  ProjectDomain,
  RequirementCategory,
  RequirementItem,
  RequirementStatus,
  VagueTermHit,
};
export { DOMAIN_LABELS, buildBriefDraft, computeClarityScore };

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

const API_BASE =
  ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_URL)?.replace(/\/$/, '') ?? '';

export async function analyze(
  text: string,
  options: { domain?: ProjectDomain; followUpReplies?: string[] } = {}
): Promise<AnalysisResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);

  try {
    const resp = await fetch(`${API_BASE}/api/brief/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        text,
        domain: options.domain ?? 'general',
        followUpReplies: options.followUpReplies ?? [],
      }),
    });

    if (resp.ok) {
      return (await resp.json()) as AnalysisResult;
    }

    if (resp.status === 400) {
      const err = (await resp.json().catch(() => ({}))) as { error?: string };
      throw new ValidationError(err.error ?? 'Enter between 10 and 10,000 characters.');
    }
  } catch (err) {
    if (err instanceof ValidationError) {
      throw err;
    }
  } finally {
    clearTimeout(timer);
  }

  return {
    ...analyzeDeterministic(text, options),
    analysisMode: 'local-fallback',
  };
}
