# X-Center ID integration

Use OpenID Connect Authorization Code with PKCE S256. Register an HTTPS callback in the developer portal, then add the requested public TXT record for that host. Activation returns a unique client ID and one-time client secret. Store the secret on the application's backend. Perform code exchange server-to-server and validate the issuer, state, nonce, audience and signatures using a maintained OIDC client. Never ship confidential credentials in JavaScript, iOS or Android app bundles.

Request `openid` for a stable app-specific subject and standard profile. The `profile` scope remains supported for compatibility. Request `age_range` for the self-declared child, teen or adult band, and `email` to prompt the user to choose a verified address or an available Hide My Email alias. Identity is available through the UserInfo endpoint returned by discovery. Email and age range are optional unless the app owner marks them required under Developer apps → Permissions. Use the validated issuer and subject to associate an app account. Never treat the age band as proof of age.

A developer registration describes the app and verifies control of its callback domain. It does not grant its backend access to another app. Request `app_data` for data operations and use the supported records API. The account owner controls read grants in X-Center ID. Revoking a developer app disables client lookup and subsequent data access. Revoking a user grant blocks subsequent cross-app reads. A recipient may retain copies already imported.

The two sample sites use independent confidential clients and separate datasets. They demonstrate actual OIDC signin, pairwise subjects, app-local notes, owner-controlled read grants, and a shared folder scoped to the user's sample data. Use fictional values in both apps.

The account manager supports timed data access and access until explicitly revoked. This applies to data-sharing permissions. OIDC tokens retain their short expiration. The sample clients can sign out independently of X-Center ID and save notes with a title, text, date and tags. They can delete their own records and their own new shared notes. Notes received from the other app are read-only.

## Linking and developer branding

The developer dashboard manages registration branding and revocation. App icons are uploaded as PNG or JPEG and re-encoded by X-Center ID. The link screen displays the originating account, the registered callback hostname, app icon, developer name and requested permissions. SSO can reuse a linked app grant while an X-Center ID session is active. Unlinking removes app sharing grants and disallows tokens from previous links. Data previously retained by the relying party remains governed by that app's retention policy.

Native registrations accept verified HTTPS App Links or Universal Links. These are public clients using PKCE. Confidential website clients still receive backend-only credentials. The Expo component can render username and email-code inputs for an authorized adapter, or use the system authentication browser. Native relying-party email sign-in needs its own client-bound authorization exchange before it can use email directly.

Optional scopes are individually selectable on the link screen. A linked app requesting new scopes uses **Authorize permissions**, while previously granted scopes remain available. Unlinking removes the app from the account's Permissions directory until the user links it again. An isolated HTTPS browser run verified token scopes, incremental approval, rejection of a previously issued token after unlink, and the directory entry returning after a fresh link.

Registration and app editing accept up to eight exact HTTPS callback paths on one verified origin. Changing an active app's verified origin requires a new registration. The developer name is managed centrally under Profile. An active app with a public GitHub repository is eligible for a developer verification request; administrators review the repository and ownership separately. App verification is an independent administrator action. Editing a verified app profile returns it to unverified status. Administrator storage limits range from 1 MB to 1 GB, gate new uploads, and preserve existing files when lowered.

Unlinking invalidates the stored authorization grants and removes data-sharing grant entries involving the app. Both the sample and registered-app permission APIs hide entries involving a disconnected app and reject new grants for it until the user links it again. Initial sample grants retain their existing first-use behavior.

New signup checks a chosen username before creating WebAuthn registration options and uses it as the credential's user name and display name. Successful enrollment temporarily reserves the username to the account for 24 hours, and profile completion fixes that username to the account. Existing password-manager entries remain under the platform's control. The app can change its own passkey labels.

