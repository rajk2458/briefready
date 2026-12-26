import { analyze as parse } from './parser';
export type Item = { id: number; text: string; evidence: string; status: string };
export type Result = { items: Item[]; missing: string[]; questions: { priority: string; text: string }[] };
export const analyze = async (text: string): Promise<Result> => parse(text);
