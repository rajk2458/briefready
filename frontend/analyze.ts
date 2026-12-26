import { analyze } from '../../src/parser.js';

export default function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  if (text.length < 10 || text.length > 10000) return res.status(400).json({ error: 'Enter between 10 and 10,000 characters.' });
  return res.status(200).json(analyze(text));
}
