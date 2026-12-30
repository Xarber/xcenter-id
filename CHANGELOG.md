# X-Center ID changelog

This archive covers the original service and the X-Center ID rewrite. Earlier entries reconstruct source milestones. Development entries identify unreleased work. There are no published GitHub releases in this history.
Deployment and native build evidence are recorded in [release documentation](docs/RELEASES.md).

## 1.20.0 · 2026-12-30

Development

### A clearer inbox

- **More room for mail**. Search, filter or compose from a compact toolbar on your phone.
- **Recognize the sender**. See the sender’s name, address and verified badge together when you open a message.
- **Formatted messages**. Read headings, lists and links without loading remote images, or switch to plain text.

### Fixes & Improvements

- X-Center ID notices keep their original card layout without a stray zero.
- Opening unread mail now saves the message for offline reading.
- Saved drafts stay out of unread counts. Editing a draft offline shows one copy, even before it syncs.
- On Android, the last message action stays above the tab bar.
- Opening your profile on mobile no longer triggers a text display warning.

## 1.19.0 · 2026-12-30

Development

### Updates, privacy and offline reading

- **Check for updates**. See what changed and choose when to restart for a compatible update.
- **Encrypted service downloads**. App owners need a separate recovery key to read records and files downloaded from service storage.
- **Keep reading offline**. Stay in a downloaded file when the connection drops or comes back.
- **Sign in on mobile**. Open a QR code in the app and approve it on a device where you’re already signed in.

### Fixes & Improvements

- Android opens saved files more reliably. Edits to downloaded notes sync after an interrupted save. X-Center ID now encrypts database indexes and server backups alongside your data.

## 1.18.0 · 2026-12-29

Development

### Accounts and files on the go

- **Switch accounts offline**. Open a saved account while its session is valid, even without a connection.
- **Find a friend’s contact**. Search your whole X-Center address book when linking a friend to a contact.
- **Browse large albums**. Photos load faster as you scroll and stay in place when you rotate your phone.

### Fixes & Improvements

- Settings are easier to navigate. Calendar notes stay visible above the keyboard. Shared items open faster, and on-device summaries give more space to details from skipped updates.

## 1.17.0 · 2026-12-28

Development

### Shared sign-in

- **Use a familiar account**. Choose an account you’ve used in a related app. You still approve each app separately.
- **See who’s in the group**. Check the other apps’ icons before linking. Tap an icon to see its name.
- **You’re in control**. Turn shared sign-in off for any group in Settings without unlinking your apps.

### Fixes & Improvements

- Developers can organize their own apps into separate groups. Sign-in fits better above the iPhone keyboard, photo libraries keep their grid in place, and new mobile downloads use the xcenter-id name.

## 1.16.0 · 2026-12-28

Development

### Catch up on updates

- **Summaries on your device**. On supported devices, local AI reads the full notes for every update you missed.
- **More room for mail**. See more of each subject and mark or move several messages together.
- **Faster access to files and items**. Large folders and tracked items with long histories open faster.

### Fixes & Improvements

- Finder can finish writing file details after several uploads. Apps can save private records faster during busy periods.

## 1.15.2 · 2026-12-27

Development

### Faster browsing

- **Find a contact**. Search your whole address book and page through the results.
- **See your day**. Move between months and spot reminders above the day’s events.
- **Browse large albums**. Photos near the screen load first, even when you jump to the end.

### Fixes & Improvements

- Offline saves are more reliable when several pages load together.

## 1.15.1 · 2026-12-27

Development

### Faster Files and Mail

- **Browse large folders**. Open busy folders and albums with less waiting.
- **Find mail faster**. Search and sort large inboxes more quickly.
- **Connect an app**. See the authorization screen while it loads and return to the app when you cancel.

### Fixes & Improvements

- Update checks handle more devices starting together.

## 1.15.0 · 2026-12-26

Stable

### Reminders in Calendar and more ways to work offline

- **Check off reminders**. See reminders above each day’s events and sync them with your CalDAV apps.
- **Edit plans offline**. Change contacts, events and reminders without a connection, then sync when you’re back online.
- **Save mail drafts offline**. Save a message or reply on this device and sync it to Drafts without sending it.

### Fixes & Improvements

- Keep larger files downloaded and reuse verified copies when you sign back in to the same account.
- The desktop app can reopen a previously verified dashboard when the server is unreachable.
- Finder keeps parallel uploads together in a new library and shows a distinct icon for each library type.
- Search saved messages in custom mail folders and reopen saved support conversations offline.

## 1.14.0 · 2026-12-26

Stable

### Faster Files and better calendar sync

- **Connect Calendar and Contacts**. Compatible clients can discover empty collections and save names and colors.
- **Open Files faster**. Browse app folders and seek through large videos with less waiting.
- **Find every linked app**. Review data sharing even when an app falls outside the public directory’s first page.

### Fixes & Improvements

- Backups and common error messages now use your chosen language.
- Previews respond faster, and older PowerPoint files can show speaker notes again.
- Unlocking secure folders with a PIN no longer makes other accounts wait in line.

## 1.13.0 · 2026-12-23

Release candidate

### Connected permissions and richer contact cards

- **Control tracked item sharing**. Manage access to items from other apps in Permissions, with separate controls for reading and updating.
- **Get a clearer view of contacts**. Scan a compact list, open one contact for all details, then choose Edit to make changes.
- **Keep more event details**. See and edit additional calendar attributes, reminders and custom fields.

### Fixes & Improvements

