# Inbox Cleanse Extension Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A load-unpacked Chrome extension that scans Gmail for bulk senders, shows a checklist overlay, and clicks Gmail's native Unsubscribe control for the senders the user confirms.

**Architecture:** Manifest V3 content-script-only extension injected into `mail.google.com`. All Gmail DOM access is isolated in `selectors.js` (with a startup self-test); pure data logic lives in `tally.js` (unit-tested with Node's built-in test runner); `overlay.js` renders the in-page UI; `content.js` orchestrates scan → confirm → execute → report. No background worker, no storage, no network requests.

**Tech Stack:** Vanilla JS (ES modules for tests, plain scripts for the extension), Chrome Manifest V3, `node --test` for unit tests. No build step, no dependencies.

**Assumption baked into selectors:** Gmail UI language is English (button text "Unsubscribe", "Older"). Documented in README.

---

### Task 1: Repo scaffold + manifest

**Files:**
- Create: `extension/manifest.json`
- Create: `README.md`
- Create: `.gitignore`

- [ ] **Step 1: Write `extension/manifest.json`**

```json
{
  "manifest_version": 3,
  "name": "Inbox Cleanse",
  "version": "0.1.0",
  "description": "Scan Gmail for bulk senders and bulk-unsubscribe via Gmail's own Unsubscribe button.",
  "content_scripts": [
    {
      "matches": ["https://mail.google.com/*"],
      "js": ["tally.js", "selectors.js", "overlay.js", "content.js"],
      "css": ["overlay.css"],
      "run_at": "document_idle"
    }
  ]
}
```

Note: scripts are plain (non-module) content scripts loaded in order; each file attaches its exports to `window.InboxCleanse = window.InboxCleanse || {}`. For Node unit tests the same files are loadable because they end with a CommonJS export guard (shown in each task).

- [ ] **Step 2: Write `.gitignore`**

```
node_modules/
.DS_Store
```

- [ ] **Step 3: Write `README.md`**

```markdown
# Inbox Cleanse

A personal Chrome extension that scans Gmail for bulk senders and
bulk-unsubscribes using Gmail's own Unsubscribe button. No OAuth, no API,
no data leaves your browser.

## Install
1. Download this repo (green "Code" button → Download ZIP → unzip).
2. Open `chrome://extensions` in Chrome.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and select the `extension/` folder.
5. Open (or reload) Gmail. A "🧹 Cleanse" button appears bottom-right.

## Use
1. Click **🧹 Cleanse**. The scan reads your Promotions and Updates
   categories from the last 6 months (nothing is opened or modified).
2. Tick the senders you want gone, click **Unsubscribe selected**, confirm.
3. The extension opens each sender's latest email and clicks Gmail's own
   Unsubscribe button, pausing between senders. Keep the tab visible and
   don't click around in Gmail while it runs. Abort any time.
4. The report lists what succeeded, what needs a manual click, and gives a
   one-click search link to review the leftover emails yourself.

## Limits
- Gmail UI must be in English.
- Unsubscribes take effect on the sender's schedule (up to ~10 days).
- Gmail redesigns can break this; the extension detects that and stops
  with a clear message instead of misbehaving.

## Development
Run unit tests: `node --test tests/`
```

- [ ] **Step 4: Commit**

```bash
git add extension/manifest.json README.md .gitignore
git commit -m "feat: scaffold MV3 extension manifest and README"
```

---

### Task 2: Sender tally logic (`tally.js`)

Pure functions, fully unit-tested. No DOM.

**Files:**
- Create: `extension/tally.js`
- Test: `tests/tally.test.mjs`

- [ ] **Step 1: Write the failing tests**

```js
// tests/tally.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTally, addEmail, toSortedSenders } from '../extension/tally.js';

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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/`
Expected: FAIL (cannot find module `../extension/tally.js`)

- [ ] **Step 3: Implement `extension/tally.js`**

```js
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
export { createTally, addEmail, toSortedSenders };
```

Note: the file uses both `export` and the `window`/`module` guards. Chrome content scripts don't support `export` in classic scripts — so `manifest.json` loads it fine only if we strip ESM syntax. **Decision: drop the `export {...}` line and load it in tests via `require` from an `.mjs` test using `createRequire`.** Amend the test import to:

```js
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { createTally, addEmail, toSortedSenders } = require('../extension/tally.js');
```

(Use this `createRequire` pattern in every test file; extension files contain no ESM syntax.)

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/`
Expected: 5 pass

- [ ] **Step 5: Commit**

```bash
git add extension/tally.js tests/tally.test.mjs
git commit -m "feat: sender tally logic with unit tests"
```

---

### Task 3: Gmail DOM boundary (`selectors.js`)

Every Gmail DOM query lives here. Includes `waitFor` (polling helper) and `selfTest`.

**Files:**
- Create: `extension/selectors.js`
- Test: `tests/selectors.test.mjs` (tests `waitFor` timing logic only — Gmail DOM itself is untestable offline)

- [ ] **Step 1: Write the failing tests for `waitFor`**

```js
// tests/selectors.test.mjs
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/selectors.test.mjs`
Expected: FAIL (module not found)

- [ ] **Step 3: Implement `extension/selectors.js`**

```js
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
  window.location.hash = '#search/' + encodeURIComponent(query);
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
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/`
Expected: all pass (7 total)

- [ ] **Step 5: Commit**

```bash
git add extension/selectors.js tests/selectors.test.mjs
git commit -m "feat: Gmail DOM selector boundary with waitFor and self-test"
```

---

### Task 4: Overlay UI (`overlay.js` + `overlay.css`)

Renders inside a fixed-position panel. Pure-view: takes data + callbacks, owns no business logic. The checklist model builder is a pure function with tests.

**Files:**
- Create: `extension/overlay.js`
- Create: `extension/overlay.css`
- Test: `tests/overlay.test.mjs`

- [ ] **Step 1: Write the failing test for the checklist model**

```js
// tests/overlay.test.mjs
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/overlay.test.mjs`
Expected: FAIL (module not found)

- [ ] **Step 3: Implement `extension/overlay.css`**

```css
#ic-panel {
  position: fixed; top: 64px; right: 16px; width: 420px; max-height: 80vh;
  background: #fff; color: #202124; z-index: 2147483000;
  border: 1px solid #dadce0; border-radius: 12px;
  box-shadow: 0 8px 28px rgba(0,0,0,.25);
  font: 13px/1.45 'Google Sans', Roboto, Arial, sans-serif;
  display: flex; flex-direction: column;
}
#ic-panel header { padding: 12px 16px; font-weight: 600; font-size: 15px;
  border-bottom: 1px solid #eee; display: flex; justify-content: space-between; }
#ic-panel .ic-body { overflow-y: auto; padding: 8px 16px; flex: 1; }
#ic-panel footer { padding: 12px 16px; border-top: 1px solid #eee;
  display: flex; gap: 8px; justify-content: flex-end; }
#ic-panel .ic-row { display: flex; gap: 8px; padding: 6px 0; align-items: baseline; }
#ic-panel .ic-row .ic-meta { min-width: 0; }
#ic-panel .ic-row .ic-name { font-weight: 600; }
#ic-panel .ic-row .ic-sub { color: #5f6368; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis; display: block; }
#ic-panel .ic-count { margin-left: auto; color: #5f6368; white-space: nowrap; }
#ic-panel button.ic-primary { background: #0b57d0; color: #fff; border: 0;
  border-radius: 18px; padding: 8px 16px; cursor: pointer; }
#ic-panel button.ic-secondary { background: #fff; color: #0b57d0;
  border: 1px solid #dadce0; border-radius: 18px; padding: 8px 16px; cursor: pointer; }
#ic-panel input[type="search"] { width: 100%; margin: 8px 0; padding: 6px 10px;
  border: 1px solid #dadce0; border-radius: 6px; }
#ic-fab { position: fixed; bottom: 24px; right: 24px; z-index: 2147483000;
  background: #0b57d0; color: #fff; border: 0; border-radius: 24px;
  padding: 12px 20px; font: 600 14px 'Google Sans', Roboto, sans-serif;
  cursor: pointer; box-shadow: 0 4px 12px rgba(0,0,0,.3); }
#ic-panel .ic-status { color: #5f6368; padding: 4px 0; }
#ic-panel .ic-fail { color: #c5221f; }
#ic-panel .ic-ok { color: #188038; }
```

- [ ] **Step 4: Implement `extension/overlay.js`**

```js
// View layer. Owns the panel DOM (inside #ic-panel only — never touches
// Gmail's DOM). All decisions come in via props/callbacks from content.js.

function buildChecklistModel(senders, { filter = '', selectAllOverN = null, checkedEmails = null } = {}) {
  const f = filter.trim().toLowerCase();
  const rows = senders
    .filter(s => !f ||
      s.email.toLowerCase().includes(f) ||
      (s.name || '').toLowerCase().includes(f) ||
      (s.latestSubject || '').toLowerCase().includes(f))
    .map(s => ({
      ...s,
      checked: checkedEmails ? checkedEmails.has(s.email)
        : selectAllOverN != null ? s.count >= selectAllOverN
        : false,
    }));
  return { rows };
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'onclick' || k === 'oninput') node[k] = v;
    else if (k === 'text') node.textContent = v;
    else node.setAttribute(k, v);
  }
  node.append(...children);
  return node;
}

function ensurePanel() {
  let panel = document.getElementById('ic-panel');
  if (!panel) {
    panel = el('div', { id: 'ic-panel' });
    document.body.appendChild(panel);
  }
  return panel;
}

function removePanel() {
  const p = document.getElementById('ic-panel');
  if (p) p.remove();
}

function showFab(onClick) {
  if (document.getElementById('ic-fab')) return;
  document.body.appendChild(el('button', { id: 'ic-fab', text: '🧹 Cleanse', onclick: onClick }));
}

// Progress screen used during scan and execution. Returns an update fn.
function showProgress(title, onAbort) {
  const panel = ensurePanel();
  panel.replaceChildren(
    el('header', {}, el('span', { text: title })),
    el('div', { class: 'ic-body' }, el('div', { class: 'ic-status', id: 'ic-progress', text: 'Starting…' })),
    el('footer', {}, el('button', { class: 'ic-secondary', text: 'Abort', onclick: onAbort }))
  );
  return (msg) => { const p = document.getElementById('ic-progress'); if (p) p.textContent = msg; };
}

// Checklist screen. onConfirm receives the Set of selected emails.
function showChecklist(senders, onConfirm, onCancel) {
  const panel = ensurePanel();
  const checked = new Set();
  let filter = '';

  function render() {
    const model = buildChecklistModel(senders, { filter, checkedEmails: checked });
    const body = el('div', { class: 'ic-body' },
      el('input', {
        type: 'search', placeholder: 'Filter senders…',
        oninput: (e) => { filter = e.target.value; render(); },
        value: filter,
      }),
      el('div', { class: 'ic-status', text: `${checked.size} selected of ${senders.length} senders` }),
      ...model.rows.map(r =>
        el('label', { class: 'ic-row' },
          el('input', {
            type: 'checkbox', ...(r.checked ? { checked: '' } : {}),
            onclick: (e) => { e.target.checked ? checked.add(r.email) : checked.delete(r.email); render(); },
          }),
          el('span', { class: 'ic-meta' },
            el('span', { class: 'ic-name', text: r.name }),
            el('span', { class: 'ic-sub', text: `${r.email} — “${r.latestSubject}”` })),
          el('span', { class: 'ic-count', text: `${r.count} emails` })
        )
      )
    );
    panel.replaceChildren(
      el('header', {}, el('span', { text: 'Inbox Cleanse — pick senders to drop' })),
      body,
      el('footer', {},
        el('button', { class: 'ic-secondary', text: 'Select 10+', onclick: () => {
          senders.filter(s => s.count >= 10).forEach(s => checked.add(s.email)); render();
        } }),
        el('button', { class: 'ic-secondary', text: 'Cancel', onclick: onCancel }),
        el('button', { class: 'ic-primary', text: `Unsubscribe selected`, onclick: () => {
          if (checked.size) onConfirm(new Set(checked));
        } })
      )
    );
    // restore filter focus position
    const input = panel.querySelector('input[type="search"]');
    if (filter && input) { input.focus(); input.setSelectionRange(filter.length, filter.length); }
  }
  render();
}

// Final confirm gate before any action.
function showConfirmGate(count, onGo, onBack) {
  const panel = ensurePanel();
  panel.replaceChildren(
    el('header', {}, el('span', { text: 'Confirm' })),
    el('div', { class: 'ic-body' },
      el('p', { text: `Unsubscribe from ${count} sender${count === 1 ? '' : 's'}? ` +
        `I will open each sender's latest email and click Gmail's own Unsubscribe button. ` +
        `Keep this tab visible until it finishes.` })),
    el('footer', {},
      el('button', { class: 'ic-secondary', text: 'Back', onclick: onBack }),
      el('button', { class: 'ic-primary', text: 'Go', onclick: onGo }))
  );
}

// results: [{ email, name, status: 'done'|'manual'|'skipped-spam'|'failed', note }]
function showReport(results, onClose) {
  const panel = ensurePanel();
  const cls = { done: 'ic-ok', manual: '', 'skipped-spam': 'ic-fail', failed: 'ic-fail' };
  const label = { done: '✓ unsubscribed', manual: '→ needs your click',
    'skipped-spam': '⚠ looks like spam — use Report spam instead', failed: '✗ failed' };
  const doneEmails = results.filter(r => r.status === 'done').map(r => r.email);
  const reviewQuery = doneEmails.length ? `from:(${doneEmails.join(' OR ')})` : null;
  panel.replaceChildren(
    el('header', {}, el('span', { text: 'Inbox Cleanse — report' })),
    el('div', { class: 'ic-body' },
      ...results.map(r => el('div', { class: 'ic-row' },
        el('span', { class: 'ic-meta' },
          el('span', { class: 'ic-name', text: r.name }),
          el('span', { class: `ic-sub ${cls[r.status]}`, text: `${label[r.status]}${r.note ? ' — ' + r.note : ''}` })))),
      reviewQuery
        ? el('p', {}, el('a', {
            href: '#search/' + encodeURIComponent(reviewQuery),
            text: 'Review remaining emails from unsubscribed senders →',
            onclick: onClose,
          }))
        : el('span')),
    el('footer', {}, el('button', { class: 'ic-primary', text: 'Done', onclick: onClose }))
  );
}

function showError(message, onClose) {
  const panel = ensurePanel();
  panel.replaceChildren(
    el('header', {}, el('span', { text: 'Inbox Cleanse — problem' })),
    el('div', { class: 'ic-body' }, el('p', { class: 'ic-fail', text: message })),
    el('footer', {}, el('button', { class: 'ic-primary', text: 'Close', onclick: onClose }))
  );
}

const api = { buildChecklistModel, showFab, showProgress, showChecklist,
  showConfirmGate, showReport, showError, removePanel };
if (typeof window !== 'undefined') {
  window.InboxCleanse = Object.assign(window.InboxCleanse || {}, api);
}
if (typeof module !== 'undefined') module.exports = api;
```

Note for the engineer: `overlay.js` references `document` at call time, not load time, so requiring it in Node for `buildChecklistModel` tests is safe.

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test tests/`
Expected: all pass (9 total)

- [ ] **Step 6: Commit**

```bash
git add extension/overlay.js extension/overlay.css tests/overlay.test.mjs
git commit -m "feat: overlay UI with tested checklist model"
```

---

### Task 5: Orchestrator (`content.js`)

Wires everything: FAB → self-test → scan → checklist → confirm → execute → report. No unit tests (all Gmail-DOM-bound); verified by the manual checklist in Task 6.

**Files:**
- Create: `extension/content.js`

- [ ] **Step 1: Implement `extension/content.js`**

```js
// Orchestrator. Uses window.InboxCleanse.{S, waitFor, navigateToSearch,
// selfTest, createTally, addEmail, toSortedSenders, show*}.
(() => {
  const IC = window.InboxCleanse;
  if (!IC || window.top !== window) return; // Gmail runs in top frame

  const SCAN_QUERIES = [
    'category:promotions newer_than:6m',
    'category:updates newer_than:6m',
  ];
  const SCAN_EMAIL_CAP = 1500;
  const PAGE_SETTLE_MS = 1200;

  let aborted = false;
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const pacing = () => sleep(1500 + Math.random() * 1500);

  function rowsSnapshot() {
    return [...IC.S.listRows()].map(row => {
      const sender = IC.S.rowSender(row);
      const subject = IC.S.rowSubject(row);
      return {
        email: sender ? sender.getAttribute('email') : null,
        name: sender ? (sender.getAttribute('name') || sender.textContent) : null,
        subject: subject ? subject.textContent : '',
        msgId: IC.S.rowMsgId(row),
      };
    });
  }

  async function waitForListChange(prevFirstMsgId) {
    // After navigation/pagination, wait until rows exist and differ.
    await sleep(PAGE_SETTLE_MS);
    return IC.waitFor(() => {
      const rows = IC.S.listRows();
      if (!rows.length) return null;
      const first = IC.S.rowMsgId(rows[0]);
      return first && first !== prevFirstMsgId ? rows : null;
    }, { timeoutMs: 10000 });
  }

  async function scan(update) {
    const tally = IC.createTally();
    let scanned = 0;
    for (const query of SCAN_QUERIES) {
      if (aborted) return null;
      const prevFirst = IC.S.listRows().length ? IC.S.rowMsgId(IC.S.listRows()[0]) : null;
      IC.navigateToSearch(query);
      if (!(await waitForListChange(prevFirst))) continue; // empty category — fine
      for (;;) {
        if (aborted) return null;
        const snapshot = rowsSnapshot();
        snapshot.forEach(r => IC.addEmail(tally, r));
        scanned = tally.seenMsgIds.size;
        update(`Scanning “${query}” — ${scanned} emails, ${tally.senders.size} senders…`);
        if (scanned >= SCAN_EMAIL_CAP) break;
        const older = IC.S.olderButton();
        if (IC.S.olderDisabled(older)) break;
        const firstId = snapshot.length ? snapshot[0].msgId : null;
        older.click();
        if (!(await waitForListChange(firstId))) break;
      }
    }
    return IC.toSortedSenders(tally);
  }

  async function unsubscribeSender(sender, update) {
    update(`Opening latest email from ${sender.name}…`);
    const prevFirst = IC.S.listRows().length ? IC.S.rowMsgId(IC.S.listRows()[0]) : null;
    IC.navigateToSearch(`from:${sender.email} newer_than:6m`);
    const rows = await waitForListChange(prevFirst);
    if (!rows) return { status: 'failed', note: 'no messages found' };

    rows[0].click(); // open newest message
    const opened = await IC.waitFor(() => IC.S.openMessage());
    if (!opened) return { status: 'failed', note: 'could not open message' };

    if (IC.S.spamBanner()) return { status: 'skipped-spam', note: '' };

    const btn = await IC.waitFor(() => IC.S.unsubscribeButton(), { timeoutMs: 4000 });
    if (!btn) return { status: 'manual', note: 'Gmail shows no Unsubscribe button — open the email and use its footer link' };

    btn.click();
    // Gmail either unsubscribes directly, shows a confirm dialog, or
    // (link-only senders) opens the sender's page in a new tab.
    const confirm = await IC.waitFor(() => IC.S.unsubscribeDialogConfirm(), { timeoutMs: 3000 });
    if (confirm) confirm.click();
    await sleep(800);
    return { status: 'done', note: '' };
  }

  async function execute(selected, senders) {
    aborted = false;
    const update = IC.showProgress('Unsubscribing…', () => { aborted = true; });
    const results = [];
    const targets = senders.filter(s => selected.has(s.email));
    for (const [i, sender] of targets.entries()) {
      if (aborted) { results.push({ ...sender, status: 'failed', note: 'aborted' }); continue; }
      update(`(${i + 1}/${targets.length}) ${sender.name}`);
      try {
        results.push({ ...sender, ...(await unsubscribeSender(sender, update)) });
      } catch (e) {
        console.warn('[InboxCleanse]', sender.email, e);
        results.push({ ...sender, status: 'failed', note: 'unexpected error (see console)' });
      }
      await pacing();
    }
    IC.showReport(results, IC.removePanel);
  }

  async function run() {
    aborted = false;
    const update = IC.showProgress('Scanning your mailbox…', () => { aborted = true; IC.removePanel(); });
    // Health check from the current list view before doing anything.
    const failures = await IC.selfTest();
    if (failures.length) {
      IC.showError(
        `Gmail's layout doesn't match what this extension expects (${failures.join(', ')}). ` +
        `Gmail may have changed — the extension needs a small update. Nothing was modified.`,
        IC.removePanel);
      return;
    }
    const senders = await scan(update);
    if (!senders) { IC.removePanel(); return; } // aborted
    if (!senders.length) {
      IC.showError('No bulk senders found in Promotions/Updates from the last 6 months.', IC.removePanel);
      return;
    }
    IC.showChecklist(senders,
      (selected) => IC.showConfirmGate(selected.size, () => execute(selected, senders),
        () => IC.showChecklist(senders, arguments.callee, IC.removePanel)),
      IC.removePanel);
  }

  IC.showFab(run);
})();
```

**Fix during implementation:** `arguments.callee` is illegal in strict mode and ugly anyway — restructure the checklist/confirm back-navigation as named functions:

```js
  function pickSenders(senders) {
    IC.showChecklist(senders,
      (selected) => IC.showConfirmGate(selected.size,
        () => execute(selected, senders),
        () => pickSenders(senders)),
      IC.removePanel);
  }
```
and call `pickSenders(senders)` at the end of `run()`. Use this version, not the `arguments.callee` one.

- [ ] **Step 2: Sanity-run the full test suite (no regressions)**

Run: `node --test tests/`
Expected: all pass

- [ ] **Step 3: Commit**

```bash
git add extension/content.js
git commit -m "feat: orchestrator wiring scan, checklist, confirm gate, execution"
```

---

### Task 6: Manual test checklist + live smoke test

**Files:**
- Modify: `README.md` (append the section below)

- [ ] **Step 1: Append manual test checklist to `README.md`**

```markdown
## Manual test checklist (run on a real Gmail account)

Load the unpacked extension, open Gmail, then verify:

1. [ ] 🧹 Cleanse button appears bottom-right; Gmail otherwise unaffected.
2. [ ] Click it: scan progress counts up; senders/emails numbers look sane.
3. [ ] Abort mid-scan: panel closes, nothing else happens.
4. [ ] Checklist: sorted noisiest-first; filter box narrows rows;
       "Select 10+" checks the right rows; counts match reality for a
       couple of spot-checked senders (search `from:x` manually).
5. [ ] Cancel from checklist: panel closes, nothing modified.
6. [ ] Select ONE safe known-newsletter sender → Unsubscribe selected →
       confirm gate shows count of 1 → Go.
7. [ ] Extension opens the sender's latest email and clicks Gmail's
       Unsubscribe; Gmail shows its own confirmation; report says
       "✓ unsubscribed".
8. [ ] Pick a personal sender (no unsubscribe button): report says
       "needs your click" / manual.
9. [ ] Report's "Review remaining emails" link opens a from:(...) search.
10.[ ] Reload Gmail, run again: no duplicate FAB, no duplicate panels.
```

- [ ] **Step 2: Run the checklist on Rox's own Gmail account first**

Do items 1–5 at minimum before touching a real unsubscribe; then 6–10 with a genuinely disposable newsletter. Fix selector breakage in `extension/selectors.js` only.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: manual test checklist"
```

---

## Self-review notes

- Spec coverage: entry button (T5 FAB), scan (T5 `scan` + T2 tally), checklist (T4), confirm gate (T4/T5), Gmail-native unsubscribe incl. dialog (T3/T5), manual fallback + spam skip (T5), report + review link (T4), pacing/abort (T5), selector isolation + self-test (T3), install docs + manual tests (T1/T6). Spec's "toolbar button with floating fallback" simplified to floating-button-only — toolbar injection is high-brittleness for zero function; deviation is deliberate (YAGNI).
- Types consistent: sender = `{email, name, count, latestSubject}` everywhere; results add `{status, note}`.
- Known judgment call encoded: link-only senders — Gmail's button click may open a sender page in a new tab; we still report 'done' since Gmail took its native action, and the report wording covers stragglers via the review link. If live testing shows this misreports, downgrade those to 'manual' by detecting `window.open` — do not pre-build it.
```
