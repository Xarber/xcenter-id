# Translation audit · 20 December 2026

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
- the first argument of common UI helpers (`button`, `paragraph`, `report`, `setStatus`, `setError`, `confirm`, `showDialog` and similar)

Anything inside `accountMessage(...)` is skipped. Text built by string concatenation is not detected, so treat the counts as a floor.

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
- **Now:** 1151 strings in 87 of 131 screens. The rise from 1133 is all in `DirectoryPage.tsx` (18), the new calendar and contacts editor, which arrived untranslated; PR #20 translates it. No translated screen regressed.

Every new key has all six languages and is covered by `account-locale.test.mjs`, which requires a real translation and preserved `{placeholders}`. Keys where one language legitimately keeps the English word (such as "Passkey" in German) are left out of that check.

## Remaining by screen

| Screen | Strings |
| --- | ---: |
| `MailPage.web.tsx` | 58 |
| `MailboxList.web.tsx` | 45 |
| `AppFileContainer.web.tsx` | 41 |
| `ApplicationStorage.web.tsx` | 38 |
| `ProfilePage.web.tsx` | 38 |
| `SecureFolderDialog.web.tsx` | 37 |
| `SdkReference.web.tsx` | 33 |
| `NativeAdminUsers.tsx` | 32 |
| `App.web.tsx` | 29 |
| `LiveAccount.web.tsx` | 29 |
| `AccountSections.web.tsx` | 25 |
| `ApplicationStorage.tsx` | 24 |
| `MediaPlayer.web.tsx` | 24 |
| `FinderApproval.web.tsx` | 23 |
| `OfflineMusicHome.tsx` | 23 |
| `SharingEditor.web.tsx` | 23 |
| `IncomingEmail.web.tsx` | 22 |
| `Support.web.tsx` | 22 |
| `ReleaseNotes.web.tsx` | 21 |
| `DeveloperAppAccess.web.tsx` | 20 |
| `MediaEditor.web.tsx` | 19 |
| `SignInQr.web.tsx` | 19 |
| `DirectoryPage.tsx` | 18 |
| `EncryptionDocumentation.web.tsx` | 18 |
| `AppFileContainer.tsx` | 17 |
| `ReleaseNotes.tsx` | 17 |
| `AppBackups.web.tsx` | 16 |
| `DeviceApprovalReview.tsx` | 16 |
| `OfflineDownloadsHome.web.tsx` | 16 |
| `UsernameChange.web.tsx` | 16 |
| `AppBackups.tsx` | 15 |
| `NativeAdminInventory.tsx` | 15 |
| `MailClients.web.tsx` | 14 |
| `MediaEditor.tsx` | 14 |
| `DeveloperIdentity.web.tsx` | 13 |
| `DeviceSignIn.tsx` | 13 |
| `LyricsPanel.web.tsx` | 13 |
| `MailClients.tsx` | 13 |
| `AdminStorageDefaults.web.tsx` | 11 |
| `SharingSettings.web.tsx` | 11 |
| `AppConfiguration.web.tsx` | 10 |
| `IncomingEmail.tsx` | 10 |
| `MediaPlayer.tsx` | 10 |
| `DavSettings.web.tsx` | 9 |
| `IncomingFileShare.tsx` | 9 |
| `NativeFileStack.tsx` | 9 |
| `NativePdfPreview.tsx` | 9 |
| `NativeSupport.tsx` | 9 |
| `PermissionsPage.web.tsx` | 9 |
| `AdminSearch.web.tsx` | 8 |
| `PublicProfile.web.tsx` | 8 |
| `ReleaseSummary.web.tsx` | 8 |
| `AdminStorageVolumes.web.tsx` | 7 |
| `AppConfiguration.tsx` | 7 |
| `SlideEditor.tsx` | 7 |
| `AccountActivity.web.tsx` | 6 |
| `AdminSearch.tsx` | 6 |
| `ContainerPreferences.tsx` | 6 |
| `DavSettings.tsx` | 6 |
| `DeveloperDocumentation.web.tsx` | 6 |
| `SharingEditor.tsx` | 6 |
| `AccountActivity.tsx` | 5 |
| `LinkedAppPermissions.tsx` | 5 |
| `LinkedAppPermissions.web.tsx` | 5 |
| `ListPages.tsx` | 5 |
| `Reauthenticate.web.tsx` | 5 |
| `AdminStorageDefaults.tsx` | 4 |
| `App.tsx` | 4 |
| `ContainerPreferences.web.tsx` | 4 |
| `Landing.tsx` | 4 |
| `ListPages.web.tsx` | 4 |
| `LyricsPanel.tsx` | 4 |
| `PublicProfile.tsx` | 4 |
| `DesktopEnrollment.web.tsx` | 3 |
| `LibraryModel.tsx` | 3 |
| `AccountSwitcher.web.tsx` | 2 |
| `LibraryViewer.web.tsx` | 2 |
| `MusicIndicator.tsx` | 2 |
| `TrustBadges.tsx` | 2 |
| `DownloadMark.tsx` | 1 |
| `HostedDataPermissions.tsx` | 1 |
| `LiveAccount.tsx` | 1 |
| `NativeFileDrop.tsx` | 1 |
| `NativeUpdateDiagnostics.tsx` | 1 |
| `Skeleton.web.tsx` | 1 |
| `SpreadsheetGrid.tsx` | 1 |
| `WebBuildRevision.tsx` | 1 |

## Suggested order

1. ~~Sign-in, navigation and account chrome in `App.web.tsx` and `App.tsx`.~~ Done, except developer tools in those files. Passkey management and the introduction slides followed in the third batch.
2. Files: ~~library viewers (`LibraryViewer*`)~~ and ~~the web file browser (`AccountSections.web.tsx`, `DestinationPicker*`, `LibraryDocument*`)~~ done; still `AppFileContainer*`, `SecureFolderDialog.web.tsx`, `MediaPlayer*`, `MediaEditor*`, `SharingEditor*` and `ListPages*`.
3. Mail (`MailPage.web.tsx`, `MailboxList.web.tsx`, `IncomingEmail*`).
4. ~~Native sections (`NativeSections.tsx`)~~ done in the fifth batch.
5. Administration and developer documentation: ~~developer portals, developer documentation and web account administration~~ done in the sixth batch; still `SdkReference.web.tsx`, `EncryptionDocumentation.web.tsx`, `NativeAdminUsers.tsx` and the admin storage and search screens.

Server error messages shown verbatim by the dashboard are a separate localization task.
