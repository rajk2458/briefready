import test from 'node:test';
import assert from 'node:assert';
import { analyze } from '../src/parser.js';
test('flags vague and missing information', () => {
  const r = analyze('Build a modern website quickly.');
  assert.equal(r.items[0].status, 'Unclear');
  assert.ok(r.missing.includes('Deadline'));
});
