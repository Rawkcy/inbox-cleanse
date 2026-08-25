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
  const cls = { done: 'ic-ok', manual: '', 'skipped-spam': 'ic-fail', failed: 'ic-fail', aborted: '' };
  const label = { done: '✓ unsubscribed', manual: '→ needs your click',
    'skipped-spam': '⚠ looks like spam — use Report spam instead', failed: '✗ failed',
    aborted: '⏹ aborted' };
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
