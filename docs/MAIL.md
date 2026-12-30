# Mail deployment and address ownership

X-Center ID reserves a lowercase username at signup. Provisioning a usable address is a routing decision, independent of the username reservation. The service protects support, xarber, schoolmanager, customary operations addresses and known project names from registration. The additional reservation list must contain existing mailbox and alias names before root-domain allocation.

## Components

- `smtp-inbound.mjs` is an SMTP receiver with STARTTLS, restricted recipient resolution, size and concurrency controls, and no relay command. It routes registered mailbox names and previously created aliases. `mail-store.mjs` stores encrypted messages and keeps inbox reads scoped to the current account.
- Managed receiving domains are explicitly configured. `mail.xcenter.it` may receive ordinary mail and `hme.xcenter.it` resolves to per-account, per-app random aliases. Aliases deliver to the owning X-Center ID inbox. The app never receives the underlying address. The owner can download messages as email attachments. Internet routing must be verified before enabling these choices on the account origin.
- `email-verification.mjs` delivers one-time ownership links through an authenticated TLS SMTP submission service. An authenticated account must redeem its own unexpired link, and the address is unique. This mechanism verifies an email address and is separate from login. Runtime settings accept an authorized sender at mail.xcenter.it, xcenter.it, or management.xcenter.it. Do not use support@xcenter.it, xarber@xcenter.it or schoolmanager@xcenter.it. Optional mailbox composition uses a separate authenticated SMTP submission configuration and derives the sender from the signed-in user's provisioned mailbox. The appliance does not submit production mail until the provider is configured and verified.
- Store the SMTP certificate and verification transport configuration under the appliance secrets directory with access restricted to the owning service. Do not expose credentials in, or copy existing project secrets into, release artifacts. Restore mail encryption keys along with the account and mailbox databases.

## Mailbox storage and paging

The delivery index starts with the owner, then the received time and message ID in page order. The API checks the requested folder by message ID. A mailbox page reads all folder counts and flags for that owner in one bounded query, including empty custom folders. The existing limit is 1,000 messages or 64 MiB per owner. The first open after upgrading restores missing IMAP UIDs from legacy deliveries once, in a transaction. Reopening retains both UIDVALIDITY and UIDNEXT. The old index can coexist with the new one during rollback. Allow space to create the new index when staging.

Mail list reads use two process-local caches. Each stores only encrypted MIME fields and bounded search text under a fresh random key.

- A message miss reads the owner's current envelope, authenticates it and hashes the plaintext. Parsed fields keyed by owner, ID and content hash expire after two minutes, with a limit of 4,096 entries or 8 MiB.
- Recurrent lists reuse groups of up to 25 summaries for at most 30 seconds, with a separate limit of 512 groups or 8 MiB. The key binds the owner, ordered message IDs and the owner's current content revision. Every insert, change or deletion on `inbox` updates that owner's opaque token in `mail_content_epoch` in the same transaction, including deliveries by other processes. No message backfill is required. An empty mailbox has a distinct revision from a legacy one. Restart the API after restoring a database.

Every page reads live membership, flags and folders. When several dashboard requests arrive in the same event-loop turn, the service can reuse the raw inventory for up to 16 owners. It checks both the connection's change counter and the database version for external writes first. Reads inside a transaction bypass reuse. A change or the end of the turn invalidates the scan. Each caller gets its own flags. Sender badges come from one owner-scoped query for up to 50 final results, separate from the preview cache. Attachments, permissions, search terms and decisions about access are never cached. A change to the owner's message contents during parsing causes one retry. A second change or overload returns HTTP 429 with a two-second retry interval. The endpoint checks the session again before delivery.

A process expands at most 16 mailbox indexes at once. Up to 128 wait, with at most 40 waiting per account. Four parsing slots handle cold groups with up to 64 waiters, at most 12 per account. Concurrent reads of an identical group share work. Both queues expire after five seconds. Searches yield to other requests between groups, and a disconnected page stops requesting further groups.

## Internet Account client bursts

DAV, SMTP and IMAP use asynchronous scrypt verification. Each process runs at most four Internet Account derivations at once, with a queue of up to 128 waiting. Excess work receives a temporary service error. The existing per-peer and per-username failure limits still apply. New credentials require recent authorization again at the time of insertion. A conditional insert enforces the per-account maximum even when several requests finish together.

