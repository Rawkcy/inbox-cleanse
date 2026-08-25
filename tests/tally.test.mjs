import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createTally, addEmail, toSortedSenders } = require('../extension/tally.js');

test('addEmail counts per normalized address', () => {
  const t = createTally();
  addEmail(t, { email: 'News@Sephora.com', name: 'Sephora', subject: 'Sale' });
  addEmail(t, { email: 'news@sephora.com', name: 'Sephora', subject: '20% off' });
  const senders = toSortedSenders(t);
  assert.equal(senders.length, 1);
  assert.equal(senders[0].email, 'news@sephora.com');
  assert.equal(senders[0].count, 2);
});

test('keeps first-seen subject as latestSubject (rows scanned newest-first)', () => {
  const t = createTally();
  addEmail(t, { email: 'a@x.com', name: 'A', subject: 'newest' });
  addEmail(t, { email: 'a@x.com', name: 'A', subject: 'older' });
  assert.equal(toSortedSenders(t)[0].latestSubject, 'newest');
});

test('sorts by count descending, ties by email asc', () => {
  const t = createTally();
  addEmail(t, { email: 'b@x.com', name: 'B', subject: 's' });
  addEmail(t, { email: 'a@x.com', name: 'A', subject: 's' });
  addEmail(t, { email: 'a@x.com', name: 'A', subject: 's' });
  assert.deepEqual(toSortedSenders(t).map(s => s.email), ['a@x.com', 'b@x.com']);
});

test('ignores rows with no email attribute', () => {
  const t = createTally();
  addEmail(t, { email: '', name: 'X', subject: 's' });
  addEmail(t, { email: null, name: 'X', subject: 's' });
  assert.equal(toSortedSenders(t).length, 0);
});

test('does not double-count the same message id', () => {
  const t = createTally();
  addEmail(t, { email: 'a@x.com', name: 'A', subject: 's', msgId: 'm1' });
  addEmail(t, { email: 'a@x.com', name: 'A', subject: 's', msgId: 'm1' });
  assert.equal(toSortedSenders(t)[0].count, 1);
});
