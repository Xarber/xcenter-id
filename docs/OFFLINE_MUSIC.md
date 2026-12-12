# Offline files, Music and synchronized lyrics

Use **Keep downloaded** in a file’s action menu. It becomes **Remove local download** after the transfer. Removing it leaves the cloud file in place. Files saves the listing for each ordinary folder opened online even if none of its contents are downloaded. The offline Files view shows cached folders and labels the files that still need a connection. A folder that has never been opened on this device can have an entry without a cached listing.

Downloads are capped at 128 files, 32 MB per file and 256 MB of original bytes for each account. The issuer binds each copy to the account, folder, digest and authorizing session’s expiry. Reconnecting lets the dashboard compare file contents with the saved digest. Protected or hidden folders and their contents, incoming shares and app-managed libraries are ineligible.

iOS and Android use app-private storage excluded from backups. Web and Electron encrypt listings and downloads in browser storage with a key scoped to the current account. A signed-in session enables offline access without a new passphrase. Accounts that previously set an offline passphrase can enter it once in Settings while connected to migrate the existing key. This preserves the data encrypted with that key. Browser storage quotas and eviction depend on the browser. Account changes prevent the active view from using another account’s cache. Sign-out clears its local copies. Revocation learned from the issuer takes effect on reconnection. While disconnected, the last confirmed expiry governs access.

A regular account Music track can display embedded lyrics or an imported TTML, LRC or plain-text file. TTML and enhanced LRC can include timed words. TTML spans can also carry separate translations, romanization and timed backing vocals. The player highlights the current lyrics, follows playback and lets the listener seek from a timed line or adjust the track's timing offset. Import and removal affect the lyrics attached to the track. The original audio stays intact. The native download can retain its current lyrics, artwork and tags for offline playback. A server with an approved catalog can offer **Search lyrics catalog**. Each search asks before sending the track title and artist. Catalog results stay in the open player and are never saved for offline playback.

Installed acceptance covers download and cancellation, offline cold start, playback and lease expiry, account switch, sign-out cleanup and protected folder exclusion. Test lyrics with plain text, timed lines and timed words, including seek, timing offset and refresh after replacing the audio. The current file-menu and cold-start design still needs browser and installed native acceptance. A licensed catalog connection remains pending.

## Third-party lyrics review

AMLL's React renderer is a candidate for web and Electron under its AGPL-3.0 license. Its DOM bindings leave native clients using the shared timing model with a native view. The AMLL TTML database grants CC0 to contributor-authored material and follows each original provider's terms for external material. LRCLIB documents its lookup API. The optional adapter requires documented display rights and explicit per-search consent. [AMLL renderer](https://github.com/amll-dev/applemusic-like-lyrics) · [AMLL TTML database terms](https://github.com/amll-dev/amll-ttml-db#%E8%AE%B8%E5%8F%AF%E5%8D%8F%E8%AE%AE) · [LRCLIB API](https://lrclib.net/docs)

Chroma's current licensing is restrictive. The exact archived GPL code would require a separate compatibility review before reuse. This implementation uses the repository's own renderers. [Chroma repository](https://github.com/skopevoj/spoti.pw)


## Configure a licensed catalog

Set `XID_LYRICS_CATALOG_DISPLAY_APPROVED=1` after confirming the display rights. Configure `XID_LYRICS_CATALOG_NAME` and a trusted HTTPS `XID_LYRICS_CATALOG_URL`. Keep any `XID_LYRICS_CATALOG_TOKEN` in the operator's secret store. The endpoint accepts a JSON POST with `title` and `artist`, and returns them alongside `format` and `content`, or returns HTTP 404. Supported formats are `lrc`, `ttml`, and `text`. Replies must match the requested track tags. The service limits request time and response size.

With a valid saved session, native, web and Electron reopen the regular dashboard. Previously loaded profile, devices, apps, grants, friends, standard mailbox lists and file directories can display their saved data. Uncached data and actions that require the server show an offline message. File rows dim files without a local copy and show a download icon for files that are kept on this device. The browser service worker caches the application shell and static assets. Account data is stored separately in the account-scoped offline vault.

When Electron starts while the system is offline, it verifies the packaged dashboard signature and serves the usual dashboard routes in the existing account partition. The offline window serves signed local resources and blocks API requests. After reconnecting, **Reconnect** restarts the normal desktop dashboard verification.
