import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { waitFor } = require('../extension/selectors.js');

test('waitFor resolves once the probe returns a value', async () => {
  let calls = 0;
  const result = await waitFor(() => (++calls >= 3 ? 'found' : null), { timeoutMs: 1000, intervalMs: 10 });
  assert.equal(result, 'found');
  assert.equal(calls, 3);
});

test('waitFor resolves null on timeout instead of throwing', async () => {
  const result = await waitFor(() => null, { timeoutMs: 50, intervalMs: 10 });
  assert.equal(result, null);
});
