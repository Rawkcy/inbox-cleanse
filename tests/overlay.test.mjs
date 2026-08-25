import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { buildChecklistModel } = require('../extension/overlay.js');

const senders = [
  { email: 'a@x.com', name: 'A', count: 40, latestSubject: 's1' },
  { email: 'b@x.com', name: 'B', count: 3, latestSubject: 's2' },
];

test('filter matches name, email, or subject, case-insensitive', () => {
  assert.equal(buildChecklistModel(senders, { filter: 'B@X' }).rows.length, 1);
  assert.equal(buildChecklistModel(senders, { filter: 's1' }).rows[0].email, 'a@x.com');
  assert.equal(buildChecklistModel(senders, { filter: '' }).rows.length, 2);
});

test('selectAllOverN marks rows with count >= n', () => {
  const m = buildChecklistModel(senders, { selectAllOverN: 10 });
  assert.deepEqual(m.rows.map(r => r.checked), [true, false]);
});
