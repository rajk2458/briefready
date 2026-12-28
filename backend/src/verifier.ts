export interface QuoteVerification {
  verified: boolean;
  matchedQuote: string;
  start: number;
  end: number;
}

/**
 * Verifies that a claimed evidence quote exists verbatim (or case-insensitively /
 * whitespace-normalized) inside the source text.
 * Prevents AI hallucinations by rejecting invented quotes.
 */
export function verifyQuote(sourceText: string, quote: string): QuoteVerification {
  const trimmed = quote.trim();
  if (!trimmed || trimmed.length < 2) {
    return { verified: false, matchedQuote: '', start: -1, end: -1 };
  }

  // 1. Exact verbatim match
  const exactIdx = sourceText.indexOf(trimmed);
  if (exactIdx !== -1) {
    return {
      verified: true,
      matchedQuote: sourceText.slice(exactIdx, exactIdx + trimmed.length),
      start: exactIdx,
      end: exactIdx + trimmed.length,
    };
  }

  // 2. Case-insensitive verbatim match
  const lowerSource = sourceText.toLowerCase();
  const lowerQuote = trimmed.toLowerCase();
  const ciIdx = lowerSource.indexOf(lowerQuote);
  if (ciIdx !== -1) {
    return {
      verified: true,
      matchedQuote: sourceText.slice(ciIdx, ciIdx + trimmed.length),
      start: ciIdx,
      end: ciIdx + trimmed.length,
    };
  }

  // 3. Whitespace & smart-quote normalized match
  const normalize = (s: string) =>
    s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\s+/g, ' ').trim();
  const normQuote = normalize(trimmed).toLowerCase();
  const normSource = normalize(sourceText).toLowerCase();
  if (normQuote.length >= 4 && normSource.includes(normQuote)) {
    return {
      verified: true,
      matchedQuote: trimmed,
      start: -1,
      end: -1,
    };
  }

  return { verified: false, matchedQuote: '', start: -1, end: -1 };
}
