# Calendar, reminders and contacts

## Set up an external client

In X-Center ID, open **Settings → Internet Accounts** and create an app password. Use that password and the username shown in Settings for CalDAV, CardDAV, IMAP and SMTP. Revoking the password ends access for all four protocols. Use a separate password for each device you want to revoke independently.

| Service | HTTPS server URL |
| --- | --- |
| Calendar (CalDAV) | `https://id.xcenter.it/dav/calendar/` |
| Contacts (CardDAV) | `https://id.xcenter.it/dav/contacts/` |

Use the mail server and ports displayed in the same Settings panel for IMAP and SMTP. In Apple Internet Accounts, add CalDAV and CardDAV separately and enter their respective URLs. Each account has separate event and reminder collections and one hosted address book. The hosted DAV service supports discovery, listing, fetching, conditional writes and basic reports. The user confirmed iPhone calendar setup. Two-way reminder edits on a physical phone, other client-specific filters and Notes setup remain unverified or unsupported. Files are stored as encrypted iCalendar and vCard objects inside the account database, with a combined service limit of 2,000 objects or 64 MiB per account.

## Hosted collections

Settings → Calendar and Contacts access lists the hosted Calendar, Reminders and Contacts collections. Previously saved external credentials remain encrypted and inactive. No import, connection test or external access runs. Old provider grants do not migrate to the hosted collections. Use the existing Internet Accounts password for system clients. Apps and friend links use the same local DAV store without receiving a password.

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

## Reminders in Calendar

Select a date in **Calendar**. **Reminders** come first. The **Events** section below lists appointments with their times and locations. Use the round checkbox under **Reminders** to complete or reopen a task. Select the title to edit it or **+ Reminder** to add one. The selected day is the default. Turn off **Due date** to move an item to **No date**. Add a time when needed. Search finds tasks across dates. A second dot in the grid shows unfinished tasks.

A previously opened calendar can queue reminder edits without a connection. Encrypted drafts are bound to the account, move only when the same account signs back in and sync on reconnect. A remote edit takes priority when the tag changes. The device retains the unsent version for review and copying until the user explicitly discards it. See `CalendarReminders.tsx`, `use-reminders.ts` and `pending-reminders.ts` in the dashboard.

The CalDAV home advertises separate event and task collections. Discover them by component type, never by the display label or an assumed collection order.

| Collection | CalDAV path | App collection component |
| --- | --- | --- |
| Events | `/dav/calendar/default/` | `VEVENT` |
| Reminders | `/dav/calendar/reminders/` | `VTODO` |

