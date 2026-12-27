# X-Center ID public deployment

The live issuer is https://id.xcenter.it. On 17 December 2026, revision `e5f302bd8e9c0c56fcd5ae9ee56d12e369f23be7` (dashboard 1.11.0) was deployed on loopback port 18951 as `xcenter-id-public-e5f302b`. The immediately preceding issuer revision `8985936f009db9229cf8d4c96aca6d48d081635d` remains running on port 18952 for rollback. The isolated candidate was first smoke-checked against a copied SQLite snapshot, then started against the live state after a fresh verified backup; the initial database copy under staging must be treated as sensitive. The live container uses the original persistent state mount. The authorized appliance cutover completed and the public issuer returned the exact revision, OIDC discovery returned 200, anonymous account-file access returned 401, and the live candidate reported zero restarts. Nginx configuration validation passed. The sample hosts continue using their existing service on port 18944; mail listeners and unrelated services were not changed. The older unrouted duplicate on port 18950 was removed, leaving one live issuer and one running issuer rollback. Preserve the pairwise-subject key and relying-party domain. Earlier dated sections below are historical evidence, not the current deployment description.

The preexisting private account service still uses its own database and hostname. Browser credentials created there are scoped to its relying-party domain. Re-enrollment or a verified account migration is needed for those users on the public origin.

## Verification and rollback

The public revision, signed-out endpoint, OIDC discovery and both sample routes were checked via HTTPS. The root xcenter.it site still returned its existing page. An isolated X-Center staging service exercised real OIDC redirects and callbacks, user-scoped passkey signup, two app-specific subjects, sample notes, shared writes, grant revocation and developer registration. It used a Chrome virtual authenticator. No synthetic account was added to the public database. The initial vhost verification saw a 404 during worker reload and restored the fallback before a second, verified cutover.

To restore the former public fallback, remove only the new enabled id.xcenter.it symlink, validate Nginx and reload it. Preserve the identity container, databases, TLS material and secrets. To switch application revisions, stage a second verified loopback container and repoint the dedicated proxy after preserving a recent snapshot.

## Backups and recovery

The daily timer takes SQLite online snapshots and verifies each copy with SQLite quick_check. The backup script stops when less than 2 GiB is available. The snapshots are protected by mode but share the appliance failure domain. Export them and the separately encrypted secrets to authorized off-device storage before relying on disaster recovery. A synthetic account was recovered in an isolated SQLite snapshot check. Full off-host recovery, key rotation, retention and alerting remain open. A 24-hour snapshot target applies while the timer is operational. No measured full-service RTO has been established.

## Mail

The dedicated SMTP container listens on the appliance and negotiates STARTTLS. Its accepted domains are mail.xcenter.it and hme.xcenter.it. The internet probe still received connection refused on TCP 25 after the service started. The root domain uses iCloud MX and was left in place. The public identity service does not advertise active inbox routing, aliases or verification delivery until an external path and configured sender are verified. Certificate renewal must refresh the protected SMTP copy before internet mail activation.

## Dashboard follow-up

Public Chrome verification for revision 9745b7f covered scrolling at 390×510, Reduced Motion and the public sample sign-in redirect. Staged Chrome verified passkey management, nested file uploads, third-party consent and durable sharing, structured sample records, deletion and app sign-out. The 11 API tests and dashboard typecheck passed. No physical device, external security key or standalone PWA fullscreen validation was performed.

## Native account service and external sample origins

The public sample hostnames are https://notes-id.xcenter.it and https://trips-id.xcenter.it. Both have exact independent OAuth callback registrations. The Nginx sample vhost is deployed separately from the account site. To roll back to 9745b7f, restore the saved account vhost and remove the new sample vhost symlink. Keep the new issuer configuration and databases for recovery.

Public HTTPS checks verified both apps, PKCE starts and exact callback targets. Full signup and linking tests used isolated data and three distinct HTTPS origins. On-appliance test mailboxes verified STARTTLS submission, receipt and refusal of external relay. External receiving and sending remain unavailable.

## Per-app permissions, developer tools and inbox rollout

Revision bd6b402 passed public HTTPS checks on the identity issuer and both sample origins. The public per-app permission route returned the web app, and the admin app inventory rejected unauthenticated access. Browser staging verified per-app grants, profile save feedback, two distinct callback addresses, global developer display name, profile editing, and the fixed inbox composer. Fifteen API tests passed. The production service has no assigned administrator account. Configure stable account IDs in the protected deployment environment before using the admin controls. The previous web and sample vhosts are preserved for rollback.

## 17 November account assignment

The production identity vhost now uses the targeted account patch from c89b65b on loopback port 18801. The web export still identifies bd6b402. The stable account that previously owned `xarberyt` now owns `xarber` and is the only account in the protected administrator allowlist. Neither the user's passkeys nor the stable ID used by app subjects changed. This assignment does not change the existing iCloud address on the apex domain.

Before cutover, the operator took a checked SQLite backup and verified rename, reverse rename and rename again against an isolated copy. The candidate passed issuer discovery and denied anonymous Admin API access before cutover. The first readiness probe hit a connection reset during startup, then the listener was rechecked and passed. After cutover, the stored profile matched the active administrator ID, HTTPS discovery passed and anonymous Admin requests returned 403. The user's authenticated browser session and Admin tab have not been exercised.

Rollback is available from `/srv/xcenter/infra/changes/id.xcenter.it.before-admin-c89b65b.conf` and the preserved `xcenter-id-public` container. To reverse the username itself, use the audited operator tool to re-encrypt with the old username. A direct SQL rename would break authentication of the encrypted profile. The isolated staging container was stopped and the protected backup and original deployment were retained.


## 18 November recovery baseline

Revision 861128c is live for the issuer and both sample hosts through `xcenter-id-public-861128c` on loopback 18802. The older administrator container on 18801 is retained. Six online SQLite snapshots passed quick_check at `/var/lib/xcenter-id-rollbacks/pre-861128c.uZ3ysD`; previous proxy files are under `/srv/xcenter/infra/changes/pre-861128c/`. Root has about 2.2 GiB available and SharedData about 1.1 GiB. The nightly backup guard remains unchanged; these targeted pre-deploy snapshots use the root volume. Mail ingress is now publicly exposed with STARTTLS, but independent external receipt and outbound delivery remain unverified. Preserve iCloud apex MX.


## 18 November account and incoming verification rollout

Production API and Web serve source d4de7438c51dbd9f772acd1720cc7fd2598ccd5e. Its 24 API regressions passed in the actual Linux image before cutover. Public checks passed the exact revision, OIDC issuer, anonymous Admin denial, protected incoming-verification denial, reauthentication and user-detail SPA routes, and both sample roots. A 390px public Chrome check exercised the signed-out routes; authenticated feature testing used isolated accounts only.

SMTP receiver `xcenter-id-smtp-d4de743` initially replaced `xcenter-id-smtp-94ccae4` after a loopback staging check. The protected `inbound-d4de743.json` enables only the incoming verification fallback. Existing delivery flags, keys and iCloud apex MX are preserved. Public STARTTLS, `verify@mail.xcenter.it` acceptance and external relay refusal passed without sending a test message or adding synthetic production records. An independently sent real message is still needed to verify the full public incoming path. External outgoing delivery, authenticated SMTP submission and IMAP remain unfinished.

The first web cutover automatically rolled back because the operator incorrectly requested `/revision.txt` from sample-app origins, which expose their own routes. The corrected check used the issuer revision and sample roots; the second cutover passed. No database restore or production-data deletion occurred. Both active processes had zero restarts and all six live databases passed quick_check. The old receiver emitted two generic listener-error messages whose cause was not recoverable from its logging; bounded connection/listener diagnostics are now deployed without logging addresses or raw SMTP content.


Current SMTP receiver is `xcenter-id-smtp-8bd6b7c`. Its code is from 8bd6b7c and dependencies are mounted read-only from the d4de743 API release; retain that release directory. The intermediate d4de743 and earlier 94ccae4 receiver containers remain stopped for rollback. Stopped temporary stage containers were removed. TLS/recipient/relay checks passed again and the new receiver had zero restarts and no logged errors during observation. The diagnostics stage first failed because a nested mountpoint was missing under the read-only application directory; creating the empty mountpoint fixed staging before production cutover. The infrastructure receipt is `/srv/xcenter/infra/changes/xcenter-id-d4de743.md`.

A fresh appliance TCP25 probe to the Gmail and iCloud MX hosts timed out for both. No independent authenticated relay is configured. These checks do not establish the provider or network device responsible. The next outbound action is to obtain an authorized usable delivery route, then test end-to-end delivery. Incoming fallback is available from Profile and awaits a real message sent by its owner from an external mailbox. SMTP submission and IMAP remain implementation work, separate from the network failure.