Identical pending proofs share work. For up to 60 seconds the listener can recognize a previously verified random app password using a verifier-bound HMAC under a random, process-local key. The 2,048-entry limit and fixed deadline bound reuse. This contains no reusable plaintext password or bearer token. A match never grants access by itself. Each attempt rechecks the account, username, restriction, salt, hash and credential ID in the live database, including after asynchronous work. Revocation in a different process takes effect on the next check. Denials are never cached. Last-used timestamps are written at most once per minute in normal use and remain approximate. Restarting discards this optimization. See [Node 24 crypto](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback) and `services/api/internet-credential-work.test.mjs`.

## Observed routing on 16 November 2026

The apex xcenter.it MX records point to iCloud. The mail, hme and management subdomains were CNAMEs to the existing X-Center address and did not publish separate MX records. A public TCP connection to mail.xcenter.it port 25 was refused before deployment. The root MX must keep serving existing mail until the complete recipient inventory and a tested coexistence or migration plan are approved.

For subdomains, reserve suitable DNS-only MX targets, establish TCP 25 reachability from outside the LAN and verify recipient delivery with an external sender. For outbound internet delivery, use a verified SMTP submission service with SPF, DKIM and DMARC for the selected sender. If hosting direct outbound SMTP, confirm ISP permission, reverse DNS, reputation, queues, and retry and bounce handling. Keep the root mail routes intact while validating a subdomain.

## Hide My Email tiers and administration

New standard aliases use random UUIDs at `hme.xcenter.it`. Premium aliases use generated dotted local parts at `mail.xcenter.it`, separate from ordinary usernames. The production mail configuration must enable routing before sign-in can offer either tier. The administrator role is granted by stable account ID through the protected server environment variable `AUTHNJS_ADMIN_ACCOUNT_IDS`. A recent passkey sign-in is required before changing account eligibility. Revoking eligibility blocks new premium issuance and preserves existing delivery addresses. The reserved `admin@management.xcenter.it` mailbox is not provisioned by profile signup or tied to the administrator role.

A locally configured dashboard can read mail from the on-appliance inbox and submit messages to registered X-Center recipients through the existing STARTTLS SMTP listener. External inbound publication and Hide My Email require tested public ingress. External sending and verification/code delivery require an authenticated submission route. On 17 November, TCP 25 timed out from outside X-Center and outbound direct connections to Gmail and iCloud MX hosts timed out from the appliance.

## Deferred external delivery options