Hosted consent grants requested private app storage automatically. Cross-app collection access and accepted friends are separate opt-ins. Email remains a verified-address or alias choice. Changing the verified developer name removes the developer badge until re-review and leaves the app and personal verification statuses independent. The app-specific identifier is required for OpenID Connect. When an already linked app requests a new scope, the same flow uses an Authorize permissions heading and shows the additional access. Previously declined scopes stay declined until a new link. Verify the browser flow against an isolated issuer before deploying.

Every linked app gets the standard profile from OIDC UserInfo with an `openid` access token. This includes the display name, given name, family name, preferred username, and a picture URL when a photo exists. The picture URL requires the same Bearer access token. Fetch the image bytes with authorization, then display them through the app. The endpoint does not publish a user's photo to anonymous visitors. Email, self-declared age band, and app records retain their separate permission controls. The standard profile does not expose exact birthday. Applications should read UserInfo after sign-in rather than assuming the ID token contains all profile claims.

App branding comes from the active registration whenever the dashboard loads or refocuses Permissions. Linked apps use the current name, icon, description, and verification status, without relinking. Editing a verified registration still returns it to review. The account dashboard, friend profiles, and admin account views display verification and administrator roles separately. Public profile responses include the positive `verified` and `admin` flags only when a public profile already exists. Linked clients can render the positive `xcenter_verified` and `xcenter_admin` UserInfo claims. These display fields do not grant administrative access.


## App permissions and friend import

An app owner can mark `email` or `age_range` required in its Permissions settings. Include each configured scope in authorization requests. The issuer rejects a request that omits a required scope. The user can cancel sign-in or choose a verified address. Personal verification, app verification and developer verification are separate.

Request `friends` and accept the optional consent control for `GET /v1/profile/friends`. It accepts an access token for the linked registration and returns `{"friends":[{"username":"example","sub":"pairwise-subject"}]}`. Only accepted, available friends are listed. A friend who has not linked the same registration has no `sub` field. A returned subject equals that friend's OIDC subject for this client ID. Use issuer and subject for matching. Unlinking or declining this permission during renewed consent ends access. The app can use `prompt=consent` to renew or remove its friend-list grant.

## Persistent linked-app sessions

Registered relying parties can request `offline_access` with `prompt=consent` in the secure system sign-in browser. **Stay signed in** authorizes a refresh token with a rolling 14-day idle lifetime. Access tokens remain valid for 10 minutes. Refresh uses the original client, current account and current grant. On success it consumes the prior refresh token and renews both the refresh token and consent deadline. Reuse of a consumed token revokes the grant. Unlinking ends refresh and data access. Adjusting required claims may require a new consent flow. Dashboard sign-in remains a separate 12-hour session.

Use an authenticated backend for confidential clients and OS-backed storage for public native clients. Refresh on foreground or protected activity when close to access expiry. Serialize refresh and replace credentials atomically. Keep a separate product session and stop refreshing while the user is idle. Sensitive token traffic stays inside discovery-approved endpoints.

## Returning apps and device sign-in

Interactive browser authorization asks users to confirm access for previously linked apps and shows the current grant. Refresh-token exchange remains noninteractive. On the account manager's per-app Permissions page, optional sign-in grants can be changed independently of cross-app collection access. Required profile, app storage and developer-required claims stay visible. An email address can be restored only while the previously selected address is still available. Users can choose a different address during consent.

Hosted authorization uses the active X-Center ID website session and opens directly to consent. The account row shows the avatar, display name and username. It opens a dedicated chooser on demand, including when a private app denies access to the active account. The chooser can select another saved browser session or add an account if fewer than three are saved. Switching returns to the same app authorization and recalculates permissions for the selected account. Explicit OAuth reauthentication requirements still apply.

While the website checks a sign-in continuation, a static activity indicator and a consent-shaped skeleton occupy the first two loading stages. Only recognized issuer paths are eligible. The browser checks the live session and returns directly to the interaction after sign-in. Account home, cached profile and update prompts stay out of that transition.