## Current relay and mail-client rollout

API: 5c3187f, container xcenter-id-public-5c3187f, loopback18804. Web: c27d386b876ccc8999c90b19004d29c1afd3ab49 in releases/5c3187f/web. SMTP: xcenter-id-smtp-5c3187f, public25. Authenticated submission/IMAP: xcenter-id-clients-5c3187f public465/993. These containers retain the existing Node image and readonly dependency bind from releases/d4de743/api/node_modules; do not remove that release.

Configuration: existing protected mail-receiver/inbound-relay.json for API, protected mail-clients.json for SMTP/client listeners. Relay domains mail.xcenter.it, id.xcenter.it, hme.xcenter.it verified. Generated credential stored only in protected configuration. Open/click tracking observed Off. Two operator probes charged conservatively against the global allowance. Apex xcenter.it iCloud MX unchanged. Explicit id.xcenter.it A/MX added. Router TCP465/993 rules to192.168.1.30 approved, saved and visibly Active.

Recovery: seven checked online snapshots at /var/lib/xcenter-id-rollbacks/pre-mail-5c3187f.nxq70s3m; the new app-data database was snapshotted after initialization. Prior proxy files /srv/xcenter/infra/changes/pre-mail-5c3187f/. Previous API d4de743 remains running18803 and previous SMTP8bd6b7c remains stopped. Restore saved proxies, validate nginx and reload; stop new SMTP and clients and start previous SMTP for rollback. Assess live writes before any database restore; schemas are additive and no production data was deleted.

The first cutover automatically rolled back because its sample-page check expected200. New code intentionally returns404 “Development sample disabled.” following the user’s hidden-sample requirement. Corrected check passed on retry. Public issuer exact web revision, OIDC discovery, anonymous admin/mail access denial, SMTP TLS and relay refusal, and externally accessed465/993 TLS/greetings passed. A real external relay→publicMX→protected support inbox round-trip was confirmed by decrypting only the matching operational probe; the user independently confirmed the previous outgoing probe arrived at iCloud. No synthetic production account or user credential was created.

All three new services had zero restarts during observation. Runtime Linux API suite30/30, isolated 390px Chrome alias/client credential flows, dashboard typecheck/tests/web export passed. Native physical device, real Apple Mail/Thunderbird login, physical FIDO key and full incoming verification with an external owner’s code remain unverified. Nightly backup shared-volume2GiB guard remains unchanged and blocked by low space (about862MB shared free; root2.07GB). No unrelated temporary build data was cleaned. No stable native release published.

### Dashboard rollout on 18 November 2026

The public dashboard and issuer serve revision `310186a5b007f423870d77931aef52c9907152b4` from container `xcenter-id-public-310186a` on loopback port 18805. Public HTTPS confirmed the exact revision, issuer metadata with S256 PKCE, developer guide and profile routes. Signed-out connected-apps requests returned 401. The external sample routes continued returning the expected disabled response. The developer guide rendered in Chrome at 390 px without horizontal overflow. The new container showed zero restarts after rollout.

Pre-cutover SQLite online snapshots passed quick_check for all seven database files in `/var/lib/xcenter-id-rollbacks/pre-dashboard-310186a.bfutr345`. To revert the website and issuer, restore both Nginx site files from `/srv/xcenter/infra/changes/pre-dashboard-310186a`, validate Nginx and reload. The prior API remains on port 18804. Database changes are additive. Evaluate live writes before restoring any snapshot. The nightly shared-volume space constraint still applies.

### App management and storage health rollout

Public revision `d59599567e6375bcf7cff70c40e7025607c66559` runs on loopback 18806. The rollout includes owner and administrator registration deletion, one registered-app list per account, its storage action, and the administrator disk health view. Public revision and discovery passed, signed-out storage inventory returned 403, and the container showed zero restarts. Seven online database snapshots passed quick_check at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-d595995.iz51kumc`. Restore the two Nginx files from `/srv/xcenter/infra/changes/pre-dashboard-d595995`, validate and reload Nginx to return traffic to the retained port 18805.

The updater repeatedly left generated Velunivo worktrees after failures. Removed 49 detached temporary builds after checking Git status, generated paths, the updater lock and live symlink targets. The shared volume now has about 38 GiB and 3.0 million file entries free. The updater's loaded `50-build-cleanup.conf` adds a post-exit safety cleanup using `/srv/xcenter/infra/update-services/reclaim-builds.py`. Unit verification and a manual no-op run passed. Its scheduled invocation has not yet been observed. XHDD remains outside the allocation pool.

### Linked profiles and email verification

Public revision `3faa812cf1d9c8d4ab8c86b9a6cee0692f1cc51d` runs on loopback 18807. UADS §24 staging initially failed because the read-only app directory lacked a mount point for its shared dependencies. Creating the empty mount point allowed the same candidate and snapshots to be reused. All seven online snapshots passed quick_check at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-3faa812.cdso_xo_`. Restore both Nginx site files from `/srv/xcenter/infra/changes/pre-dashboard-3faa812`, validate and reload Nginx to route back to the retained API on port 18806. The SMTP and IMAP services stayed on their existing revisions.

Public verification covered the exact revision, discovery, signed-out avatar access denial, disabled samples and phone-width Chrome rendering of the developer guide. The production verification relay authenticated over TLS. Isolated Chrome proved `openid` UserInfo and JPEG retrieval, photo access revocation after unlink, and the email flow from an authenticated fixture SMTP submission through browser confirmation and **Check delivery** in another tab. API tests (33), dashboard tests (4), typecheck, web export and the UADS validator passed. There was no fresh check from the original external mailbox or an updated native installation.

### App badges, permissions refresh and offline fallback

Revision `d430aada91713de391f5ef15ab5f578ca63d1b07` is served on loopback 18810. Both the intermediate badge release dbb1d6c and final web release passed staged and public cutover checks. Restore both Nginx site files from `/srv/xcenter/infra/changes/pre-dashboard-d430aad` to return to retained revision dbb1d6c on port 18809. Seven online snapshots passed quick_check at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-d430aad.likmainn`. SMTP and IMAP containers kept their existing deployment.

Public HTTPS served the exact revision, offline page and generated worker. OIDC discovery advertised the two display claims and signed-out avatar and connected-app requests were denied. Isolated phone-width Chrome proved app branding refresh on focus and in detail, verified app and profile badges, administrator badges, and the end-to-end Check delivery transition. Six dashboard tests include a simulated worker disconnect/reconnect and assert that account API traffic stays outside the cache. Low local storage prevented Chromium launch for the real offline navigation check. The nightly backup service ran successfully at 04:22 CET and seven nightly snapshots passed their integrity checks. A full application restore was outside this check.

### Consent, Friends and rolling app sessions

Production serves `5ddcb7a0153d3b73253e50f99cb14c71315fb407` on port 18811. Nginx validated both changed site entries and public HTTPS returned the exact revision. Discovery advertises `offline_access`, `friends` and the refresh grant. Signed-out friend and photo requests returned 401, development samples remained disabled, and the rendered developer guide showed the new instructions at phone width. The container reported zero restarts.

The previous release on port 18810 remains available. Restore both saved site files from `/srv/xcenter/infra/changes/pre-dashboard-5ddcb7a`, validate Nginx and reload to roll back. Seven pre-cutover SQLite snapshots passed quick_check at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-5ddcb7a.vmc936nb`. The requirements table is additive. SMTP and IMAP kept their prior deployment.

Thirty-six API and six dashboard tests, TypeScript, Expo web export and package validation passed. A low-space API run exercised the existing hosted-data disk guard and passed on rerun with sufficient free space. Isolated Chrome verified app claim requirements, Friends subjects and denial, explicit refresh consent, 10-minute access, 14-day renewal, replay revocation, opt-out and app unlink. The packaged overview rendered its controlled settings and profile with React Native Web. Installed iOS and Android behavior remains unverified.

### Account storage and device sign-in

