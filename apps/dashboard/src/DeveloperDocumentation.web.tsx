export default function DeveloperDocumentation(){
 return <section id="guides" className="xc-docs">
 <h2>Integration guide</h2>
 <p>The <a href="https://github.com/Xarber/xcenter-id-sdk/tree/testing/skills/integrate-xcenter-id">Integrate X-Center ID skill</a> guides coding agents through registration, callback verification, SDK setup and testing. It requires the official SDK and Account Overview with name, surname, username, photo and sync settings. It prefers system browser sign-in, requests Stay signed in through the hosted consent screen, and keeps secrets on the server. Provide an app icon and request only the permissions your app needs.</p>
 <p>One registered identity integration, reusable sign-in and an optional hosted application database.</p>
 <nav className="xc-actions"><a href="#register">Register an app</a><a href="#manual">Use OpenID Connect</a><a href="#install">Install the SDK</a><a href="#authentication">Secure sign-in</a><a href="#hosted-data">Hosted data</a><a href="#backups">Backups</a><a href="/docs/encryption">Encryption &amp; ADP</a><a href="/developer">Developer portal</a></nav>
 <section className="xc-card xc-pad xc-stack" id="register"><h2>1. Register and activate</h2><p>Open Apps → Developer portal. Create a distinct registration for each product. Choose Native for a public mobile client or Website for a confidential backend. Enter exact HTTPS callbacks on a domain you control, a name, icon and permission description.</p><p>Publish the DNS TXT challenge supplied by the portal, then verify ownership. Administrators can approve a callback directly when needed. Pending, restricted and revoked registrations cannot sign users in. A verification badge is separate from callback activation.</p></section>
 <section className="xc-card xc-pad xc-stack" id="manual"><h2>Connect from any platform</h2>
 <p>Install an OpenID Connect client library for your language, or use the standard HTTPS endpoints. Configure the issuer as <code>https://id.xcenter.it</code>, using the client ID and exact callback from the portal.</p>
 <pre>curl https://id.xcenter.it/.well-known/openid-configuration</pre>
 <ol><li>Generate and store a fresh state, nonce and PKCE verifier for the sign-in attempt. Hash the verifier with SHA-256 and base64url-encode it to get the challenge.</li>
 <li>Open the discovered authorization URL in the system browser with client_id, redirect_uri, response_type=code, scope=openid, state, nonce, code_challenge and code_challenge_method=S256.</li>
 <li>At the callback verify state and handle cancellation. POST the authorization code to the discovered token URL, then verify the ID token using the provider’s JWKS and your original nonce.</li></ol>
 <pre>{`POST <token_endpoint>
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&client_id=CLIENT_ID&code=CODE
&redirect_uri=EXACT_CALLBACK&code_verifier=ORIGINAL_VERIFIER`}</pre>
 <p>URL-encode every value and send the body as one line. Confidential website clients authenticate with HTTP Basic on the backend. Public native clients use their client ID and PKCE. Use a Bearer access token for the discovered UserInfo endpoint or the app data API below.</p>
 <p>Use the operating system’s secure authentication browser on native apps. Request <code>offline_access</code> by default for normal account sign-in. The hosted <strong>Stay signed in</strong> toggle collects the user’s choice, so skip a separate prompt in your app. Omit the scope for intentionally short sessions or when secure renewal is unavailable. Use <code>prompt=consent</code> when asking the user to make or revisit the choice. If no refresh token is issued, end the short session by access-token expiry. Otherwise refresh shortly before the 10-minute access token expires during active use. Save each new refresh token atomically. Its idle deadline renews for 14 days.</p>
 <p>After sign-in, fetch UserInfo and check that its <code>sub</code> matches the validated ID token. Every linked app receives the standard profile with <code>openid</code>, including the name, username and a <code>picture</code> URL when a photo is set. Fetch the image from the issuer with the same Bearer access token. In a browser, render the response as a blob URL and revoke it on sign-out. Email and age band require separate consent.</p>
 <a href="https://openid.net/specs/openid-connect-core-1_0.html">OpenID Connect specification</a></section>
 <section className="xc-card xc-pad xc-stack" id="device-sign-in"><h2>Sign in on a TV or other input-constrained device</h2>
   <p>Use the secure sign-in browser by default. When that is unavailable or difficult to use, an active confidential registration can start a device sign-in from its backend.</p>
   <p>Request a device code from the discovery endpoint, show the six-character code and the QR link, then poll for approval from your backend. The user confirms in Devices in the signed-in X-Center ID app, or on the web at <a href="/device">id.xcenter.it/device</a>.</p>
   <a href="https://github.com/Xarber/xcenter-id/tree/testing/skills/integrate-xcenter-id#readme">Device integration instructions</a>
 </section>
 <section className="xc-card xc-pad xc-stack" id="install">
   <h2>2. Add an account component</h2>

   <p>Use AccountOverview at the top of Settings. It shows the sign-in banner or the current profile and includes account management, linked-app permissions and sign-out.</p>
   <a className="xc-button xc-secondary xc-self-start" href="https://github.com/Xarber/xcenter-id-sdk">X-Center ID SDK and setup guides</a>
   <p>Choose Expo, SwiftUI, Kotlin/Compose, Flutter, or the HTML Web Component. The SDK also includes Next.js routes for Vercel and the Integrate X-Center ID skill. Other stacks can use the OpenID Connect guide below.</p>
 </section>
 <section className="xc-card xc-pad xc-stack" id="authentication"><h2>3. Complete secure authentication</h2><p>Discover the provider at https://id.xcenter.it/.well-known/openid-configuration. Use authorization code with S256 PKCE, random single-use state and nonce, and an exact registered redirect. Native clients need OS-verified HTTPS app links for their own package and signing identity. Custom schemes alone do not establish app ownership.</p><p>Never embed a confidential secret or a database backend key in mobile JavaScript. Validate ID-token signatures, issuer, audience, expiry and the stored nonce. Identify users by issuer and pairwise subject, and bind every callback and code exchange to the transaction created before authorization. Use secure device storage for your own app session. Do not send relying-party tokens to the account-manager APIs.</p><pre style={{overflow:'auto'}}>{`import { authorizeNative } from '@authnjs/expo/authorize-native';

// Your backend stores the nonce and an expiring, single-use transaction first.
const prepared = await yourBackend.beginSignIn();
const authorization = await authorizeNative({
  issuer: 'https://id.xcenter.it',
  clientId: YOUR_REGISTERED_PUBLIC_CLIENT_ID,
  redirectUri: YOUR_VERIFIED_HTTPS_APP_LINK,
  nonce: prepared.nonce,
  scopes: ['openid', 'profile', 'app_data'],
});
if (authorization) {
  // Exchange for the same client; validate the ID token against the stored nonce.
  // Consume prepared.transactionId once, then establish your own app session.
  await yourBackend.finishSignIn(prepared.transactionId, authorization);
}`}</pre><p>For reusable UI import RegisteredAppSignIn from @authnjs/expo/registered-signin. Its clientId, redirectUri, scopes, nonce and onAuthorized props use the same contract. To request additional scopes later, use promptConsent.</p>
<p>For backups and binary data, save files in the app’s own container using <code>app_data</code>. Set <strong>Browseable</strong> to let the account holder download a file from the branded folder. Verified apps can also upload private service files using a backend database key. <a href="/docs/sdk/app-container-files">App container file API</a></p>
<p>Request only supported scopes: openid, profile, email, age_range, app_data, friends, offline_access, files_read, files_write and shared_files_read. Use Developer apps → Permissions to require email or age range and include each required scope in every authorization request. Private app storage is included when app_data is requested. Cross-app permissions and Friends stay optional. With a friends access token, GET /v1/profile/friends lists accepted friends, including their OIDC subject for this registration when they have also linked it. Use prompt=consent when asking for additional access; denied scopes and revoked links must be respected by the app.</p></section>
 <section className="xc-card xc-pad xc-stack" id="hosted-data"><h2>4. Use hosted application data</h2><p>Activate your registration before requesting access to private user storage. Administrator verification enables a separate service database, public records and collection exports. Add the real product icon in the Developer Portal so users can identify it on the consent screen. The icon is optional. The service stores encrypted JSON records, not executable SQL or uploaded database files.</p><pre style={{overflow:'auto'}}>{`PUT /v1/apps/CLIENT_ID/data/posts/post_1
Authorization: Bearer USER_ACCESS_TOKEN
Content-Type: application/json
If-Match: "0"

{"data":{"text":"Hello"},"public":false}`}</pre><p>Use revision 0 for a new record. Read existing records first and send their revision in If-Match for updates and deletion. Each record is limited to 60 KB; quotas apply to the whole app and include a 1 KB metadata allowance plus reader ACL overhead. Capacity is a logical quota, not a reservation of physical disk space. GET lists return at most 100 records with nextCursor.</p><p>Anonymous read-only endpoints use /public/apps/CLIENT_ID/data/COLLECTION. Only records explicitly saved with public:true appear there. Public IDs are opaque and differ from private IDs. To withdraw a public record, save it as private or delete it through the authenticated endpoint.</p><p>For app-to-app access, a publisher enables its shared collections. The requesting app opens Manage app storage or Manage sharing requests, selects a source app and collection, and enters a title and optional identifier, description and icon. Each user explicitly approves those requests. Such grants permit reads of that user's records only, never writes or access to the app-owned backend namespace.</p><p>Private messaging can use readers:["recipientUsername"] on a record. Every recipient must have linked the same app. Recipients can list and read shared records but cannot modify or delete the sender's record. Updating readers revokes access. A shared record uses an opaque ID for its recipients. Cross-app grants apply only to the user's own authored records, not incoming private messages.</p>
<p>Users can independently publish selected name fields from Profile → Public profile. Nothing is public by default. Birthday and verified email addresses are excluded from public profiles.</p></section>
 <section className="xc-card xc-pad xc-stack" id="backups"><h2>App backups and restore</h2>
  <p>Enable backups and a compatibility version under Manage app storage. Select all records, specific collections or exact record IDs. You can also include all files, Browseable files, only Browseable and Editable files, or none.</p>
  <p>The account owner can create backups manually or separately allow the linked app to manage them. Each backup returns an ID and SHA-256 fingerprint. To restore, the app can request confirmation and open the account’s Backups page. Restores require the same policy and version.</p>
  <a href="/docs/sdk/list-app-backups">Backup methods and examples</a>
 </section>
 <section className="xc-card xc-pad xc-stack" id="app-access"><h2>Private apps and peer connections</h2>
  <p>Enable private access in the app’s management page to restrict sign-in to an allowlist. Developers can add users by username or accept access requests. This controls who can sign in. Users still choose their data permissions.</p>
  <p>Verified apps can opt in to PeerJS signaling. Peers in one registration can only discover and connect to peers in that registration. Discovery is opt-in per peer. <a href="/docs/sdk/stock-peerjs">PeerJS connection reference</a></p>
 </section>
 <section className="xc-card xc-pad xc-stack" id="mail-and-storage"><h2>Mail and storage administration</h2>
  <p>Use an independent mail-client password for IMAP and SMTP. Spark and other clients can discover Archive, Drafts, Junk, Sent and Trash. The Node SDK provides TLS connection options for standard mail libraries.</p>
  <a href="/docs/sdk/mail-client-options">Mail client integration</a>
  <p>Administrators can change account and app service storage defaults together with the set of accounts or apps affected. Custom limits stay in effect until reset.</p>
  <a href="https://github.com/Xarber/xcenter-id/blob/testing/docs/STORAGE_DEFAULTS.md">Storage administration API</a>
 </section>
 <section className="xc-card xc-pad xc-stack" id="account-controls"><h2>Account activity and trusted apps</h2>
  <p>Account holders can review sign-ins, app links and permission changes under Sign-in &amp; security → View activity. From Apps, they can also sign out across connected apps. That revokes X-Center ID credentials while preserving links and permissions. A product’s independent session follows its own checks.</p>
  <p>Only registered apps designated as trusted by an administrator can request account management access. Users grant those scopes independently and can revoke them. <a href="/docs/sdk/account-overview">Account component reference</a></p>
 </section>
 <section className="xc-card xc-pad xc-stack" id="app-configuration"><h2>App configuration</h2>
  <p>Open a registered app and select App configuration to copy or paste its version 1 JSON. It covers branding, callbacks, profile requirements, privacy and reader trust, and hosted sharing. The editor checks for conflicting updates before applying changes.</p>
  <p>Start from the exported JSON. Keep credentials out of it. The active callback origin is fixed, and changing an app’s profile marks it for renewed verification. Users still decide which permissions to grant.</p>
 </section>
 <section className="xc-card xc-pad xc-stack"><h2>Before shipping</h2><p>Test wrong client, callback and verifier; replay; cancellation; process restart; pending and revoked apps; cross-user reads; private/public flags; quota failures; and unlinking. Verify real iOS and Android sign-in separately. Keep recovery and account linking explicit.</p><a href="https://github.com/Xarber/xcenter-id">Source and documentation repository</a><p>The SDK uses the AGPL-3.0-only license. Review the applicable obligations for your application.</p></section></section>;
}
