# Calendar and contacts

## Set up an external client

In X-Center ID, open **Settings → Internet Accounts** and create an app password. Use that password and the username shown in Settings for CalDAV, CardDAV, IMAP and SMTP. Revoking the password ends access for all four protocols. Use a separate password for each device you want to revoke independently.

| Service | HTTPS server URL |
| --- | --- |
| Calendar (CalDAV) | `https://id.xcenter.it/dav/calendar/` |
| Contacts (CardDAV) | `https://id.xcenter.it/dav/contacts/` |

Use the mail server and ports displayed in the same Settings panel for IMAP and SMTP. In Apple Internet Accounts, add CalDAV and CardDAV separately and enter their respective URLs. Each account has one hosted calendar and one hosted address book. The hosted DAV service supports discovery, listing, fetching, conditional writes and basic reports. Client-specific filters, advanced sync reports, Notes setup and real Apple client interoperability remain unverified or unsupported. Files are stored as encrypted iCalendar and vCard objects inside the account database, with a combined service limit of 2,000 objects or 64 MiB per account.

## Hosted collections

Settings → Calendar and Contacts access lists only the two hosted collections. Previously saved external credentials remain encrypted and inactive. No import, connection test or external access runs. Old provider grants do not migrate to the hosted collections. Use the existing Internet Accounts password for system clients. Apps and friend links use the same local DAV store without receiving a password.

## Select collections for an app

An app can request `calendars_read`, `calendars_write`, `contacts_read` or `contacts_write` during sign-in. These are independent. After consent, use **App access** on an individual collection to enable its read or write grant for the linked app. A new collection write grant requires recent identity confirmation.

Revoking its app grant or unlinking the app ends access to it. Scope revocation also clears the corresponding per-collection grant.

## Delegated API

Use the linked app's end-user Bearer token. Resource names are individual `.ics` or `.vcf` filenames within the selected collection. The issuer accepts up to 512 KiB per resource and returns at most 500 entries per listing.

| Request | Purpose |
| --- | --- |
| `GET /v1/dav/collections` | List authorized collections with `id`, `label`, `kind`, `read` and `write`. |
| `GET /v1/dav/collections/{id}/resources` | Return `{resources:[{name,etag}],truncated}` for a collection with read access. |
| `GET /v1/dav/collections/{id}/resources/{name}` | Return the selected `{name,content,etag}` document. |
| `PUT /v1/dav/collections/{id}/resources/{name}` | Create using `If-None-Match: *` or replace using the current `If-Match`. Send `{content}` as JSON. |
| `DELETE /v1/dav/collections/{id}/resources/{name}` | Delete using the current `If-Match`. |

Writes return `{ok:true,etag}`. A conflict returns 409 and requires fetching the current resource before retrying. A request missing its write condition returns 428. Some providers omit strong ETags, so their resources may still be readable while conditional updates are unavailable.

## Link a friend to a contact

Use **Link contact** on an installed device to choose one contact in the system picker. To link a synchronized contact, use **Synced contact** and choose a CardDAV address book. Duplicate names appear separately. Duplicate UIDs are marked ambiguous and cannot be selected until the provider resolves them. Synchronized links follow the contact UID within that collection, so a change to the contact name does not change the link. Either link can be removed without deleting the friend or the contact. Applications cannot query these mappings.

Provider interoperability remains pending. The source checks exercise a simulated DAV collection, account and app isolation, conditional writes and revocation. Discovery, arbitrary WebDAV collections, push synchronization and provider OAuth authentication are outside this implementation.

## Hosted directories and app grants

The dashboard displays hosted Calendar and Contacts in the sidebar. Its signed-in account routes are private. Calendar shows the first event per resource without expanding recurring dates. Contacts shows the primary name, phone and email. Use the shared Internet Account credential only in a system mail, CalDAV or CardDAV client. An integrated app must use the user SDK and explicitly granted collections. Never ask for that credential or scrape dashboard routes.

## Friend links in the dashboard