On 19 November 2026, deployed revision `b4ca80c49ccd6a4b2c6c70d13b1fce58668b1067` to production on loopback 18812. The web export and staged routes passed, and public HTTPS served the exact revision, device entry page and OIDC device authorization discovery. Nginx validated and the candidate reported zero restarts. The previous release remains on 18811. Restore the two site files from `/srv/xcenter/infra/changes/pre-dashboard-b4ca80c`, validate Nginx and reload to roll back. Seven pre-cutover SQLite snapshots passed quick_check at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-b4ca80c.507gdu66`. Feature acceptance is with the user. Installed native behavior remains unverified.

### Consent repair, developer access and mail reconnect

On 19 November 2026, deployed web, API and TLS mail-client revision `f465477`. Nginx routes web traffic to 18813. Before cutover, seven online SQLite snapshots passed quick_check in `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-f465477.8ygd8ljh`. Both public HTTPS and the device navigation links were checked. The public SMTP submission and IMAP ports passed certificate and protocol greeting checks. Both new containers reported zero restarts. Incoming public SMTP port 25 kept its existing service.

Restore both site files from `/srv/xcenter/infra/changes/pre-dashboard-f465477`, validate Nginx and reload to roll the web/API traffic back to loopback 18812. Stop only `xcenter-id-clients-f465477` and start the retained `xcenter-id-clients-5c3187f` to roll back SMTP submission and IMAP. Database changes are additive. Unlink deletes hosted records by design and code rollback does not restore deleted records.

### Dashboard 0.12.0 and mail reconnect compatibility

Production now serves `418f89ccf5b976e7b4c6162764ed42dadeb4e9bc` on loopback 18814. Public HTTPS and issuer discovery passed. SMTP submission and IMAP returned valid TLS certificates and protocol greetings. IMAP advertises SASL LOGIN and ID. Neither production container restarted. Older SMTP logs marked connection errors as listener errors. The updated runtime distinguishes the two. Public inbound SMTP on port 25 kept its existing deployment.

Web/API rollback restores the two Nginx site files from `/srv/xcenter/infra/changes/pre-dashboard-418f89c` and reloads after validation. The previous version remains on 18813. For mail-client rollback, stop `xcenter-id-clients-418f89c` and start `xcenter-id-clients-f465477`. Seven online SQLite snapshots passed quick_check at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-418f89c._eowp9h5`. Spark application setup and physical native OTP AutoFill still need verification.

## 23 November dashboard 0.14.0 rollout

HTTPS now serves `fcea370037e7d4c962c921fcf1a4f07bee075a30` from loopback 18815. Staging used copies of the seven verified SQLite snapshots. Prior web/API traffic can be restored by copying the two retained site files from `/srv/xcenter/infra/changes/pre-dashboard-fcea370`, validating Nginx and reloading it. The previous process remains on loopback 18814. Mail listeners kept their existing deployments.

The public release archive, device entry, service worker and OpenID Connect discovery passed. See [verification report](../reports/ONBOARDING_RELEASE_HISTORY_2026-11-23.md).

## 24 November dashboard 0.15.0 rollout

Public HTTPS serves `ddee0106834dc3ecc6b8360f6166a9932489e5e9` on loopback 18817. The candidate passed the staging and public checks with zero restarts. Seven SQLite snapshots passed integrity checks at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-ddee010.7zDLqK`. The previous proxy files are retained at `/srv/xcenter/infra/changes/pre-dashboard-ddee010`. A rollback after any chunked file has been finalized must keep the 0.15.0 file API in service. Prefer rolling back only the web assets or retaining the transfer handlers in a corrective API build. The older process on 18815 cannot read new file chunks. Do not send file rename, move, or download traffic to that process once chunked uploads exist. The 0.15.0 API continues to read older files. Deleting an account remains permanent even after a code rollback.

The Velunivo test callback is served by the existing sample host virtual server. Credentials are held only in the protected service configuration. The callback validates an expiring browser-bound state, PKCE and nonce; it discards the returned tokens. Its live success requires an approved sign-in. The established mail services were not redeployed.

## 24 November dashboard 0.15.1 rollout

Public HTTPS serves `2c931ed30a4ad4ff3f80f2e5d438d57a317f2a43` on loopback 18819. Staging and public service checks passed with no candidate restarts. Seven pre-deploy SQLite snapshots passed quick checks at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-2c931ed.aSOLrO`. The previous proxy files are at `/srv/xcenter/infra/changes/pre-dashboard-2c931ed`. Restore and validate those files to return to 0.15.0 on 18817, which reads the same file chunks. A code rollback does not restore folders already removed. Mail service processes kept their existing deployments. See [verification report](../reports/SIGNIN_AND_DASHBOARD_2026-11-24.md).

## 24 November dashboard 0.16.0 rollout

The production web and account API serve revision `308747cd8ed9d4649955bf6bd66125966ca1ae25` on loopback 18823. Inbound SMTP and authenticated SMTP/IMAP use the same revision. The previous web remains on 18821 and the previous mail containers remain stopped and available for recovery.

All pre-cutover SQLite snapshots passed integrity checks in `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-308747c.mE7lSW`. Staging used an isolated copy to receive mail for a punctuated fixture handle, authenticate it via SMTP submission, and retrieve the inbox count over IMAP. A first readiness probe reached Docker before the mail listener returned an SMTP greeting. The automatic rollback restored the previous mail services and proxy. The retry waited for real protocol greetings and passed. Public HTTPS reported the expected revision, installer assets and 0.16.0 changelog. OIDC discovery, Velunivo Consent Test routing and public 465/993 TLS greetings passed. Production fixture accounts and external test messages were unnecessary.

The saved proxy files are in `/srv/xcenter/infra/changes/pre-dashboard-308747c`. Restore both and validate before reloading Nginx to revert web traffic. For mail rollback, stop `xcenter-id-smtp-308747c` and `xcenter-id-clients-308747c` before starting `xcenter-id-smtp-5c3187f` and `xcenter-id-clients-418f89c`. Once a user claims a punctuated handle, retain the 0.16.0 username and mailbox changes in any corrective release so the new address remains usable. See the [verification report](../reports/PROFILE_AND_APP_CONFIGURATION_2026-11-24.md).

## 25 November dashboard 0.17.0 rollout

Production serves revision `7124b6b1e1683bebfe2ff54e2f7a4e58fc08177a` from loopback 18825. Staging and the HTTPS cutover verified sign-in discovery, release notes, the Velunivo Consent Test entry, cross-origin delegated file requests, and refusal of anonymous administrator and file access. The new web container reported zero restarts. Both mail containers kept the 0.16.0 runtime and continued running.

Seven online SQLite snapshots passed integrity validation in `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-7124b6b.Q6OLHR`. Restore both Nginx site files from `/srv/xcenter/infra/changes/pre-dashboard-7124b6b`, validate Nginx, and reload to return web traffic to the retained 0.16.0 process on 18823. The callback approval table is additive. Existing SMTP and IMAP services do not require a rollback for this change.

Local Chromium verified admin approval and the developer's one-time credential claim with isolated fixtures at desktop and mobile widths. Chromium against production verified allowed browser preflight and denial of an unauthorized file write. No real game or application registration was activated for this rollout. Full root storage was measured before staging. Removing cached package downloads recovered 211,533,824 bytes. The appliance root had 247 MB free after deployment. Candidate container logs are bounded to three 10 MB files. The release, web assets and rollback snapshots are on shared storage.

## 25 November SDK reference rollout

The public website serves revision `48a38859f10024bd0d26092b38435c9e4c69c3f3` from loopback 18827. The documentation update adds `/docs/sdk` and individual guide URLs. The deployed service retains the 0.17.0 API and dashboard compatibility. The staged candidate passed documentation routes, discovery, delegated-file CORS and access denial checks. The production container reported zero restarts.

The retained website process on 18825 and the saved `id.xcenter.it.conf` under `/srv/xcenter/infra/changes/pre-dashboard-48a3885` provide rollback. To restore it, copy the saved site file back, validate Nginx and reload. Pre-cutover SQLite snapshots passed integrity checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-48a3885.KKO4e6`. The first staging launch needed an empty mount point for the read-only dependency bind. The corrected attempt reused the installed dependencies and image. The sample app and SMTP/IMAP processes retained their existing deployments.

## 25 November SDK language views rollout

The public website serves `d6527c0c8df4dc8ccf88de344c2efe75386bcf22` on loopback 18829. The 82 SDK guides have JavaScript, TypeScript, Swift, Kotlin and Dart views with language-specific APIs or an explicit availability explanation. Staged and public checks passed for the docs, issuer discovery, and delegated-file access boundaries. The website process reported zero restarts at cutover.

The previous web process remains on 18827. Restore the saved `id.xcenter.it.conf` from `/srv/xcenter/infra/changes/pre-dashboard-d6527c0`, validate Nginx, and reload to roll back. Pre-cutover SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-d6527c0.a5cmc7`.

## 26 November dashboard 0.18.0 rollout

