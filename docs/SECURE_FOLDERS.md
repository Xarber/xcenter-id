# Secure folders

## Threat model and release gate

Folder locks add a server-enforced authorization boundary within personal Files. Protect each folder and its descendants from other account sessions, delegated file tokens, and stale friend shares. Direct links, directory lookups, metadata, upload completion, moves, and recursive deletion must all enforce the same boundary. A user who deliberately moves an item out of a secured subtree makes it an ordinary file again. Already downloaded files cannot be recalled.

Use an independent user-verified WebAuthn credential for each passkey folder, with its own enrollment identity and a separate credential store from account sign-in. PIN folders store a salted, server-peppered scrypt verifier and enforce a persistent retry delay. Hidden phrases are account-scoped keyed lookups, and reveal only a way to open the existing lock. Hide detection should not reveal a nested folder through a locked ancestor. Folder unlocks are short-lived and scoped to the signed-in browser session or the trusted first-party native account session, independently. File encryption at rest continues to use the service key. The lock does not provide end-to-end encryption or protect against a compromised server.

Compatibility is a security boundary. Do not let an older file server that ignores the folder lock tables read a database where these locks can be created. Before enabling the feature in production, update every API process that serves the production file database, or block its file routes. Retain only a folder-aware rollback with lock enforcement still active. Verify isolated account-session and delegated-token paths before a production rollout.

## Use and behavior

In Files, select **New folder**, enter its name, turn on the lock beside the creation controls, and choose a PIN or folder passkey in the dialog. PINs accept 4–12 digits. Use at least six for a stronger PIN. A folder passkey has its own credential ID, user handle, and label of the form `<username>-sf<folder ID>`. It cannot sign in to the account. Username sign-in lists only the account’s login credentials. Folder registration asks the authenticator for a non-discoverable credential. A browser or password manager can still surface a discoverable credential in its username-free sign-in picker. The browser relocks a folder when navigation exits its tree. Open subfolders or return to an ancestor inside the same secure tree to retain the unlock. Closing the page sends a final lock request. If the browser terminates without sending that request, the unlock expires after 15 minutes of inactivity. Nested ordinary folders inherit protection. A nested secure folder has its own lock.

Open **Secure folder settings** beside Upload to hide or unhide the folder, replace its passphrase, change its PIN, rename it, or delete it. Settings and folder mutations require the folder to be unlocked. Passphrases use 8–160 characters. Type that phrase in **New folder** to reveal the folder in its parent. The browser cancels the draft when the phrase matches, and opening the revealed folder still requires its PIN or passkey if locked. Leaving a revealed hidden folder hides its entry again. The phrase is case-sensitive and trimmed. Multiple hidden folders can use different phrases. Hidden content contributes to **Other** storage and is excluded from the visible sizes of its ancestor folders.

The native dashboard shows the folder icon and a warning before opening the website. Hidden folders must be revealed again in a separate browser session. Delegated file APIs never receive the folder or its descendants, even when the owner’s dashboard is unlocked. Moving a file into a protected subtree revokes any existing friend share to it.