- Keep the current page open while the web app refreshes, including when another tab still has unsaved work.
- Show contact photos and labelled details consistently in the contact card and editor.

## 1.12.0 · 2026-12-23

Development

### Items, Calendar and Contacts

- **All your items on one map**. Select a pin or an item to see its latest reading, manage sharing and choose when to get alerts.
- **Plan your calendar**. Browse your agenda and schedule all-day or repeating events.
- **Keep contacts together**. Find and edit contacts, add notes and link people to your X-Center friends.

### Fixes & Improvements

- Add photos to your item pins and remove an item you own after confirming.
- Keep the latest changes when two people edit the same calendar event or contact, with a choice to reload instead of overwriting.
- Sync calendar and contact changes incrementally with compatible clients.
- Rotate models, zoom vector images and browse slides with a slide picker. View app details and identify libraries by their icons.
- Read more Office documents and save edited spreadsheets and presentations as separate OpenDocument copies.
- Play saved music with artwork and lyrics offline and keep pending edits when renewing your sign-in.
- Improve translations in file menus, the photo viewer, developer pages and administration.
- Protect account details and service labels at rest and check recovery before advancing protected storage transfers.

## 1.11.0 · 2026-12-12

Development

### Internet Accounts and offline dashboard

- **Internet Accounts**. Set up mail, calendars and contacts using one revocable app password.
- **Open your dashboard offline**. Browse saved account sections and see which files are available on this device.
- **Read a summary of your updates**. See what changed across skipped releases, directly in What’s New.

### Fixes & Improvements

- Improve iOS sharing for batches of photos, mixed files and app packages.
- Prepare square first-frame artwork for videos in iOS media controls.

## 1.10.2 · 2026-12-12

Development

### Progressive video playback


### Fixes & Improvements

- Show a buffering indicator after pressing Play and start as soon as the video has enough data. Pause also cancels playback while it buffers.

## 1.10.1 · 2026-12-12

Development

### Offline Files and multi-file sharing

- **Files offline**. See cached folder listings and keep or remove a local copy from each file’s menu.
- **Share several files from iOS**. Choose a single destination for photos, videos or documents and see distinct icons for library types.
- **Summaries across updates**. See what changed on mobile, desktop and web, including releases you skipped.

### Fixes & Improvements

- Restore the action menu on native library rows.
- Honor Play while a video prepares and restart completed clips.
- Keep music controls at the bottom with Shuffle on the left and Repeat on the right.
- Give app and Applications labels more room in the macOS installer.

## 1.10.0 · 2026-12-12

Development

### More library previews and update diagnostics

- **Animated model previews**. Play bounded GLB node animation and see material colors on supported models.
- **Spreadsheet and presentation tools**. Edit CSV and TSV cells, preview SpreadsheetML workbooks, and edit text slide decks.
- **Update diagnostics**. Open mobile and desktop update diagnostics directly from Settings and check the web build revision.

### Fixes & Improvements

- Add an optional on-device changelog summary on supported browsers.
- Show a drag guide with white icon tiles in the macOS installer.
- Separate the OpenSSL fixture tools from the production runtime image.

## 1.9.15 · 2026-12-12

Development

### Library archives, expanded previews and offline reopening

- **Library archives**. Export an ordinary library and import it through Files with original items and favorites intact.
- **Expanded document tools**. Preview embedded GLB models and OpenDocument files, browse slide thumbnails, and edit SVG, CSV and TSV source.
- **Offline reopening**. Set a passphrase in Settings to reopen downloaded files and Music after closing the browser.

### Fixes & Improvements

- Restore unsaved ordinary-file drafts after checking their current contents and reject stale edits.
- Allow consent-based lyric lookup when a licensed catalog is configured.
- Add an approved cutover command that verifies the staged release and automatically restores prior routing on failure.

## 1.9.14 · 2026-12-12

Development

### Offline Music, new library previews and calendar and contact access

- **Offline Music and synchronized lyrics**. Keep ordinary account files and Music available offline. Follow imported or embedded lyrics during playback.
- **Five new library kinds**. Preview supported apps, 3D models, vector images, spreadsheets and presentations while keeping the original files available.
- **Calendar and contact connections**. Connect CalDAV and CardDAV accounts, select which collections an app can use and privately link a friend to a contact you choose.

### Fixes & Improvements

- Extend app-granted file creation and moves to destinations with explicit Writable permissions.
- Carry shuffle and repeat settings into protected and app-managed Music previews.
- Add a layered iOS home screen icon and prepare verified installer release candidates.

## 1.9.13 · 2026-12-10

Development

### Desktop dashboard updates and persistent media

- **Signed desktop dashboard updates**. Introduce verified packaged and downloadable dashboard bundles, persistent update storage and automatic rollback. Production activation remains subject to deployment acceptance.
- **Persistent media and library navigation**. Refine persistent audio and recording playback, favorites-based playback queues, system media controls and independent library navigation.
- **Improved Finder and iOS file handling**. Improve concurrent Finder transfers and audio file handling, and expand iOS share-extension file representation support.

### Fixes & Improvements

- Preserve playback state and authorized file routes across navigation.
- Improve web video integration with supported system media controls.
- Reduce unnecessary serialization of unrelated Finder transfers.
- Improve handling of MP3 files without optional ID3 metadata.
- Strengthen iOS shared-container signing diagnostics.
- Preserve app-container upload and overwrite restrictions.
- Add verified automated desktop build signing infrastructure.
- Restore automatic production SQLite backups.

