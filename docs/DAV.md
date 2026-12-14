# Calendar and contacts

## Set up an external client

In X-Center ID, open **Settings → Internet Accounts** and create an app password. Use that password and the username shown in Settings for CalDAV, CardDAV, IMAP and SMTP. Revoking the password ends access for all four protocols. Use a separate password for each device you want to revoke independently.

| Service | HTTPS server URL |
| --- | --- |
| Calendar (CalDAV) | `https://id.xcenter.it/dav/calendar/` |
| Contacts (CardDAV) | `https://id.xcenter.it/dav/contacts/` |

Use the mail server and ports displayed in the same Settings panel for IMAP and SMTP. In Apple Internet Accounts, add CalDAV and CardDAV separately and enter their respective URLs. Each account has one hosted calendar and one hosted address book. The hosted DAV service supports discovery, listing, fetching, conditional writes and basic reports. Client-specific filters, advanced sync reports, Notes setup and real Apple client interoperability remain unverified or unsupported. Files are stored as encrypted iCalendar and vCard objects inside the account database, with a combined service limit of 2,000 objects or 64 MiB per account.

## External imports and app access

In Settings, open **External calendar and contact imports** to connect an existing provider. Enter the full HTTPS URL of a CalDAV calendar or CardDAV address book, the username and an app-specific password if your provider requires one. Use **Test connection** to verify the URL, credentials and collection type. Redirects require entering the final collection URL directly. The issuer uses verified TLS and connects only to addresses that resolve publicly. It ignores remote document links. The delegated app API below currently applies to imported collections.

The issuer stores connection credentials in account-scoped, authenticated encryption backed by its protected profile key. The Settings listing omits passwords, and delegated responses contain only the selected collection label, kind and resource information. Local contact references live in the device keychain or keystore. Account deletion removes server-side DAV configuration and synchronized friend links.

## Select collections for an app

An app can request `calendars_read`, `calendars_write`, `contacts_read` or `contacts_write` during sign-in. These are independent. After consent, use **App access** on an individual collection to enable its read or write grant for the linked app. A new collection write grant requires recent identity confirmation.

Disabling a collection suspends access. Removing a collection, revoking its app grant or unlinking the app ends access to it. Scope revocation also clears the corresponding per-collection grant. Changing the endpoint, username or collection type clears its grants.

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