The public issuer serves `be221b024acaadba18263d07ac9b21cd780526da` on loopback 18832. The previous web upstream stays on 18829. Restore the site file saved under `/srv/xcenter/infra/changes/pre-dashboard-be221b0`, validate Nginx, and reload to roll back. Seven online SQLite snapshots passed `quick_check` under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-be221b0.nahqEA`. The sample origin, SMTP and mail-client services kept their existing containers.

The [provider quality run](https://github.com/Xarber/xcenter-id/actions/runs/45808789065) passed on the deployed commit. The service reported zero restarts at cutover. Public checks verified the deployed revision, issuer discovery, the 0.18.0 changelog, SDK routes and anonymous denial for administrative search, account settings, uploads and peers. Chrome verified all five language examples on the public append-upload page. Authenticated Chrome verification used an isolated staging administrator. It verified paging, page entry, search and result navigation. The rollout did not designate or change trust for any production registration.

## 26 November dashboard 0.19.0 rollout

The public issuer serves `2a8f51dfe7b732b0234c6db9644796ab3f049345` on loopback 18834. The previous web version remains on 18832. To roll back, restore the site file from `/srv/xcenter/infra/changes/pre-dashboard-2a8f51d`, validate Nginx and reload. Seven online SQLite snapshots passed `quick_check` under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-2a8f51d.jQVB7O`. The app-file schema is additive. The sample and mail containers remained on their existing revisions.

Staging used synthetic account, app, access token and backend key fixtures. It verified an authenticated user container upload, exact attachment bytes, denial after Browseable was disabled, a service file upload, and user/service isolation through the real service. Production advertised the expected issuer and scope, served the changelog and new guides, refused anonymous, cross-namespace public and unauthenticated dashboard file requests, and reported zero restarts. The isolated staging container was removed after verification.

## 26 November dashboard 0.20.0 rollout

The public issuer serves `c5beb384dc730156c3c7a97422520b05218116f0` on loopback 18836. Production smoke checks verified issuer discovery, the SDK browser and discovery guides, the changelog and refusal of anonymous peer requests. The previous web service remains available on 18834. Restore the saved Nginx site file under `/srv/xcenter/infra/changes/pre-dashboard-c5beb38`, validate and reload Nginx to roll back. Seven SQLite online snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-c5beb38.bRS3Gl`. The sample and mail services were outside this rollout.

The signaling service keeps peer leases in memory. Clients reopen their peer sessions after a deployment or restart. All partitions share the existing service process. Signed-in tokens determine the partition for each operation. The upgrade adds a per-connection hang-up signal without schema changes.

## 26 November stock PeerJS rollout

The issuer serves `bc98bb6dc189f8dfc4f97c9badad49323b90a253` on 18838. The existing Nginx site upgrades WebSockets only at `/peerjs/peerjs`; HTTP discovery uses the ordinary upstream. Access logging stays off and the WebSocket location limits error logging. The gateway runs inside the existing issuer process and stores short-lived leases in memory. The previous upstream remains on 18836. Restore the site file at `/srv/xcenter/infra/changes/pre-dashboard-bc98bb6/id.xcenter.it.conf`, validate, and reload Nginx to roll back. Seven online SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-bc98bb6.h5rHSR`.

An isolated staging account and actual token/grant opened a stock-protocol WebSocket. Local Chrome used unmodified PeerJS 1.5.5 for discovery, structured data and two-way audio/video. Public HTTPS verified the deployed revision, discovery metadata, hosted docs and rejection of anonymous leases and WebSocket upgrades. No production user or registration was created for testing.

## 26 November file metadata rollout

Web and API 0.21.0 serve `6be04fe1f51c93b053419b7a29e84ad5dc75a44b` on loopback 18843. The additive schema creates encrypted digest tables for account and app files. Seven online SQLite backups passed quick checks in `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-6be04fe.jjWPY5`. The old container and proxy configuration under `/srv/xcenter/infra/changes/pre-dashboard-6be04fe` were retained. If an editable file has already been replaced, keep the pointer-aware API in service for web rollback. Restoring the older API alone would make replaced files unreadable. See [app file recovery](../APP_CONTAINER_FILES.md).

