# Offline files, Music and synchronized lyrics

Use **Keep downloaded** in a file’s action menu. It becomes **Remove local download** after the transfer. Removing it leaves the cloud file in place. Files saves the listing for each ordinary folder opened online even if none of its contents are downloaded. The offline Files view shows cached folders and labels the files that still need a connection. A folder that has never been opened on this device can have an entry without a cached listing.

Downloaded photos and videos open in the dashboard carousel. While offline, paging skips items without a usable local copy. A standalone photo opens by itself. Library filters still apply. The viewer keeps changes to cloud files disabled offline.

A download uses available device storage. There is no fixed 32 MiB file limit, file count cap or per-account original-byte cap on supported clients. The client reserves 16 MiB of headroom where a space estimate is available. Actual quota, browser eviction and device limitations still apply. The issuer binds each copy to the account, folder, digest and authorizing session’s expiry. Reconnecting lets the dashboard compare file contents with the saved digest. Protected or hidden folders and their contents, incoming shares and app-managed libraries are ineligible.

iOS and Android use app-private storage excluded from backups. Web and Electron encrypt listings and downloads in browser storage with a key scoped to the current account. A signed-in session enables offline access without a new passphrase. Accounts that previously set an offline passphrase can enter it once in Settings while connected to migrate the existing key. This preserves the data encrypted with that key. Browser storage quotas and eviction depend on the browser. Account changes prevent the active view from using another account’s cache. Sign-out clears its local copies. Revocation learned from the issuer takes effect on reconnection. While disconnected, the last confirmed expiry governs access.

A regular account Music track can display embedded lyrics or an imported TTML, LRC or plain-text file. TTML and enhanced LRC can include timed words. TTML spans can also carry separate translations, romanization and timed backing vocals. The player highlights the current lyrics, follows playback and lets the listener seek from a timed line or adjust the track's timing offset. Import and removal affect the lyrics attached to the track. The original audio stays intact. The native download can retain its current lyrics, artwork and tags for offline playback. A server with an approved catalog can offer **Search lyrics catalog**. Each search asks before sending the track title and artist. Catalog results stay in the open player and are never saved for offline playback.

On Android the system can expose the same private directory through an alias. Resolve the system's [no-backup directory](https://developer.android.com/identity/data/autobackup) first. Reject aliases below it, including the account directory. On both mobile platforms create temporary files through the existing [Expo Directory](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/) and publish completed files by rename. A failed transfer must leave the previous copy usable. The Android drop target wraps the file rows in one [non-collapsible native view](https://reactnative.dev/docs/view#collapsable) to preserve their vertical layout.