## 1.9.12 · 2026-12-09

Development

### Individual library favorites and persistent recording playback

- **Favorites in every library**. Keep independent favorite lists in Photos, Music, Recordings, Notes, PDF, Code and ZIP libraries, preserving existing photo and music favorites.
- **Persistent voice recording playback**. Continue listening to recordings after leaving their preview, with system media controls and an active playback indicator.
- **Finder initiation diagnostics**. Measure request arrival, mutation queue waits, directory lookup and upload timing using bounded anonymous diagnostic logs.

### Fixes & Improvements

- Position the native audio favorite button opposite the volume controls.
- Hide the audio indicator while playback is paused and restore it when playback resumes.
- Clear inactive system media controls after five minutes while retaining playback position.
- Improve repeated note and code editing sessions and separate completed saves from file-list refreshes.
- Keep favorite metadata scoped to the individual library membership.

## 1.9.11 · 2026-12-09

Development

### Persistent music playback, favorites and fullscreen refinements

- **Persistent native music player**. Keep music playing while browsing the app or using supported background media controls. Return to the active song from the animated header indicator.
- **Music favorites**. Mark songs as favorites and filter personal Music libraries across native, web and desktop using synchronized account metadata.
- **System music controls**. Publish track metadata and embedded artwork to supported system players, with library-specific transport and favorite feedback integrations.
- **Faster Finder upload protocol**. Submit up to four existing encrypted storage chunks in a single request while preserving validation and compatibility with older servers.

### Fixes & Improvements

- Use a bounded, shared fullscreen viewport for native library previews.
- Hide the native tab bar while specialized fullscreen previews are open.
- Expand the native ZIP entry table to the available viewport.
- Keep note and code editors internally scrolling, remove redundant bottom actions and improve save feedback.
- Replace the iOS share composer with automatic file preparation and explicit shared-storage error reporting.
- Validate incompatible Finder library content earlier and retain atomic upload rollback.
- Add anonymous Finder transfer timing diagnostics.
- Preserve the existing photo carousel, destination browser and app-container restrictions.

## 1.9.10 · 2026-12-09

Development

### Native media previews and Finder write compatibility

- **Native audio player**. Centered album artwork, track metadata, timeline and compact playback controls.
- **Fullscreen text editing**. A bounded, internally scrolling text editor that adapts to the available keyboard-safe viewport.
- **Improved Finder uploads**. Support preliminary lock sequences and chunked uploads while retaining server-side validation.

### Fixes & Improvements

- Position the PDF external-opening action above the document viewport.
- Increase the rounded glassy macOS menu bar icon size.
- Improve iOS sharing file-representation handling and distinguish shared-storage failures.
- Correct Finder Content-Length validation.
- Preserve provisional resources across WebDAV lock release and reacquisition.
- Remove rejected provisional upload resources.
- Preserve synthetic Finder icon read-only behavior.
- Add regression coverage for Finder upload and duplication transactions.
- Preserve the working native photo viewer and hierarchical destination browser.

## 1.9.9 · 2026-12-09

Development

### Refined library previews and destination browsing

- **Hierarchical destination browser**. Navigate nested folders with breadcrumbs, library icons, compatible destinations and a Move here action.
- **Redesigned audio player**. Centered artwork, embedded track metadata, improved playback controls and compact volume adjustment.
- **Improved photo previews**. Preload neighboring web photo previews and render higher-resolution first frames for videos.
- **Native fullscreen editing**. More viewing space, compact keyboard dismissal and text actions at both ends of editable content.
- **Photos sharing improvements**. Prefer original media file representations in the iOS share extension while preserving the existing file-sharing fallback.

### Fixes & Improvements

- Restore the original Move, Share, Download and Delete selection actions.
- Truncate long filenames correctly in selected library file-list rows.
- Correct ZIP fullscreen table alignment and spacing.
- Restore provisional Finder upload compatibility and add file duplication support.
- Keep new Finder AppleDouble metadata out of account file storage.
- Use the rounded glassy Finder volume icon in the macOS menu bar.
- Add searchable friend selection to web file-sharing dialogs.
- Distinguish Ogg Opus recordings from Ogg music for incoming destination selection.
- Improve native PDF viewport sizing and preview safe-area handling.
- Hide redundant application headers during specialized native fullscreen previews.
- Preserve the existing native photo carousel geometry and offset calculations.

## 1.9.8 · 2026-12-09

Development

### Native document gestures, library fixes and universal app protocol

- **Native PDF interaction**. Read PDFs with continuous page scrolling, pinch zoom and panning on iOS and Android.
- **Cross-platform X-Center ID links**. Open supported account pages and authorization requests using the xcenter-id URL protocol on desktop and mobile.
- **Desktop authorization notifications**. Receive local sign-in request notifications and open the corresponding authorization review.
- **Compatible authentication callbacks**. Support the new xcenter-id authentication callbacks alongside the earlier callbacks.
- **Incoming document reception**. Support an additional iOS document-opening mechanism alongside system share extension delivery.

### Fixes & Improvements

- Keep bulk library actions inside an overflow menu instead of overflowing the available toolbar width.
- Present native Share and Move dialogs from the active file preview.
- Add searchable friend selection to native file preview sharing.
- Make editor Save and Cancel controls easier to access while the keyboard is open.
- Provide an explicit native keyboard dismissal action.
- Cache high-quality photo renditions and recalculate vertical carousel alignment.
- Require successful server upload receipts before acknowledging committed Finder files.
- Reject unfinished upload probes and prevent them from appearing as committed library files.
- Preserve browser-based authentication initiated by the desktop and mobile applications.
- Correct video poster positioning for the installed React Native version.

