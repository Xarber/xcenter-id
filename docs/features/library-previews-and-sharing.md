# Library previews and incoming sharing

Development version 1.9.7.

## Library viewers

The web and native library viewers provide fullscreen previews,
inline renaming and text editing. Code previews use non-executing
syntax highlighting.

Native specialized library previews use pushed file navigation
routes. Photo and video libraries retain their media viewer.

## PDF previews

Web PDF media uses a same-origin framing exception in the
dedicated identity proxy. Other responses retain the default
anti-framing policy.

Mobile PDF previews download authenticated media into temporary
private cache storage. PDFKit and PdfRenderer render one page
at a time. Documents are limited to 128 MiB, with a maximum
target rendered dimension of 2000 pixels.

External download remains available as a fallback. Rasterized
mobile previews do not provide selectable PDF text.

## Incoming sharing

Expo Sharing supplies incoming file payloads. The account
dashboard presents a destination picker before starting the
existing chunked upload protocol.

The picker excludes app containers and protected folders.
Library compatibility is estimated client-side, with server
validation remaining authoritative.

The initial integration supports one file per operation.
iOS extension signing and App Group support require validation.

## App-container mutations

Account dashboard users may rename and delete eligible existing
files, but cannot create or overwrite application-owned files,
create application folders, or modify file contents.

Authorized application operations and developer database-record
management are separate from these dashboard permissions.

## Verification

Standalone automated tests, native runtime testing and historical
code reviews were deferred in this batch.

Finder operation correctness and sideloaded sharing compatibility
remain outstanding.

See docs/ACTIVE_TASKS.md for deferred work and deployment evidence.