Cancel submits a denial to the issuer. Before sign-in this uses a same-origin POST bound to the interaction cookie. During consent it uses the existing decision form, including when a required field is empty. The issuer sends a 303 to the registered callback with `error=access_denied` and the original state. Browsers follow it immediately. Only clients displaying the redirect body see the recovery link. A scanning device exits review while the original browser picks up the result. The sample apps consume the pending attempt and redirect home on cancellation without exchanging a code or changing any grant.

Device approval is a fallback for input-constrained devices, typically TVs. Active confidential registrations start a five-minute [OAuth device authorization](https://www.rfc-editor.org/rfc/rfc8628.html) request. The confirming device opens `/device?code=XXXXXX` or enters the same code at `/device`, matches the displayed app and code, and approves linking or sign-in on the issuer. The native account manager's Devices page scans issuer QR links and opens a native confirmation using its current account.

The device user code is independent of the secret device code returned to the authenticated backend. Verification submissions are throttled. Token polling requires the same registered backend credentials, and a device code can be redeemed only once. The backend validates the ID token with its saved transaction nonce. App-specific pseudonyms stay stable across browser and device routes. Confidential clients receive a directly computed app-bound subject from the account claims because the provider's built-in pairwise Device Grant metadata requires different client-authentication methods. Public native clients continue to use verified HTTPS callbacks with the secure sign-in browser.

### Private apps and client secrets

The developer portal's app management page can restrict sign-in to an allowlist. The owner always has access. Developers grant access by X-Center ID username or choose a friend. If requests are enabled, an authenticated user can request access from the denial page. Denial and membership removal apply to new and existing app authorization. Approving access allows the user's next sign-in and does not grant their data automatically.

Confidential app owners can rotate or revoke the OAuth client secret after confirming identity. Rotation immediately replaces the sole active secret. Revocation stops confidential client authentication and regeneration retains the existing client ID. Copy a new secret when it is shown and update the app backend. This credential is separate from database keys. Existing account sessions and access-token expiry are separate from client authentication.

A linked app's email address is read-only at sign-in. The issuer shows the previously selected address while it is available. To choose a different address, first unlink the app, which deletes the user data it saved in X-Center ID, then link it again.


### DNS-free registrations

Developer Apps can activate a confidential backend without public DNS. Use an exact HTTP loopback callback on `127.0.0.1` or `[::1]` with an explicit port for local browser use. A remote self-hosted installation without DNS can use the device authorization flow with the same backend credential. Store the secret only on the backend. The issuer labels this registration **Unsecure app**, defaults it to private, and keeps its identity separate from DNS-verified apps. It cannot receive a verified app badge or provision its own service database.

The source publisher controls who can read its shared collections. **Secure apps** is the default and requires DNS activation. **Verified apps only** additionally requires administrator verification. **All apps** lets local or custom-hosted apps request hosted collection access after showing an explicit warning. Each grant still requires the owner’s approval. The current trust setting, registration status and grants are checked on reads.

App linking displays **App developer** and **Signing in as** as separate sections and keeps each badge in its own section. Administrators can verify a registered developer directly, including from the account detail page, without waiting for a self-service review request. Developer app access settings show friends, approved users and pending requests as rows. Searching an exact username can add another account without listing unrelated users publicly.

Account handles use 3–24 lowercase letters, digits, underscores, dashes and interior dots. Leading, trailing and consecutive dots are rejected to keep each handle routable as a mailbox address. Existing reserved names and private mail aliases remain protected. Third-party apps should store the issuer and subject as the stable identity.

### Administrator callback approval

In Administration → Registered apps, select **Approve callback URLs** after independently verifying that the developer controls every listed HTTPS callback. This approval is tied to the exact pending registration and callback list. A callback change removes the approval. The developer sees an approval notice and can activate the registration and claim credentials after confirming their identity. Confidential clients receive their client secret once. Public native clients receive the client ID for PKCE and still need OS-level link association. Administrators do not see the credentials. Callback approval is independent of the app verification badge and service database eligibility.

## Approve app authorization from another device

The standard sign-in page shows the registered app name and icon when an app initiates sign-in. Its **Sign in on another device** button replaces the sign-in form with a QR code and six digits while keeping the same background. Open the QR link or enter the digits in **Devices** on the approving device. That opens the review directly. The review identifies the app and account and requires an explicit decision. Switch on **Also sign in on the original device** to save the account there as well. The switch starts off.

The ticket expires after three minutes or with the issuer interaction, whichever comes first. Numeric lookup is rate-limited. The issuer checks the approving account session, same-origin confirmation and exact pending request before accepting a single-use approval. Only the original browser can recover the result through its issuer interaction cookie. It returns to the registered callback with the original state and PKCE challenge. The SDK's exchange stays the same. Existing OAuth device authorization for TVs and consoles keeps its own confirmation flow.

## Account activity

Open **Sign-in & security** and select **View activity**. Recent account events include dashboard sign-in, app linking and unlinking, and permission changes made through the issuer. Events show the app or device label, timestamp, and scopes added or removed where available. Account owners see up to 100 events from the previous 90 days. Older events are evicted on new activity, and account deletion removes its activity. The log never includes tokens, addresses selected during consent, request payloads or stored records. Activity starts with this version.

## Sign out of connected apps

From **Apps**, request **Sign out of connected apps** and confirm with a passkey when needed. X-Center ID revokes outstanding access tokens, refresh tokens and authorization codes for the current account's connected apps. The action preserves the app links, stored data and current permission choices. The next sign-in uses the same registered callback. An app that maintains its own independent session or offline cache can stay visually signed in until it checks X-Center ID or expires its own session.

### Choose where to sign in

The same sign-in page offers QR for dashboard sign-in and **Add another account**. In those flows approval saves the account on the originating device, subject to the three-account limit. In an app flow, optional dashboard sign-in is applied at callback pickup and also respects that limit.

The native account manager scans either issuer approval link or looks up the same six-digit code. The requesting client completes sign-in through its original authorization callback or the dashboard’s state-bound native session exchange.

## Approve from the signed-in native app

The Devices screen uses the same QR scanner and code field to show a native review for X-Center ID sign-in, app authorization and TV device login. The signed-in account is shown with the destination and the current permissions. Approving an app can optionally save the account on the requesting device. Approving a TV completes its existing device grant. App and TV permissions are checked by the same issuer logic as web consent.

The first-party account manager sends its native session token to the review endpoint. The endpoint issues a short-lived, single-use review handle tied to that session and request. Numeric and TV lookups have per-account limits. A preview does not approve anything. The server rechecks availability and consent at submission and keeps TV redemption client-bound. Older installed versions can still use the existing browser handoff.

## Passkey autofill

Compatible browsers suggest saved X-Center ID passkeys in the username field via WebAuthn conditional mediation. Choosing a passkey uses the same verification and continuation as explicit sign-in. The browser controls the suggestions and user verification. Browsers without the feature can use the passkey button. Switching sign-in methods cancels conditional mediation. Autofill and explicit passkey challenges use separate short-lived cookies.


## Verified-app email eligibility

In **Developer Apps → Permissions → Email address eligibility**, verified active apps can independently require an active verified address, exclude X-Center ID mailboxes, or exclude Hide My Email addresses. Enabling any restriction makes the existing OAuth `email` scope required. Apps already requesting that scope can change the policy in the portal without editing their OAuth code. Both ordinary and premium Hide My Email addresses are covered. An active external address means it is still verified on the user's X-Center ID profile. External mailbox deliverability is outside the identity claim.

The **Require users to share an email address** setting decides whether users can proceed without sharing an address. It uses the existing `requirements.email` key. Verification remains required for personal addresses offered by consent. Eligibility restrictions also make sharing mandatory.

Consent shows the app's requirements in a compact notice and enables approval once the user selects an eligible address. Hide My Email always requires an explicit selection. When no address qualifies, the notice offers an **Open X-Center ID profile** button that opens a separate tab on the web. After verifying an eligible address, restart authorization from the app. A linked account can share a replacement through the normal authorization process. If its selected email stops qualifying, the issuer refuses renewal and use of that app's affected credentials. Replacement revokes the previous grant's credentials and keeps the link and app-specific `sub`. Hosted records and external application databases remain intact.

An ineligible address pauses access under the existing grant. UserInfo returns HTTP 401 with OAuth `invalid_token` and refresh returns HTTP 400 with `invalid_grant`. Both report `email_reauthorization_required` as the OAuth error description. That refresh rejection does not consume the credential. The same still-valid grant resumes if the original address is verified again on the same account or the developer changes its eligibility policy. SDK clients expose this state through `connectionStatus()` so Account Overview can show reauthorization while the product retains its session.

External apps should match accounts by validated issuer and `sub`. After interactive authorization, fetch UserInfo and update the verified email on that existing account within a transaction. Handle email uniqueness conflicts explicitly and preserve the original user's data. An invalid refresh or rejected API token should initiate interactive authorization. The app controls its own external session and must check issuer credentials before allowing continued access that depends on the verified email.

The supported configuration keys are `deny_removed_email`, `deny_xcenter_email`, and `deny_hide_my_email` under `requirements`. A verified app can save a policy without changing its registered client ID. Loss of app verification clears the extra restrictions.

## Username sign-in and email codes

The username check returns whether email is available without sending a message. The account holder chooses a passkey or explicitly requests a code. A username-specific passkey request limits the browser to credential IDs registered to that account. The separate passkey autofill flow can still choose any available saved account.

Sign-in & security has two independent **Email sign-in codes** and **Send email to sign in** switches, both off by default. Previously opted-in accounts retain received codes only; they must explicitly enable incoming email. Enabling requires an explicit choice of one verified address after passkey confirmation. The selected address is the sole eligible address for both delivery of an OTP and incoming-email sign-in. Disabling, changing the selection, or removing or transferring the address invalidates a pending challenge. The account’s own X-Center mailbox and aliases are ineligible. An independently controlled, verified X-Center mailbox can be eligible.

After username lookup, the sole available method starts immediately. With multiple methods, the dedicated choice step allows a passkey, received code, or prepared email from the selected address to `verify@mail.xcenter.it`. The prepared subject distinguishes sign-in from ownership verification. It contains a 256-bit random proof (43 base64url characters). The inbound listener validates the exact selected From address, existing verified ownership, signed subject and full body with strong exact-domain DKIM. It requires DMARC pass where a policy exists, permits DMARC none when the signature is independently valid, and rejects authentication failures. Authenticated local submission checks sender ownership and the same proof. The originating browser or native app automatically completes the request by polling with a distinct high-entropy ticket. The email proof alone cannot redeem a session.

Both methods have a five-minute expiry, one request per minute and at most three issued requests per account per UTC day. A new request replaces the previous challenge. Six-digit codes expire after three incorrect entries. A total of five incorrect code entries across requests and days locks the account. The counter persists across service restarts and successful email authentication. Verified passkey sign-in or administrator recovery clears the failure count and an email lock without resetting the daily request allowance. An administrator lock remains distinct and cannot be lifted by passkey. Existing sessions are restricted while locked, and support remains available. The daily count includes failed delivery reservations and incoming-email requests.

First-party routes: POST `/account/login/username` discovers choices, POST `/account/login/request-code` sends a code, POST `/account/login/code` verifies it, POST `/account/login/incoming` creates the prepared message, and POST `/account/login/incoming/check` consumes the approved sign-in or reports pending. POST `/account/security/email-codes` takes `{enabled,address,method}` where method is code or incoming and requires passkey-confirmed identity. Email-created sessions do not satisfy recent passkey confirmation, including when transferred to native. Registered third-party apps continue to use hosted OAuth.