## 1.9.7 · 2026-12-09

Development

### Fullscreen libraries, PDF reading and native sharing

- **Fullscreen library workspaces**. Open library files in dedicated preview screens, edit notes and code, and view syntax-colored source code.
- **Native PDF reader**. Navigate PDF pages inside the mobile app with zoom controls and an external download fallback.
- **Save shared files**. Receive individual files from supported system share sheets and choose an eligible account-files destination.

### Fixes & Improvements

- Edit library file names directly in the preview toolbar.
- Display profile photos in library friend selection.
- Request the first video frame while playback remains paused.
- Use measured viewport widths for landscape photo paging.
- Restrict app-container file mutations to permitted existing-file rename and deletion operations.
- Handle transient Finder metadata operations separately from stored library contents.

## 1.9.6 · 2026-12-08

Development

### Library multi-select, expandable ZIP trees and code preview polish

- **Multi-select and expandable ZIP folder trees**. Select, move, share, download and delete multiple items inside music, recordings, notes, PDFs, code and ZIP libraries, and browse ZIP archives as an expandable nested folder tree.

### Fixes & Improvements

- Fix the rename action in music, recordings, notes, code and ZIP libraries so clicking the pencil opens the inline file rename editor.
- Keep unwrapped code previews and textareas scrolling horizontally inside the stage instead of widening the container, separate the line-number column with border and bottom padding, and show a checkmark for two seconds when copying code.

## 1.9.5 · 2026-12-08

Development

### ZIP libraries, Finder library icons, .library/.folder suffixes and viewer polish

- **ZIP libraries without extraction**. Store ZIP archives in libraries and browse entry names, sizes, compression methods and timestamps from a strictly bounded central-directory preview — archives are never expanded on the server.
- **Finder library icons and .library / .folder conversions**. Library folders display distinct per-kind icons in Finder; creating or renaming with .library or .folder converts between regular folders and libraries while removing the suffix cleanly once Finder completes the operation.

### Fixes & Improvements

- Replace ordinary file lists with the library viewer across web, desktop and native while keeping uploads, rename, share, move, delete and photo container views intact.
- Hide New note and Record audio controls inside empty generic libraries until content sets the library kind.
- Add a wrap/horizontal-scroll toggle for code library previews, consistent mobile file-browser control spacing, post-rotation photo carousel realignment, Finder uploads into libraries, and Browseable flag support on app-container folders.

## 1.9.4 · 2026-12-08

Development

### Unified libraries, container folders, landscape viewer and longer native sessions

- **Unified auto-detected libraries**. Toggle Library on any new or converted folder to support photos, music, recordings, notes, PDFs and code with dedicated built-in viewers, automatic detection from file contents, reset on empty, and mixed-type warnings.
- **Folders and libraries in app containers**. Organize files inside app data containers with folders and libraries, and grant apps separate Manage photo libraries and per-kind library permissions.
- **Rounded volume and DMG icon**. Use the rounded glass Electron bundle icon for mounted macOS WebDAV volumes and the macOS DMG installer.

### Fixes & Improvements

- Keep native X-Center ID sessions signed in with an independent 30-day rolling lifetime instead of expiring with the browser sign-in session.
- Add landscape orientation support to media previews and fix mobile MediaEditor safe areas, freeform handle resizing, and touch text-selection callouts.

## 1.9.3 · 2026-12-08

Development

### Gesture media editor and volume icons

- **Gesture crop and trim editor**. Crop photos and videos directly with corner and edge handles, aspect ratio presets, and a filmstrip trim timeline.
- **Custom macOS volume icon**. Display the X-Center ID icon directly on mounted macOS account volumes and simplify volume names to the account username.

### Fixes & Improvements

- Align the video seek timeline thumb with the filled track across Safari and Chromium.

## 1.9.2 · 2026-12-07

Development

### Immersive media preview

- **Immersive playback**. Tap a full-screen photo or video to hide controls and expand the preview.

### Fixes & Improvements

- Keep gallery selection checkboxes above loaded thumbnails.

## 1.9.1 · 2026-12-07

Development

### Media library playback


### Fixes & Improvements

- Temporarily hide crop and trim while the gesture-based editor is prepared. Video playback and frame export remain available.

## 1.9.0 · 2026-12-07

Development

### Photo and video library editing

- **GIFs and videos**. Play supported videos and animated GIFs in the photo library.
- **Edit media**. Crop pictures or videos, trim video duration, and save a video frame as a picture.
- **Improved selection**. Select All switches to Deselect All, with filled square checkboxes.

### Fixes & Improvements

- Added a small bottom inset to the sidebar account row.

## 1.8.0 · 2026-12-07

Development

### Multi-item file selection

- **Select multiple files**. Select, Select All, move, share, download or delete selected items.

### Fixes & Improvements

- Pinned account footer to the sidebar bottom.
- Restored thumbnail context menus with a Select shortcut.

## 1.7.1 · 2026-12-07

Development

### Photo favorites, file visibility and sign-in polish

- **Favorites filter**. Identify favorite photos in the gallery and filter to favorites.

### Fixes & Improvements

- Hide empty app containers and disable opening opaque containers.
- Match the desktop browser approval account card and primary navigation across platforms.
- Expand the native file drop target and improve the container settings layout.

