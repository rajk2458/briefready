import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeWithLlmAndVerify } from '../src/llm.js';

test('Stage 2 guardrail downgrades hallucinated quotes AND vague Confirmed items from LLM', async () => {
  const originalFetch = globalThis.fetch;
  const prevKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-key';

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        choices: [
          {
            message: {
              content: JSON.stringify({
                items: [
                  {
                    category: 'feature',
                    briefField: 'none',
                    title: 'Contact form',
                    text: 'Include a contact form',
                    status: 'Confirmed',
                    evidence: 'contact form',
                    vagueTerms: [],
                  },
                  {
                    category: 'deliverable',
                    briefField: 'none',
                    title: 'Modern website',
                    text: 'Build a modern website',
                    status: 'Confirmed', // LLM wrongly marked vague term "modern" as Confirmed!
                    evidence: 'Build a modern website',
                    vagueTerms: [],
                  },
                  {
                    category: 'date',
                    briefField: 'timeline',
                    title: 'Invented deadline',
                    text: 'Deliver in 7 days',
                    status: 'Confirmed',
                    evidence: 'Deliver in 7 days', // Hallucinated quote not in source!
                    vagueTerms: [],
                  },
                ],
                missing: ['Budget'],
                questions: [{ priority: 'Critical', topic: 'Budget', text: 'What is your budget?' }],
              }),
            },
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  try {
    const res = await analyzeWithLlmAndVerify('Build a modern website with a contact form.');
    assert.ok(res);
    assert.equal(res.analysisMode, 'ai-verified');
    assert.equal(res.items[0].status, 'Confirmed');
    assert.equal(res.items[0].evidenceVerified, true);

    // Vague Confirmed item caught by Stage 2 guardrail
    assert.equal(res.items[1].status, 'Unclear');
    assert.equal(res.guardrailCatchesCount, 1);

    // Hallucinated quote downgraded by Stage 2 verifyQuote
    assert.equal(res.items[2].status, 'Unclear');
    assert.equal(res.items[2].evidenceVerified, false);
    assert.equal(res.downgradedQuotesCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevKey;
  }
});

test('analyzeWithLlmAndVerify returns null cleanly on invalid JSON / HTTP 500', async () => {
  const originalFetch = globalThis.fetch;
  const prevKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'test-key';

  globalThis.fetch = (async () => new Response('Server Error', { status: 500 })) as typeof fetch;
  try {
    const res = await analyzeWithLlmAndVerify('Build a website with a contact form.');
    assert.equal(res, null);
  } finally {
    globalThis.fetch = originalFetch;
    if (prevKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prevKey;
  }
});