- A Postfix smarthost on X-Center would give the application a local submission endpoint, durable mail queues, retries and delivery logs. With outbound TCP 25 timing out, configured authenticated upstream submission on 587 or 465 is the practical route once a sender and provider are approved. [Postfix configuration](https://www.postfix.org/BASIC_CONFIGURATION_README.html) · [Postfix SASL](https://www.postfix.org/SASL_README.html)
- Direct self-hosted internet delivery requires reachable inbound TCP 25 and MX, working outbound TCP 25, appropriate PTR and forward DNS, SPF and DKIM, DMARC, a stable sending IP, queue monitoring, and verified behavior with external recipients. Installing an MTA on X-Center would not resolve the observed reachability problem. Preserve the existing apex MX.
- The work to enable external delivery is deferred. No Postfix service, public submission listener, paid relay, or DNS change is part of the compose update.

The web inbox opens a dedicated composer only after the fixed New email action is selected. Native opens a dedicated composition screen from the same action. Canceling preserves fields and the selected attachment while the Mail tab is open. A successful submission clears the draft. Native type checking passed and installed-device validation remains open.

## Reading and cleanup

Both account clients can open a message inside Mail, download individual attachment bytes or download the original RFC 822 message, and permanently delete a message after confirmation. The attachment response uses a generic filename and a forced download. Display names are treated as text. The API derives the owner from the authenticated account session and filters every lookup and deletion by that owner. Changes are visible on reload on other devices. Old snapshots may still contain previously deleted ciphertext.

On web, opening a message uses an individual `/mail/<id>` URL. A reload or a completed sign-in returns to the message. The server authorizes the message request against the signed-in account. Native opens a dedicated reader and supports returning to the same inbox.

The owner-only reader uses [MailParser](https://nodemailer.com/extras/mailparser) to separate message parts. The dashboard renders safe formatting from a small document model. **Show plain text** opens the text alternative. The original MIME file is still available for an external client. See [the reading rules](#reading-a-message).

On 17 November the full API suite passed 16 tests, including anonymous and cross-account access denial, download headers, MIME rendering, origin checks and owner-scoped deletion. The Expo dashboard typecheck passed. Public TCP 25 still refused connections, and DNS showed no dedicated MX for the two receiving subdomains. The new reader has not been staged or physically tested.

The compose form accepts an optional small attachment (up to 256 KB) and optional bold/italic formatting. Both clients send text and base64 bytes through the existing authenticated composition API. The server builds its own HTML from escaped text and validates the attachment's size, name and canonical encoding. External transport and IMAP remain separate operational work.

Direct X-Center transport was selected on 17 November. TCP 25 accepts over the tailnet and on the appliance, and the local SMTP STARTTLS certificate validates for mail.xcenter.it. The public address matches the appliance's egress address. Public TCP 25 was refused. Outbound TCP 25 to Gmail and iCloud timed out. The Iliadbox router management UI requires sign-in. Next verify the WAN forwarding and outbound SMTP policy there, then validate reachability from an independent network before setting subdomain MX and sender authentication. The apex iCloud MX is existing infrastructure.

The approved Iliadbox rule now forwards only WAN TCP 25 to the SMTP service on the appliance. A public-hostname check from the Mac passed STARTTLS after the change. Cloudflare now has a DNS-only address for mail.xcenter.it and MX records for mail.xcenter.it and hme.xcenter.it pointing there. Both authoritative nameservers and a recursive resolver served those records. The apex MX still uses iCloud. If the WAN address changes, update the SMTP address record and recheck the forward. Full incoming delivery from an independent external mailbox remains unverified.

The dashboard and account API now list previously issued private addresses and let their owner disable standard or premium aliases. Disabled addresses stop accepting delivery and remain reserved. Alias issuance remains gated by public delivery configuration. Direct outbound to Gmail and iCloud was still unreachable, including the IPv6 check. The router's visible Internet settings exposed no SMTP-specific egress option. Public submission, external code delivery and IMAP remain open.

The SMTP container was upgraded to the receiver sources from `94ccae4`. A synthetic fixture received a message in isolated storage using the production certificate. Production passed public-hostname STARTTLS and accepted a recipient at mail.xcenter.it while rejecting an external relay recipient. The previous container `xcenter-id-smtp` is stopped and retained. Rollback stops only `xcenter-id-smtp-94ccae4` and starts the previous receiver, then rechecks port 25 and TLS.

Both clients offer **Load older email** after the first 100 messages. `GET /account/inbox` returns `messages` and an opaque `nextCursor` or null. Send that cursor as the `cursor` query parameter to load the next page. The server sorts by receipt time and message ID while applying the owner constraint on every page. Deleting the message at the page boundary does not invalidate the cursor.

Both clients offer **Select messages** in the inbox and require confirmation before permanent deletion. `DELETE /account/inbox` accepts up to 100 message IDs, checks the authenticated owner and mutation intent, and returns the number deleted. It applies the whole batch in a single transaction. Requests can be retried safely. Chrome on an isolated issuer verified that cancellation preserved all messages and confirmed deletion removed only the selected messages after reload.

At a 390 px Chrome viewport, the isolated HTTPS issuer passed username-first signup with a virtual passkey, loading the 101st message, reading its stored MIME, and confirming that deletion persisted after reloading. API coverage exercised tied timestamps, deleting the page boundary, owner isolation, and cursor validation. The installed native client and public delivery remain to verify.

## Temporary inbound verification

When the protected mail configuration sets `inboundVerification` to true, Profile can prepare an email to `verify@mail.xcenter.it`. The user chooses the address to verify and sends the descriptive mailto draft from that mailbox. The draft contains a random 256-bit single-use code in its subject and body. Codes expire after 20 minutes. The browser and native screens check the authenticated verification state without storing the code in persistent client storage.

The SMTP receiver treats this destination as a verification service. It parses a bounded message, requires one From mailbox matching the pending address, and recomputes authentication from the raw message and SMTP peer using mailauth 8.1.0. It requires DMARC pass and an exact-domain RSA-SHA256 or Ed25519-SHA256 DKIM signature covering From, subject and the entire body. RSA keys must have at least 2048 bits. Supplied Authentication-Results and Received headers cannot confer verification. The account must be unrestricted at the final database transaction. The verified-address assignment and code consumption commit together. The old outbound-link verification remains available when sending is configured.

This conservative flow may reject legitimate messages with forwarding changes, partial-body signatures, signing subdomains or missing authentication. It relies on the sender's provider to enforce mailbox ownership within its authenticated domain. It does not replace the queued work for outbound delivery or external SMTP submission and mailbox access. The integration test used a generated RSA key and fixture DNS to verify a signed message delivered through the actual SMTP receiver. Replays, expired codes, unsigned messages and forged authentication headers were rejected. First receipt from an independent external mailbox remains to verify.

The receiver logs only a bounded error code, timestamp and listener/connection class. Sender addresses and raw error messages are excluded. Connection errors do not automatically mark the listening process as failed; bind/permission errors do.


## 18 November relay and mail-client implementation

The three approved sender domains (mail.xcenter.it, id.xcenter.it, hme.xcenter.it) are verified in SMTP2GO. A generated SMTP login is stored only in protected operator/server configuration. A real message from verify@mail.xcenter.it was accepted over validated TLS on port 465 and the user confirmed its arrival in the external iCloud mailbox. Open/click tracking were observed Off. This is delivery evidence for that message, not proof of every recipient/provider. The application relay rollout remains separate. Apex xcenter.it continues using iCloud. Dedicated id.xcenter.it A and MX records were approved and published for support intake.

`mail-credentials.mjs` issues independent 256-bit mail-client credentials after recent passkey confirmation. Only salted scrypt hashes are persisted; creation reveals the value once. Credentials are owner-scoped and individually revocable; account restriction/deletion denies access, including already-authenticated IMAP operations. Dashboard sign-in remains passwordless. Connection settings are in Settings → Mail app access on web/native. Do not configure the provider's relay credential in user mail clients.

`mail-client-server.mjs` runs encrypted SMTP submission and IMAP on internal ports 2465/2993, intended to publish 465/993 with a valid mail.xcenter.it certificate. `AUTHNJS_MAIL_CONFIG`, `AUTHNJS_OIDC_CONFIG`, account origin and state directory are required. The existing profile encryption key must be supplied to resolve encrypted profiles. No plaintext authentication listener is enabled in production. Port-forwarding was approved but public transport verification is pending.

Submission validates the authenticated owner, envelope and single From header, active alias ownership and per-user/global allowance. Current limits: one recipient, one attachment up to 256 KB and a 512 KB submitted message. SMTP HTML is converted to text; dashboard formatting uses escaped supported markup. See [Mail client organization](#mail-client-organization) for the current IMAP features. Compatibility with real Apple Mail/Thunderbird clients still needs testing. Mail clients save their sent copy using APPEND. Dashboard sends appear in Sent.

Premium addresses now share the regular username namespace and are created on demand as name@mail.xcenter.it. The same reservation is checked during signup, admin rename and alias creation. Disabled/deleted-account aliases remain reserved to prevent another account inheriting their identity. Existing dotted premium aliases continue receiving. Web/native show explicit On/Off and creation controls; active premium aliases can be selected as sending identities.

External support replies require an administrator, recent confirmation and an existing intake message; recipients cannot be supplied arbitrarily. A persisted claim prevents duplicate sends. Ambiguous delivery remains marked uncertain and requires provider inspection before retrying. Replies use support@id.xcenter.it and the same external allowance. support@xcenter.it requires forwarding from its existing iCloud mailbox; changing apex MX is not part of this setup.

Provider settings: [SMTP2GO relay documentation](https://developers.smtp2go.com/docs/smtp-relay). Protocol reference: [IMAP4rev1](https://www.rfc-editor.org/info/rfc3501/); this implementation is a tested subset and does not claim full conformance.


Production activation passed: API 5c3187f, Web c27d386, SMTP and client listeners 5c3187f. Public TLS greetings were observed on465/993. A real SMTP2GO→public MX→support inbox round-trip passed, supplementing the user-confirmed outgoing iCloud delivery. Existing accounts can now use the configured relay with persisted per-user and global limits. Mail-client credential creation remains passkey-confirmed; actual third-party mail-app login is not yet verified. See [production recovery](operations/XCENTER_ID_PRODUCTION.md).

The dashboard polish batch adds bounded plain-text previews to the owner-scoped mailbox index. New consent choices distinguish the primary mailbox and verified external email addresses from Hide My Email. Hide My Email selects the premium address type when entitled. New generated standard addresses remain on the dedicated alias domain. A deleted premium local part stays reserved, so it cannot later route to a different person. Token claim lookup checks existing alias state and never creates an alias.

Profile now offers **Email me a link** when the outgoing relay is configured. The link opens Profile and is confirmed by the same X-Center account that requested it. A link is single-use and expires after 20 minutes. The alternate prepared message is an incoming proof and never sends a reply. **Check delivery** reads current pending or completed status, including on page reload. It does not query the recipient's inbox or prove SMTP delivery.

**Check delivery** appears while an unexpired incoming verification message or outgoing link is pending. Adding an unverified address, completing verification, or letting a request expire leaves no delivery to check. The outcome can still appear as a status message. The native mail screen also lets the user permanently delete an alias after turning it off and confirming deletion.

## Account email layout and activity notices

X-Center ID verification, sign-in codes, support replies and administrative warnings have a multipart HTML and plain-text format. The HTML uses a compact card, clear action button or code and inline styling for mail-client compatibility. Text and names are escaped. Security notices use the internal mailbox for new links, changed sign-in or collection permissions, and app unlinking. Ordinary repeat sign-ins and token refreshes send no notice. Notification delivery is best-effort when a mailbox is unavailable or full and does not interrupt an authorization or permission change. The inbound verification email users send remains in its existing machine-readable format.

Mail-client passwords are separate from dashboard sessions and have no automatic expiration. A disconnected socket reconnects using the same generated password. IMAP closes an idle connection after 30 minutes. Successful password authentication does not exhaust the failure budget. Configure the primary mailbox username and one generated password on both the IMAP and SMTP connections with SSL/TLS.

Mail access setup shows the authenticated account's display name and profile photo when set. Primary mailbox messages use that display name in the From header, and private aliases do not attach the account name automatically. The generated mail password only appears in its one-time notice. The copy button does not persist it in the dashboard. The IMAP server supports password authentication after reconnect using LOGIN, SASL PLAIN or SASL LOGIN. The IMAP ID response identifies the server. Spark's local account title and avatar sources are controlled by Spark.


## Mail client organization

IMAP advertises standard Archive, Drafts, Junk, Sent and Trash mailboxes. Clients can list Inbox, create up to 100 custom mailboxes per account, subscribe, rename a leaf folder and delete an empty leaf. Names are bounded ASCII or client-encoded modified UTF-7. Reserved folders are protected. Archive is a move to the Archive mailbox.

The server persists seen, answered, flagged, deleted and draft flags and keyword labels. COPY preserves flags and the original internal date. MOVE and COPY return destination UIDs. APPEND supports flags and an optional internal date, with a 512 KiB literal limit. UID EXPUNGE removes only matching messages marked deleted. IDLE and NOOP report mailbox and flag changes.

SEARCH supports standard flags, keywords, sequence and UID sets, internal and sent dates, size, common headers, text, BODY, NOT, OR and grouped queries. SORT accepts ARRIVAL, DATE, SIZE, SUBJECT, FROM, TO and CC, with REVERSE and a SEARCH filter. UTF-8 and US-ASCII search are supported. Match quality can vary for complex MIME headers. Server-side threading, arbitrary IMAP extensions and client-specific smart categorization are outside the current contract. The TLS protocol fixture covers supported operations. Spark on an installed device requires separate verification. [Special-use folders](https://www.rfc-editor.org/rfc/rfc6154.html) [IMAP capability registry](https://www.iana.org/assignments/imap-capabilities)

Use mailbox-specific TLS credentials with the [SDK mail transport guide](https://github.com/Xarber/xcenter-id-sdk/blob/testing/docs/MAIL_CLIENTS.md).

## Web mailbox

**Mail** opens within the dashboard. Use Inbox, Archive, Sent, Drafts, Junk, Trash, All mail or a custom folder. All mail omits Junk and Trash. Search the selected folder by sender, recipient, subject or message text. Filter by read state, flag or attachment and sort by date, subject, sender or size. The list shows up to 50 messages per page. Opening mail marks it read. Reader and bulk actions update the same flags and folders used by IMAP. Trash can be restored to Inbox, moved to another folder or permanently deleted after confirmation. Empty custom folders can be deleted without removing any mail.

The reader displays the subject, sender name and address, trust badges, formatted or plain text and attachment downloads. It never loads remote images or runs the sender’s HTML. Reply and Forward fill the existing composer with quoted text. Save draft stores the MIME message in Drafts, where it can be reopened on the website or via IMAP. Web supports one recipient and one attachment up to 256 KiB. Drafts created with richer formatting or larger attachments can be finished in the external mail client. Successfully sent dashboard mail is copied to Sent. If the copy fails, the dashboard reports delivery success and the missing copy so the sender does not retry unnecessarily. Mail clients still manage their own Sent copies using IMAP APPEND.

The browser uses the existing signed-in account routes. Folder-aware `GET /account/inbox?folder=INBOX` accepts `folder=*` for All mail, plus `q`, `filter`, `sort` and `offset`, and returns folder counts and message SHA-256 metadata. `PATCH /account/inbox` takes `ids` plus `action` (`move`, `read` or `flagged`) and a target `folder` or boolean `enabled`. Folder and draft writes use `POST /account/inbox/folders` and `POST /account/inbox/drafts`. Dashboard permanent deletion includes `folder: "Trash"`, checked within the deletion statement. The earlier inbox contract remains available for existing installed versions. All routes verify account ownership independently of the UI. Mutations require the dashboard origin or a validated native account-manager session, plus the request marker.


## Native mailbox preview

The native Mail tab uses the folder-aware API and the same encrypted mailbox as web and IMAP. The folder picker lists unread counts, system folders and custom folders. Search, filter, sort, pagination, selection and bulk actions operate on the active folder. Opening a message marks it read. The reader supports flag/read state, moving to Archive, Trash or another folder, restoring mail and confirmed permanent Trash deletion. Reply and Forward open the native composer. Save and reopen drafts with an existing supported attachment, and check Sent after successful delivery. Richer external drafts can be resumed in an external mail client. Hide My Email, attachment downloads and connection settings remain accessible.

The native client uses the existing authenticated native request adapter. The shared types live in `apps/dashboard/src/mail-message.ts`. Native behavior awaits installed-device testing; the production mailbox server and web deployment already support these operations.

### Automatic email confirmation

Opening an email verification link completes confirmation once its owning account is signed in. Prepared verification messages are checked in the background while the profile shows an active request and immediately when returning from the mail client. Six-digit email sign-in codes submit when the sixth digit is entered or autofilled. Issuing a code alone does not establish mailbox ownership.

## Email verification storage

Keep the same private mail storage key available to the dashboard, mail submission and inbound SMTP processes. For new stores it protects the display addresses used by account verification and email sign-in. A database with protected addresses refuses to open when the shared key is missing or incorrect. Existing databases have a separate [offline migration and compatibility procedure](ADVANCED_DATA_PROTECTION.md#verification-and-email-sign-in-addresses). The external API, mailto format and verification rules are unchanged.

### Retrying a draft after reconnecting

After you save an offline edit, the inbox shows the newer draft under **Drafts on this device**. The older copy stays in storage but disappears from the list until you discard the edit or a conflict requires both versions. Opening the inbox again reloads this list even when the previous page stayed open behind the message. An empty recipient appears as **No recipient**.

On both web and native, a confirmed replacement retires the previous draft’s saved reader entry and refreshes the mailbox list. A confirmed send with a saved sent copy also retires the draft. A conflict, rejected save or missed response keeps the original available. This cleanup applies to the acknowledged message IDs. It does not retroactively erase entries orphaned by earlier versions, which remain subject to normal cache expiry and account removal.

Mail saves your own new and revised drafts with the IMAP draft and seen flags. This keeps them out of the unread count. Retrying an acknowledged save leaves subsequent flag changes alone. Existing drafts and the flags supplied by other IMAP clients are unaffected.

The dashboard uses `POST /account/inbox/draft-sync` for explicitly saved offline drafts. This is a separate, authenticated dashboard route so older servers reject the request without writing duplicate drafts. It accepts the ordinary draft fields with an owner UUID, random operation UUID, device save time in milliseconds (`issued`), and `create` or `update`. Updates require the ID that is still in Drafts. It rechecks the session, origin and sender before committing. MIME assembly is local and never submits mail. Other apps do not inherit mailbox access.

The message and its receipt commit in one transaction. A keyed digest binds the fields, including attachment and prior ID. Retrying the identical request returns the same saved ID even if the message subsequently moved, preventing accidental recreation. A different payload cannot reuse the same receipt. Receipts contain no cleartext mail content. The server accepts device save times up to one day ahead and retains receipts for 90 days from that time, rejecting older operations. Cleanup runs on subsequent sync writes and on account deletion. At 10,000 live receipts per account, mailbox quota, or a stale draft ID, storage returns 412 and the client retains the local copy. Explicit online sending still uses the separate mail submission action.

## Selecting and moving mail

The dashboard uses `mailSelection` to intersect selected IDs with the current visible page. `mailCommands` produces the choices for the reader and the bulk toolbar in web, desktop and native. Changing the page or filter cannot silently include earlier rows in an operation. Select all applies to the visible page. A partial selection has a mixed check state.

Read and star controls toggle the current value for uniform selections. For a mixture, a picker lets the user choose the result. The picker for moves excludes the source, Drafts, Sent and the aggregate view. Inbox replaces Archive when restoring from Archive. In the single-message reader Inbox is also available for Trash and Junk. Permanent deletion still requires confirmation. All writes still use the authenticated mail routes. The offline list remains read-only. Browsers return focus to the invoking control on dismissal and native pickers discard actions if the selection changed.


## Reading a message

In the mobile Mail tab, tap the current folder to change it. Use the search key to submit a search and the adjacent filter for unread, flagged and other views. Clear an active filter or custom sort from its chip. Long-press a message to start selecting, or use **Mailbox options → Select messages**. The same menu contains sort order, refresh, folder actions, **Addresses and limits** and **Mail clients**. Addresses opens on the Mail navigation stack. Reply and forward share a single icon toolbar with read state, flag, archive, move and trash. Offline keeps the cached list and reader available, including locally supported draft actions.

The existing authenticated GET at `/account/inbox/{id}/view` returns the text body, addresses, subject, attachment descriptors and original-message digest as before. The following presentation fields are additive.

| Field | Meaning |
| --- | --- |
| `badges.verified`, `badges.admin` | Boolean values derived from the mailbox receipt. Older cached numeric 0 and 1 are normalized at display time. |
| `sender.name` | Parsed display name for a single author. The address stays visible in the header. |
| `sender.service` | Optional `security` or `support` identifier for an authenticated service address. |
| `sender.picture` | Optional bounded JPEG data URL from the publicly available picture of a trusted primary mailbox. Other senders have initials or a generic icon. |
| `formattedBody` | Optional version 1 document. Omitted if the HTML part is absent, unusable or over budget. |
| `hasHtml`, `formatted` | Presence of an HTML part and the separate composer draft marker respectively. Neither confers trust. |

Verified X-Center notifications keep the card from the original email. When the account label, title and footer match the service template, the reader lays out the original text, action and centered footer with light or dark colors. The title belongs to the message itself, so it remains visible inside the card as well as in the envelope. Ordinary formatted messages keep their own text and links without receiving X-Center styling. **Show plain text** works with saved messages offline.

`services/api/mail-reader.mjs` walks the HTML with htmlparser2. The result contains only blocks and text runs. Paragraphs, headings, lists, quotations, code, dividers, emphasis and eligible HTTPS actions can be displayed. Tables become reading-order blocks. CSS rules, remote resources, forms, scripts and arbitrary markup never reach the renderer. The original file is available when a sender’s precise layout is important. A link to another host displays its destination. Verified notices omit duplicate branding and headings already present above the message.

`apps/dashboard/src/mail-reader.ts` validates link destinations again, adapts older entries and selects fallbacks. `MailReader.web.tsx` serves browsers and desktop. `NativeMailReader.tsx` and `NativeMailbox.tsx` use native text, images and controls. Existing stored messages get the new presentation when fetched. An offline entry cached before the update remains readable as text until refreshed. The app-facing permissions and mail protocols are unchanged.

Opening unread mail can mark it read before the local copy finishes saving. The clients serialize mailbox rows and message bodies separately. Changing a flag or moving a message invalidates pending writes to the list while letting the opened body finish saving. A permanent deletion or a confirmed missing message invalidates both queues and clears the saved copies.

[Regression checks and platform evidence](reports/mail-reader-2026-12-30.md)