## 1.7.0 · 2026-12-07

Development

### Photo controls and account-wide storage preferences

- **Photo favorites and details**. Favorite photos and view original capture time and coordinates when available.
- **Photo actions stay in the viewer**. Share, rename, move and delete without an expanded gallery row.
- **Account-wide app folder preferences**. See all linked app containers by default; developers can browse their own records when enabled.

### Fixes & Improvements

- Desktop account passkey enrollment opens the system browser.
- Improved account chooser, native drop feedback and storage row alignment.

## 1.6.0 · 2026-12-07

Development

### Photo browsing and secure desktop improvements

- **Photo libraries and folder conversion**. Swipe through photos, use keyboard arrows on desktop, and convert compatible folders without changing their contents.
- **Safer desktop folder and account confirmation**. Confirm passkeys in your system browser and authorize Finder folder deletion.
- **More consistent file actions**. Use compact contextual menus and drag-and-drop uploads on supported devices.

### Fixes & Improvements

- Added HEIC preview decoding.
- Improved compact account switching, Finder folder glyphs, and native file row and action alignment.
- The macOS installer uses the sign-in night sky artwork.

## 1.5.1 · 2026-12-06

Development

### Photo-first gallery and preview

- **Photo-first library**. Browse a compact grid and open protected photo previews without downloading the original.

## 1.5.0 · 2026-12-06

Development

### Photo libraries and improved account access

- **Photo library folders**. Import multiple photos and keep the original bytes, with optional PIN or passkey protection.
- **More reliable protected folders**. Secure folders stay visible in Finder and hide their contents until authorized.
- **Easier account switching**. Cancel adding an account or choose another saved account in browser sign-in.

### Fixes & Improvements

- Mobile Files now resets secure-folder access correctly.
- Secondary native Home and Apps screens have a Back button.
- Finder volumes have a branded account name and clearer protected-folder icons.
- Hidden folder reveal acknowledges the Finder operation without creating a duplicate.
- The macOS installer has branded artwork.

## 1.4.0 · 2026-12-06

Development

### Native navigation, secure folders and Finder

- **Native Back across account screens**. Developer and admin pages, messages, profile settings, and device sign-in review now open on the native navigation stack.
- **Secure folders on mobile**. Create or unlock folders with a PIN. Passkey approval uses the trusted browser and returns you to the folder.
- **Folder icons in Finder**. Mounted app folders use their app icon. Secure and revealed hidden folders have distinct icons.

### Fixes & Improvements

- Use Desktop Settings to pause Finder integration and eject account volumes.
- Long-press a file on a narrow mobile screen to open its actions.
- X-Center ID signals compatible password managers to remove revoked sign-in and folder passkeys.

## 1.3.0 · 2026-12-06

Development

### Native detail screens and secure folders

- **Native Back across account screens**. Developer and admin pages, messages, profile settings, and device sign-in review now open on the native navigation stack.
- **Secure folders in the native app**. Create or unlock folders with a PIN. Passkey approval uses the trusted browser and returns you to the folder.
- **Compact file actions**. Long-press a file on a narrow screen to open its actions.

### Fixes & Improvements

- Revoked passkeys are sent to compatible password managers for cleanup.

## 1.2.1 · 2026-12-06

Development

### Native folder navigation

- **Swipe back from folders**. Personal folders, app folders and collections open on a native navigation stack.

### Fixes & Improvements

- Returning to a parent preserves its browsing context.

## 1.3.5 · 2026-12-06

Development

### Sidebar and desktop navigation

- **Account always visible**. The sidebar keeps your account and sign-out controls at the bottom while the navigation links scroll.

### Fixes & Improvements

- The Mac app supports Command–W, history shortcuts, supported trackpad swipes, and pinch to zoom.
- Web and desktop use the same release version.

## 1.2.0 · 2026-12-06

Development

### Account volumes and smoother navigation

- **Multiple Finder accounts**. Every saved desktop account mounts automatically, with a branded Finder shortcuts location and optional background and startup settings.
- **App records in Finder**. Authorized developers can work with their own app collections and JSON records directly in Finder.
- **Faster account navigation**. Web and desktop keep the account shell visible with content skeletons while pages load.

### Fixes & Improvements

- The native sidebar highlights Home for secondary sections and Apps for permissions.
- Manage permissions opens the selected linked app directly.
- Folder approval identifies the account that owns the selected desktop volume.
- Finder shortcuts use app icons and account profile pictures or a default person icon.

## 1.1.0 · 2026-12-06

Development

### Finder and navigation

- **Read and write in Finder**. Mount account files on macOS and create, replace, rename or delete them.
- **Protected folders in Finder**. Reveal hidden folders and confirm secure folder access with a PIN or passkey.
- **Slide-out mobile sidebar**. Open the full-height sidebar from any tab, with swipe and outside-tap dismissal.

### Fixes & Improvements

- Desktop passkey sign-in uses the system browser, and the macOS mount uses the native NetFS interface.

## 1.0.0 · 2026-12-06

Development

### X-Center ID 1.0

- **X-Center ID for desktop**. Use your account in the macOS, Windows, or Linux desktop app.
- **Open account files in Finder**. Mount your regular account files and folders as a read-only volume on macOS.
- **Native mobile tabs**. Open Home, Devices, Apps, Files, or Mail from the system tab bar.

### Fixes & Improvements

- The original X-Center website moved to legacy.xcenter.it. The domain homepage now opens X-Center ID.

