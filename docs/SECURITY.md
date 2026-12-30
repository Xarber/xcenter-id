# Security findings and storage design

[Required server-managed encryption](operations/ENCRYPTED_STORAGE.md) covers persistent database pages, indexes and new backups in the current source, independently of optional client protection. Historical plaintext findings below remain relevant to old copies and to what a running server can see. Check the [release record](ACTIVE_TASKS.md) for deployment evidence.


The static review covered the legacy file save, upload, move, remove, list and download handlers, shared permissions, session lookup and encryption helpers. Historical keys and account records were left in place. No legacy endpoint was exercised.

| Finding | Evidence and impact | Current protection |
| --- | --- | --- |
| Unreliable path confinement | The legacy handlers concatenate request-derived values into filesystem destinations after selective string removal. Move also builds a second destination and upload uses an original name. The code lacks a uniform containment check anchored at the authorized directory. The impact is potential access outside the selected app or account namespace. | The legacy listener was retired. The current service never interprets app-provided record identifiers as filesystem paths. |
| Mixed trust and permissions | Legacy linking accepts app claims from caller inputs and permissions are checked independently inside handlers. Session metadata can be updated before the app credential is checked. | The replacement verifies issuer, token audience and registered client, then scopes prepared statements to the authenticated account and app. |
| Legacy storage may contain plaintext | The legacy helper compresses content when encryption is omitted. Other branches use unauthenticated CBC with externally managed IVs and fallback behavior. The password verifier decodes stored passwords. | The replacement stores only new synthetic or authorized data. It never loads the legacy password or key data. |
| Request-driven key mutation | Legacy handlers write a caller-provided custom key to a live key file and restore it later. Parallel requests or interruption can leave confusing state. | The replacement loads one managed key at startup, outside request control. Each record uses a fresh nonce and authenticated context. |

## Encryption boundaries

Standard hosted record payloads and file contents use authenticated AES-256-GCM encryption managed by the server. The authenticated context binds each payload to its permitted account or app namespace and record or file context. Quota information, identifiers, access indexes and routing metadata may remain visible to the service. Restrict deployment key material, database access and backup access independently.

