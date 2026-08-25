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