The [provider checks](https://github.com/Xarber/xcenter-id/actions/runs/45892291168) and [four SDK quality jobs](https://github.com/Xarber/xcenter-id-sdk/actions/runs/45892193225) passed. The Linux appliance image passed 16 focused regression tests with synthetic files, including permissions, share revocation, multi-chunk and empty content, renames, replacement, service files and mail attachments. An initial broad appliance-image test run hit its temporary volume limit during a disk-space test and lacked the OpenSSL CLI for the IMAP fixture. The provider CI passed the full test suite. The candidate readiness check initially hit a connection reset and passed after startup. Public checks confirmed the exact source revision, issuer discovery, rejection of anonymous file metadata and PeerJS access, and rendered metadata guides in Chrome at 390 px. Production files and mail were not used as test fixtures. No new native build or installation was part of this rollout.

### Aligned app file controls

Web revision `e147522` aligned Rename, Replace and Delete in editable file rows. The stack's form-label selector had applied column layout to the Replace file picker. The mobile action group now keeps its three controls together. Chrome with synthetic rows reproduced the 14 px offset before the fix and verified common icon centers, replacement uploads, rename and deletion at 320, 390 and 1,280 px. Read-only controls were checked at 800 px. Dashboard type checking and 20 tests passed.

The public Files entry point and service worker served the updated export. The API process and revision remain `6be04fe`. To roll back the web bundle, restore the saved HTML, service worker and revision marker from `/srv/xcenter/infra/changes/pre-web-e147522`. Both sets of fingerprinted assets remain available.

## 27 November sandbox and snapshot rollout

Production Web and API serve `b12b22be5471ab2109cc04758b08612711181b6b` on 18845. This includes incremental and partial snapshots, app authorization by QR, activity history, central connected-app token revocation and the developer declaration for protected storage. Production has no protected vault route. The deployed browser bundle is still labeled 0.21.0. No native packages were built for this rollout. The SDK quality matrix passed and the snapshot SDK source `57c4930` reached beta and main.

The previous production proxy is retained at `/srv/xcenter/infra/changes/pre-dashboard-b12b22b/id.xcenter.it.conf`. Seven online database snapshots passed quick checks in `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-b12b22b.Tc0xL3`. If snapshots have been created in production, keep the snapshot-aware API for any web rollback. Older releases do not understand the new retention and quota rules, and restoring an earlier data copy would lose newer writes.

The sandbox at https://id-sandbox.xcenter.it uses `/srv/xcenter/data/xcenter-id-sandbox` and `/srv/xcenter/secrets/xcenter-id-sandbox`. Its own memory, CPU, and log limits are configured on the container. The sandbox Web serves `b12b22b` and API `a4e2e6d` on 18846, with the encrypted vault pilot enabled. Its WebAuthn and PKCE smoke checks used synthetic accounts. The vault can be rolled back by restoring `/srv/xcenter/infra/changes/pre-sandbox-a4e2e6d/site.conf` and reloading Nginx after validation. That restores the sandbox API on 18844. Keep the sandbox-only vault database for fixture recovery. No production account data was migrated.

### QR choice rollout and sandbox pause

Production Web and API serve `8ee2a37` on 18848. Seven SQLite backups passed quick checks in `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-8ee2a37.nERcyR`. Restore the site file retained under `/srv/xcenter/infra/changes/pre-dashboard-8ee2a37` and reload validated Nginx to reverse the web/API cutover. The prior container is retained.

The staged legacy device endpoint requires the trusted proxy HTTPS headers. Its entry renders an automatic form submission, so the initial plain HTTP and device-form text probes were replaced with a HTTPS-aware smoke check and issuer synthetic tests. Public Chrome at 390 px verified that the sign-in screen initially shows a QR action without a QR, opening the action shows a six-digit code, and entering that code resolves to the same account approval. The issuer integration covers app-only authorization, callback delivery and account-only pickup. The native parser and request binding passed source tests. [Native preview run](https://github.com/Xarber/xcenter-id/actions/runs/45974131772) was submitted. The installed scanner has not been verified on a physical device.

The sandbox hostname returns 410. Both sandbox containers were stopped. Its databases and signing configuration remain present. The saved proxy configuration is under `/srv/xcenter/infra/changes/pause-xcenter-id-sandbox-2026-11-27`. The production portal and hosted developer docs no longer advertise it.

## 27 November inline QR cutover

Production Web and API now serve `8b9d250` on loopback 18851. The earlier rollout's external Chrome check found that the standalone QR image needed an SVG namespace. The corrected image loaded in isolated and public Chrome. Public Chrome verified that the username form is the default, the QR panel remains in that page, and submitting all six digits opens the corresponding account approval. Isolated Chrome also verified app branding, both account-save choices and the original OIDC callback. No production account was used.

The isolated candidate and live process passed issuer discovery, cross-origin rejection, the QR response contract and revision checks. The live process had zero restarts at cutover. Seven SQLite snapshots passed integrity checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-8b9d250.e9iXzF`. The isolated staging copies and container were removed. Restore the known working 18848 configuration from `/srv/xcenter/infra/changes/pre-dashboard-8b9d250/id.xcenter.it.conf` and reload validated Nginx if rollback is needed. The 84dd898 intermediate process was stopped after correcting the SVG.

The [source quality run](https://github.com/Xarber/xcenter-id/actions/runs/45978665564) passed the UI and API feature commit. All 64 local API checks passed with the SVG correction. The [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45978670614) uses the same native source. The SVG fix is served by the API. Physical scanner and browser sheet closure still require installed-device verification.

## 27 November native device review and passkey autofill

Production web and API serve `d09ca93` on loopback 18852. The isolated candidate and production process passed the revision, issuer discovery and native endpoint access checks. Public Chrome observed WebAuthn conditional mediation, confirmed cancellation when changing to QR, and rendered the existing QR image. The review endpoint refused a request with no native account session. A separate synthetic fixture verified native account, app and TV approval and issuer token pickup. No production credentials were used for testing.

Seven SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-d09ca93.MciEyT`. The previous production process on 18851 is retained. Restore the saved site file from `/srv/xcenter/infra/changes/pre-dashboard-d09ca93/id.xcenter.it.conf` and reload validated Nginx for rollback. The isolated staging copies and container were removed. The live process showed zero restarts at verification.

The [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45982724771) and [source quality workflow](https://github.com/Xarber/xcenter-id/actions/runs/45982719002) were dispatched for `d09ca93`. The installed native consent screen and physical camera still require verification.

## 27 November snapshot fingerprints and documentation

Production web and API serve `a227d2c` on loopback 18854. The staged and live checks verified revision, issuer discovery, encrypted storage documentation routing and anonymous backup denial. Public Chrome verified the ADP guide, backup examples in five languages and the SDK index. Snapshot capture, legacy digest backfill, deduplication and restore were tested against isolated data. No production backup was created for testing. The SDK source includes the descriptor type at `146c4fd` and passed all 17 tests.

Seven SQLite snapshots passed integrity checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-a227d2c.UCZ21G`. The previous production process on 18852 is retained. Restore the site file from `/srv/xcenter/infra/changes/pre-dashboard-a227d2c/id.xcenter.it.conf` and reload validated Nginx to roll back. The added hash table does not alter the existing snapshot table. The isolated staging container and its copies were removed. Production had zero restarts at verification.

The [quality workflow](https://github.com/Xarber/xcenter-id/actions/runs/45987154793) and [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45987159108) ran against this revision. The native Backups detail and clipboard interaction still need installed-device verification.

## 4 December dashboard mailbox

Public web and API serve `dddcd77ca436772251a0ff72df66be0beb46700c` on loopback 18862. IMAP and SMTP submission remain on `a87610b`, and inbound SMTP remains on `308747c`. Public TLS on 993 and 465 passed with hostname verification, IMAP capabilities and SMTP authentication advertisement. HTTPS returned the expected revision and issuer. Anonymous access to the folder-aware mailbox returned 401.

All 65 API and 22 dashboard tests, TypeScript, structural UADS validation and the web export passed. Chrome checked the local and publicly served web bundle at 390 and 1280 pixels with isolated fixture accounts and the real mailbox store. It verified attachment and text filters, open and flag, archive, reply, draft/resume, fixture delivery and Sent, permanent deletion and custom folder creation. No production mailbox was modified by these checks. Spark and external recipient delivery from the updated composer were outside this verification.

The release upload initially extracted the repository tree instead of the API subtree due to shell variable expansion. The staged directory was rebuilt from the exact commit's API subtree and validated before startup. Seven online SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-dddcd77.TodTjC`. The mail schema changes are additive. Restore `/srv/xcenter/infra/changes/pre-dashboard-dddcd77/id.xcenter.it.conf` and reload validated Nginx to return to the retained `0f2a122` web/API service on 18860. Mail listeners were unaffected by the cutover.

The previous web revision `0f2a122` added spacing to Email sign-in codes and passed Chrome layout checks. Initial IMAP sorting, folders and flags, storage defaults, explicit username sign-in choices and extended record hashes were staged in `a87610b`. Its four-platform [native preview run](https://github.com/Xarber/xcenter-id/actions/runs/47335292869) passed. Installation and native runtime checks remain outstanding.

## 4 December mailbox changelog

Public web and API serve `7c815ed06335210f5a08506297a888500c67acff` on loopback 18864. The 0.22.0 notes cover the integrated mailbox, IMAP changes and intervening features from the prior 0.21.0 source milestone. Generated Markdown and technical notes passed the changelog consistency check. TypeScript, 22 dashboard tests, structural UADS validation and web export passed. Chrome verified the three-row announcement and archive entry, full changelog, older version link, and persistent acknowledgment against the isolated local export and public web bundle.

Staging and production health checks passed. Restore the saved proxy file from `/srv/xcenter/infra/changes/pre-dashboard-7c815ed/id.xcenter.it.conf` and validate and reload Nginx to roll back to `dddcd77` on port 18862. Pre-cutover SQLite copies passed integrity checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-7c815ed.6yu2Bs`. The SMTP and IMAP processes remained on their existing revisions. No native 0.22.0 release was published.

## 5 December selected email sign-in and retry limits

Web, authenticated SMTP submission/IMAP and inbound SMTP serve `37a5aeb64662565d99fe2ad148f2b54f7893be3f`. Web uses loopback 18866. The three updated containers reported zero restarts and verified that inbound verification is enabled. The service was staged using isolated online SQLite copies before replacing the public mail listeners and switching Nginx.

Seven online SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-37a5aeb.lB2SyA`. The prior Nginx configuration is saved under `/srv/xcenter/infra/changes/pre-dashboard-37a5aeb`. Prior listeners and web container are retained. The additive email sign-in schema expires legacy challenges and marks the old implicit-enrollment path disabled so rollback does not silently restore default email access. A rollback to the old application may use passkeys for account access; preserve the current account databases and use the new auth implementation for email lock recovery. Restoring a pre-cutover database would discard later account changes and must not be done as ordinary rollback.

Production issuer and revision checks passed, anonymous cross-origin approval was refused, public 465 and 993 TLS capabilities were verified, and inbound STARTTLS accepted the reserved verification recipient without submitting message data. Chrome verified the public bundle against isolated account fixtures. The API suite passed 68 tests including signed incoming proof, trusted local mailbox sender, wrong-address rejection, total/daily limits, passkey lock recovery and preservation of administrator locks. No production sign-in messages were sent during testing. The real selected mailbox and installed native UI still need acceptance testing.

Source quality run [47518962164](https://github.com/Xarber/xcenter-id/actions/runs/47518962164) passed. The 0.23.0 native preview [47518959464](https://github.com/Xarber/xcenter-id/actions/runs/47518959464) contains the updated email UI and is in progress. The preceding integrated-mailbox native preview passed all four jobs.

## 5 December incoming sign-in correction

Production web/API and both mail listeners now serve `78c18947e6264f0d7a0310d383f24d8d9f84341e`; web loopback 18868. Isolated browser tests verified separate settings, method choice, back navigation, automatic single-method initiation and automatic incoming approval pickup. Signed-message regression covered missing DMARC without relaxing exact-domain DKIM. Staged and live SMTP/IMAP probes, issuer and revision passed. Seven online SQLite snapshots passed checks at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-78c1894.iR36qU`; prior proxy saved under `/srv/xcenter/infra/changes/pre-dashboard-78c1894`. Preserve the new independent preference schema when rolling back sign-in behavior. The previous release uses a combined email switch and cannot honor independent choices. Native preview and quality workflows were submitted; real selected-mailbox acceptance remains unverified.

## 5 December verified-app email eligibility

Production web/API 0.24.0 serves `e13979d37aec45cd33570271825b180cbc75aee2` on loopback 18870. Isolated staging and live HTTPS verified revision and issuer. Staging also checked anonymous mailbox and administrator route denial. Chrome verified the deployed dashboard controls with an isolated registry. The issuer suite exercised no-eligible-address denial, renewal denial after removal and reauthorization with the same app-specific subject. No live app registration or external account was changed. The new web process and both mail processes reported zero restarts. The SMTP and IMAP listeners are on `78c1894`.

Online SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-e13979d.EsUlm7`. The previous 18868 web service and its Nginx configuration at `/srv/xcenter/infra/changes/pre-dashboard-e13979d/id.xcenter.it.conf` are retained. The new policy table is additive. Once an operator enables restrictions on a registration, prefer a forward fix or limit access to the affected app before rolling back. The previous issuer does not enforce those restrictions.

[Source quality](https://github.com/Xarber/xcenter-id/actions/runs/47522251719) and the [four-job native preview](https://github.com/Xarber/xcenter-id/actions/runs/47522262372) use the deployed revision. The public integration skill is updated at SDK repository revision `903da64`. Installed native behavior and a real School Manager authorization remain to be verified.

## 5 December required email consent polish

Production web/API 0.24.1 serves `3e7d984a35c60ee97a5255f156fc80994ad40ab3` on loopback 18872. Staged and live revision and issuer checks passed. An isolated Chrome check covered the required selection, explicit Hide My Email choice, Cancel, and blocked state with a profile action. The live Developer Apps bundle passed Chrome checks with an isolated account and registry. The web process reported zero restarts. No mail listeners were replaced.

Online SQLite snapshots passed quick checks at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-3e7d984.f6vGcb`. Restore `/srv/xcenter/infra/changes/pre-dashboard-3e7d984/id.xcenter.it.conf` and validate and reload Nginx to roll back to the retained 18870 upstream, which also enforces verified-app email restrictions. This update adds no database migration. [Quality run](https://github.com/Xarber/xcenter-id/actions/runs/47523992825) and [native preview](https://github.com/Xarber/xcenter-id/actions/runs/47523992882) target the deployed revision. Installed native review is pending.

## 5 December email verification and session recovery

Production web/API 0.24.2 serves `e61676de3c0f32de152714f42b4c389ecfcb550c` on loopback 18874. Staged and live revision and issuer checks passed, and the public dashboard JavaScript checksum matched the Chrome-tested local export. The browser fixture completed a verification link opened while already on the profile page, submitted a six-digit sign-in code automatically, and checked spacing below sign-in methods. Issuer tests verified blocked UserInfo, protected avatar and delegated access, retryable refresh, same-address recovery, and preserved identity on replacement. No production mail or account state was changed in the smoke tests.

SQLite backups passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-e61676d.whfAcT`. To roll back, restore `/srv/xcenter/infra/changes/pre-dashboard-e61676d/id.xcenter.it.conf` and validate and reload Nginx to reach the retained 18872 process. The cutover updated only the web/API container and added no schema migration.

[Provider source quality](https://github.com/Xarber/xcenter-id/actions/runs/47525887952) and [SDK quality](https://github.com/Xarber/xcenter-id-sdk/actions/runs/47525760785) passed. The SDK validation covered Swift, Android, Flutter and web. The promoted SDK source is `9b7af00`. The [provider native preview](https://github.com/Xarber/xcenter-id/actions/runs/47525888027) uses the deployed revision. Installed-device verification and applying the SDK update in other apps were outside the smoke test.

## Web/API rollback retention

Keep one live web/API container and at most one running web/API rollback, normally the immediate predecessor. After validating the new production revision and its predecessor, check the full active Nginx configuration before stopping the superseded rollback. An isolated staging container is removed when staging finishes. Active mail listeners and the separately routed sample apps on 18825 serve live traffic. Retain deployment files and SQLite backups under the existing backup policy.

## 5 December app collection listings

Production web/API runs `912a54319ded5c4a1805af982e41e9fbce452708` on 18876 with the existing 0.24.2 dashboard bundle. Before the fix a populated collection returned 500 when the hash code tried to read an encrypted payload absent from the query result. The isolated suite passed all 68 API tests. The deployed container passed the owner-only account and service listing regression with synthetic in-memory data. Public revision and issuer checks passed.

The sole running web/API rollback is `e61676d` on 18874. Its revision was checked separately after the deployment script initially compared it with the new revision. Both older web rollbacks, `e13979d` and `3e7d984`, were stopped after checking Nginx routing. The mail listeners and separately routed sample app process remained active. No account data or backups were deleted. The saved Nginx configuration is `/srv/xcenter/infra/changes/pre-dashboard-912a543/id.xcenter.it.conf` and SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-912a543.bVo8Hp`. [GitHub source checks](https://github.com/Xarber/xcenter-id/actions/runs/47548379923) target the deployed revision.

## 5 December secure folders

Production 0.25.0 runs `a2768a543eb987c0652a71c3dd3399b75850b300` on 18878. Both dashboard and sample routes are handled by this service. The sole running web/API rollback is on 18880 with the prior dashboard bundle and the same folder-aware API. The old 18825, 18874 and 18876 services were stopped and confirmed absent from active routes before creating `.secure-folders-enabled`. Mail remained active on its separate processes. The public issuer, sample root and JavaScript checksum passed. The staged and rollback containers passed the secure file isolation test with synthetic data. Chrome verified PIN and virtual passkey UI without writing a production account.

Backups passed SQLite integrity checks at `/srv/xcenter/data/.xcenter-id-rollbacks/pre-secure-a2768a5.7SuXB0`. Use both proxy files under `/srv/xcenter/infra/changes/pre-secure-a2768a5/rollback`, validate Nginx, and reload to point both hosts to the guarded rollback. Its previous UI cannot unlock the secure folders. Keep their data parked until the current UI is restored. The pre-cutover proxy files reference older API code and must stay inactive while the database contains secure folders.

## 5 December secure folder settings

Production 0.25.1 serves `0fdbf3ac04cdd990a3c3cb541bb8a79a2391a96d` on 18882. The public bundle checksum matched the Chrome-tested export. The sample route and staged secure-file test passed. Mail listeners remain in service. The sole running web/API rollback is `a2768a5` on 18878. Both prior proxy files and validated SQLite snapshots are under `/srv/xcenter/infra/changes/pre-folder-settings-0fdbf3a` and `/srv/xcenter/data/.xcenter-id-rollbacks/pre-folder-settings-0fdbf3a.gil7Ko`, respectively. Prefer a forward fix when possible. The rollback still protects files but cannot unlock folders configured with a four- or five-digit PIN.

## 5 December folder protection controls

Production 0.26.0 serves `a7b253f21dd30e20726e2ed95fa65b809dd64671` on 18884. The sample route, issuer, staged secure-file test and public JavaScript checksum passed. The sole running web/API rollback is `0fdbf3a` on 18882. Its code understands the same secure-folder schema and honors the resulting locks. Both previous proxy files are under `/srv/xcenter/infra/changes/pre-folder-protection-a7b253f`. SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-folder-protection-a7b253f.Ivqmpi`. No production account was used to verify conversion.

## 6 December 1.0.0 web rollout

Production serves marketing version 1.0.0 at revision `c400fda` on port 18886. The initial upload extracted the repository tree instead of the API subtree due to shell parameter expansion. The staged retry also exposed a missing dependency bind-mount directory. A clean API subtree and explicit mount point corrected both before Nginx changed. Isolated API checks passed, and Chrome verified the current and historical changelogs. The launcher had zero restarts at verification.

Online SQLite snapshots passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-version-1-c400fda.yK68t2`. To roll back, restore the saved ID and sample proxy files under `/srv/xcenter/infra/changes/pre-version-1-c400fda`, validate Nginx and reload it. The sole running rollback is `a7b253f` on port 18884. Mail services are independent of this rollout.

### Desktop passkey handoff

The 1.0.0 hosted dashboard and API now serve revision `fcd6c97` on port 18888. The change works with the existing Electron binaries. The packaged Apple Silicon app generated the long-form approval URL and invoked the system-browser navigation handler against production. The full two-session approval and desktop sign-in passed in isolation with a virtual passkey. Restore the before-configurations in `/srv/xcenter/infra/changes/pre-desktop-passkey-fcd6c97` to return to the sole running rollback `c400fda` on 18886. [Source quality run](https://github.com/Xarber/xcenter-id/actions/runs/47586607350).

### Finder and global mobile navigation (1.1.0)

Production serves `d2de8ca` on port 18892. The Finder update initially deployed `cf103be`; an extra server-side nested-folder check was staged and deployed before replacing the sole rollback. The existing WebDAV read-only view is retained for older clients. The additive transfer binding column is used only while uploading replacements; finalized chunks retain their original stable file ID and existing encryption context. This allows the retained 1.0.0 process to read committed files without a migration reversal.

Online SQLite backups passed quick checks under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-finder-1.1-d2de8ca.QQTNY9`. The sole running rollback is `fcd6c97` on port 18888. Restore its saved ID and sample proxy configurations from `/srv/xcenter/infra/changes/pre-finder-1.1-cf103be` and validate/reload Nginx if needed. The intervening `cf103be` container was stopped because it lacks the nested approval check. SMTP and IMAP are independent. See the [verification report](../reports/compliance/2026-12-06-finder-navigation-1.1.0.md).

### 6 December — account volumes and loading navigation 1.2.0

Production web/API now serves `2484e3bec6f757e4cc65b96a1d8a007e820b8672` on loopback port 18894. Stage used isolated SQLite copies, validated 15 account-files and application-data tests, issuer discovery and sample origin checks. The first two staging attempts stopped before cutover because the read-only test container needed temporary writable storage and the initial 64 MB tmpfs did not satisfy the 256 MB storage headroom guard; the corrected stage used a disposable 512 MB tmpfs. The live container remains read-only and uses the existing persistent state. Nginx config validated and public revision matched; only `d2de8ca` remains as the running web/API rollback at 18892. SMTP and IMAP containers were unchanged. Pre-cutover SQLite snapshots and prior proxy configuration were retained in the appliance's protected rollback directories. The production browser fixture confirmed same-document navigation, desktop settings link and menu event, forced reload after simulated account identity change, and the correct-account Finder approval chooser.

### 6 December — web 1.3.5 sidebar

Production serves web 1.3.5 at revision `c6bba5216845aa1ae4201763b2b65e6feca6e872` on port 18896. The deployment reused the previous API code and validated 15 staging tests with isolated SQLite copies. A live browser fixture verified the pinned sidebar account, scrolling links, switcher, and version at 1100×360 and 390×440. Nginx validated and the two public routes passed. The previous service `2484e3b` remains the sole running rollback on port 18894. Restore the before-configurations under `/srv/xcenter/infra/changes/pre-sidebar-1.3.5-c6bba52`, validate Nginx and reload it to roll back. SQLite backup integrity passed under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-sidebar-1.3.5-c6bba52.bEApns`.

## 6 December 1.4.0 Finder and passkey rollout

The web and account API serve `f88a909d6fe14bffe9153acbc7926bbef040b7ee` on loopback 18898. Staging on 18899 used isolated SQLite copies. All 27 account-file, admin-account and application-data checks passed, including native folder session isolation and one-use credential cleanup. Public issuer discovery, the public revision and web JavaScript SHA-256, anonymous file denial, and the cleanup page route were verified after Nginx reload. Mail is served by its separate processes.

The sole running rollback is `c6bba52` on 18896. Previous ID and consent-test proxy configuration is under `/srv/xcenter/infra/changes/pre-finder-passkey-1.4.0-f88a909`. To roll back, restore both saved proxy files, validate Nginx and reload it. The pre-cutover SQLite snapshots passed quick checks and are stored under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-finder-passkey-1.4.0-f88a909.twpL3S`. Production credentials were not used for the browser test.

### Shared 1.4.0 changelog

Revision `30f9f35532877a628a169355766efb05adb03ebe` serves the shared 1.4.0 changelog on 18900. Chrome verified the live changelog and credential cleanup route. Staging passed all 27 focused API tests. The sole running rollback is `f88a909` on 18898. The pre-cutover proxy configurations and validated SQLite snapshots are under `/srv/xcenter/infra/changes/pre-shared-version-1.4.0-30f9f35` and `/srv/xcenter/data/.xcenter-id-rollbacks/pre-shared-version-1.4.0-30f9f35.1ywnnR`, respectively.

### 6 December — native Files reset hotfix

API revision `f34513056fa1cc340b04cd49fac39025a5e423d7` serves on 18902 with the unchanged web 1.4.0 export. Staging passed 28 API tests on 18903. Nginx validated; the public secure-folder reset route returns 401 anonymously rather than falling through. Installed mobile authenticated verification remains outstanding. The sole running rollback is `30f9f35` on 18900; the older rollback was stopped. Pre-cutover configuration receipt: `/srv/xcenter/infra/changes/pre-mobile-files-reset-f345130`; validated database snapshot: `/srv/xcenter/data/.xcenter-id-rollbacks/pre-mobile-files-reset-f345130.gtYMoq`.

### 6 December — 1.5.0 photo libraries and account access

Live revision `b3c0662f8319cb44e1446e369c6a9266fcc68c22` on 18904; prior `f345130` retained as sole rollback on 18902. The first stage failed before cutover because the read-only release tree lacked the empty node_modules mountpoint; creating it restored staging. The corrected stage passed 31 focused tests, Nginx validation, public issuer/revision and anonymous thumbnail denial (401). Chrome rendered the 1.5.0 changelog and confirmed the management reauthentication screen has no account chooser. Configuration receipt `/srv/xcenter/infra/changes/pre-1.5.0-b3c0662`; verified SQLite backup `/srv/xcenter/data/.xcenter-id-rollbacks/pre-1.5.0-b3c0662.NpnOau`.

### 6 December — 1.5.1 photo-first viewer

Live revision `bcb1aead542668e4098261f96dd9b7acba01f3da` on 18906. Staging passed 31 tests on 18907 and Nginx validation succeeded; public revision matched. Sole rollback b3c0662 on 18904; f345130 stopped. Pre-cutover configuration receipt `/srv/xcenter/infra/changes/pre-1.5.1-bcb1aea`; SQLite snapshots `/srv/xcenter/data/.xcenter-id-rollbacks/pre-1.5.1-bcb1aea.ue2wcf`. Mail services unchanged.

### 8 December — 1.9.3 volume icon, gesture editor and seek alignment

Live revision `d62bb3addb5abf2626ad9b7eebb627c825758ec8` serves on loopback `18922` (`xcenter-id-public-d62bb3a`, `Restarts=0`). Staging on `18921` inside `xcenter-id-photo-runtime:1.9.0` passed `35/35` API checks including `runtime HEVC decoder`. Validated 7 pre-cutover SQLite snapshots (`PRAGMA quick_check`) under `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-d62bb3a.JCRAiV` and saved pre-cutover Nginx configs under `/srv/xcenter/infra/changes/pre-dashboard-d62bb3a/`. Live HTTPS checks passed for `/revision.txt`, OIDC issuer discovery, anonymous `/account/files` (`401`) and `/account/admin/accounts` (`403`), and Chromium `/changelog/1.9.3` (0 page errors). Superseded `xcenter-id-public-66d3a54` stopped; `xcenter-id-public-9d1b14a` on `18920` retained as sole running rollback.

### 9 December — 1.9.7 fullscreen libraries and native sharing

Production web/API revision
`a63d8d6261fdd658417e608ea3b8d4f5576f0c92`
was deployed successfully on loopback port 18930 using
`xcenter-id-public-a63d8d6`.

The existing runtime image and dependencies were reused.
The isolated candidate passed revision, OIDC discovery and
anonymous file denial checks. Nginx validated and the external
public revision matched the deployed revision. The default
anti-framing policy remained DENY for anonymous file responses.

All seven pre-cutover SQLite snapshots passed quick_check.

Rollback:
- Previous container: `xcenter-id-public-f7aa27b` on port 18928.
- Database snapshots:
  `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-a63d8d6.63g0fjsn`
- Saved Nginx configurations:
  `/srv/xcenter/infra/changes/pre-dashboard-a63d8d6.una7350a`

Restore the saved proxy configurations and validate/reload Nginx
to return to the previous application revision. Do not restore
database snapshots without assessing subsequent live writes.

SMTP and IMAP were unchanged.

The native build workflow completed successfully:
- iOS unsigned device IPA
- iOS simulator
- Android APK
- Android AAB

Native marketing version 1.9.7, build 52.
Build receipt:
https://github.com/Xarber/xcenter-id/actions/runs/48252422478

The initial desktop workflow failed because an existing test
expected app-container file replacement to remain permitted.
The test was updated to enforce the new overwrite prohibition
while preserving permitted rename and deletion assertions.

Corrected desktop revision: `fb2807f`.
Build receipt:
https://github.com/Xarber/xcenter-id/actions/runs/48260093723

Desktop workflow status at receipt capture: success

- macOS Intel: success
- macOS Apple Silicon: success
- Windows: success
- Linux: success

Remaining limitations:
- Authenticated feature acceptance and physical-device runtime
  verification remain deferred.
- iOS share-extension installation and App Group behavior
  remain unverified despite successful compilation.
- Finder library mutations require real mount verification.
- Secure .library archive import/export remains deferred.
- Historical Antigravity and NVIDIA contribution reviews remain
  deferred by user request.
- Appliance root storage remains critically low.
- The automatic backup timer was subsequently verified on 26 December. See [recovery evidence](INCIDENTS.md).

## Protected CI readiness

The manually dispatched **Verify a production release candidate** workflow checks a completed `main` installer matrix by run ID, source revision, attempt, asset size and SHA-256. The optional appliance step is read-only. It checks the configured production data mount, backup disk headroom, timer and most recent backup result, verified snapshot freshness, and the live issuer and anonymous files boundary. It reports the live revision and backup timestamp.

To connect the appliance, a GitHub repository administrator can create the `production-appliance` environment, restrict it to `main` and configure reviewers. Set `XID_APPLIANCE_HOST` and `XID_APPLIANCE_USER` as environment variables. An appliance administrator can install `deploy/xcenter/production-readiness.sh` as a fixed, root-owned authorized-key command on a dedicated account. Use the SSH `restrict` key option, deny interactive shells and grant read-only access to the hosts and resources used by the command. No general sudo or Docker access is needed. Store only this connection's private key as `XID_APPLIANCE_PREFLIGHT_KEY`. Supply the independently verified server host key as `XID_APPLIANCE_KNOWN_HOSTS` in OpenSSH known-hosts format. Keep credentials in the protected GitHub environment.

The first live run requires the authorized appliance route and a verified installer candidate. The existing operational cutover and rollback procedure still applies. Before enabling automatic activation, verify isolated database snapshots and rollback, candidate health, Nginx validation, signed desktop and mobile activation, and the web-only path on the appliance.

Preflight compares the live web revision with the tested candidate's API source, data layer and appliance runtime definition. A changed runtime calls for web and API staging together. A matching runtime is a candidate for web-only staging after confirming the running API revision on the appliance. The exact 1.9.14 candidate changes API runtime files.

## Operator-staged cutover

After GitHub verifies the candidate, stage the exact signed web export and compatible API in the existing versioned deployment layout. Use isolated SQLite snapshots for API staging and probe the candidate on a free loopback port. Keep the prior web/API service available. Review database migration compatibility before approving a cutover. Use a forward fix or explicit operator recovery for a migration that cannot roll back safely.

Install the root-owned `production-cutover.sh` and `production-readiness.sh` together in an appliance-managed directory. In `/srv/xcenter/data/.xcenter-id-releases/<revision>/approved-cutover`, write four lines in this order.

```text
run=<verified main production run ID>
attempt=<verified run attempt>
previous=<current 40-character web revision>
port=<staged loopback port>
```

The versioned directory, its parent and the approval file must be root-owned and protected against non-root writes. The local operator can invoke the fixed command as `production-cutover.sh "deploy <run> <attempt> <revision>"`. The optional GitHub dispatch uses the separate `production-cutover` environment after the existing candidate verification job. Restrict that environment to `main`, require approval and use a separate `XID_APPLIANCE_CUTOVER_KEY` bound to this command only. Reuse the pinned host identity. Keep the preflight connection read-only.

When a dispatch requests both appliance preflight and cutover, the cutover waits for the read-only appliance check to pass. A dispatch without the optional preflight still requires candidate verification and the cutover command's own appliance checks.

The cutover takes an appliance lock, verifies the candidate and a fresh checked online backup, then replaces the single issuer upstream and reloads validated Nginx. Use the existing manual procedure if the live issuer configuration has multiple upstreams or a different site layout. A failed public check restores the prior issuer configuration and verifies the previous revision. The script retains both the prior service and the backup receipt alongside the cutover result. It leaves sample-site routing, mail listeners and SQLite state under the existing operator policies.

### Cold web installs and browser updates

Keep the public asset location in `deploy/xcenter/id.xcenter.it.conf` on the same loopback upstream as the account API. Apply the scoped change to the actual site, preserving live settings such as the PeerJS upgrade route. Check the staged configuration with `nginx -t`, retain the prior site file, reload gracefully and verify the live issuer, revision and anonymous rejection. Restore the prior configuration if checks fail.

A fresh browser requests the entire offline shell in one batch. The 1.12.0 worker fetches 53 entries. A single HTTP 429 rejects the entire cache installation. Public GET and HEAD requests under `/_expo/` and `/assets/` have a separate paced budget. They carry neither cookies nor authorization to the API. Account, update and file transfer limits stay independent. Review the burst allowance against the actual signed export as the number of assets grows.

The same public location uses [gzip content negotiation](https://nginx.org/en/docs/http/ngx_http_gzip_module.html) for compressible assets of at least 1 KiB. Keep it scoped to these public paths. A client sending `Accept-Encoding: gzip` should receive `Content-Encoding: gzip` and `Vary: Accept-Encoding` on a large JavaScript asset. A client sending `gzip;q=0` must get the original. Compare the SHA-256 of both decoded responses with the signed asset. Never enable this rule for private responses.

Check both browser states after deploying. In an empty profile, load the public version history, wait for an active worker and reload while offline. For an existing installation, the previous worker can continue serving open tabs while the new worker waits. Close every window and tab for the site, including the installed web app, and reopen it. The active cache and version should advance without deleting site data. The Electron desktop app and mobile apps have separate update feeds.

### Backup when the system disk is full

The scheduled backup normally uses the read-only container and mounted state. Below 128 MiB of free space on the runtime disk the same service uses the installed SQLite CLI online backup API directly on the data volume. It runs under the runtime UID without extra groups, capabilities, credentials or user startup scripts. Each source opens read-only, with a bounded wait. Both paths check the production revision, mount, inventory and minimum data space. A second read-only process checks every copied database before the receipt and atomic rename. Failure leaves an unpublished pending directory. Never use a filesystem copy of an active WAL database.

An emergency backup does not restore capacity for a new service. Check system and data disks separately, confirm the timer's latest successful receipt, and ensure the runtime can create a container before staging. Retain the previous backup helper for rollback. The timer must use the installed helper after reboot. This path does not replace independent off-host recovery.

### Account request sources

When running the API behind the supplied reverse proxy, set `AUTHNJS_TRUSTED_PROXY` on the API container to the one address it sees as the immediate socket peer. On the bridge network verify the current gateway with Docker inspection during staging. Verify that only the host proxy can reach the loopback published port. Each proxied location must [replace the forwarded address](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header) with `$remote_addr`. Do not append a chain or accept a client-supplied value. For a direct listener leave the variable unset. A network change requires reviewing this value before the switch.

The sign-in, device verification and hosted Internet Account endpoints use that same source decision. A missing setting behind a reverse proxy will group its users together, so check the staged environment explicitly. In the staging fixture validate two distinct sources and the single-source throttle. Keep the existing separate Nginx limits. No production load tests or address logging are needed.

### DAV gates before and after a switch

The issuer and loopback probes use the public host and forwarded HTTPS identity. Validate the public baseline before starting. The candidate must return the expected revision, OIDC discovery with S256, a 401 for anonymous files, and DAV discovery for both services. Each well-known PROPFIND must redirect with status 308 to the base's canonical collection home. An anonymous PROPFIND there must receive 401. A different target or anonymous success aborts the switch. Repeat the checks against the public origin after reload and the previous revision on automatic rollback.

These checks do not authenticate, request personal records or prove a device enrolled. Verify principal, empty calendar discovery and read/write behavior separately. Six cutover tests ran on Linux, including rejection of an incorrect DAV location and anonymous collection access. The production 1.12.0 baseline passed these probes through the host and through loopback on 26 December 2026.

### Immutable web assets

Deploy each signed web tree read-only with its own API process. `services/api/dashboard-assets.mjs` walks only the public `_expo` and `assets` directories at startup. It also checks an exact list of seven public shell, worker, manifest and icon filenames at the root, each capped at 256 KiB. The cache holds at most 32 MiB of file and encoded bytes, with a 16 MiB per-file limit and bounded traversal. Larger or unindexed objects stream from the export. Scripts, HTML, styles, SVG, web manifests and WebAssembly from 1 KiB can be precompressed with gzip and Brotli. Each encoding has its own validator and uses `Vary: Accept-Encoding`. Shell responses retain `no-cache`. Before honoring a validator the server rechecks the file type, device, inode, length and nanosecond modification and change times. A replaced file falls back to streaming. Revision probes always read the live file. Roll out a changed export with a fresh process. Do not edit its files in place.

Keep the proxy’s public-only gzip fallback for uncached assets. At staging compare the identity, gzip and Brotli bodies with the canonical file after decompression. Check the browser can restart offline. Never enable compression on a proxy location handling private account responses.

### Private proxy traffic

Keep access logging disabled on both the HTTP redirect and HTTPS origin. No query strings or full resource paths belong in request logs. The ID site keeps the 3 MiB body envelope and waits for each complete upload request before forwarding it. A 3200 KiB buffer fits a normal maximum body. The appliance uses a dedicated worker-only directory under `/run` for spillover, verified as tmpfs. Check the directory owner and mode 0700 after validating configuration. Do not share that directory with another service. The runtime mount alone does not exclude system swap.

Limit larger and chunked requests to 32 simultaneous requests per source and 80 overall, about 250 MiB of worst-case request buffers together. The limit excludes requests without a body and declared lengths under 10,000 bytes. Return 429 on saturation. Allow 30 seconds between client body reads. Each upload chunk still gets its own authorization check. Disable proxy caching and response temporary files at virtual host level. A slow reader will exert backpressure, so watch upstream connection counts alongside disk free space. Existing public distribution and temporary receiver rules still apply.

Test with `python3 deploy/xcenter/nginx-private-streams.test.py` on a Linux host with nginx installed, as an unprivileged user in a separate network namespace with only loopback up. The test substitutes local listeners and temporary paths. Deploy only the corresponding virtual host changes, preserve all site-specific upstreams and the previous configuration, validate with `nginx -t`, reload gracefully and recheck revision, authentication, both DAV services and public assets. Restore the saved virtual host on failure. See the [request buffer](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_body_buffer_size), [response file](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_max_temp_file_size) and [concurrent request](https://nginx.org/en/docs/http/ngx_http_limit_conn_module.html) documentation.