Advanced Data Protection is an opt-in design with a separately gated pilot. Production accounts use standard encryption. Current developer and recovery status is documented in [Encryption and ADP](https://id.xcenter.it/docs/encryption) and the [pilot design](ADVANCED_DATA_PROTECTION.md).

The legacy code and pages are retained in Git history. Treat private historical backups as restricted material. Before a live migration, determine whether any historical key, session, account record or archive remains sensitive or in use. The account artifact provenance and exploitability of the original handlers were not established by this review.

## Native and app-link trust boundaries

### Device approval for the first-party mobile dashboard

The mobile app can show a QR code without opening a browser. The app creates a fresh 32-byte verifier in memory and sends its SHA-256 challenge to `POST /account/native/qr`. The start response contains a three-minute approval image, six-digit lookup code and private request handle. The image contains only the provider approval URL. Never log the body or persist a verifier, handle, image, code or poll response. The relative device review URL is resolved inside the issuer.

An authenticated second device must explicitly approve the request. Scanning the image, entering the code or viewing the review has no sign-in effect. A poll needs both the request handle and the verifier. On completion the server removes the pending request, checks the approving account and session again, then issues an independent session for the initiating app. Device approval alone does not count as a recent passkey for sensitive operations. The older browser handoff follows the same rule.

The endpoint rejects requests with browser cookies, an Origin or a bearer token. A native header alone conveys no authority. The requester still needs proof of initiation and a separate account decision. Rate and size limits apply. Leaving the screen cancels a pending request when possible. A server restart, timed-out challenge or broken connection during redemption requires starting again. Reviewers should decline codes they did not request. QR sharing does not prevent deliberate social engineering, and storage of a session after approval still depends on the device's protected storage.

This account sign-in is separate from delegated app authorization. Third-party apps must use the registered client flows. Interactive passkey sign-in and enrollment continue through the system authentication session and the issuer's WebAuthn origin.

### Credential handling

React may include sibling keys in developer diagnostics. An isolated iOS 18.6 development run showed a synthetic credential in a duplicate-key warning after sign-in. The native app now gives sharing and tab trees distinct names with an in-memory counter. It advances on credential changes, including logout, so repeated account refreshes preserve navigation while switches discard the old tree. Nested views inherit this boundary. Never derive UI keys from credentials. Treat any collected affected development logs as sensitive and revoke a session if its key was exposed. No production log exposure was established.

Browser account cookies and device bearer sessions use separate credential handling. The app receives a browser handoff only after approval on X-Center ID. An intercepted handoff code cannot be exchanged without the app verifier, and the exchange requires the same state. The code expires after one minute. Native sessions retain the original browser session expiration and can be revoked in Devices. The app stores its session in device-only SecureStore. Email codes are generated with system randomness, stored as keyed digests, rate-limited, expire after five minutes and can only be used once in the originating channel. Temporary account sign-in code and native handoff requests never grant a third-party app account-management privileges. Username lookup intentionally reports whether the requested identifier exists.

External samples use distinct OAuth clients and origins. The identity provider permits consent form redirects only to the exact registered app origin. Disconnecting an app revokes its mapped provider grants and denies previously issued grants at account and data access boundaries. Staged checks covered verifier mismatch, replay, owner-scoped file storage, app unlink, relink and isolated sample sharing. Physical device and mail transport verification remain separate.

## Dashboard dependencies

The dashboard uses a scoped npm override to update the Expo fingerprint tooling's `minimatch` dependency to 11.0.1. The 17 November dependency audit identified a moderate denial-of-service advisory in the dependency tree. After updating, a clean install, dashboard audit, typecheck, unit tests, Expo compatibility check and local fingerprint generation passed. The API audit also reported zero known vulnerabilities. Keep the override until the upstream fingerprint package adopts a patched version. [GitHub Security Advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249)

## 18 November trust-boundary changes

Administrator read and write routes require a confirmed administrator session. WebAuthn confirmation is scoped to the current session and enrolled account credentials. Native confirmation uses a short-lived, single-use, session-bound request and rejects a different browser account. Locked users receive support-only sessions, with separate authorization for requests and their own support history. App restrictions are checked by the registry, issuer and resource routes. Browser QA exercised wrong-client code exchange, replay and registration restriction.

Inbound address verification requires raw-message DKIM and DMARC checks and the pending code, with atomic final assignment. See the mail runbook for provider assumptions and conservative compatibility limits. Raw Authentication-Results headers are untrusted input. Mailauth is pinned to 8.1.0. The API dependency audit passed after installation.


### 18 November dependency audit limitation

The dashboard npm audit reports high-severity picomatch ReDoS, GHSA-fc5q-39xc-vjpf / CVE-2026-112366 (upstream advisory updated 17 November). Its affected range includes the newest published 4.0.7; no patched release was available at inspection. Expo/Metro and their build-time glob callers propagate the finding. No forced React Native downgrade or audit bypass was applied. The production API dependency audit is clean. This is an unresolved stable-release quality gate, not evidence that arbitrary production requests can execute glob patterns. Recheck upstream remediation before stable publication.


## Hosted data and privilege expansion (18 November)

The new hosted-document interface is restricted to active verified registrations. User access uses provider-validated opaque OAuth tokens with app_data; service keys are separately hashed, app-specific and never become account-manager sessions. SQL statements are parameterized, identifiers are bounded, payloads/ACLs/quotas are enforced, and a low-disk guard protects the host. AES-GCM binds the app, owner, collection, record ID, revision, publication flag and reader ACL. Shared/public IDs use app-bound HMAC identifiers rather than exposing the stable account ID.

Recipient sharing permits reads only. Cross-app access additionally needs publisher collection opt-in and an exact user grant; it excludes another user's records and incoming private messages. Unlink and publisher withdrawal revoke applicable grants. Account/app restriction checks are evaluated server-side, independently of navigation visibility. The threat model includes forged client IDs, stolen user tokens, backend-key leakage, row/ACL tampering, cross-user enumeration, stale writes, malicious JSON and quota exhaustion. Native callback ownership and physical key verification remain separate required evidence.

Public profiles default to private and publish only chosen name/photo fields. Verified email and exact birthday remain excluded. Dynamic administrator delegation requires recent authentication, origin validation, protected-root checks and audit records. A hidden Developer Options gesture is not used as a security boundary.

Mailbox and relay changes made before the explicit email pause are preserved in source, but relay activation and remaining email-specific verification are paused. Sender badges are based on server provenance or independently validated aligned DKIM/DMARC, never From text or supplied Authentication-Results. The receiver update is not considered deployed merely because its source exists.

## Delegated files and read-only app folders

The account file resource accepts only bearer tokens issued for active registered clients. File access intersects the token scope with the current account grant. Dashboard cookies, app storage credentials and linked app badges do not grant file API access. A write grant allows permanent removal of owned files. It cannot update a friend's files or confer file-sharing access. Incoming share reads require both the independent shared scope and a still-active share and friendship. Existing opaque file IDs remain owner-scoped. Uploads still use authenticated storage envelopes, quota checks and bounded parsing. The Files browser's read-only app folders require a first-party account session, publisher ownership for the visibility setting, active verification, and the viewer's own app link. The viewer can export only their own app records. Cross-app data access verifies the publisher link both when saving consent and when serving data.

A visible app container only reveals its name, icon and space charged to the signed-in account. The record route independently checks the developer's identity, ownership of the registration, opt-in, active verification, and the signed-in account's own app link. Admin access to another account's usage does not grant access to its records. Dashboard edits require account mutation intent and an exact revision. New records are private. Existing public and recipient settings are preserved when editing content.

## Transfer and account lifecycle boundaries

Upload reservations and published metadata use the same SQLite database. Chunk authentication binds each encrypted segment to the immutable owner, file identifier, size and offset. Commit verifies the owner, folder and quota again. The API limits each request body to one segment and checks physical disk headroom. Legacy encrypted envelopes remain readable. Account moves change scoped metadata and preserve record access and share identifiers.

The browser account switcher resolves only opaque, current sessions in its Secure, HttpOnly, SameSite cookies. Selection requires the first-party origin and intent header. Native saved sessions are protected by device-only credential storage, and switching unmounts the prior account’s screen state. Deletion requires freshly confirmed identity and the active username. A committed tombstone prevents authentication and public record visibility before retriable cleanup. Protected backups retain their scheduled retention policy. Reserved usernames and mailbox addresses stay reserved to prevent impersonation. The service records already shared with another recipient, such as a delivered email, follow the recipient’s retention policy.

Hosted account selection is scoped to an active issuer interaction and first-party POST. Consent submitted for the previously displayed account is rejected after a switch. The native admin confirmation URL carries a short-lived, single-use request for the app session. Browser cookies do not select which passkey can verify it. A successful WebAuthn assertion must belong to the requesting native account and elevates only that app session.

Manual callback approval requires a recently confirmed administrator and an exact callback list. The administrator verifies ownership out of band. The service does not fetch the supplied URLs. Activation rechecks the current list and approval after provisioning, discards the new client on conflict, and exposes credentials only to the confirmed registration owner. Browser CORS for public resources and delegated file APIs permits cross-origin reads or bearer-token requests as appropriate, with dashboard cookie routes outside that policy.

### Administrative App Permissions

The app trust flag is set by a recently authenticated operator, and requires an active, verified registration with a trusted callback. It makes that app eligible to request optional `account_overview` and `account_manage` grants. Authorization code and device flows reject privileged scope requests from ineligible registrations. The active signed-in account can grant or decline each permission in its own section. Newly enabling account management or file write access requires explicit confirmation, including when re-enabling it in the account dashboard. The issuer uses a nonce-bound script for the confirmation dialog, with an explicit checkbox fallback.

Protected data includes storage totals, public-profile visibility settings, and linked-app permission decisions. Direct requests check the app’s current trust, the account status, issued token scope, and active user grant. The endpoints act on the token’s account. Account management can disable optional grants and replace public visibility settings. Credentials, operator actions, mailbox access, and account deletion use their own existing security boundaries. A stolen token can exercise its scope while valid, so use protected session storage and promptly revoke access on a compromised device. Verify trust denial, refusal without confirmation, grant revocation, and no cross-account access before release.

Peer signaling limits registrations to 2,048 total, 256 per app and eight per account per app. An active peer allows up to 35 operations per ten-second window. The queue holds 24 messages per recipient, with a 16 KiB request limit per signal and a 90-second idle lease. Signaling state is held in memory, so reconnect after an issuer restart. Test any required TURN relay separately under the app's networking configuration.

See [app container file boundaries](APP_CONTAINER_FILES.md#security-and-storage) for scoped binary uploads, dashboard visibility, quota and unlink behavior.

The shared peer service derives its namespace from the authenticated registration for discovery, offers, answers, ICE candidates and hang-ups. The signaling body does not choose a namespace. Each request checks the live app policy and peer ownership. The browser adapter accepts incoming media only after the host app agrees to the invitation. Keep microphone, camera, display and file permissions tied to explicit user actions. Set receiver-side file limits and treat remote metadata and bytes as untrusted.

The PeerJS gateway validates new leases against signed-in app credentials and current app policy. It uses a random lookup key and a separate WebSocket proof. The lookup key and proof are hashed at rest in process memory. Raw access tokens remain in process memory for live authorization and never enter PeerJS URLs. Registration IDs are chosen from the validated token. The relay replaces the sender ID server-side and looks up the destination only in the sender’s registration. TLS, suppressed access logging on signaling URLs, origin binding for browser leases, session deadlines, and bounded payloads, queues and request rates protect the credential and service boundaries.

App file mutations through a dashboard session require authenticated account consent headers, a live app link, and both Browseable and Editable in the authenticated file metadata. Replacements are staged under that same owner and app, bound to the version that was authorized at start, and made visible atomically.


### Optional email sign-in policy

The provider requires opt-in and an exact verified address, five-minute challenges, cryptographically secure random proof generation, constant-time OTP comparison with keyed digests, single-use channel-bound redemption, and persistent per-owner limits. Incoming proof and polling ticket are separate. The SMTP path recomputes DKIM/DMARC from the message and connection, and verifies the exact selected sender after authentication and before approval. Exact-domain full-body DKIM is mandatory even when DMARC has no published policy. Published-policy failures remain rejected. Local submission checks the authenticated sender's mailbox ownership directly. Changing verified ownership or security settings invalidates the prior request. A recent passkey is required to change the policy or perform privileged actions; a freshly created email session alone is insufficient.

Email remains susceptible to mailbox compromise and phishing. It is an opt-in fallback to passkeys and does not meet NIST SP 800-63B-4's out-of-band authenticator requirements ([NIST](https://pages.nist.gov/800-63-4/sp800-63b.html)). The requested five-failure account-wide restriction deliberately carries a denial-of-service risk from repeated wrong guesses by someone who knows an enrolled username. Passkey recovery and the support channel mitigate that risk. The daily three-request budget is shared by both methods to prevent bypass. The email lock and administrator lock are distinguished, and only the former can be cleared with a passkey.

### Account metadata upgrade

A database or backup reader could previously recover the user-entered names of Internet Accounts and the stored names of linked apps. New labels use authenticated encryption bound to the label class, owner and row ID. A client ID alone cannot identify an owner's row. The mail and DAV authentication connections only need hashes and credential IDs. Profile and label writes require the configured server key. A bad configuration now stops the account service instead of enabling a plaintext mode.

The server still needs owner and client identifiers for authorization. Legacy readers might display a sealed label literally, so upgrade dashboard and API together. Preserve a matching reader and recovery copy. The [offline rehearsal](ADVANCED_DATA_PROTECTION.md#rehearsing-a-server-metadata-migration) leaves the source alone. Tests cover two accounts using the same client, cross-row substitution, an invalid key, corruption, repeat migration and unchanged source rows. This addresses database disclosure. A compromised running server or extraction of its configuration remains a separate threat.

## Serving concurrent reads

Treat cache state as derived data. A stale access decision, moved file, manipulated cache entry or retained mail preview could disclose information. [Internet Account checks](MAIL.md#internet-account-client-bursts) revalidate live database state, bound native work and never cache a denial. [Mailbox paging](MAIL.md#mailbox-storage-and-paging) authenticates message content on a cold read. A short-lived encrypted batch can be reused only for the same owner, ordered IDs and database content revision. Delivery, replacement and deletion change that revision transactionally. Each page rechecks the session and excludes sender trust, folders and flags from cached data. [Server file listings](API.md#encrypted-server-side-file-listings) bind each projected entry to its account and membership. SQLite triggers invalidate changes atomically. No offline or application grants are extended. Replayed ciphertext from a fully compromised database and compromise of a running process remain outside the protection of a server-managed key. Recovery from database rollback requires the operations backup policy.

The dashboard looks up sessions, addresses and passkey labels through owner indexes. It uses one set of verified addresses to build a single profile response. Sign-in, switching, account administration and address changes check current database rows again. A locked session can access the restricted flow, while a deleted account cannot appear in the switcher. `admin-accounts.test.mjs` changes these conditions between requests and checks the SQLite query plans, including expiry cleanup and its cascading device and confirmation lookups.

The shared `sealed-batches.mjs` reader gives Files and Mail independent budgets and random process keys. It binds each encrypted group to its scope, owner and input digest. A failed authentication is a cache miss. The source index remains independently authenticated. Cached file groups exclude secure trees, favorite state and request-specific privileges.

Run `sealed-batches.test.mjs`, `internet-credential-work.test.mjs`, `mail-inventory.test.mjs`, `mail-preview-batches.test.mjs`, `user-file-index.test.mjs` and `file-digests.test.mjs` in the API suite. They include concurrent revocation, overload, projection substitution, item removal and protected-folder move scenarios. They exercise synthetic accounts only.

### Expiry and reclamation

Session and issuer handlers enforce expiry during lookup and authorization-code consumption. Physical deletion is independent. A login removes up to 128 of the oldest expired dashboard sessions with their dependent metadata. Issuer writes check once per hour when caught up and continue removing groups of 128 on subsequent writes when a backlog is present. Inactive installations can retain expired rows until the next write. Expiry indexes cover pending uploads, share-extension grants, vault requests and rotation stages. The upload index excludes committed data. These are additive SQLite indexes and do not rewrite content. Plan for index creation disk space on the first run.

### Sign-in request budgets

The sign-in service limits each observed source to 120 challenge-related requests and 1,800 inbound sign-in polls per minute. Independent process ceilings are 7,200 and 54,000 respectively with no more than 4,096 sources per window. Up to 8,192 passkey challenges live for two minutes each. Device lookups retain their own 16-attempt budgets for the source on the device page and account on the signed-in route. The account-level code attempt, daily delivery and lockout limits remain independent, including the shared provider delivery guard. This follows the distinction between resource limits and [account lockout](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#account-lockout).

By default only the network peer determines the source. Validate the [exact proxy configuration](operations/XCENTER_ID_PRODUCTION.md#account-request-sources) before sharing capacity across clients behind a proxy. Shared networks can still contend for a single bucket. Maps are process-local and hold addresses only for counting. There is no persistent source log. Multiple workers would need coordinated limits and shared or routed challenge state before enabling parallel issuers.

### Authorization lookup protection

Opaque credentials must remain confidential in storage, including their lookup keys ([RFC 6749 §§10.3–10.4](https://www.rfc-editor.org/rfc/rfc6749#section-10.3)). The issuer's opaque format uses the token identifier as the external token. The original encrypted payload alone did not cover its database key. A database-only disclosure could expose still-valid credentials from that format. There is no evidence here of such a disclosure.

Fresh databases and [staged replacements](ADVANCED_DATA_PROTECTION.md#authorization-database-rollout) index protocol secrets using a distinct HKDF-derived HMAC key. Each lookup binds the model, field and exact value. The adapter chooses one format at open, checks a version and key marker for protected stores and never retries a protected lookup as a raw token. The authenticated envelope binds its model and stored key. Readback checks secondary indexes against the enclosed values. Client and grant relationships and lifecycle timestamps remain available for administration, expiry and revocation. This does not protect against a compromised issuer, theft of the corresponding keys or replay of an old database. Protect all copies, keep the keys separate, and never enable request or protocol debug logs on production.

### Media processing

Account and app-container media requests share a bounded process-local [render queue](reports/capacity-2026-12-26.md#gallery-bursts-and-fair-scheduling). Data stays scoped to the requesting account. The server checks authorization and source state after waiting and before returning a result. Render capacity is independent of upload quota. The queue retains no decrypted preview after a request completes. Temporary decoder work directories still need isolated storage at deployment.

Ordinary dashboard grid thumbnails can share one decode per account, file, encrypted revision, parent and renderer. The server rechecks the dashboard session, source bytes, folder membership, library kind and folder protection before responding, even after a cache hit. Neither the digest nor joining a render grants access. Removing an account cancels its pending work and evicts its results. Concurrent readers have count and retained-input limits in addition to the render queue. If the last viewer leaves, queued work is withdrawn and in-progress results are discarded.

Only small renditions enter an encrypted process-local window with a random ephemeral key, up to 30 seconds, 512 entries or 8 MiB of sealed values. Responses retain `Cache-Control: no-store`. Full previews and protected folders always use independent renders. The window does not protect against a compromised running process. This optimization does not apply to delegated apps, Finder or shared links.

### Queued personal record writes

A permission change between request parsing and commit must not let an old app token authorize a new write. Only private values up to 16 KiB with no current or previous recipient or public flag qualify for grouping. For each request, capture SQLite local changes and external data version before the second provider lookup. Check both again within the same clock second, together with current registration, app access, account access, the exact linked grant and the absence of an address requirement. A change discards the decision and forces a new provider lookup outside the transaction before an individual write. No bearer value or grant decision is cached across requests. Keep the provider store on the same connection for the lifetime of the check. Adding an authorization source requires checking it at commit or excluding those grants from grouping.

Each job checks disk, revision and current total usage, including prior changes in the group. A failed commit rejects the whole group. Individual failures roll back to their own savepoint. Tests cover token expiry boundaries, both database connections, revocation after admission, mixed owners, conflicts and failures. The per-request checks assume one active API writer across the account and grant stores as in the deployment procedure. They do not provide distributed transactions across independent databases.

### Returning to a linked app

See [Account Overview trust boundaries](SIGN_IN_GROUPS.md#issuer-protocol-for-account-overview). Keep the device reference distinct from the private installation proof, and restrict framing to the checked parent of the suggestion page. Both routes are rate limited and uncached. Only the issuer frame uses a browser cookie for discovery. The apply route requires an independent tap receipt. The ordinary authorization and sign-in pages remain unframeable. A product can resume only a current client-specific grant. Never send a new permission, inactive account or stale tap through that fast path.


### Untrusted email content

The X-Center notification card uses local styling. A copied heading, brand or footer cannot grant a sender a badge or select the template. The reader also checks for a trusted service sender and the expected non-linked labels. Inside the card, actions still pass the ordinary link checks, including visible off-site destinations. Showing a notification never opens a link.

A message body and every display name are sender input. A user opening mail should neither authorize an action nor reveal activity to a tracking server. After MIME parsing, the inbox route checks that the account is still current and that the message still exists before sending headers, content, attachment details or attachment bytes. Older listing requests drop messages removed during preview generation. Only delivery-time trust metadata can set a badge. A service portrait additionally requires the corresponding address. A personal picture lookup is limited to a trusted primary address and an explicitly public profile photo. Alias owners are never resolved for the reader.

The [reader](MAIL.md#reading-a-message) emits a constrained text document with no sender-defined elements or event handlers. Both renderers use ordinary text nodes and check links before opening them. External destinations have a visible host. Browser links open without a referrer or access to the original page. Bare labels and external link destinations may still be misleading. A sender badge does not attest to a linked site. No image, font or tracking request is made on behalf of a message.

A formatted part is limited to 384 Ki characters, 48 nested elements, 9,000 tags, 450 blocks, 1,600 runs, 150,000 text characters and 240 KiB serialized. Each link has a 2,048-character limit and rejects credentials, control characters, backslashes and non-HTTPS schemes. The legacy text path and separately authorized downloads remain available. No raw HTML is placed in a browser DOM or native web view. The encrypted offline store retains the same bounded presentation under the account’s existing lease. Cached badges reflect receipt-time evidence.
