# Library interaction fixes and cross-platform links

Introduced in X-Center ID 1.9.8, mobile build 53.

## Libraries and native previews

The follow-up addresses user acceptance findings from 1.9.7:
responsive selection actions, native Share and Move dialogs,
searchable friend selection, editor keyboard accessibility,
native PDF gestures, landscape photo alignment and bounded
high-quality photo caching.

iOS uses PDFKit for continuous native PDF viewing. Android
uses a PdfRenderer-based document view with a bounded bitmap
cache. Android does not provide selectable PDF text.

Finder requires an explicit successful API upload receipt.
Temporary upload probes are not committed files and must not
be promoted into stored files by a successful-looking MOVE.

## Application URL protocol

The xcenter-id custom scheme is registered for desktop,
iOS and Android.

Examples:

- xcenter-id://
- xcenter-id://files
- xcenter-id://devices
- xcenter-id://settings
- xcenter-id://device?code=ABC123
- xcenter-id://open?url=<encoded supported HTTPS URL>

Desktop authorization notifications require explicit user
interaction before opening the review. Native supported
authorization requests use the authenticated review interface.

Browser-dependent OAuth interactions retain browser fallback.
No authorization is automatically granted.

The custom scheme does not establish trusted HTTPS domain
ownership or transparent interception of every HTTPS link.
The application must never become the default HTTPS browser.

## Authentication compatibility

Both authnjs-dashboard and xcenter-id are supported by the
native authentication callback implementation.

Callback routes:

- session
- reauth
- folder-approval
- passkey-cleanup
- device-review

The initiating transaction selects the callback scheme.
Existing state, PKCE, confirmation ticket and account-binding
checks remain necessary.

The centralized default in apps/dashboard/src/native-callback.ts
remains legacyCallbackScheme.

A future migration should select publicCallbackScheme for
new authentication attempts, not remove legacy compatibility
or rename persistent account storage keys.

## Incoming documents

iOS has an additional native document receiver alongside
Expo Sharing. It only accepts legitimately accessible
OS-delivered file URLs, not arbitrary local paths embedded
in public application links.

The receiver copies one incoming document to bounded private
cache storage. Upload still requires an authenticated user,
eligible destination and explicit confirmation.

LiveContainer guest forwarding remains subject to verification.

## Verification

TypeScript, JavaScript syntax and Swift parsing preflight
passed before release preparation. Native compilation,
physical-device behavior, both callback protocols, Finder
upload persistence and browser authentication remain subject
to verification.

See ACTIVE_TASKS.md for the outstanding acceptance and
historical review work.
