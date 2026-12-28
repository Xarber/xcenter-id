# Installed client acceptance · 28 December 2026

**AUTHN-340, 346, 348, 352, 375.** Tested on Apple Silicon macOS. This covers the released dashboard bytes in real desktop processes and a simulated account. It does not certify fresh installation on another operating system.

## Offline dashboard selection

Used the [preview 71 Mac artifact](https://github.com/Xarber/xcenter-id/actions/runs/52047158583/artifacts/17950424259), shell 1.15.1 at `da95531` including `f9c02d2`, with the [preview 72 canonical export](https://github.com/Xarber/xcenter-id/actions/runs/52097000088/artifacts/17971361034), 1.15.2 at `9934995`, sequence 40001. Verified the download checksums, disk image, app code signature and dashboard trust signature. The signed export digest was `d32f7a4730a9a19fe07255f729af2c6ba08f0c397c36280513d0cf236e8b993c`.

For each case, use a separate empty profile, disable the Finder mount and background launch, and stage the same export with the dashboard bundle store. Block external requests for both the renderer and Node process. Earlier runs blocking only Chromium still reached the server from Node and were discarded. Launch the unmodified installed executable, open Desktop Settings, check the active digest, revision, source and verification flag, then close and compare the store pointers.

| Initial cache | Observed selection |
| --- | --- |
| Confirmed 1.15.2 | Verified cached 1.15.2 |
| Downloaded only | Packaged 1.15.1 |
| Trial without successful confirmation | Packaged 1.15.1 |
| Confirmed, then modified isolated index.html | Packaged 1.15.1 |

All four cases entered local mode with a completed offline event, left the original pointers intact and exited cleanly. The trial and damaged copies were never promoted. The account manager's installed handler remained unchanged.

## Saved account and navigation

Used the synthetic account from `check-dashboard-reconnect.mjs` to populate an isolated desktop profile through the actual dashboard, keep three photos, visit account sections and read a message. Closed the entire app and reopened with both processes disconnected and no fixture handler. The account and album returned, all three download badges were visible, a photo opened from a local blob with the expected 42-pixel natural width and no delete action, and Escape returned to the grid. Contacts, Calendar, Settings and Files reopened. Mail showed saved previews and opened the saved letter in full. An earlier run without a saved mailbox showed the expected first-visit message. A test selector for a standalone Support tab was corrected because Support lives in Settings.

This does not test a real account credential, device key custody, the network download step, or a physical mobile installation. See [browser and WebKit tests](../TESTING.md) and [the open device checks](../ACTIVE_TASKS.md). The simulator failure and new packaging guard are recorded under AUTHN-375 in the [ledger](../TASKS_ARCHIVE.md).
