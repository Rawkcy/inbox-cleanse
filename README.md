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
Run unit tests: `node --test tests/*.mjs`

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
