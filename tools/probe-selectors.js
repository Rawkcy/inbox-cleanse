// Read-only health check for the Gmail selectors in extension/selectors.js.
// Paste into Chrome DevTools console (Cmd+Opt+J) on an open Gmail LIST view
// (Inbox / Promotions), then paste the printed JSON back. Reads only —
// clicks nothing, sends nothing, changes nothing.
(() => {
  const rows = document.querySelectorAll('tr.zA');
  const r0 = rows[0] || null;
  const sender = r0 && r0.querySelector('span[email]');
  const older = document.querySelector('div[role="button"][aria-label="Older"]');

  // Tally the visible page the same way the extension would, to prove the
  // scan path end-to-end. Only counts are reported, plus sender domains.
  const domains = {};
  let withEmail = 0;
  rows.forEach(row => {
    const s = row.querySelector('span[email]');
    const addr = s && s.getAttribute('email');
    if (!addr) return;
    withEmail++;
    const d = addr.split('@')[1] || '?';
    domains[d] = (domains[d] || 0) + 1;
  });

  const report = {
    url_hash: location.hash.slice(0, 40),
    rows_found: rows.length,
    rows_with_email_attr: withEmail,
    sender_span_ok: !!sender,
    sender_name_attr_ok: !!(sender && sender.getAttribute('name')),
    subject_span_bog_ok: !!(r0 && r0.querySelector('span.bog')),
    msgid_attr_ok: !!(r0 && r0.querySelector('[data-legacy-last-message-id]')),
    older_button_ok: !!older,
    older_aria_disabled: older ? older.getAttribute('aria-disabled') : null,
    role_main_ok: !!document.querySelector('div[role="main"]'),
    top_domains: Object.entries(domains).sort((a, b) => b[1] - a[1]).slice(0, 5),
    ui_language: document.documentElement.lang,
  };
  console.log(JSON.stringify(report, null, 2));
  return report;
})();