Deleting a secure folder deletes its server-side credential in the same transaction. Recursive deletion collects all affected folder credentials. Changing the lock or converting to a regular folder revokes the previous credential. See [credential cleanup](#credential-cleanup) for password-manager behavior. There is no folder passkey or PIN reset. Keep the PIN or authenticator before storing the only copy of a file.

## Verification

Run the account-files suite for session isolation, recursive mutations, direct metadata and file access, hidden accounting, PIN retry cooldown, delegated uploads, and share revocation. Exercise browser enrollment and assertion with a virtual authenticator, including the credential label and deletion. A virtual authenticator does not validate physical FIDO keys or password-manager cleanup on installed devices.

## Rollout

An account file service creates the lock table and enforces any existing locks on startup. The `.secure-folders-enabled` marker in the service state directory enables creation in the production account service. Leave it absent while staging and switching every HTTPS file route to folder-aware code. Verify that legacy dashboard and sample processes sharing the state are unreachable, then enable creation. Keep an independent folder-aware rollback with the last dashboard bundle if required. The SMTP and IMAP listeners do not serve account files. Treat the state marker as durable after enablement and preserve it in deployment configuration or backups.

## Changing the lock or converting a folder

Open the folder settings beside Upload in personal Files. **Change PIN / Passkey** replaces the current lock after the folder is unlocked. Register a fresh passkey or set a PIN, then unlock the folder with the new method. A replaced passkey is removed from the server and compatible browsers are asked to remove it from the credential manager. The folder ID, contents, and hidden passphrase stay the same.

Open a regular personal folder and choose **Make secure** to add a lock in place. Existing file shares anywhere under that folder are revoked as part of the change, and connected apps immediately lose access to the subtree. **Make regular** removes the current folder's lock and hidden phrase after confirmation. It leaves separate locks on secure subfolders and does not restore revoked shares. Connected apps with file access can reach files that become ordinary. App containers are outside this feature. The first-party native dashboard now presents these settings itself, including PIN creation/unlock and lock changes. Passkey enrollment and approval use the system-browser handoff; the return ticket is short-lived, one-use and bound to the initiating native session and folder. After approval, native Files opens the actual folder, never transfers the web cookie or unlock to a third-party app, and requests relock on exit. The independent inactivity expiry remains the fallback if the app is killed or connectivity is lost.

## Finder mount

The first-party macOS desktop mount has an independent, session-bound, in-memory authorization scope. The issuer authenticates its account cookie and mount secret on every request. PIN and passkey approvals are tied to that scope, and secure folder rename and delete approvals are one-use and bound to the destination or deletion action. Existing browser unlocks do not unlock a Finder mount. Hidden-name lookup is scoped to the requested parent and rate-limited. The legacy read-only Finder route and delegated application routes still exclude all secure folders.

A mounted filesystem necessarily exposes currently authorized content to local processes running as the same macOS user. Finder does not reliably report departure from a folder tree. The desktop client supplies a lock/remount action and disconnects the volume at secure approval expiration, account change or sign-out to clear filesystem caches. Files already copied elsewhere remain outside the lock. See [Finder access](DESKTOP.md#secure-and-hidden-folders).


## Credential cleanup

The removal of a sign-in passkey, self-deletion of an account (including all its folder credentials), and authorized folder delete/lock replacement return only the credential IDs actually revoked. The browser calls WebAuthn `PublicKeyCredential.signalUnknownCredential` for each. For native and desktop operations, the account manager opens the trusted HTTPS cleanup page in the system authentication browser with a one-use, five-minute random receipt. No account bearer, cookie or private key enters this URL; the receipt is in the fragment, exchanged with an exact-origin POST and removed from the address bar. Finder deletion uses the same receipt. The last remaining account passkey cannot be individually removed.

If a password manager presents an unknown credential on a valid sign-in challenge, the issuer tells the browser to signal its removal, but never signals removal for a still-registered folder credential or a valid credential belonging to another account. Successful passkey sign-in also reconciles the authenticated account's complete accepted-login credential list with supporting password managers using the exact account user handle; folder handles are independent.

The [WebAuthn Level 3 signal API](https://www.w3.org/TR/webauthn-3/#sctn-signal-api) is a request to the authenticator/password manager, not authority to erase local secrets. A browser can lack the API, a manager can ignore it, and a device that never reconnects cannot receive it. Administrative remote deletion cannot erase another person's device directly. The interface explains manual removal when the API is unavailable; even a successful signal does not prove physical or synchronized copies are gone. Server revocation is authoritative regardless. Physical Apple Passwords, third-party manager and external FIDO key cleanup still need testing.

## Concurrent PIN operations

PIN derivation shares the bounded asynchronous work pool with Internet Accounts. It uses the original pepper, salt and verifier format. New requests receive a temporary busy response when the pool and queue are full. No database transaction spans derivation. An unlock rechecks the exact session, current salt and lock, hidden reveal, parent access and approval before applying the latest failure count in a short write transaction. Leaving, resetting or locking a folder invalidates pending checks for that scope. A stale completion cannot grant access, update a replacement verifier or skip the five-failure cooldown.

Exercise legacy verifier compatibility, races, injected delays and overload in `services/api/secure-folders.test.mjs`, and the account, delegated and Finder paths in `account-files.test.mjs`. These session checks supplement server-managed file encryption. They do not give a four-digit PIN the security of an independent device key.
