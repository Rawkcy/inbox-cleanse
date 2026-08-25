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
  let running = false;
  let runId = 0;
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

  async function waitForListChange(targetHash) {
    // After navigation, wait until we're on the target hash and rows exist.
    await sleep(PAGE_SETTLE_MS);
    return IC.waitFor(
      () => (window.location.hash === targetHash && IC.S.listRows().length ? IC.S.listRows() : null),
      { timeoutMs: 10000 });
  }

  async function waitForPageChange(prevFirstMsgId) {
    // After pagination (hash unchanged), wait until rows exist and differ.
    await sleep(PAGE_SETTLE_MS);
    return IC.waitFor(() => {
      const rows = IC.S.listRows();
      if (!rows.length) return null;
      const first = IC.S.rowMsgId(rows[0]);
      return first && first !== prevFirstMsgId ? rows : null;
    }, { timeoutMs: 10000 });
  }

  async function scan(update, stale) {
    const tally = IC.createTally();
    let scanned = 0;
    for (const query of SCAN_QUERIES) {
      if (stale()) return null;
      const targetHash = IC.navigateToSearch(query);
      if (!(await waitForListChange(targetHash))) continue; // empty category — fine
      for (;;) {
        if (stale()) return null;
        const snapshot = rowsSnapshot();
        snapshot.forEach(r => IC.addEmail(tally, r));
        scanned = tally.seenMsgIds.size;
        update(`Scanning “${query}” — ${scanned} emails, ${tally.senders.size} senders…`);
        if (scanned >= SCAN_EMAIL_CAP) break;
        const older = IC.S.olderButton();
        if (IC.S.olderDisabled(older)) break;
        const firstId = snapshot.length ? snapshot[0].msgId : null;
        older.click();
        if (!(await waitForPageChange(firstId))) break;
      }
    }
    return IC.toSortedSenders(tally);
  }

  async function unsubscribeSender(sender, update) {
    update(`Opening latest email from ${sender.name}…`);
    const targetHash = IC.navigateToSearch(`from:${sender.email} newer_than:6m`);
    const rows = await waitForListChange(targetHash);
    if (!rows) return { status: 'failed', note: 'no messages found' };

    const firstRow = IC.S.listRows()[0]; // re-fetch at click time; rows may be stale
    if (!firstRow) return { status: 'failed', note: 'no messages found' };
    firstRow.click(); // open newest message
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

  async function run() {
    if (running) return;
    running = true;
    aborted = false;
    const myId = ++runId;
    // Per-run terminal cleanup; a stale run's finish() must not touch a newer run.
    const finish = () => { if (myId === runId) { running = false; IC.removePanel(); } };
    const stale = () => myId !== runId || aborted;

    async function execute(selected, senders) {
      aborted = false;
      const update = IC.showProgress('Unsubscribing…', () => { aborted = true; });
      const results = [];
      const targets = senders.filter(s => selected.has(s.email));
      for (const [i, sender] of targets.entries()) {
        if (stale()) break;
        update(`(${i + 1}/${targets.length}) ${sender.name}`);
        try {
          results.push({ ...sender, ...(await unsubscribeSender(sender, update)) });
        } catch (e) {
          console.warn('[InboxCleanse]', sender.email, e);
          results.push({ ...sender, status: 'failed', note: 'unexpected error (see console)' });
        }
        if (i < targets.length - 1 && !stale()) await pacing();
      }
      if (myId !== runId) return; // superseded — don't clobber the newer run's panel
      for (const sender of targets.slice(results.length)) {
        results.push({ ...sender, status: 'aborted', note: '' });
      }
      IC.showReport(results, finish);
    }

    function pickSenders(senders) {
      IC.showChecklist(senders,
        (selected) => IC.showConfirmGate(selected.size,
          () => execute(selected, senders),
          () => pickSenders(senders)),
        finish);
    }

    const update = IC.showProgress('Scanning your mailbox…', () => { aborted = true; finish(); });
    // Health check from the current list view before doing anything.
    const failures = await IC.selfTest();
    if (failures.length) {
      if (failures[0].startsWith('message list rows')) {
        IC.showError('Open a Gmail list view (e.g. Inbox) before running Inbox Cleanse.', finish);
      } else {
        IC.showError(
          `Gmail's layout doesn't match what this extension expects (${failures.join(', ')}). ` +
          `Gmail may have changed — the extension needs a small update. Nothing was modified.`,
          finish);
      }
      return;
    }
    const senders = await scan(update, stale);
    if (!senders) { finish(); return; } // aborted or superseded
    if (!senders.length) {
      IC.showError('No bulk senders found in Promotions/Updates from the last 6 months.', finish);
      return;
    }
    pickSenders(senders);
  }

  IC.showFab(run);
})();