## 0.26.0 · 2026-12-05

Development

### Change folder protection

- **Change a folder lock**. Switch an unlocked secure folder between a PIN and a dedicated passkey.
- **Make a folder secure or regular**. Keep files in place while adding or removing protection from a personal folder.

### Fixes & Improvements

- Folder settings use a list menu. Secure subfolders keep their own locks when a parent becomes regular.

## 0.25.1 · 2026-12-05

Development

### Secure folder settings


### Fixes & Improvements

- Secure folders relock when leaving their folder tree, and hidden folders disappear again.
- Secure folder settings open beside Upload and provide controls to hide, unhide, change the passphrase or PIN, rename and delete.
- Folder PINs accept 4–12 digits. Rename and Delete require a folder unlock.

## 0.25.0 · 2026-12-05

Development

### Secure folders

- **Protect a folder**. Unlock a secure folder with its own PIN or passkey and browse its subfolders without another prompt.
- **Hide a secure folder**. Find it again by entering its passphrase in the New folder name field.

### Fixes & Improvements

- Connected apps can’t access secure files, and moving a file into a protected folder revokes its existing shares.
- The native dashboard opens secure folders on the website after explaining the handoff.

## 0.24.2 · 2026-12-05

Development

### Email verification and app recovery


### Fixes & Improvements

- Connected apps can recover access when the same email is verified again or the app relaxes its eligibility rules.
- Email verification links confirm automatically after sign-in. Complete email sign-in codes submit automatically.
- Added spacing below the sign-in methods.

## 0.24.1 · 2026-12-05

Development

### Clearer email consent


### Fixes & Improvements

- Choose a required email before approving app access. Hide My Email always requires an explicit selection.
- See email eligibility in a compact notice and open your profile directly if no address qualifies.
- Developer Apps clarifies when sharing an email is mandatory.

## 0.24.0 · 2026-12-05

Development

### Verified app email requirements

- **Choose which email addresses an app accepts**. Verified apps can require an active verified address and exclude X-Center ID mailboxes or Hide My Email in Developer Apps.
- **Replace a shared email while keeping app access**. If an address stops qualifying, authorize again with a verified replacement. The app keeps the same account identifier and stored data.

## 0.23.1 · 2026-12-05

Development

### Email sign-in improvements

- **Choose email sign-in methods separately**. Receiving codes and sending sign-in emails have independent opt-in settings and share the selected verified address.
- **Continue sign-in automatically**. The only available method starts automatically. Multiple methods have their own selection screen, and incoming requests complete after email approval.

### Fixes & Improvements

- Accept strongly authenticated DKIM mail from domains without a published DMARC policy.

## 0.23.0 · 2026-12-05

Development

### Safer email sign-in

- **Choose your sign-in email**. Email sign-in is off by default. Select one verified email in Sign-in & security after confirming your identity.
- **Send an email to sign in**. Open a prepared message from the selected verified address and check sign-in on your original device.
- **Recover from incorrect sign-in attempts**. Codes expire after five minutes or three incorrect attempts. Three requests per day and five cumulative incorrect attempts protect the account; unlock with a passkey or contact support.

### Fixes & Improvements

- Email-authenticated sessions require a passkey before privileged account operations.
- The native mailbox preview includes the integrated mail workspace.

## 0.22.0 · 2026-12-04

Web rollout

### Mail, rebuilt

- **A complete mailbox inside the dashboard**. Open Inbox, Sent, Drafts, Archive, Junk, Trash or All mail. Create and rename custom folders or delete empty ones. The web folder bar scrolls horizontally on phones and the native preview includes a folder picker.
- **Find and organize messages faster**. Search by sender, recipient, subject or message text. Filter unread, read, flagged or attachment mail, sort by date, subject, sender or size, and page through the results.
- **Keep folders and flags in sync with mail clients**. Dashboard changes use the same folders and read and flagged states as connected IMAP clients.
- **Manage messages from the list or reader**. Flag a message, mark it read or unread, archive it or move it to a folder. Select multiple messages to apply an action together.
- **Review, restore or delete mail**. Preview the sender, subject and message in the list. Opening an email marks it read. In the reader, see verified and administrator sender badges, download attachments or save the original email. Move mail to Trash, restore it, or confirm permanent deletion.
- **Write, reply and forward**. Use the in-dashboard composer with quoted replies, forwarding, bold and italic formatting, and one attachment up to 256 KB. Save a draft and finish it later. Messages sent from the dashboard appear in Sent.
- **Manage private addresses and connect mail apps**. Create a Hide My Email address or open connection settings from Mail. IMAP clients can discover standard folders, synchronize flags and use search, sorting, move and copy.
- **Choose how you sign in**. Choose a passkey or an email code after entering your username. Supported browsers can offer passkeys in the username field. You can turn email sign-in codes off in Sign-in & Security.
- **Approve sign-in from another device**. Request a QR code from sign-in or app authorization, then approve it on a signed-in device. The native app can review the request in Devices.
- **Review account activity and end app sessions**. See account activity and permission history. End connected app sessions centrally without asking each app to add its own sign-out integration.
- **Create incremental app backups**. Snapshot selected collections or files from apps that opt in. Unchanged data can be shared across snapshots, and every backup has a stable ID and a fingerprint.
- **Identify matching records and manage storage defaults**. File and record metadata includes a SHA-256 hash. Administrators can set default account and app-service storage while preserving manually assigned limits.

### Fixes & Improvements

