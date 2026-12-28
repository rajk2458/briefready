import test from 'node:test';
import assert from 'node:assert/strict';
import { AddressInfo } from 'node:net';
import { analyzeDeterministic, splitClausesWithOffsets } from '../src/parser.js';
import { verifyQuote } from '../src/verifier.js';
import { createApp } from '../src/server.js';

test('verifyQuote matches exact, case-insensitive, and rejects hallucinated quotes', () => {
  const src = 'Build a modern website with a contact form. Budget is ₹25,000.';
  const exact = verifyQuote(src, 'contact form');
  assert.equal(exact.verified, true);
  assert.equal(exact.matchedQuote, 'contact form');
  assert.ok(exact.start >= 0);

  const ci = verifyQuote(src, 'BUDGET IS ₹25,000');
  assert.equal(ci.verified, true);

  const fake = verifyQuote(src, 'Deliver within 14 days');
  assert.equal(fake.verified, false);
});

test('splitClausesWithOffsets protects numbers/abbreviations and strips bullet markers', () => {
  const text = 'Budget is Rs. 25,000, $1,500 max.\n- home page\n- contact form';
  const parts = splitClausesWithOffsets(text);
  assert.equal(parts.length, 4);
  assert.equal(parts[0].cleanText, 'Budget is Rs. 25,000');
  assert.equal(parts[1].cleanText, '$1,500 max.');
  assert.equal(parts[2].cleanText, 'home page');
  assert.equal(parts[3].cleanText, 'contact form');
});

test('handles hedging, relative dates, and domain-specific rules cleanly', () => {
  const r = analyzeDeterministic('Need an ecommerce app asap, maybe 6 screens, budget around 50k INR, hosting on vercel?', {
    domain: 'ecommerce',
  });
  // Hedged budget/screens and trailing "?" must remain in missing / Unclear
  assert.ok(r.missing.includes('Budget'));
  assert.ok(r.missing.includes('Pages or screens'));
  assert.ok(r.missing.includes('Deadline'));
  assert.ok(r.missing.includes('Payment gateway & shipping rules'));
  assert.equal(r.brief.budget, 'To be confirmed');

  // UI/UX domain should NOT ask for Hosting & domain
  const uiux = analyzeDeterministic('Design a Figma prototype for our student portal by 20 March.', { domain: 'uiux' });
  assert.equal(uiux.missing.includes('Hosting & domain'), false);
});

test('reply reconciliation keeps original text immutable and raises Clarity Score', () => {
  const original = 'Build a modern website quickly with a contact form.';
  const before = analyzeDeterministic(original, { domain: 'web' });
  const after = analyzeDeterministic(original, {
    domain: 'web',
    followUpReplies: ['Deadline: 20 March', 'Budget: ₹35,000'],
  });
  assert.ok(after.clarityScore > before.clarityScore);
  assert.equal(after.missing.includes('Deadline'), false);
  assert.equal(after.missing.includes('Budget'), false);
  assert.ok(after.items.some((i) => i.evidenceSource === 'reply' && i.status === 'Confirmed'));
});

test('HTTP API /health and /api/brief/analyze validate input and return verified analysis', async () => {
  const app = createApp();
  const server = app.listen(0);
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/health`);
    assert.equal(health.status, 200);
    const hJson = (await health.json()) as { ok: boolean };
    assert.equal(hJson.ok, true);

    const bad = await fetch(`${base}/api/brief/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'short' }),
    });
    assert.equal(bad.status, 400);

    const malformed = await fetch(`${base}/api/brief/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    assert.equal(malformed.status, 400);

    const ok = await fetch(`${base}/api/brief/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: 'We need a 5-page marketing website with a contact form by 15 January. Budget is ₹40,000.',
        domain: 'web',
      }),
    });
    assert.equal(ok.status, 200);
    const data = (await ok.json()) as { clarityScore: number; verifiedQuotesCount: number; missing: string[] };
    assert.ok(data.clarityScore >= 50);
    assert.ok(data.verifiedQuotesCount >= 2);
    assert.equal(data.missing.includes('Deadline'), false);
    assert.equal(data.missing.includes('Budget'), false);
  } finally {
    server.close();
  }
});