Friends → Link to X-Center contact opens the account’s single hosted Contacts collection. The link stores the selected vCard UID privately against this friendship. It grants no contact access to the friend. A device contact link is independent. The picker distinguishes a loading list, an empty address book and a failed request. Duplicate UIDs cannot be selected.

## Dashboard editing on testing

Calendar keeps the month and day markers visible while editing. Select a day or search across dates. Use the date and time controls to schedule a timed event. Use a DAV client for recurring, all-day or zoned times. Contacts edits the primary name, phone and email. Open a saved contact and choose **Link to friend** to use the same private link as Friends.

DirectoryPage submits changes to the signed-in account routes. The hosted service uses the same DAV writes and quota checks as external clients. Updates and deletes require the current resource tag. On a conflict, reload before editing. The editor preserves secondary numbers, photos and alarms. Offline browsing remains read-only.

External DAV requests verify app passwords asynchronously. The same per-user and peer limits apply before the worker starts. Only a successful attempt releases its own rate-limit slot. The database checks the account, username, restriction and credential again as it records successful use, so revocation during verification takes effect immediately. No passwords or successful authentication results are cached.

For automatic discovery, a PROPFIND on the HTTPS root redirects to the authenticated principal at `/dav/`. It advertises both home sets. Clients that do not follow redirects can use the explicit URLs above.

## Incremental refresh

The default address book and calendar advertise `DAV:sync-collection` and an opaque `DAV:sync-token` in collection properties. The CalendarServer collection tag is derived from that token. [RFC 6578](https://www.rfc-editor.org/rfc/rfc6578.html) clients can submit a depth-zero REPORT to either default collection. Use an empty token initially and the returned token on subsequent requests. Request `getetag` and optionally `address-data` or `calendar-data`. The two collections are flat, so both level 1 and infinite cover their immediate resources.

A 207 response contains changed resources once, a 404 for each removed path and the next token. A 507 response **inside** the multistatus on the collection means to continue from that token. Pages respect positive client result limits and an 8 MiB data budget. A full listing retains its initial checkpoint so concurrent writes are replayed by the next delta. A 403 with `valid-sync-token` means to restart synchronization. Discard tokens when changing accounts or collections.

All writes, including dashboard and delegated writes, update the journal in the same SQLite transaction. No-op uploads and failed preconditions do not advance it. The journal keeps 4,096 changes per owner and collection plus the starting token. It seals names under a separate associated-data context, retains no deleted bodies and is purged on account deletion. Changed objects use random ETags. Earlier content-derived tags remain valid until the object changes. Existing clients can continue using collection tags, PROPFIND and multiget.

## Calendar series in the dashboard

The calendar endpoint adds optional `timeZone`, `duration` and `repeat` fields to event summaries. The latter contains a rule, added and excluded date lists, replacement occurrences, and `incomplete` and `readOnly` flags. A cancellation removes its original occurrence. This projection excludes attendees, alarms and attachment content. Full iCalendar data stays in the hosted calendar. Existing summaries without these fields still work.

`calendar-month.ts` expands daily, weekly, monthly and yearly recurrence using rrule 2.8.1 on the visible month in the cached and live dashboard. Local wall times are resolved with the device's time-zone data for each occurrence. Multi-day events occupy each day before their exclusive end. The grid preserves the master resource identifier and ETag. Title or location edits on simple series affect the whole series. Deletion asks about the whole series explicitly. Use a calendar client for time changes or individual exceptions. Cached details can be read offline.

Projection limits bound untrusted calendar input. The parser accepts up to 64 overrides, 256 added dates and 256 excluded dates per resource. Expansion rejects sub-day frequencies, unsupported filters, invalid intervals and excessive iteration or result counts. The dashboard warns when it cannot project every occurrence. Complex time zones supplied solely by VTIMEZONE, period-valued RDATEs, conflicting recurrence rules, and editing individual instances remain client-side calendar tasks. Native device keyboards and third-party client acceptance remain separate checks.
