import {Fragment,type ReactNode} from 'react';
import {accountMessage} from './account-locale';

function withParts(text:string,parts:Record<string,ReactNode>){
  return text.split(/(\{\w+\})/).map((piece,index)=>{
    const name=/^\{(\w+)\}$/.exec(piece)?.[1];
    return <Fragment key={index}>{name&&Object.hasOwn(parts,name)?parts[name]:piece}</Fragment>;
  });
}

export default function DeveloperDocumentation(){
 return <section id="guides" className="xc-docs">
 <h2>{accountMessage('ddGuideTitle','Integration guide')}</h2>
 <p>{withParts(accountMessage('ddSkillIntro','The {skill} guides coding agents through registration, callback verification, SDK setup and testing. It requires the official SDK and Account Overview with name, surname, username, photo and sync settings. It prefers system browser sign-in, requests Stay signed in through the hosted consent screen, and keeps secrets on the server. Provide an app icon and request only the permissions your app needs.'),{skill:<a href="https://github.com/Xarber/xcenter-id-sdk/tree/testing/skills/integrate-xcenter-id">{accountMessage('ddSkillLink','Integrate X-Center ID skill')}</a>})}</p>
 <p>{accountMessage('ddSummary','One registered identity integration, reusable sign-in and an optional hosted application database.')}</p>
 <nav className="xc-actions"><a href="#register">{accountMessage('dpRegisterApp','Register an app')}</a><a href="#manual">{accountMessage('ddNavOidc','Use OpenID Connect')}</a><a href="#install">{accountMessage('ddNavSdk','Install the SDK')}</a><a href="#authentication">{accountMessage('ddNavAuth','Secure sign-in')}</a><a href="#hosted-data">{accountMessage('ddNavData','Hosted data')}</a><a href="#backups">{accountMessage('caBackups','Backups')}</a><a href="/docs/encryption">{accountMessage('ddNavEncryption','Encryption & ADP')}</a><a href="/developer">{accountMessage('ddNavPortal','Developer portal')}</a></nav>
 <section className="xc-card xc-pad xc-stack" id="register"><h2>{accountMessage('ddRegisterTitle','1. Register and activate')}</h2><p>{accountMessage('ddRegisterBody','Open Apps → Developer portal. Create a distinct registration for each product. Choose Native for a public mobile client or Website for a confidential backend. Enter exact HTTPS callbacks on a domain you control, a name, icon and permission description.')}</p><p>{accountMessage('ddRegisterVerify','Publish the DNS TXT challenge supplied by the portal, then verify ownership. Administrators can approve a callback directly when needed. Pending, restricted and revoked registrations cannot sign users in. A verification badge is separate from callback activation.')}</p></section>
 <section className="xc-card xc-pad xc-stack" id="manual"><h2>{accountMessage('ddManualTitle','Connect from any platform')}</h2>
 <p>{withParts(accountMessage('ddManualIntro','Install an OpenID Connect client library for your language, or use the standard HTTPS endpoints. Configure the issuer as {issuer}, using the client ID and exact callback from the portal.'),{issuer:<code>https://id.xcenter.it</code>})}</p>
 <pre>curl https://id.xcenter.it/.well-known/openid-configuration</pre>
 <ol><li>{accountMessage('ddStep1','Generate and store a fresh state, nonce and PKCE verifier for the sign-in attempt. Hash the verifier with SHA-256 and base64url-encode it to get the challenge.')}</li>
 <li>{accountMessage('ddStep2','Open the discovered authorization URL in the system browser with client_id, redirect_uri, response_type=code, scope=openid, state, nonce, code_challenge and code_challenge_method=S256.')}</li>
 <li>{accountMessage('ddStep3','At the callback verify state and handle cancellation. POST the authorization code to the discovered token URL, then verify the ID token using the provider’s JWKS and your original nonce.')}</li></ol>
 <pre>{`POST <token_endpoint>
Content-Type: application/x-www-form-urlencoded

grant_type=authorization_code&client_id=CLIENT_ID&code=CODE
&redirect_uri=EXACT_CALLBACK&code_verifier=ORIGINAL_VERIFIER`}</pre>
 <p>{accountMessage('ddTokenBody','URL-encode every value and send the body as one line. Confidential website clients authenticate with HTTP Basic on the backend. Public native clients use their client ID and PKCE. Use a Bearer access token for the discovered UserInfo endpoint or the app data API below.')}</p>
 <p>{withParts(accountMessage('ddOfflineBody','Use the operating system’s secure authentication browser on native apps. Request {offline} by default for normal account sign-in. The hosted {stay} toggle collects the user’s choice, so skip a separate prompt in your app. Omit the scope for intentionally short sessions or when secure renewal is unavailable. Use {consent} when asking the user to make or revisit the choice. If no refresh token is issued, end the short session by access-token expiry. Otherwise refresh shortly before the 10-minute access token expires during active use. Save each new refresh token atomically. Its idle deadline renews for 14 days.'),{offline:<code>offline_access</code>,stay:<strong>{accountMessage('uiStaySignedIn',"Stay signed in")}</strong>,consent:<code>prompt=consent</code>})}</p>
 <p>{withParts(accountMessage('ddUserInfoBody','After sign-in, fetch UserInfo and check that its {sub} matches the validated ID token. Every linked app receives the standard profile with {openid}, including the name, username and a {picture} URL when a photo is set. Fetch the image from the issuer with the same Bearer access token. In a browser, render the response as a blob URL and revoke it on sign-out. Email and age band require separate consent.'),{sub:<code>sub</code>,openid:<code>openid</code>,picture:<code>picture</code>})}</p>
 <a href="https://openid.net/specs/openid-connect-core-1_0.html">{accountMessage('ddOidcSpec','OpenID Connect specification')}</a></section>
 <section className="xc-card xc-pad xc-stack" id="device-sign-in"><h2>{accountMessage('ddDeviceTitle','Sign in on a TV or other input-constrained device')}</h2>
   <p>{accountMessage('ddDeviceBody1','Use the secure sign-in browser by default. When that is unavailable or difficult to use, an active confidential registration can start a device sign-in from its backend.')}</p>
   <p>{withParts(accountMessage('ddDeviceBody2','Request a device code from the discovery endpoint, show the six-character code and the QR link, then poll for approval from your backend. The user confirms in Devices in the signed-in X-Center ID app, or on the web at {link}.'),{link:<a href="/device">id.xcenter.it/device</a>})}</p>
   <a href="https://github.com/Xarber/xcenter-id/tree/testing/skills/integrate-xcenter-id#readme">{accountMessage('ddDeviceLink','Device integration instructions')}</a>
 </section>
 <section className="xc-card xc-pad xc-stack" id="install">
   <h2>{accountMessage('ddInstallTitle','2. Add an account component')}</h2>

   <p>{accountMessage('ddInstallBody','Use AccountOverview at the top of Settings. It shows the sign-in banner or the current profile and includes account management, linked-app permissions and sign-out.')}</p>
   <a className="xc-button xc-secondary xc-self-start" href="https://github.com/Xarber/xcenter-id-sdk">{accountMessage('ddSdkLink','X-Center ID SDK and setup guides')}</a>
   <p>{accountMessage('ddInstallStacks','Choose Expo, SwiftUI, Kotlin/Compose, Flutter, or the HTML Web Component. The SDK also includes Next.js routes for Vercel and the Integrate X-Center ID skill. Other stacks can use the OpenID Connect guide below.')}</p>
 </section>
 <section className="xc-card xc-pad xc-stack" id="authentication"><h2>{accountMessage('ddAuthTitle','3. Complete secure authentication')}</h2><p>{accountMessage('ddAuthBody1','Discover the provider at https://id.xcenter.it/.well-known/openid-configuration. Use authorization code with S256 PKCE, random single-use state and nonce, and an exact registered redirect. Native clients need OS-verified HTTPS app links for their own package and signing identity. Custom schemes alone do not establish app ownership.')}</p><p>{accountMessage('ddAuthBody2','Never embed a confidential secret or a database backend key in mobile JavaScript. Validate ID-token signatures, issuer, audience, expiry and the stored nonce. Identify users by issuer and pairwise subject, and bind every callback and code exchange to the transaction created before authorization. Use secure device storage for your own app session. Do not send relying-party tokens to the account-manager APIs.')}</p><pre style={{overflow:'auto'}}>{`import { authorizeNative } from '@authnjs/expo/authorize-native';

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
}`}</pre><p>{accountMessage('ddAuthUi','For reusable UI import RegisteredAppSignIn from @authnjs/expo/registered-signin. Its clientId, redirectUri, scopes, nonce and onAuthorized props use the same contract. To request additional scopes later, use promptConsent.')}</p>
<p>{withParts(accountMessage('ddFilesBody','For backups and binary data, save files in the app’s own container using {appData}. Set {browseable} to let the account holder download a file from the branded folder. Verified apps can also upload private service files using a backend database key. {link}'),{appData:<code>app_data</code>,browseable:<strong>{accountMessage('uiBrowseable',"Browseable")}</strong>,link:<a href="/docs/sdk/app-container-files">{accountMessage('ddFilesLink','App container file API')}</a>})}</p>
<p>{accountMessage('ddScopesBody','Request only supported scopes: openid, profile, email, age_range, app_data, friends, offline_access, files_read, files_write and shared_files_read. Use Developer apps → Permissions to require email or age range and include each required scope in every authorization request. Private app storage is included when app_data is requested. Cross-app permissions and Friends stay optional. With a friends access token, GET /v1/profile/friends lists accepted friends, including their OIDC subject for this registration when they have also linked it. Use prompt=consent when asking for additional access; denied scopes and revoked links must be respected by the app.')}</p></section>
 <section className="xc-card xc-pad xc-stack" id="hosted-data"><h2>{accountMessage('ddDataTitle','4. Use hosted application data')}</h2><p>{accountMessage('ddDataIntro','Activate your registration before requesting access to private user storage. Administrator verification enables a separate service database, public records and collection exports. Add the real product icon in the Developer Portal so users can identify it on the consent screen. The icon is optional. The service stores encrypted JSON records, not executable SQL or uploaded database files.')}</p><pre style={{overflow:'auto'}}>{`PUT /v1/apps/CLIENT_ID/data/posts/post_1
Authorization: Bearer USER_ACCESS_TOKEN
Content-Type: application/json
If-Match: "0"

{"data":{"text":"Hello"},"public":false}`}</pre><p>{accountMessage('ddDataRevision','Use revision 0 for a new record. Read existing records first and send their revision in If-Match for updates and deletion. Each record is limited to 60 KB; quotas apply to the whole app and include a 1 KB metadata allowance plus reader ACL overhead. Capacity is a logical quota, not a reservation of physical disk space. GET lists return at most 100 records with nextCursor.')}</p><p>{accountMessage('ddDataPublic','Anonymous read-only endpoints use /public/apps/CLIENT_ID/data/COLLECTION. Only records explicitly saved with public:true appear there. Public IDs are opaque and differ from private IDs. To withdraw a public record, save it as private or delete it through the authenticated endpoint.')}</p><p>{accountMessage('ddDataCrossApp',"For app-to-app access, a publisher enables its shared collections. The requesting app opens Manage app storage or Manage sharing requests, selects a source app and collection, and enters a title and optional identifier, description and icon. Each user explicitly approves those requests. Such grants permit reads of that user's records only, never writes or access to the app-owned backend namespace.")}</p><p>{accountMessage('ddDataMessaging',`Private messaging can use readers:["recipientUsername"] on a record. Every recipient must have linked the same app. Recipients can list and read shared records but cannot modify or delete the sender's record. Updating readers revokes access. A shared record uses an opaque ID for its recipients. Cross-app grants apply only to the user's own authored records, not incoming private messages.`)}</p>
<p>{accountMessage('ddDataProfile','Users can independently publish selected name fields from Profile → Public profile. Nothing is public by default. Birthday and verified email addresses are excluded from public profiles.')}</p></section>
 <section className="xc-card xc-pad xc-stack" id="backups"><h2>{accountMessage('ddBackupsTitle','App backups and restore')}</h2>
  <p>{accountMessage('ddBackupsBody1','Enable backups and a compatibility version under Manage app storage. Select all records, specific collections or exact record IDs. You can also include all files, Browseable files, only Browseable and Editable files, or none.')}</p>
  <p>{accountMessage('ddBackupsBody2','The account owner can create backups manually or separately allow the linked app to manage them. Each backup returns an ID and SHA-256 fingerprint. To restore, the app can request confirmation and open the account’s Backups page. Restores require the same policy and version.')}</p>
  <a href="/docs/sdk/list-app-backups">{accountMessage('ddBackupsLink','Backup methods and examples')}</a>
 </section>
 <section className="xc-card xc-pad xc-stack" id="app-access"><h2>{accountMessage('ddAccessTitle','Private apps and peer connections')}</h2>
  <p>{accountMessage('ddAccessBody1','Enable private access in the app’s management page to restrict sign-in to an allowlist. Developers can add users by username or accept access requests. This controls who can sign in. Users still choose their data permissions.')}</p>
  <p>{withParts(accountMessage('ddAccessBody2','Verified apps can opt in to PeerJS signaling. Peers in one registration can only discover and connect to peers in that registration. Discovery is opt-in per peer. {link}'),{link:<a href="/docs/sdk/stock-peerjs">{accountMessage('ddPeerLink','PeerJS connection reference')}</a>})}</p>
 </section>
 <section className="xc-card xc-pad xc-stack" id="mail-and-storage"><h2>{accountMessage('ddMailTitle','Mail and storage administration')}</h2>
  <p>{accountMessage('ddMailBody','Use an independent mail-client password for IMAP and SMTP. Spark and other clients can discover Archive, Drafts, Junk, Sent and Trash. The Node SDK provides TLS connection options for standard mail libraries.')}</p>
  <a href="/docs/sdk/mail-client-options">{accountMessage('ddMailLink','Mail client integration')}</a>
  <p>{accountMessage('ddStorageBody','Administrators can change account and app service storage defaults together with the set of accounts or apps affected. Custom limits stay in effect until reset.')}</p>
  <a href="https://github.com/Xarber/xcenter-id/blob/testing/docs/STORAGE_DEFAULTS.md">{accountMessage('ddStorageLink','Storage administration API')}</a>
 </section>
 <section className="xc-card xc-pad xc-stack" id="account-controls"><h2>{accountMessage('ddControlsTitle','Account activity and trusted apps')}</h2>
  <p>{accountMessage('ddControlsBody1','Account holders can review sign-ins, app links and permission changes under Sign-in & security → View activity. From Apps, they can also sign out across connected apps. That revokes X-Center ID credentials while preserving links and permissions. A product’s independent session follows its own checks.')}</p>
  <p>{withParts(accountMessage('ddControlsBody2','Only registered apps designated as trusted by an administrator can request account management access. Users grant those scopes independently and can revoke them. {link}'),{link:<a href="/docs/sdk/account-overview">{accountMessage('ddControlsLink','Account component reference')}</a>})}</p>
 </section>
 <section className="xc-card xc-pad xc-stack" id="app-configuration"><h2>{accountMessage('dpAppConfiguration','App configuration')}</h2>
  <p>{accountMessage('ddConfigBody1','Open a registered app and select App configuration to copy or paste its version 1 JSON. It covers branding, callbacks, profile requirements, privacy and reader trust, and hosted sharing. The editor checks for conflicting updates before applying changes.')}</p>
  <p>{accountMessage('ddConfigBody2','Start from the exported JSON. Keep credentials out of it. The active callback origin is fixed, and changing an app’s profile marks it for renewed verification. Users still decide which permissions to grant.')}</p>
 </section>
 <section className="xc-card xc-pad xc-stack"><h2>{accountMessage('ddShipTitle','Before shipping')}</h2><p>{accountMessage('ddShipBody','Test wrong client, callback and verifier; replay; cancellation; process restart; pending and revoked apps; cross-user reads; private/public flags; quota failures; and unlinking. Verify real iOS and Android sign-in separately. Keep recovery and account linking explicit.')}</p><a href="https://github.com/Xarber/xcenter-id">{accountMessage('ddSourceLink','Source and documentation repository')}</a><p>{accountMessage('ddLicense','The SDK uses the AGPL-3.0-only license. Review the applicable obligations for your application.')}</p></section></section>;
}
