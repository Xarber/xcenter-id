# Binary files in app storage

Use an app container for backups and other binary data associated with a registered app. Files in a linked account use that account’s quota. An active app can save them with a user access token that has the current `app_data` grant. The app needs its own client ID and can access only its own files for the signed-in user. A verified app can separately save files to its service storage using its backend database key. Service quotas cover both files and records. The same API paths select the namespace from the presented credential.

For a Beat Saber backup, request `app_data` and save the ZIP in the app’s container. Set `browseable: true` so the account holder can download it from the app’s branded folder in Files. Omit the flag to keep the file visible only to the app and to the developer in their own linked account when record browsing is enabled. Linked containers appear when they contain browsable entries or grant root writing. Non-browseable containers are inert. Browseable files remain visible regardless of the account-wide **Show all app containers** setting. The separate Developer Apps **Show my apps’ records** setting enables private browsing only for the owner’s own linked apps. Account holders outside the developer view can list and download only the Browseable files. Set both `browseable: true` and `editable: true` to also let the account holder rename or delete that existing file. The API permits replacement of an existing file only if the owning app explicitly grants Writable in addition to Editable and Browseable. Account-holder creation depends on the destination folder or root grant. Developer database-record editing is a separate permission. Existing files default to read-only dashboard access. Turning developer record browsing off hides the developer’s record collections and private files in their own account. It leaves Browseable files visible. The developer portal can browse the owner’s verified service storage, which stays private.

## HTTP API

Every operation is under `/v1/apps/{clientId}/files`. Send the matching scoped user token or backend database key in `Authorization: Bearer …`. Keep database keys on the backend. The service namespace accepts a false or omitted `browseable` flag.

| Method and suffix | Input | Result |
| --- | --- | --- |
| POST `/uploads` | `{name, size, folder?, browseable?, editable?, writable?}` with an exact byte count | `201 {id, chunkSize}`. Reserves quota. |
| GET `/uploads/{id}` | Transfer ID | `{id, size, chunkSize, received, committed}`. Use `received` as the next byte offset. |
| PUT `/uploads/{id}` | `{position, content}`. Encode just this chunk as standard base64. | `{received}`. Repeating the same bytes and position is safe before commit. |
| POST `/uploads/{id}` | `{}` after all bytes arrive | `{id}`. Safe to repeat after the server commits. |
| DELETE `/uploads/{id}` | Pending transfer ID | `{ok:true}`. Releases the reservation for an unfinished upload. |
| GET root | Optional `cursor` and `folder` | `{files, folders, breadcrumbs, rootWritable, canUpload, canCreate, nextCursor}`. |
| GET `/access` | Linked user app token | `{rootWritable}`. |
| PUT `/access` | `{rootWritable: boolean}` with the linked user app token | `{rootWritable}`. |
| GET `/{id}` | Committed file ID | Binary attachment. Stream it to disk for large downloads. |
| PUT `/{id}` | `{browseable: boolean, editable?: boolean, writable?: boolean}` | `{ok:true}`. User container only. |
| DELETE `/{id}` | Committed file ID | `{ok:true}`. Removes the file and reclaims its charged bytes. |