- Aligned the Replace action with Rename and Delete in app storage.
- Added spacing between Email sign-in codes and its explanation.
- Documented hosted encryption and the inactive Advanced Data Protection pilot, and removed the app-specific Saved Places examples from the public SDK guide.

## 0.21.0 · 2026-11-26

Development

### File details and editable app files

- **Recognize files by their contents**. Apps can read the SHA-256 hash in file lists and details to recognize files after a rename.
- **Edit files an app has made editable**. When an app allows it, rename, replace, or delete files inside its folder.

## 0.20.0 · 2026-11-26

Development

### App folders and peer connections

- **Records appear above files**. Browse record collections first in account and service app storage.
- **Connect with peers in the same app**. Verified apps can use the browser SDK for calls, screen streams and files, with an optional app-only directory.

### Fixes & Improvements

- Peer connections settings close when you return to the registered app list.

## 0.19.0 · 2026-11-26

Development

### Backups in app folders

- **Open backups from an app’s folder**. Apps can save files in their own branded account container and mark individual files as Browseable.
- **See what folders contain by size**. Files shows the total bytes of nested files for each folder.
- **Browse private service files**. Developers of verified apps can browse service files alongside their record collections.

## 0.18.0 · 2026-11-26

Development

### Trusted apps and Administration search

- **Choose what trusted apps can manage**. Grant overview or account settings access separately, with confirmation for sensitive permissions.
- **Resume larger uploads from apps**. Supported integrations can resume a transfer up to the remaining storage on your account.
- **Find records across Administration**. Search users, registrations, developers, support requests, username requests and storage.
- **Connect app users over WebRTC**. Verified apps can enable signaling and optionally make peers discoverable.
- **Approve device sign-in from the app**. Zoom the QR scanner and approve with the account already selected in the native app.
- **Browse long lists by page**. Choose 10, 25, 50 or 100 rows per page, or enter a page number.

### Fixes & Improvements

- Email removal now opens identity confirmation when needed.

## 0.17.0 · 2026-11-25

Development

### Administrator callback approval

- **Get sign-in credentials after callback approval**. An administrator can approve your exact HTTPS callback URLs. Confirm your identity in Developer Apps to activate the registration and claim its credentials.
- **Access files from browser integrations**. Registered apps can make authorized file requests from the browser. Public profiles and icons can be read without signing in.

## 0.16.0 · 2026-11-24

Development

### Profiles and app configuration

- **More flexible usernames**. Use dots, underscores, and dashes in your X-Center ID username.
- **More ways to add a photo**. Choose a photo from the library, take one with your camera, or open an image file. Saved photos count toward your storage.
- **Edit app permissions visually**. Select an app and collection, write a consent title, or update the full registration from a single configuration document.

### Fixes & Improvements

- Dashboard confirmations use in-app dialogs across web and mobile.

## 0.15.2 · 2026-11-24

Development

### App authorization and account switching


### Fixes & Improvements

- App authorization uses the signed-in account and lets you choose a different one from consent or a private app’s access screen.
- Native admin confirmation uses the passkey for the account signed into the app.
- Grouped permission switches are visible, permission arrows align right, and all sign-in tiles line up on the orbit.

## 0.15.1 · 2026-11-24

Development

### Sign-in and dashboard fixes


### Fixes & Improvements

- The desktop constellation is back, with gently moving stars on the fixed web backdrop.
- Add another account now preserves your sign-ins, and the switcher fits inside the sidebar.
- Files can remove a folder and its contents after confirmation.
- The version triple-tap reveals Developer Mode, and Developer Options opens separately.
- Device-code fields accept letters and digits.
- Connected apps align left, permissions group by app, and the changelog Back button has its own row.

## 0.15.0 · 2026-11-24

Development

### File transfers and account switching

- **Files upload in parallel**. Upload as much as your account can hold. Track and cancel individual transfers, or move existing files between folders.
- **Switch between accounts**. Keep up to three signed-in accounts in the website or app. Delete your own account from Settings.
- **See requested app access**. Review cross-app requests with the app name and icon. The Permissions directory lists your linked apps.
- **Start with sign-in**. The night background now appears on the main website. Native sign-in uses a continuous sky with subtle motion.
- **Browse full version notes**. Use Back from changelog pages and turn on Developer Mode to read commit notes inside a version.

### Fixes & Improvements

- Device sign-in uses six separate code inputs. Administration shows current app artwork. The first tour follows sign-in.

## 0.14.0 · 2026-11-23

Development

### Device sign-in, Files and release history

- **Sign in on another device**. Scan a device QR code or enter its six-character code, then review the sign-in before approving.
- **A better Files browser**. Upload several files at once, rename files and folders, and see the storage used by app containers.
- **Onboarding and release history**. Take a tour without an account and open full notes for individual versions.
- **Clearer app permissions**. Review permissions by linked source app. Apps can request access to owned files or read shared files.

### Fixes & Improvements

- The native sign-in screen includes a subtle night backdrop that respects Reduce Motion.
- Registered apps can store private user records without verification. Dedicated service storage remains available to verified apps.

## 0.13.0 · 2026-11-20

Reconstructed source history

### Native dashboard and administration

- **Account administration**. Review accounts, developers and registered apps in separate Administration cards.
- **Storage controls**. Check server storage and open verified-app storage from the native app.

### Fixes & Improvements

- The account overview brings back the colored profile card, shortcut tiles and section dividers from the mobile website.

## 0.12.0 · 2026-11-19

Reconstructed source history

