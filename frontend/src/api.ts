export type Item = { id: number; text: string; evidence: string; status: string };
export type Result = { items: Item[]; missing: string[]; questions: { priority: string; text: string }[] };
export async function analyze(text: string): Promise<Result> {
  const res = await fetch('/api/brief/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text }) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'The server is not responding.');
  return data;
}
