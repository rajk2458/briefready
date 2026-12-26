const VAGUE = /\b(modern|simple|quick(ly)?|asap|soon|nice|clean|professional|some|few|etc)\b/gi;
const GAPS: [string, RegExp, string][] = [
  ['Deadline', /\b(by|before|deadline|within)\b.*(\d|monday|friday|week|month|january|february|march|april|june|july|august|september|october|november|december)/i, 'What exact date do you need this delivered?'],
  ['Budget', /(₹|\$|€|\bbudget\b|\brs\.?\s?\d)/i, 'What budget range have you set?'],
  ['Pages or screens', /\b(pages?|screens?)\b/i, 'Which pages or screens are needed?'],
  ['Content owner', /\b(content|text|copy|images?|photos?)\b/i, 'Who will provide the text and images?'],
  ['Features', /\b(login|payments?|form|search|booking|cart|dashboard|chat|gallery|features?)\b/i, 'Which features must it include?'],
  ['Target audience', /\b(audience|customers?|users?|students?|visitors?)\b/i, 'Who is the target audience?'],
  ['Hosting and domain', /\b(hosting|domain|vercel|server)\b/i, 'Do you already have hosting and a domain?'],
];
export function analyze(text: string) {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
  const items = sentences.map((s, i) => {
    const vague = s.match(VAGUE) ?? [];
    return { id: i, text: s, evidence: s, status: vague.length || s.endsWith('?') ? 'Unclear' : 'Confirmed', vague };
  });
  const missing = GAPS.filter(([, re]) => !re.test(text));
  const questions = [
    ...missing.map(([, , q]) => ({ priority: 'Critical', text: q })),
    ...[...new Set(items.flatMap(i => i.vague.map(v => v.toLowerCase())))].map(v => ({ priority: 'Important', text: `What do you mean by "${v}"? Please give an example or a measure.` })),
  ];
  return { items, missing: missing.map(m => m[0]), questions };
}
