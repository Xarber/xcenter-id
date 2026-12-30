# Translation audit · 26 December 2026

AUTHN-346 called for a translation audit. The six account catalogs (`apps/dashboard/src/account-locale.ts`) must already contain every English key at typecheck time. This audit counts the user-facing English that bypasses the catalogs entirely.

## How to rerun

From `apps/dashboard`:

    node scripts/audit-untranslated.mjs            # counts per screen
    node scripts/audit-untranslated.mjs --json     # every string with line numbers
    node scripts/audit-untranslated.mjs FriendsPage.web.tsx

The scanner uses the TypeScript compiler API. It reports:
- JSX text
- display attributes (`title`, `placeholder`, `aria-label`, `accessibilityLabel`, `alt`, `label`, `accessibilityHint`)
- string conditionals rendered in JSX
- captions composed with templates, concatenation and nullish fallbacks
- dialog action text, field labels, descriptions and multiple arguments of common UI helpers (`action`, `button`, `paragraph`, `report`, `setStatus`, `setError`, `confirm`, `showDialog` and similar)

The scanner skips localized calls and takes only value-producing branches of supported expressions. Comparisons, API identifiers, lookup keys and arbitrary function bodies are outside that set. Treat the counts as a floor.

## Progress

- **Baseline:** 2245 strings in 103 of 125 screens.
- **First batch** (tracked items, Friends, contact linking, Tracked items and Friends titles): down to 2188 in 99 screens.
- **Second batch** (app shell): the sign-in screen, connection and sign-in errors, page titles, the top bar, sidebar and tab bar, the account-locked and device sign-in screens, the Settings page, the language and theme pickers (web and phone), and the phone app's shell, dialogs and errors. `App.web.tsx` went from 171 to 54 strings and `App.tsx` from 32 to 5.
- After the second batch: 2035 strings in 98 of 125 screens. The scanner misses text inside dialog calls, so the second batch translated more than the count drop shows.
- **Third batch** (passkeys, introduction, file viewers): passkey management and email sign-in options on web (`App.web.tsx`) and phone (`NativeSections.tsx`), the passkey cleanup page, the introduction slides (web and phone), both library viewers (`LibraryViewer.web.tsx` 107 → 2, `LibraryViewer.tsx` 66 → 0), and library type names (`libraryLabel`), which other file screens also show. The two strings left in `LibraryViewer.web.tsx` are CSS class names the scanner mistakes for text.
- After the third batch: 1822 strings in 96 of 125 screens.
- **Fourth batch** (web Files page): the file browser and storage summary in `AccountSections.web.tsx` (toolbar, Select and the selection bar, upload, new folder, folder and file actions, the context menu, rename, share and move dialogs, the photo viewer, empty states and status messages), the storage category names on the web summary, the destination picker (web and phone), spreadsheet and presentation previews (`LibraryDocument.web.tsx` and `LibraryDocument.tsx`), saved photo and download marks, partial selection results, offline download errors, and the shared confirm dialog buttons. The Devices and Authorized apps sections of the same file are translated too. `AccountSections.web.tsx` went from 165 to 25 strings: 20 are administration screens, 3 are CSS class names and 2 are `ListPages` labels, left in English because `ListPages` still adds an English word after them.
- After the fourth batch: 1642 strings in 90 of 125 screens.
- **Fifth batch** (phone app screens, `NativeSections.tsx`): 195 `nf*` keys covering the phone Files, Photos, Mail, Devices, Security, Storage and Settings screens. `NativeSections.tsx` went from 228 to 0. A follow-up gave the long-press file menu and the photo viewer buttons stable ids, so their labels are translated too.
- After the fifth batch: 1414 strings in 89 of 125 screens.
- **Sixth batch** (developer and administration): 253 keys (`dp*`, `dd*`, `au*`) for the web and phone developer portals, the developer documentation page and web account administration. The portals and `AdminUsers.web.tsx` report 0. `DeveloperDocumentation.web.tsx` reports 6, all intentional (code blocks and labels naming untranslated settings).
- After the sixth batch: 1133 strings in 86 of 125 screens.
- The 20 December pass left 1,151 hits across 87 of 131 screens. Subsequent calendar work reduced this to 1,128 hits across 85 of 137 screens before the 25 December pass.
- On 25 December the dashboard began using the six catalogs for 1,107 previously flagged occurrences, including Internet Accounts, app credentials, developer controls, service storage, media, file actions and mail. The expanded scanner found another 79 native action labels. All now use the same catalogs. The audit excludes code samples, CSS classes, autofill tokens and product/protocol names. Their literal values must stay intact.

## Current evidence

The updated scanner reports zero unmatched static strings in its supported patterns in 137 screens. The 651 additional keys cover English, Italian, Spanish, French, German and Portuguese. TypeScript validates the catalog structure. The dashboard tests also check nonempty messages, placeholder preservation and representative translations. Release summary copy uses complete sentences so translators can position counts and versions naturally.

The 25 December run passed the dashboard type check and 187 tests. Chrome exercised release summaries, items, friend links, offline reconnect, offline navigation and saved workbooks. Calendar and contact editing passed at desktop width in English and at 375 px in German.

The 26 December pass extended the audit to composed labels. It found four additional messages in the first run after converting the larger set. All four were corrected, with the 137 screens now clear of matches in the supported patterns. The dashboard type check and 190 tests passed, including labels with dollar signs and literal braces, scope identifiers, counts and language changes. The six existing Chrome exercises passed. A separate loopback Chrome check opened the app backup page in each supported language with English browser settings, read a localized timestamp, expanded the copy actions and cancelled both confirmation dialogs with Escape. It checked the document and dialogs fit at 320, 390 or 1,180 CSS pixels and that cancelling saved nothing. A stale development bundle first exposed the old date formatting, and the test harness initially selected Spanish expectations for French. All six cases passed after restarting the server with the updated code and matching each catalog.

A second browser run used an app-requested restore and opened the details at the same six sizes and languages. All actions stayed inside the card. Clicking the caption, then pressing Space on its associated switch sent exactly two synthetic permission updates and restored the starting state. For every language the six combinations of system light/dark and explicit light/dark/system showed 7.18:1 or 4.97:1 text contrast on the primary create button. The previous explicit dark override inherited pale link blue on a light system. Two narrow cases were inspected visually. This is a focused browser check, not a full accessibility assessment.

A third pass added 128 known problem messages in six languages, including errors from file transfers, account security and mail. The dashboard resolves exact text at 155 display sites. It builds the lookup only when a translated error is needed. This keeps error objects, response status and recovery logic intact. Unknown messages and user content are preserved. In Chrome, a synthetic failed backup request returned HTTP 409 with a known error, which appeared in the selected language across all six cases. The dashboard passed type checking and all 191 tests, including untranslated text preservation. These checks cover known messages and the supported static patterns, not every possible sentence returned by a service.

## 29 December

The audit now includes the shared Expo account entry file outside the dashboard. The entry uses the dashboard catalog for heading, buttons, form labels, request expiry, support and sign-in feedback. Known server messages include remaining code attempts and unavailable methods. Unknown text is preserved verbatim. See [the simulator checks](queue-2026-12-29.md#sign-in--authn-346-376-and-384) for keyboard and language coverage.

## Limits

This scan does not prove complete localization. Runtime strings assembled from variables, labels in arrays, translated release bodies, device prompts and free-form API errors need separate checks. Test long translated labels, voice output and truncation on installed clients before marking the native screens verified.