### Mail setup and app approvals

- **Mail client setup**. Copy generated mail passwords and find mail-client setup in the inbox.
- **Private app access**. Manage private-app access from a searchable list. Administrators can verify developers directly.
- **Version history**. Browse version history from Settings.

### Fixes & Improvements

- Sign-in separates the developer from the account you’re using, suggests email code AutoFill where supported, and shows progress on the action you started.
- Mail clients gain additional reconnect authentication support.

## 0.11.0 · 2026-11-19

Reconstructed source history

### Private and self-hosted apps

- **Private apps and trust**. Private apps support approved users and access requests. Local apps can register without DNS, with reader trust controls for shared data.
- **Client secret rotation**. Rotate or revoke client secrets.
- **Account overview**. Use the Expo account overview for sign-in, profile, sync settings, and account management.

### Fixes & Improvements

- Fixed browser consent and stacked sidebar navigation, made linked emails read-only, and removed user-owned data on unlink.
- Improved mail connection setup and reconnect limits.

## 0.10.0 · 2026-11-19

Reconstructed source history

### Device sign-in and linked permissions

- **Device sign-in**. Sign in on another device with a QR code or short code.
- **Linked permissions**. Review and adjust app sign-in grants and confirm returning sign-ins.
- **Storage ownership**. User-owned records count toward account storage. Service databases have independent quotas.
- **Account emails and GitHub**. Account activity emails use an HTML template. Developer profiles can link to GitHub.

### Fixes & Improvements

- Storage navigation returns to the appropriate developer or administrator page.

## 0.9.0 · 2026-11-19

Reconstructed source history

### App trust and longer sign-ins

- **Trust badges**. See verified and administrator badges across account and app views.
- **Friend import and required claims**. Apps can import accepted friends with app-specific identifiers and require optional claims during setup.
- **Renewable app sessions**. App sessions can renew for another 14 days during use.

### Fixes & Improvements

- App branding refreshes on the permissions page, verification actions appear only as needed, and offline dashboard navigation works.

## 0.8.0 · 2026-11-18

Reconstructed source history

### App management and dashboard polish

- **Storage and app management**. Administrators can inspect volume health and app quotas. App owners and administrators can delete registrations.
- **Profile and integration**. Linked apps can retrieve the authorized profile and photo. The integration skill explains public, private, shared, and unsigned-client integration.

### Fixes & Improvements

- Improved small-screen layout, mail composer motion, controls, app links, and verification delivery.

## 0.7.0 · 2026-11-18

Reconstructed source history

### Mail clients and private addresses

- **Mail clients and private addresses**. Connect mail apps over authenticated IMAP and SMTP. Create premium mailbox aliases and check the state of private addresses.

### Fixes & Improvements

- Validated the production email relay and improved address state feedback.

## 0.6.0 · 2026-11-18

Reconstructed source history

### Hosted data and client integrations

- **Hosted app data**. Verified apps can manage encrypted hosted data, published data and user-approved cross-app sharing.
- **Integrations and email verification**. Published X-Center ID integration skill guidance and added authenticated inbound email verification.
- **Administrator workspace**. Reorganized account management with an administrator workspace.

### Fixes & Improvements

- Improved admin access renewal, mail receiver error reporting and native build validation.

## 0.5.0 · 2026-11-17

Reconstructed source history

### Account moderation and support

- **Account moderation**. Administrators can lock accounts separately from signing out devices and approve username changes.
- **Support and mailbox cleanup**. Send support requests and replies through the mailbox or delete selected messages together.

### Fixes & Improvements

- Updated native signing and verification workflow checks.

## 0.4.0 · 2026-11-17

Reconstructed source history

### Friends and mail sharing

- **Friend sharing**. Share selected files and publisher-approved saved places with friends.
- **Mailbox and languages**. Manage private addresses, browse older messages, and read or compose mail on dedicated screens. Core mailbox actions support multiple languages.

### Fixes & Improvements

- Removed unlinked apps from the permission directory and improved Android package verification.

## 0.3.0 · 2026-11-17

Reconstructed source history

### Native account management

- **Native account management**. Manage accounts in Expo and use a reusable registered sign-in entry.
- **App linking**. Manage app linking and consent in the dashboard.
- **Mailbox cleanup**. Read and clean up private mailbox messages.

### Fixes & Improvements

- Revoked unlinked grants, supported encrypted account renames, and improved signup, developer profiles and navigation.

## 0.2.0 · 2026-11-16

Reconstructed source history

### X-Center ID sign-in and mail

- **Registered app sign-in**. OpenID Connect for registered apps, plus sample integrations.
- **Mail identities**. Reserved mail identities and added authenticated mailbox submission.
- **Responsive dashboard**. Introduced a redesigned responsive account and sign-in experience.

### Fixes & Improvements

- Recorded web deployments and prepared parallel native previews.

## 0.1.0 · 2026-11-16

Reconstructed source history

### Passwordless dashboard foundation

- **Passkey accounts**. Added passkey accounts, registered confidential clients, a developer portal and a reusable native authorization helper.
- **Encrypted storage**. Introduced encrypted account-scoped records and permission grants.
- **Account dashboard**. Built an Expo dashboard, native account tabs and offline web shell.

### Fixes & Improvements

- Disabled the legacy server by default and fixed exported font delivery.

## Legacy 1.0.0 · 2025-04-19

Reconstructed source history

### Original service

- **Authentication and app management**. Original Node.js authentication API, account and app management, and administrative and developer pages.