The [mobile regression procedure](TESTING.md#mobile-offline-files-and-reconnect) covers the directory, account boundaries and offline restart. Installed acceptance still needs download cancellation, playback, sign-out cleanup and expiry on physical devices. Test lyrics with plain text, timed lines and timed words, including seek, timing offset and refresh after replacing the audio. A licensed catalog connection remains pending.

## Third-party lyrics review

AMLL's React renderer is a candidate for web and Electron under its AGPL-3.0 license. Its DOM bindings leave native clients using the shared timing model with a native view. The AMLL TTML database grants CC0 to contributor-authored material and follows each original provider's terms for external material. LRCLIB documents its lookup API. The optional adapter requires documented display rights and explicit per-search consent. [AMLL renderer](https://github.com/amll-dev/applemusic-like-lyrics) · [AMLL TTML database terms](https://github.com/amll-dev/amll-ttml-db#%E8%AE%B8%E5%8F%AF%E5%8D%8F%E8%AE%AE) · [LRCLIB API](https://lrclib.net/docs)

Chroma's current licensing is restrictive. The exact archived GPL code would require a separate compatibility review before reuse. This implementation uses the repository's own renderers. [Chroma repository](https://github.com/skopevoj/spoti.pw)


## Configure a licensed catalog

Set `XID_LYRICS_CATALOG_DISPLAY_APPROVED=1` after confirming the display rights. Configure `XID_LYRICS_CATALOG_NAME` and a trusted HTTPS `XID_LYRICS_CATALOG_URL`. Keep any `XID_LYRICS_CATALOG_TOKEN` in the operator's secret store. The endpoint accepts a JSON POST with `title` and `artist`, and returns them alongside `format` and `content`, or returns HTTP 404. Supported formats are `lrc`, `ttml`, and `text`. Replies must match the requested track tags. The service limits request time and response size.

With a valid saved session, native, web and Electron reopen the regular dashboard. Previously loaded profile, devices, apps, [shared sign-in settings](SIGN_IN_GROUPS.md#offline-settings), grants, friends, mail folders, the account’s Support history and file directories can display their saved data. Uncached data and actions that require the server show an offline message. File rows dim files without a local copy and show a download icon for files that are kept on this device. The browser service worker caches the application shell and static assets. Account data is stored separately in the account-scoped offline vault.

When Electron starts while the system is offline, it verifies the packaged dashboard signature and serves the usual dashboard routes in the existing account partition. The offline window serves signed local resources and blocks API requests. After reconnecting, **Reconnect** restarts the normal desktop dashboard verification.

## Development checkpoint for AUTHN-346

The dashboard can display a saved profile including the compact avatar while it refreshes. Ordinary Files, Devices, connected apps, Friends, Contacts and Calendar can paint saved reads before live results. The web and Electron clients use the browser vault. Native uses session-derived filenames in app-private storage. Offline navigation requires a previously saved account with a valid expiry. A saved file listing alone does not include file contents. Keep downloaded remains separate.

An offline upload to an ordinary saved destination writes 512 KiB chunks and then an account-scoped manifest. The active connected dashboard retries uploads on entry and every minute. It remembers the transfer ID and asks the API for the committed state or next offset. Closing the dashboard pauses retries. Signing out clears local storage including pending uploads. Check pending work before signing out. Expired reservations and failed destinations still need manual recovery UI.

Threats include stale authorization, session switching, accidental local storage of protected data and duplicate retries. The API checks the active owner and rejects queued writes into locked ancestry. The dashboard excludes protected trees from new offline indices and attempts to remove earlier downloads when protection is observed. A disconnected device cannot learn about remote changes until it reconnects. Verify lock transitions, moves, expiry and recovery with installed clients before release. Do not rely on cached data to authorize mutations.

Kept files support local previews for compatible images, audio, video, PDF and up to 1 MiB of plain text or code. Other formats can be exported. Device codecs determine playback. A refreshed listing invalidates stale descendants and removes local copies that disappear from the visible tree. Cached app container summaries confer no access rights.

A missing upload reservation can restart automatically before the first commit attempt. After that point, the queue waits for confirmation to avoid a second copy.

Native Files requires a positive server reset before restoring live folder access. An eight-second timeout or a network failure can switch the dashboard to its offline session with ordinary saved listings only. Authorization errors do not activate that fallback. Permissions, username requests and mail aliases can display saved information while refreshing. Web also attempts to restore eligible mailbox list pages.

## December 18 development

Select ordinary files and choose Keep downloaded to queue a batch. Files are saved sequentially. Current progress appears beside the file and a download mark remains after completion. Photo menus and viewer toolbars expose a local copy action. Folder changes or cancellation can interrupt an active batch. Existing secure and hidden folder exclusions remain in effect.

Offline media uses the dashboard playback controls with a local URI and no receiver grant. Public versioned app icons use browser Cache Storage or the native cache directory. Private previews and file content stay in the existing account cache. The upload outbox validates base64 length and padding when staging and replaying each block. A short source read stops publication. A damaged queued block leaves the item pending.

Native preview controls observe the originating folder's transfer state. Leaving another folder cannot cancel a download. An account, session or folder change detaches that preview action. Profile displays cached email addresses offline without checking delivery. The two app container display preferences can also be read offline. These flags confer no permission to read app records.

### Concurrent offline edits

Web and native viewers check the draft they opened before saving. Browser tabs also compare the stored encrypted revision inside the IndexedDB write transaction. Reopen the file if another window saved first. Replay includes the original account, folder and checksum. A retry of an already applied edit succeeds without rewriting the file. A protected destination or changed account blocks replay and never triggers a fallback copy in the root directory.

### Saved audio in the dashboard

The regular Music and Recordings players use saved audio when offline. An authorized list, a matching folder and file digest, and an unexpired download are required. The player keeps the current filter and order. The media source owns its lifetime and closes on account changes. During a service outage the web player treats saved audio as local even when the browser still reports a network connection. Uploading or changing lyrics requires connectivity.

New web downloads can include bounded music tags, JPEG artwork and lyrics alongside the encrypted bytes. Native Music uses the existing private artwork and lyrics copy. Earlier downloads without this information can be refreshed by removing the local download and saving again. The local copy never includes the external lyrics catalog. A saved recording uses the ordinary Files download instead of the Music storage format. Device codec support still determines playback.

### Saved viewer limits

Keep downloaded requests all supported presentation pages (up to 200 slides) or workbook pages (up to 100 sheets) with the same page index as the live viewer. A changed page count, changed workbook index, missing page, invalid order or digest mismatch prevents a partial copy from appearing as a complete preview. Rendered data has its own budget of 8 MiB per file including wrapper allowance and 128 MiB of payloads per account. Original downloads and list thumbnails have separate budgets. The original can still be saved when its rendering does not fit. Use the existing connected viewer to reopen a file whose rendering could not be saved. Saving it again after freeing space replaces its old rendition.

### Pending changes when a native session expires

A rejected sign-in marks the saved account inactive. Selecting its expired row starts browser sign-in again, even when all three account slots are occupied. After an online identity check returns the same account UUID, the dashboard locks each queue and re-encrypts pending file chunks, text edits, calendar events, contacts and reminder changes with the replacement session. It reads them back before publishing the new session to secure storage. File reservations, uncertain commit flags, original edit checksums and folder IDs survive the transfer. Old browser grants and private screen caches stay outside this handoff. Kept media needs a new session check as described below. Folder permissions are checked again by the service on replay.

An interrupted copy may require enough free space for both sets of pending data. On failure the original queue remains intact. Sign out or account removal still clears local data. The mobile app cannot reconstruct an old queue if an earlier app version discarded its only key. The encrypted edit index on mobile and web accepts up to 8 MiB of serialized drafts, subject to the 2 MiB limit per edit.

### Mail and Support

The normal mailbox searches the encrypted summaries of visited pages while offline, including custom folders. Search matches recipients, senders, subjects and previews locally. Counts in the folder list reflect the last response from the server. Search totals reflect only saved messages. A later online response replaces the preview without resetting pagination from partial data.

A single account-scoped index holds up to 1,000 recent summaries within a 960 KiB budget. Folder names and queries are never keys. The dashboard saves no search responses. Only viewed message details qualify for the separate bounded detail cache. A confirmed change to flags or folders updates the index. Permanent deletion or a missing message removes its summary and saved detail on this device. Other clients' changes arrive on refresh. Web writers check the index version inside one IndexedDB transaction. Native writes share the serialized message queue. Credential expiry and sign-out still control access.

Support reopens up to 30 previously fetched user requests with their subject and reply. The outgoing body, contact information and administrator views are excluded. Mail delivery, changes to messages or identities and new Support requests require a connection.

### Streaming local copies

The app requests a new descriptor immediately before and after a download. It reads up to 1 MiB per application block and uses the incremental SHA-256 implementation from the pinned MIT-licensed `@noble/hashes`. A changed length, unexpected digest, changed account, expiry or canceled transfer cannot replace the last complete copy. During replacement the device needs space for both copies and any viewer data. The separate limits for saved renditions still apply.

Web and desktop use one IndexedDB transaction for the encrypted descriptor and body. Each block has a new AES-GCM IV and authenticates owner, folder, file, digest, size, media type, storage kind and position. Only index identifiers, preview bookkeeping and ciphertext lengths need to be visible. Older single-buffer downloads remain readable. Native writes blocks to an unpublished file and commits its descriptor last. Native media is in the app-private, no-backup directory. These ordinary offline copies are separate from Advanced Data Protection. Neither method grants offline access to secure folders.

### Renewing access to kept downloads

After the dashboard reconnects, it asks the first-party API to recheck saved originals in groups of 64. The server verifies ownership and checks the full folder chain even when a secure folder is unlocked online. Renewal requires a complete response for the active account and matching size, checksum, storage kind and parent. A move, a protected ancestor or revoked ownership removes local access. Changed content enters the existing replacement path. An incomplete reply or missing digest grants no additional time. No client can learn about a remote revocation during a network outage, so access still ends at the earlier of the saved session and the download's deadline.

Web and desktop seal a new descriptor only if its original IndexedDB version and account key still match. Earlier single-buffer downloads retain the original authenticated expiry for decrypting their body. The sealed deadline controls access after renewal. Previews and thumbnails follow the checked original. The same bytes stay on disk.

Native uses an account-specific random key in device-only secure storage for AES-GCM descriptors. Upgrades replace each legacy description atomically and allow restarting an interrupted conversion. Media remains in OS-protected private storage. Replacing a login preserves verified local bytes for the same account UUID, rewraps any retained previews and changes the download session marker. Existing downloads cannot reopen under that session until the server rechecks them. No network request is necessary in the credential handoff itself. A failed publication keeps the previous binding. Concurrent removal and publication use a per-account queue.

The supported case is a normally locked device. A compromised device or malicious code executing in an active session can access ordinary saved files. These controls do not turn saved copies into end-to-end protected vaults.

### Calendar, Contacts and Reminders

With a valid offline session and a saved directory, use the usual forms and Calendar checkboxes. A change stays on this device until the server confirms it. Changing a new contact twice updates the same draft. Removing a new entry before replay cancels creation. Opening that page, reconnecting and returning to the app can start replay. Review a conflicting local copy before discarding it. Connecting to friends, administering the account and granting access still require the server.

`directory-outbox.ts` serializes edits per owner and collection. Unsent edits keep the original tag, field IDs, untouched data and recurrence constraints. An attempted send freezes its UUID and payload. The [server receipt](DAV.md#editing-and-privacy) protects retries after the response is lost. Acknowledgment needs the same owner. Compact responses also need the exact UUID. Until a current projection comes back, the client retains the edits. Retries reuse their original identities. Local storage failure prevents a success message. A successful response for another account cannot clear pending data.

Each encrypted journal allows up to 512 entries within 8 MiB for events and contacts or 1 MiB for reminders. The request size limits are 192 KiB per contact and 48 KiB per event or reminder. An expired session must reconnect to the same account to transfer drafts. Logout clears local data. Other devices only see changes accepted by the server.

The dashboard can save up to 96 MiB of projected entries per directory, separately from media and edits. The larger limit applies only to ordinary Files indexes and the three hosted lists. Web uses authenticated IndexedDB records. Native writes large snapshots as individually sealed pages within one temporary file, with a session and path key and authenticated generation, page position and count. Publication happens only after closing the complete file. An interrupted or damaged read never returns a partial list. Older single-message snapshots stay readable. Physical storage, available memory and browser quotas may impose lower limits.

### Mail drafts

With an active offline session, select **New email**, reply to a saved message or continue a compatible draft that does not need a remote attachment. Use **Save draft**. Mail shows local drafts above the folder list. Reopen or discard unsynced drafts there. When a save is awaiting a server reply, expand its row to read it. If the original was changed, keep the edits as a separate draft. Reconnect and use **Send email** in the regular composer when ready. Nothing in this queue sends a message.

Use the same account-scoped encrypted journal and revision checks as directory changes. There is an 8 MiB limit for all pending drafts together. Each has the ordinary composer limits including one attachment up to 256 KiB. Only an explicit save writes to this queue. Confirmed writes refresh the newest saved Drafts page and matching message details through the regular mailbox reader. Attachments in existing server messages require a connection. After a successful login only the same account can recover pending native drafts. Sign-out clears the local copy. [Server receipts and replay limits](MAIL.md#retrying-a-draft-after-reconnecting).

### Temporary browser storage

Before requesting file bytes the web dashboard tests Blob support once per database connection. The probe is synthetic and disappears within the same transaction. On a browser that rejects Blob storage, **Keep downloaded** can store the same encrypted blocks in an ArrayBuffer for files up to 8 MiB. Larger files need a regular window. This fallback does not change the transfer limit in browsers with Blob support. Closing a private session can erase its temporary storage.

File contents, metadata and rendered previews still require the account key and a valid lease. A local storage timeout or cancellation settles the progress indicator. A failed replacement leaves the old committed copy intact. The app never falls back to an unencrypted file or asks for secure folder contents. The timeout covers storage work separately from the transfer. Browser or OS stalls that suspend JavaScript entirely can also suspend client timers.

### Switching saved accounts without a connection

The mobile sidebar can open another saved profile without contacting the server. The choice needs an unexpired device session and the matching encrypted account snapshot. The shorter lifetime wins, including after closing and reopening the app. A remembered display name alone cannot open a dashboard. A fresh server refusal still takes precedence. Adding another account, refreshing a sign-in or opening a secure folder requires a connection.

Switching changes the active account and resets its navigation. Downloads and pending changes stay with the original owner. The picker can display a small JPEG from an eligible snapshot. Missing or expired pictures use the profile symbol. A failed offline switch keeps the current account open and shows a reconnect hint in the picker.
