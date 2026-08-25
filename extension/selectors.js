// The ONLY file allowed to touch Gmail's DOM. When Gmail redesigns,
// fix it here. Prefers stable attributes (span[email], aria-label,
// role=...) over Gmail's minified class names. English UI assumed.

async function waitFor(probe, { timeoutMs = 8000, intervalMs = 150 } = {}) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const v = probe();
    if (v) return v;
    if (Date.now() >= deadline) return null;
    await new Promise(r => setTimeout(r, intervalMs));
  }
}

const S = {
  // --- scanning ---
  // A message row in the list view. tr.zA has been stable for years.
  listRows: () => document.querySelectorAll('tr.zA'),
  // Sender chip inside a row: carries email="" and name="" attributes.
  rowSender: (row) => row.querySelector('span[email]'),
  // Subject text inside a row.
  rowSubject: (row) => row.querySelector('span.bog'),
  // Per-row legacy message id (dedupe key across searches).
  rowMsgId: (row) => {
    const el = row.querySelector('[data-legacy-last-message-id]');
    return el ? el.getAttribute('data-legacy-last-message-id') : null;
  },
  // "Older" pagination button; aria-disabled when on last page.
  olderButton: () =>
    document.querySelector('div[role="button"][aria-label="Older"]'),
  olderDisabled: (btn) => !btn || btn.getAttribute('aria-disabled') === 'true',

  // --- opened message ---
  // Container of an opened conversation.
  openMessage: () => document.querySelector('div[role="main"] div[data-message-id]'),
  // Gmail's native Unsubscribe control in the message header area.
  unsubscribeButton: () => {
    const main = document.querySelector('div[role="main"]');
    if (!main) return null;
    const candidates = main.querySelectorAll('span[role="link"], div[role="button"], button');
    for (const el of candidates) {
      if (el.textContent.trim().toLowerCase() === 'unsubscribe' && el.offsetParent !== null) return el;
    }
    return null;
  },
  // Confirm button inside Gmail's unsubscribe dialog.
  unsubscribeDialogConfirm: () => {
    const dialog = document.querySelector('div[role="alertdialog"], div[role="dialog"]');
    if (!dialog) return null;
    for (const el of dialog.querySelectorAll('button, div[role="button"]')) {
      if (el.textContent.trim().toLowerCase() === 'unsubscribe') return el;
    }
    return null;
  },
  // Gmail spam/phishing warning banner in an opened message.
  spamBanner: () => {
    const main = document.querySelector('div[role="main"]');
    if (!main) return null;
    const text = main.innerText || '';
    return /be careful with this message|why is this message in spam|this message seems dangerous/i.test(text)
      ? true : null;
  },
};

function navigateToSearch(query) {
  const hash = '#search/' + encodeURIComponent(query);
  window.location.hash = hash;
  return hash;
}

// Verifies critical selectors resolve on the current Gmail DOM.
// Run from the inbox/list view before scanning.
async function selfTest() {
  const failures = [];
  const rows = await waitFor(() => (S.listRows().length ? S.listRows() : null));
  if (!rows) {
    failures.push('message list rows (tr.zA)');
  } else {
    if (!S.rowSender(rows[0])) failures.push('sender attribute (span[email])');
    if (!S.rowSubject(rows[0])) failures.push('subject (span.bog)');
  }
  return failures; // empty array = healthy
}

const api = { waitFor, S, navigateToSearch, selfTest };
if (typeof window !== 'undefined') {
  window.InboxCleanse = Object.assign(window.InboxCleanse || {}, api);
}
if (typeof module !== 'undefined') module.exports = api;