Use the [SDK guide](https://id.xcenter.it/docs/sdk/app-container-files) for a language-specific start and the [JS and native adapter guide](https://github.com/Xarber/xcenter-id-sdk/blob/70c3b31cafee0052831d1295375845bd97222064/docs/APP_CONTAINER_FILES.md) for a backup example. The app container browser shows record collections first, with binary files below them. Ordinary account folder listings include each direct child folder’s recursive `size` in bytes, computed from committed nested files. Record collection folder sizes use their charged record bytes. Collection listings include the SHA-256 of each record’s authenticated JSON bytes. The browser uses the same listing behavior for a developer’s account container and verified service storage. The account file browser shows only the sum of the files available in a Browseable-only folder view.

## Security and storage

User and service namespaces have separate lookup keys and quota reservations. Use random file and transfer IDs. Validate filenames as display names with no path separators or control characters, encrypt metadata and chunks at rest, and serve binary downloads as attachments with `nosniff`. Browseable grants read access to the current account. Editable additionally allows the account holder to rename or delete that specific file. The issuer requires both flags for those mutations. Writable on an existing file allows replacement and content editing. A Writable destination also permits uploads and creation. Existing items default to Writable off. Clearing Browseable clears Editable and Writable. Clearing Editable also clears Writable. It never creates an anonymous or friend-sharing URL. Private file IDs from another app or account remain unavailable. Recheck live grants after reading upload data and enforce visibility on direct download. Unlinking deletes the app’s user files, unfinished chunks and records. Account deletion clears its container files. The service namespace is unaffected by account unlinking.

Uploads are bounded by remaining quota and disk headroom. The issuer purges unfinished uploads after one hour of inactivity when a new upload starts. Keep the ID and original file until commit. Retry a lost response with status and the saved offset. An incomplete transfer cannot expose file bytes through a download route.

## App folders and libraries

List the contents of a linked app's folder with `GET /v1/apps/{clientId}/files?folder={id}`. The response includes `files`, `folders`, `breadcrumbs`, and `nextCursor`. The app can create folders with `POST /folders`, edit with `PATCH /folders/{id}`, or delete with `DELETE /folders/{id}`. Specify `?recursive=1` explicitly to remove descendants. Send `folder: null` to move an entry to the container root.

Use `kind: "library"` to infer the kind from compatible contents, or request a specific library kind. The server validates type, visibility, name and destination before applying a combined folder edit. App container libraries require `app_data` and the relevant `manage_*_libraries` permission. Private service storage does not support these linked account folder operations.

## Account dashboard edits

Account sessions use `/account/app-files/{clientId}` and the account-consent mutation header. Rename with `PUT /{id}` and `{name}`. Delete with `DELETE /{id}`. A replacement transfer is available through the account API when a file is Writable. The dashboard offers Replace for Writable files and Edit for Writable notes and code. Finder can replace an existing Writable app file and uses its observed SHA-256 to reject stale replacements. The folder listing exposes `canUpload` and `canCreate` for the current location. A library may allow file uploads while disallowing subfolders. The entity flags and location capabilities are independent. Ineligible locations may still contain files with individual replacement grants.

| Access level | Flags | Account-holder capabilities |
| --- | --- | --- |
| Private | All false | Hidden in normal account views |
| Read-only | Browseable | List and download |
| Manage | Browseable and Editable | Rename and delete |
| Read & Write | All three true | Replace file content, create within granted locations and move eligible entries |

The owning app controls these flags through the app API. Account clients cannot set them. By default, root creation is off and legacy folders retain Browseable without Editable or Writable. A successfully created account entry receives Read & Write within the granted destination. Creation inside a folder requires Writable on that folder and its folder ancestors. A child with a lower explicit grant retains its own access. Moving an entry requires Writable on the entry, both locations and their applicable folder ancestors. A folder move also checks all descendants. The destination must be in the same app container. Account-created uploads check grants on reservation, chunk acceptance and commit, and reject a conflicting name. Recursive folder deletion requires Editable throughout the subtree.

Finder uses `.folder` and `.library` suffixes to create binary folders in a developer's linked app root when the root also lists database collections. The developer can keep using a plain collection name for the separate record workflow.

Snapshots do not restore root or folder grants. Restoring a deleted file from a snapshot strips the snapshot's Writable flag. Restoring an existing Writable snapshot entry from a nested folder is rejected because binary snapshot restore places files at the root.

A replacement stores new encrypted content behind the original file ID. When rolling back the dashboard, keep the API on a revision that understands that content pointer. An older API cannot read files whose content has already been replaced.

## File metadata and content hashes

Personal Files, friend file shares, app containers and verified app service storage return a `sha256` field on every committed binary file entry. It is the 64-character lowercase hexadecimal SHA-256 of the exact download bytes. Renaming, moving or changing visibility preserves the hash. Replacing content changes it when the bytes change, even if the file ID stays the same. Identical content can appear in multiple file entries. Keep both the ID and hash in an app-owned index.

Add `?metadata=1` to a file's regular download URL to retrieve the same JSON descriptor without downloading the bytes. Use the same permission and credential as the download. For shares, use the incoming share ID. For mailbox attachments, the message view lists the hash of each decoded attachment and the attachment download route accepts the same metadata parameter. Folder entries report aggregate size. Records and folders have no binary file digest. Draft uploads become hashable once committed.

JavaScript exposes `user.files.get(id)`, `user.files.getShared(shareId)`, `user.appFiles.get(id)`, and `service.files.get(id)`. Swift, Kotlin and Dart expose `getFile`, `getSharedFile`, and `getAppFile` on the corresponding clients.

The server computes the digest on the first metadata read, streams data in bounded chunks, and stores the digest encrypted alongside its content revision. The first listing of large uncached files can take longer. If the request times out at the gateway, retry with backoff while the server finishes caching the digest. Download authorization, quota and binary response behavior are preserved. The provider has no hash-search endpoint.

### macOS Finder record editing

The first-party desktop account mount can list collections and JSON records using the existing account-scoped developer container endpoints only if the verified app's owner is the mounted account and the record-visibility setting is enabled. Collection requests may use `?finder=1` to receive `revision` and exact compact JSON `contentBytes` in addition to existing `id`, charged `bytes` and `sha256`. The optional `?finder=1` record download exports the same compact JSON bytes; normal existing responses are unchanged. Finder sends the revision when editing/deleting, uses revision zero for creation, and never changes record public/shared flags. It intentionally does not move or rename committed record identifiers; use the app's own migration workflow for those operations. See [Desktop](DESKTOP.md) for temporary-file handling and isolation.

## Selecting account files

In **Files**, choose **Select** to enter selection mode. Tap files or folders, use **Select All** for the current listing, or choose **Cancel** to clear the selection. The photo library applies Select All to the current favorites filter. Move and Delete support regular folders and files. Share grants the chosen friend access to selected files and respects protected-folder restrictions. Download uses each platform’s existing file export. Protected folders use their individual authorization flow for move and delete. If a batch partly fails, only its failed items remain selected.

On mobile, use the back control for the parent and **Folder path** for earlier ancestors in a nested folder. Long press a file to start a selection with that item. **Share** opens a searchable friend list on demand. **Keep downloaded** is available for ordinary account files. When offline, saved copies can open and uploads to known ordinary destinations can queue. Actions that require live authorization are unavailable.

### Application packages and vector graphics

Use library kinds `apps` and `vector` with `manage_app_libraries` and `manage_vector_libraries` respectively. The account manager reads application format and platform from supported package headers and shows architecture when available. Bounded IPA and archived `.app` previews read `Info.plist` in XML or binary form and show the name, version, bundle identifier and copyright. Icons come from `CFBundleIcons`, `CFBundleIconFiles` or `CFBundleIconFile`: iOS Apple-optimized (CgBI) PNGs are converted to standard PNG, and macOS ICNS files use their largest embedded PNG. APK previews read the binary `AndroidManifest.xml` and `resources.arsc` for the package name, version and default-language label, and use the highest-density PNG or WebP launcher icon. AAB previews read the same fields from the base module's aapt2 protocol-buffer manifest and `resources.pb`. An adaptive icon is composed from its colour or bitmap background and bitmap foreground. Bounded APK and AAB previews report the native architectures present in the archive. Installers and executables always download as the original files. The preview never runs them. Unarchived application directories, DMG previews, vector-only adaptive icon layers and older ICNS image types are outside the current support.

SVG and SVGZ downloads preserve the original source. Web and desktop render a sanitized, scalable SVG subset. Native uses a bounded PNG rendition of the same sanitized preview. Files using unsupported SVG features remain available through the normal download path.

### Models, spreadsheets and presentations

- `models` with `manage_model_libraries` provides orbit, pan, zoom and dimension inspection for OBJ, text or binary STL, and ASCII PLY meshes. The shaded preview samples complex meshes and omits materials and animations. It never follows OBJ material links. The original model remains available for download.
- `spreadsheets` with `manage_spreadsheet_libraries` previews CSV, TSV and visible XLSX worksheets in a grid. The preview shows up to 200 rows and 40 columns. It displays cached values and can switch to formula source and never recalculates a formula or follows an external connection. XLSX numbers use the cell's number format: dates and times (1900 and 1904 date systems, English month names, ISO dates for the locale-dependent built-in date formats), elapsed times, percentages, decimals, thousands separators, scaling, scientific notation, currency symbols, literal text and separate negative and zero sections. Conditional formats, fractions and digit patterns split by text show the plain value. Cell styling, charts, other workbook formats and spreadsheet editing are outside the current support.
- `presentations` with `manage_presentation_libraries` opens PPTX files in document slide order. The preview shows slide text and a simplified layout for positioned text and embedded PNG or JPEG images. Speaker notes from the linked notes slide are available separately. The original file retains themes, fonts and other unsupported content. The preview ignores links, macros and external images.

## Ordinary account library archives

Export a library from Files or request `GET /account/files/folders/<library-id>?libraryArchive=1` as its signed-in owner. Restore the archive by uploading it in Files or copying it into an ordinary account folder on the Finder WebDAV volume. The final filename sets the library name. For example, `Travel.2026.library` creates `Travel.2026`. The importer ignores older embedded library names and new exports omit them. The manifest preserves the version, library kind, stored members, original item names, sizes, SHA-256 digests and favorites. Choose a unique destination name. An import never overwrites an existing file or folder. The archive is limited to 32 MiB and 256 items. Secure and hidden folders, delegated clients and app containers are excluded from library import. Finder export still requires Files on the dashboard.

SVG, CSV and TSV support bounded source edits while retaining the existing library association. The text-read endpoint returns a SHA-256 digest that clients can pass as `baseSha256` when saving. The API returns HTTP 409 when the original changed.

## 1.10.0 preview and editing additions

Embedded GLB previews use material base colors and alpha. Self-contained text glTF 2.0 files (`.gltf` with base64 `data:` buffers and images) are repacked in memory and previewed exactly like the same GLB. A `.gltf` that refers to separate `.bin` files is refused with a message asking for an embedded file or GLB; separate texture files are skipped and the model previews without them. The dashboard's 3D library upload picker now offers `.glb` and `.gltf`. Small models can play sampled local node translation, rotation, and scale from the first supported animation. The preview does not load external resources. Textures, physically based shading, skinning, morph targets and cubic spline animation are outside the preview.

SVG XML files use the same sanitizer and rasterization as SVG. Local clip paths are supported. SpreadsheetML 2003 XML workbooks can be previewed as `.xls` or `.xml`, including sparse cells and unevaluated formulas. Binary Excel 97–2003 `.xls` workbooks show visible worksheets with cached values (no formula source), and PowerPoint 97–2003 `.ppt` and `.pps` decks show slide text in order. Encrypted files, Excel 5.0 workbooks, macros and embedded objects are not read. Keynote `.key` documents show the first-slide image Keynote saves inside the file; other slides are outside the preview. CSV and TSV offer a small cell editor alongside the full text editor. Text presentations use the `.slides.md` extension with a `---` line between slides. The existing conditional text save handles those decks. PPTX previews render simple solid shape and text colors. Full binary workbook and slide editing is still open.

### Saved file availability

The local copy list is scoped to an account and folder. A foreground save or removal takes precedence over an older read. After the operation, any background refresh that arrived during the write prompts a fresh read. Index entries are hints for showing availability. Expiry, file length and content hash are still checked, and opening a copy requires a valid session and lease. A raw file or photo can be saved without scanning every rendered document. The shared rendered-preview quota still applies wherever page data is retained.
