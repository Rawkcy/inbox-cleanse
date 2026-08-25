# Inbox Cleanse — Chrome Extension Design

**Date:** 2026-08-24
**Status:** Approved design, pending implementation plan

## Purpose

A Chrome extension that helps one user (Rox's partner) bulk-unsubscribe from
mailing lists in Gmail. It scans her mailbox for bulk senders, presents a
checklist sorted by volume, and — after she confirms — clicks Gmail's own
native Unsubscribe control for each selected sender.

**Explicit non-goals:** multi-user distribution, Chrome Web Store publishing,
Gmail API / OAuth, non-Gmail providers, automatic periodic runs.

## Why this approach

- **No OAuth, no Google Cloud project, no credentials.** The extension runs as
  a content script inside `mail.google.com`, where she is already signed in.
- **Gmail does the actual unsubscribing.** Gmail's native Unsubscribe button
  already implements RFC 8058 one-click POST, `mailto:`, and link fallback.
  We drive Gmail's UI; we never parse `List-Unsubscribe` headers ourselves.
- **Accepted trade-off:** Gmail's DOM is obfuscated and changes without
  notice. This tool is perishable by design — a Gmail redesign may require a
  selector fix. Acceptable for one user running it quarterly.

## Installation / distribution

GitHub repo (public is fine — no secrets). She clones or downloads the repo,
opens `chrome://extensions`, enables Developer mode, "Load unpacked", selects
the `extension/` folder. README documents this with screenshots.

## Architecture

Manifest V3. Two parts, no background service worker needed:

```
extension/
  manifest.json        # MV3, content_scripts on https://mail.google.com/*
  content.js           # scanner + orchestrator (injected into Gmail)
  overlay.js/css       # the checklist UI, rendered as an in-page overlay
  selectors.js         # ALL Gmail DOM selectors isolated in one file
  README.md            # install + usage guide
```

- `selectors.js` is the isolation boundary for brittleness: every Gmail DOM
  query lives here with a comment describing what it targets. When Gmail
  changes, this is the only file to fix.
- Prefer semantic/ARIA hooks over minified class names wherever possible
  (e.g. `span[email]` attributes in list rows, `aria-label` on buttons,
  `role="main"`). Never rely on Gmail's obfuscated class names alone.

## User flow

1. **Entry point:** the extension adds a small "🧹 Cleanse" button to the
   Gmail toolbar area (fallback: floating button bottom-right if the toolbar
   insert point isn't found).
2. **Scan:** on click, the extension navigates Gmail search (via URL hash,
   e.g. `#search/category:promotions+newer_than:6m`) and pages through the
   result list, tallying senders from the list-view rows (`span[email]`
   gives sender address + display name without opening messages). It repeats
   for `category:updates`. Progress shown in the overlay ("Scanned 340
   emails, 62 senders…"). Target scan window: 6 months, cap ~1,500 emails.
3. **Checklist:** overlay shows senders sorted by email count, each with
   display name, address, count, and most recent subject. Checkboxes,
   "select all over N emails" helper, and a search filter.
4. **Confirm gate:** after selection, an explicit summary ("Unsubscribe from
   12 senders?") with a Confirm button. Nothing acts before this click.
5. **Execute:** for each selected sender, open their most recent message
   (via search `from:<address>`), locate Gmail's native Unsubscribe control
   (header button or menu item), click it, and accept Gmail's own
   confirmation dialog. Senders without a Gmail Unsubscribe control are
   reported as "manual" with a link to their most recent message.
6. **Report:** overlay summary — unsubscribed / manual-needed / failed.
   Offers a pre-filled search link (`from:(a OR b OR c)`) so she can archive
   or delete the backlog herself in one click. The extension itself never
   archives or deletes mail.

## Pacing & safety

- Sequential execution with 1.5–3 s randomized delays between senders; no
  parallelism. Abort button visible throughout.
- Read-only until the confirm gate; the only mutating action ever taken is
  clicking Gmail's Unsubscribe (and its confirm dialog).
- Suspected-phishing guard: skip and flag senders whose recent message Gmail
  has already marked with a spam/phishing banner; recommend "Report spam"
  instead of unsubscribing (unsubscribing confirms a live address).
- All state (scan results, selections) lives in page memory only; nothing is
  stored or transmitted anywhere. No external network requests at all.

## Error handling

- Every selector lookup goes through a helper that retries briefly (DOM
  settling), then fails soft: the sender is marked "failed — Gmail layout
  may have changed", the run continues, and the report lists failures.
- If the entry-point injection itself fails, the extension logs a console
  warning and shows the floating fallback button.
- A "selector self-test" runs at scan start: it verifies the 3–4 critical
  selectors resolve on the current Gmail DOM and aborts with a clear message
  ("Gmail changed; the extension needs a small update") instead of
  half-running.

## Testing

- Primary: a manual test checklist in the README (run on Rox's own Gmail
  first — scan, select 1–2 safe senders, verify Gmail shows its unsubscribe
  confirmation, verify report).
- `selectors.js` self-test doubles as the smoke test after any Gmail change.
- No automated Gmail-DOM tests: mocking Gmail's DOM would test the mock.
  Pure logic (sender tallying, sorting, count formatting) is factored into
  plain functions and covered by a small set of unit tests run with Node.