Both accept the same Internet Accounts credential. Each has a separate sync cursor, collection tag, resource ID and display properties. An app approved for events gets no reminder access until the user also selects **Reminders**. The app reads the optional `component` in the collection list and uses the existing calendar scopes and document methods. Use `VCALENDAR` containing a task with a stable UID in a .ics file. Preserve recurrence exceptions, timezone definitions and alarms when editing. See [RFC 5545 §3.6.2](https://www.rfc-editor.org/rfc/rfc5545.html#section-3.6.2) and [RFC 4791 §9.9](https://www.rfc-editor.org/rfc/rfc4791.html#section-9.9). Range queries include ambiguous floating and repeating tasks conservatively.

First-party responses bind the list to its authenticated owner. The first-party session uses `GET /account/reminders` for the displayed fields and `POST /account/reminders` for create, update and delete. Send `title`, optional `notes`, `due` (YYYYMMDD, UTC YYYYMMDDTHHMMSSZ, or an empty string) and boolean `completed`. Edits and deletions require the unmodified resource `id` and `tag`. An edit only patches requested properties. Completion writes the UTC completion instant, percent complete and status. Reopening removes that instant. Complex recurring and cancelled tasks are read-only here. External time zones and paired starts are preserved when changing the title or checkbox.

For first-party retry after a lost response, use the same authenticated owner, UUIDv4 `operation` and identical payload. An owner mismatch fails before writing. A changed request using the same operation returns 412. A successful retry returns the latest list or the requested acknowledgment without repeating the change. The same SQLite transaction records a keyed request digest with the change. The private journal is bounded to 8,192 operations per owner and retires receipts older than 90 days on the next write. Account removal purges the journal. Receipts contain no titles or notes. Data is still readable to the hosted service. Do not treat calendar sync as end-to-end encryption.

## Link a friend to a contact

Open a saved entry in **Contacts → Edit → Link to friend** or use **Friends → Link to X-Center contact**. Both use the account’s single hosted address book. Duplicate names are listed separately. Duplicate UIDs cannot be selected until corrected. Renaming a contact keeps its link. A device contact link is independent. Either link can be removed without deleting a contact or friend.

Only the signed-in owner can see these links. They grant no contact access to the friend or to linked apps. The private dashboard uses `GET /account/friends/contact-links` to fetch active relationship identifiers and corresponding card UIDs for the current book. The endpoint excludes stale relationships, disabled books, other owners and previous sources. The response is never saved for offline use. The contact editor also rechecks availability when writing, to avoid replacing a link established on another device.

The friend picker opens on demand. Search ignores accents and uses display names, never internal identifiers. A large list stays in a sheet with pages on the web and a virtual scrolling list on mobile. Close the sheet to discard the choices. From the other direction, the contact editor supports searching friends by username.

The Friends page uses the same username search as the editor. It accepts a leading @ and searches across all pages. The default is 25 rows. Shared files have independent pages. If one list cannot load, retry from the page without losing the filter. Authentication and access failures propagate to the account session. A saved list can be searched without a connection, but links, requests and sharing changes require a connection. Local contact associations and the hosted link have separate controls on mobile.

- `GET /account/friends/{relationship}/contact-link/{collection}?view=picker` addresses the whole hosted book (up to 2,000 entries). Without the view argument the compatibility limit stays at 500. The server checks identifier uniqueness across the whole book before slicing. Group cards and entries without a usable UID are excluded.
- `GET /account/friends/contact-links?view=contacts` returns the friend handles and resolves existing links to resource names. No contact rows are read when there are no links. With `matchByTag`, the editor sends the card name, current tag and `onlyIfAvailable: true` to the existing PUT route. Older servers still receive the UID-based form.
- Changes to the book or relationship during a read invalidate that choice. Concurrent edits or an ambiguous identifier return 409. Capacity limits return 429 with a two-second retry hint. The server keeps an encrypted, account-scoped result for up to 30 seconds, invalidated by revisions or external writes. It excludes photos and notes. No credentials, friend shares or offline rights are created.

## Hosted directories and app grants

Open **Calendar** and **Contacts** from the sidebar on web, desktop or mobile. Use an Internet Accounts password only in a system mail, CalDAV or CardDAV client. An integrated app must use the user SDK and explicitly granted collections. Never ask for that password or scrape dashboard routes.

### Calendar

The month controls keep the date and arrows together on narrow screens. Reminders stay above events. Each section pages independently on busy days. Search spans dates and pages.

Select a day or search across dates. Dots mark dates with events. On a wide screen the calendar sits next to the agenda or event editor. On smaller screens the agenda is below the calendar. Select **+ Event** to schedule a timed or all-day event. You can set a location, write notes, and repeat daily, weekly, monthly or yearly. Changes to a series, including deletion, affect the whole series. Changes to individual occurrences, custom rules and external time zones require a calendar client.

The editor shows the last included date for an all-day event. The API accepts a pair of date values as `YYYYMMDD` with the following day as the exclusive end, per [RFC 5545 section 3.6.1](https://www.rfc-editor.org/rfc/rfc5545#section-3.6.1). Timed edits send UTC `YYYYMMDDTHHMMSSZ`. The optional `frequency` maps to a simple FREQ rule. An empty string clears the rule. Omitting the field preserves the existing schedule.

**Alert** controls the first supported display reminder. Choose the event start or an advance time. Existing email, repeating and unsupported alarms stay in the document. Delivery depends on the synced calendar client. **Show as** selects free or busy time. **More details** contains a website, tags, tentative or confirmed status, priority and classification. Classification is a calendar property and does not control sharing. **Custom field** adds a named value.

### Contacts

Contacts starts with 25 people per page. Choose a different page size or search the whole saved address book, including fields on other pages. The person-plus button creates a contact. The portrait loader reads only the displayed page or card, reuses up to 100 current portraits within the open account and runs up to three reads at once. Leaving a page drops its pending queue. Offline, missing photos use initials.

The list shows a photo or initials, name, one phone number and one email. The +N badge counts the remaining phone numbers and emails. Search also matches details hidden from the list. Select a person to open a full-page card with copy and contact actions. **Edit** opens the editor. Back returns to the card and then the original search. On mobile these are separate swipe-back screens. **+ Contact** opens the editor directly.

Use **Choose photo** or **Remove photo** in the editor. **More details** includes primary phone and email labels, structured names, nickname, job title, department and birthday. Use **Add field** for additional labelled numbers, emails, addresses, websites, important dates, related people or a named field. Friend links still require a saved card and a unique UID.

### Extended fields and interoperability

- The private dashboard uses the original ETag and only sends field changes. Additional values use `attributeChanges`. Each existing row is identified by its line index within that exact version and its kind. Only projected rows of the matching kind are accepted. A deletion is explicit. Never reuse indices across edits. A card or event exposes up to 32 additional rows and a bounded preview. The editor preserves unsupported values.
- Apple-style labels use a property group such as `item1.TEL` and `item1.X-ABLabel`. Preserve original type parameters and unedited Apple extensions. Existing birthdays with omitted years are displayed without inventing a year. Custom text fields use `X-XCENTER-FIELD;X-LABEL=R2F0ZQ:south` for Gate with value south. The label is UTF-8 encoded as unpadded base64url. Other clients may ignore or remove these extension fields.
- vCard 3 inline base64 and vCard 4 image data URIs support JPEG and PNG portraits. The owner-only `GET /account/contacts/photo/<resource>` endpoint returns a 128 px JPEG and its resource tag. On upload the dashboard selects a square crop and the server creates a 256 px JPEG without source metadata. Unsupported, remote or oversized images are never fetched or displayed. An unrelated edit preserves the original. The preview cache is account-scoped, verifies the contact tag, and discards replaced or explicitly removed portraits. An app with a granted contacts read scope can see the original embedded photo as part of the full card.
- The API rechecks the owner session and uses `services/api/directory-portraits.mjs` to group concurrent reads of the same encrypted card. The source and owner are checked before reuse. An edit during decoding discards the result. At most three active thumbnail renders share a bounded waiting queue. Overload returns 429 with a two-second retry hint. The process can reuse up to 512 encrypted thumbnails or 4 MiB for up to 30 seconds. Account removal and shutdown discard this state. Original vCards, credentials and plaintext images never enter this cache.
- `reminderMinutes` accepts an integer from zero through 40,320 or null to remove the supported alert. Only a simple relative display alarm is managed. Raw attendees, unrelated alarms and attachments are excluded from the dashboard summary. No organizer messages are sent. Calendar URL fields accept HTTP and HTTPS. No external URL is opened when viewing a record.
- [SDK examples](https://github.com/Xarber/xcenter-id-sdk/blob/testing/docs/DAV.md#extended-contacts-and-calendar-events) cover the full document API. The private dashboard patch format is separate from the SDK's full-resource replacements.

### Editing and privacy

On iOS, Calendar, Reminders and Contacts use the system's compact date and time pickers. A picker opens over the page, keeping the date controls near the field and clear of the tab bar. Android uses its system dialogs. The web uses date and local date-time inputs. A change to an event's start keeps its duration. Changes remain in the editor until Save.

The iOS directory editor measures the active field relative to the scroll view. It adjusts after a docked keyboard appears, a field grows or the screen rotates. It leaves space for the field label and following action row when possible. In short landscape windows it temporarily hides the top brand row while keeping the page's back button. A floating keyboard keeps the system scrolling behavior. See [the picker and keyboard checks](reports/queue-2026-12-29.md#calendar-and-contacts-on-ios).

`DirectoryPage` sends changes to the signed-in account routes. The hosted service uses the same DAV writes and quota checks as external clients. Only changed fields are sent. Updates and deletes require the current resource tag. On a conflict, keep the draft until you choose to discard it and load the newer entry. An imported note longer than 2,048 characters has a read-only preview. Newline escaping and UTF-8 line folding prevent a note from introducing an extra calendar or contact property. The existing account-scoped offline snapshot includes the displayed fields, including notes, so avoid using them for secrets. [Offline editing](OFFLINE_MUSIC.md#calendar-contacts-and-reminders) uses the same forms. Linking a friend, configuring Internet Accounts and accessing another user’s records always need a live authorization check.

The first-party `calendar`, `contacts` and `reminders` POST handlers return the owner and new list by default. When an authenticated journalled request includes `receiptOnly: true`, `owner` and an operation UUID, a successful response is `{"owner":"…","operation":"…"}`. Each batch normally requests a full list on the final entry only. Earlier clients can keep requesting lists. The replay preference is part of the persisted payload. Changing it for a sent operation is a conflict. Refused changes keep the same preconditions and status codes in both modes.

## Retrieval costs and missing objects

The server reads each owner’s collection in resource order. The dashboard streams rows from a single query. Metadata-only unfiltered reports skip decryption. When a filter and a requested property both need the content, the handler decrypts that object once for the current response. Initial sync resumes with an indexed name cursor. Incremental rendering uses a read snapshot after the journal is initialized.

Multiget accepts direct collection paths and absolute HTTPS links to the configured identity host. Each distinct valid resource gets a response, including a 404 for a missing object. A different host or a path outside the collection is rejected. No client-supplied URL is fetched. See [CalDAV section 7.9](https://www.rfc-editor.org/rfc/rfc4791.html#section-7.9) and [CardDAV section 8.7](https://www.rfc-editor.org/rfc/rfc6352.html#section-8.7).

## Incremental refresh

For older clients, a sync report without a `DAV:sync-level` may put the scope in `Depth: 1` or `Depth: infinity`, as described in [RFC 6578 appendix A](https://www.rfc-editor.org/rfc/rfc6578.html#appendix-A). Both list exactly the same members because each collection is flat. Supplying an explicit sync level still requires depth zero. Duplicated and conflicting instructions return 400. These forms share the same authentication, collection scope, sync tokens, quota and expiry checks.

The address book, event calendar and reminders collection advertise `DAV:sync-collection` and an opaque `DAV:sync-token` in collection properties. The CalendarServer collection tag is derived from that token. [RFC 6578](https://www.rfc-editor.org/rfc/rfc6578.html) clients can submit a depth-zero REPORT to either default collection. Use an empty token initially and the returned token on subsequent requests. Request `getetag` and optionally `address-data` or `calendar-data`. The two collections are flat, so both level 1 and infinite cover their immediate resources.

A 207 response contains changed resources once, a 404 for each removed path and the next token. A 507 response **inside** the multistatus on the collection means to continue from that token. Pages respect positive client result limits and an 8 MiB data budget. A full listing retains its initial checkpoint so concurrent writes are replayed by the next delta. A 403 with `valid-sync-token` means to restart synchronization. Discard tokens when changing accounts or collections.

All writes, including dashboard and delegated writes, update the journal in the same SQLite transaction. No-op uploads and failed preconditions do not advance it. The journal keeps 4,096 changes per owner and collection plus the starting token. It seals names under a separate associated-data context, retains no deleted bodies and is purged on account deletion. Changed objects use random ETags. Earlier content-derived tags remain valid until the object changes. Existing clients can continue using collection tags, PROPFIND and multiget.

## Calendar series in the dashboard

The calendar endpoint adds optional `timeZone`, `duration` and `repeat` fields to event summaries. The latter contains a rule, added and excluded date lists, replacement occurrences, and `incomplete` and `readOnly` flags. A cancellation removes its original occurrence. This projection excludes attendees, alarms and attachment content. Full iCalendar data stays in the hosted calendar. Existing summaries without these fields still work.

`calendar-month.ts` expands daily, weekly, monthly and yearly recurrence using rrule 2.8.1 on the visible month in the cached and live dashboard. Local wall times are resolved with the device's time-zone data for each occurrence. Multi-day events occupy each day before their exclusive end. The grid preserves the master resource identifier and ETag. Simple changes affect the whole series. Deletion asks about the whole series explicitly. The time editor is disabled when it cannot preserve the original rule. Cached details can be read offline.

Projection limits bound untrusted calendar input. The parser accepts up to 64 overrides, 256 added dates and 256 excluded dates per resource. Expansion rejects sub-day frequencies, unsupported filters, invalid intervals and excessive iteration or result counts. The dashboard warns when it cannot project every occurrence. Complex time zones supplied solely by VTIMEZONE, period-valued RDATEs, conflicting recurrence rules, and editing individual instances remain client-side calendar tasks. Native device keyboards and third-party client acceptance remain separate checks.

### Calendar discovery on iPhone

A client beginning at the bare hostname can send `OPTIONS /` to discover both hosted protocols. `GET /` and `HEAD /` still serve the dashboard. `PROPFIND /` redirects to the shared principal at `/dav/`. The capability response grants no data access or cross-origin permissions. The well-known redirects and the explicit service URLs above remain supported.

The shared principal is `/dav/`. Calendar and Contacts home collections point to this principal and expose a distinct default collection at depth one, even with no events or cards. The owner can read, add and remove members and edit their contents. An app grant never acts as an Internet Accounts password. Discovery separates requested properties from unknown properties (404 inside the multistatus) and only returns document contents for an explicit resource-data report. The calendar advertises VEVENT, not a reminders collection.

An authenticated Internet Accounts client can read a stable, opaque resource ID for its principal, home and default collections. It can submit [PROPPATCH](https://www.rfc-editor.org/rfc/rfc4918#section-9.2) on the default collection to change its display name and description. Calendars also support the [Apple calendar color](https://sabre.io/dav/clients/ios/) and order properties. Removing overrides restores defaults. These preferences stay separate from the event or address card, are encrypted and bound to the owner and collection, and disappear on account deletion. Apps using delegated resource grants cannot read or change them.

A property update is atomic. A protected field such as the collection owner returns 403 inside the multistatus, an invalid value returns 409 and other requested changes receive 424. Neither scheduling inboxes nor server reminders are advertised. This covers the hosted calendar only.

For an account that iOS accepts but marks inactive, follow the principal URL to its calendar home, list the children at depth one, check the collection privileges, then try an empty sync and an incremental event change. A successful account validation alone does not establish that a calendar is visible on the phone. Record only the request method, route category and response status for any temporary diagnosis.

Protocol references include [service discovery](https://www.rfc-editor.org/rfc/rfc6764#section-5), [CalDAV](https://www.rfc-editor.org/rfc/rfc4791#section-6) and [property status](https://www.rfc-editor.org/rfc/rfc4918#section-9.1).

## Client-selected resource names

A third-party client may put a contact or event description in a resource path. Fresh stores use an owner- and collection-scoped keyed lookup plus an authenticated encrypted label in `dav-resources.mjs`. Client-visible paths, tags, content, deleted-resource history and sync cursors stay unchanged. Initial listings still use ASCII filename order. A memory-only cache holds at most 4,096 authenticated labels for up to 30 seconds. Each hit requires a current row with the same owner, collection, token and label bytes. Direct reads and multiget stay indexed. List reads never materialize an entire large collection's bodies at once.

Older schemas remain supported in their original format. Switch them only via the [offline preparation procedure](ADVANCED_DATA_PROTECTION.md#optional-dav-resource-name-migration). Server-managed encryption still permits authorized CalDAV and CardDAV clients to read their own records.

## Calendar and Contacts dashboard reads

`directory-dashboard.mjs` reads up to 32 entries at a time using the internal storage key. Once a page reaches 1 MiB it stops after the current entry. The dashboard yields between small batches and closes its database cursor before yielding. This lets unrelated accounts continue without holding a transaction while parsing address books with many photos. Both formats keep the existing presentation order, including filename order for ties. Uploads check the existing combined quota using a covering database index.

The service shares an active read only within an owner and collection. It binds a short-lived encrypted response to the collection journal and an in-memory random key. Only dashboards of up to 2 MiB are cached, up to 256 entries and 16 MiB per process, for at most 30 seconds. Cache access requires the same current revision and database connection's external change counter. A changed revision during a read discards the partial result. The request retries once, then returns a temporary busy status. A save that already committed can still provide the direct list to avoid suggesting the user create a duplicate. The handler checks the active account before sending private bytes. Group cards and inline portraits are absent from this projection. This server projection cache stays in memory. The authenticated dashboard separately maintains encrypted offline lists.

All writers must append the collection change in the same transaction. Use the supported DAV or dashboard paths for writes. Direct database modification during a request is unsupported.

In native Settings, expand a Calendar, Reminders or Contacts row to see which connected apps can read or write that collection. Each switch is labelled with the collection and app for accessibility. Browser and native dashboards disable permission changes when offline. An empty set of collections leaves no empty heading. The separate Internet Accounts page still manages client credentials.
