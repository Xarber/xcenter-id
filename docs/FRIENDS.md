# Friends and file sharing

Both account clients expose a Friends page. The sender creates a private, single-use invitation code, valid for 15 minutes, and sends it out of band. Only its digest is held in the account database. Both parties need completed X-Center ID profiles. The service has no public user directory for this flow. Creating a new invitation invalidates the old one.

Share an individual file from Files to a specific friend. The friend receives read and download access to that file and no access to its folder or other account data. The encrypted file stays in the owner's storage. Shared downloads force attachment handling and use an opaque share ID scoped to the recipient. Either party can end the friendship, which immediately blocks all future shared downloads. A new friendship has a new identifier and does not restore previous access. Owners can revoke individual shares or delete the file, which removes its grants. Previously downloaded copies remain with the recipient.

The secure boundaries are the authenticated account, active friendship identity, resource ownership and explicit grant. Creation and deletion require the existing account mutation controls. Per-account limits bound friendships and file grants. API tests exercised single use, self-acceptance denial, unauthorized mutation, cross-account access denial, successful download, unfriend, and no access after relink. Browser and device interaction remain to verify.

## Dashboard friend list

The account manager reads friends, pending requests, account restrictions and public profile fields in a single read transaction in `accounts.sqlite`. It rechecks membership, usernames, picture visibility and badges for each request. Removed or restricted people disappear on the next read. Pending requests have no picture or contact link. The native account manager receives a private reference for contact matching.

The service retains up to 2,048 hints about whether a particular encrypted profile revision contains a picture. Each hint expires for use after 30 seconds. A new profile write replaces the revision. No image bytes, contact references, names, sessions or permission decisions go into that cache. The image endpoint still checks current publication settings and reads the actual picture. Third-party apps keep their separate, narrower response.

## App data

An app can share its own records with users who have linked the same app. Developers can also publish collections for consented cross-app reads. See [hosted app data and permissions](HOSTED_DATA.md) for the supported APIs.

## Friend import by linked apps

An app can request the optional `friends` scope and call `GET /v1/profile/friends` with its user access token. The list contains accepted friends only. A friend gets a `sub` in the response only while that person has linked the same registration. Match it to that registration’s OIDC subject to reconnect the two product accounts. The endpoint derives the registration from the token and does not accept a client ID from the caller. Removing the friendship, unlinking, or withdrawing consent changes subsequent responses.

Isolated Chrome verified the scope, accepted-friend list, same-registration subject, omission for an unlinked friend, and denial after consent withdrawal. Production deployment is pending the saved checkpoint.

## File permissions for registered apps

Registered apps can request optional OIDC scopes for the Files area. Each starts off until the account holder opts in. Linked apps can review and revoke these permissions from the individual app's **Permissions** page. An app changing what it requests should start another browser authorization with `prompt=consent`.

| Scope | Access using the registered app's user access token |
| --- | --- |
| `files_read` | List the account holder's own folders and file metadata with `GET /v1/files?folder=ID`. Omit the folder for the root. Download an owned file with `GET /v1/files/ID`. |
| `files_write` | Includes owned-file reads. Upload with `POST /v1/files` and JSON `{name, content, folder}`, where content is canonical base64 and folder is optional. Create a folder with `POST /v1/files/folders` and `{name, folder}`. Delete owned files or empty folders with `DELETE /v1/files/ID` or `DELETE /v1/files/folders/ID`. |
| `shared_files_read` | List incoming shared files with `GET /v1/files/shared`. Download by recipient-specific share ID with `GET /v1/files/shared/ID`. |

File lists and attachments use the same size, quota and filename rules as the dashboard. These endpoints accept OAuth bearer tokens from a relying-party backend or a native client. They do not accept an account browser cookie or an app storage backend key. An issued token needs both the matching scope and a current grant. Unlinking, account restrictions and revocation block subsequent file access. Removing a friendship or share blocks further access by the recipient and its apps. Third-party apps cannot grant or revoke a share. An app with write permission can permanently delete the account holder's own files. A recipient or recipient app cannot edit the source file. Previously downloaded copies remain with the receiving app.

The web and native Files views use a Finder-style list with a top-right upload icon, a new folder row with inline naming, and rename actions. Multi-file selections upload one file at a time and report failures per filename. Successful uploads remain available when another file fails. Each file still goes through the existing size, quota and access checks. `PATCH /v1/files/ID` and `PATCH /v1/files/folders/ID` accept `{name}` for apps with `files_write`. Renaming preserves file IDs, contents, folder links and active shares.

### Selecting one friend

File and record sharing, tracked-item sharing and individual contact links resolve the selected relationship by its unique ID and the signed-in participant. The lookup checks both accounts again and keeps no authorization cache. Removing a relationship and becoming friends again creates a different ID. Old shares cannot be reused. Full pickers still load the current directory.
