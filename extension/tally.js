// Pure sender-tally logic. No DOM. Shared between the content script
// (via window.InboxCleanse) and Node unit tests (via module.exports).

function createTally() {
  return { senders: new Map(), seenMsgIds: new Set() };
}

// row: { email, name, subject, msgId? } — msgId dedupes rows re-seen
// across pagination or overlapping category searches.
function addEmail(tally, row) {
  if (!row || !row.email) return;
  const email = row.email.trim().toLowerCase();
  if (!email) return;
  if (row.msgId) {
    if (tally.seenMsgIds.has(row.msgId)) return;
    tally.seenMsgIds.add(row.msgId);
  }
  let s = tally.senders.get(email);
  if (!s) {
    s = { email, name: row.name || email, latestSubject: row.subject || '', count: 0 };
    tally.senders.set(email, s);
  }
  s.count += 1;
}

function toSortedSenders(tally) {
  return [...tally.senders.values()].sort(
    (a, b) => b.count - a.count || a.email.localeCompare(b.email)
  );
}

const api = { createTally, addEmail, toSortedSenders };
if (typeof window !== 'undefined') {
  window.InboxCleanse = Object.assign(window.InboxCleanse || {}, api);
}
if (typeof module !== 'undefined') module.exports = api;
