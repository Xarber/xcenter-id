# Active tasks

Assignment opened 16 November 2026. Legacy source baseline `e617758`.

| Order and ID | Priority and request | State | Dependencies, evidence and next action |
| --- | --- | --- | --- |
| 1 AUTHN-001 | Review the legacy repository and save findings | Verified | Static inventory and source findings in [legacy review](LEGACY_REVIEW.md). Runtime and historical credential validity were outside this verification. |
| 2 AUTHN-002 | Start the overhaul with an Expo account dashboard | Implemented | Source under `apps/dashboard`. Type check, sample test, Expo alignment, web export and Chrome sample flows passed. Native runtime remains pending. Next, establish the installed-device test baseline and keep web/PWA work independent of identity setup. |
| 3 AUTHN-003 | Connect the account manager and reusable Expo SDK to passwordless identity and consent | Implemented | Isolated issuer tests verified the account and browser consent flows. The Expo SDK hands off to the issuer. Native device callback and physical FIDO2 verification remain open. |
| 4 AUTHN-004 | Complete applicable UADS portal, SDK and operational requirements | Queued | Requires the identity/data services and release scope. Track PWA, onboarding screenshots, developer tools, updates, production configuration, accessibility and operations. |
| 5 AUTHN-005 | Validate and release supported artifacts when authorized | Queued | Requires prior implementation and preparation. Apply UADS §8 before starting builds or triggering CI through a push. |
| 6 AUTHN-006 | Critical priority, review file saving and account encryption | Verified | [Security findings](SECURITY.md). Static review established unsafe path construction and unauthenticated or optional encryption. Legacy runtime disabled by default. |
| 7 AUTHN-007 | Finish the secure replacement API | Implemented | Typed records, optimistic revisions, quota, pagination and read-only grants implemented. Synthetic isolation, encryption and signed-token tests passed. Account lifecycle, quota, sync, rotation and operational gates remain pending. Depends on AUTHN-003 for end-to-end identity verification. |
| 8 AUTHN-008 | Redesign the web page with Expo and preserve the old site | Implemented | New Expo root landing and PWA export. Legacy pages preserved in place. Chrome verified first entry, return, manifest and offline reload. Actual PWA installation, update UI and distribution remain pending. |

| 9 AUTHN-009 | Stage AuthNJS on X-Center for testing | Implemented | Private web preview served over HTTPS at 6882dae. Browser verified developer navigation and account entry. Live API and account preview need a validated issuer and gateway. See [preview runbook](XCENTER_PREVIEW.md). |
| 10 AUTHN-010 | Developer registration and app identity enforcement | Implemented | Pending registry, operator approval and API checks pass synthetic tests. Expo page requires authenticated gateway, trusted issuance policy and live verification. |
| 11 AUTHN-011 | Reusable React Native package and integration documentation | Implemented | Dashboard consumes the package. Native browser PKCE helper passes SDK 58 type checking. Live callback, backend token exchange, session storage and physical-device verification remain open. See [integration guide](INTEGRATION.md). |
| 12 AUTHN-012 | Build native artifacts under §8 and §9 | Queued | [Run 43853292379](https://github.com/Xarber/xcenter-id/actions/runs/43853292379) submitted for 0762414. iOS jobs started. Both Android jobs stopped at signing validation before compiling. A subsequent SDK change needs its own verification when ready. Live identity remains an independent external dependency. |

AUTHN-006 and the storage portion of AUTHN-007 moved ahead of live identity integration to address the requested security and data-integrity priority.

The Expo web export was the smallest build needed to verify the redesigned public shell and offline behavior under §8. Live issuer verification and native/release builds remain open. The next action is to configure and test an isolated passwordless issuer with two registered clients and a distinct account console client. No Docker executable is available on this host.

| 13 AUTHN-013 | Deploy a real passkey-first identity service and account settings | In Progress | Same-origin account backend and Expo Web passkey settings implemented. Verify enrollment and sign-in with a synthetic account in isolated storage before cutover. Email enrollment is unavailable until an ownership-verification transport is configured. |
| 14 AUTHN-014 | Brand X-Center ID and add native tabs | Implemented | Editable icon, native tab bar and shared branding added. Run web and source checks, then validate native artifacts and device behavior. |

AUTHN-013 deployed at b528298; browser tests passed against isolated X-Center storage. AUTHN-014 branding and tab code passed TypeScript. Pending work includes email verification delivery, OAuth and shared-data integration, account-backup validation, and native artifacts/device checks. Next action: configure and verify email ownership delivery, then connect OIDC and consent to the passkey session. See [live deployment](XCENTER_ID.md).

### Usage checkpoint

Five-hour window reached 9% remaining and resets 16 November at 16:05:56 CET. Weekly window had 86% remaining and resets 23 November at 11:05:56 CET. Section 0 pauses new work. After usage permits, implement and test email ownership verification with a configured delivery provider, then connect OAuth issuance and consent to the passkey session and verify the latest native artifacts. The native build matrix is still pending for the branded code.

### 16 November production expansion

| Order and ID | Priority and request | State | Dependencies and next action |
| --- | --- | --- | --- |
| 15 AUTHN-015 | Replace shield branding with an original icon | Implemented | Layered identity-card SVG and raster exports deployed and fetched from public HTTPS. Native runtime remains pending. |
| 16 AUTHN-016 | Expand identity profiles and OIDC consent | In Progress | Profile and OIDC exchange passed two-client virtual-authenticator tests. Mail-backed choices and physical security keys still need live verification. |
| 17 AUTHN-017 | Ship actual sample apps, permissions, shared storage and developer onboarding | In Progress | Two sample apps passed stage OAuth, writes, grant/revoke, and shared-folder tests. Portal submission passed; public DNS-proof activation and developer revocation remain to be exercised end to end. |
| 18 AUTHN-018 | Provide inbound SMTP, outbound delivery, verified email and Hide My Email | In Progress | Local SMTP and STARTTLS verified. Public port 25 is refused and the root MX remains iCloud. Configure routing and authenticate an SMTP submission provider before enabling public receive, verification and outbound. |
| 19 AUTHN-019 | Publish the production account platform at id.xcenter.it | Implemented | Live web/OIDC revision 1e940dd verified. Daily SQLite snapshots active. Public mail, off-device restore and native artifacts remain open. |

The previous public identity deployment served revision 1e940dd. The latest source at daca54d adds the guarded mailbox-composition adapter. No SMTP submission provider has been configured. The [native artifact run](https://github.com/Xarber/xcenter-id/actions/runs/43899352702) was submitted for daca54d. Android signing secrets remain unavailable. Keep the older private account database and host available for its existing passkeys.

Next external prerequisite for mail is verified ingress for port 25 to the appliance or a dedicated inbound provider. Use mail.xcenter.it and hme.xcenter.it first. Inventory managed iCloud addresses and approve an apex coexistence plan before changing xcenter.it MX. Send only after configuring an authorized SMTP submission sender and verifying delivery, SPF, DKIM and DMARC.

### Account manager redesign

| Order and ID | Request | State | Dependencies and evidence |
| --- | --- | --- | --- |
| 20 AUTHN-020 | Replace the web layout, fix onboarding and split passkey signup from profile setup | Implemented | Staged Chrome verified passkey signup before profile, avatar upload, introduction persistence and Settings replay. Public source is revision 9aa9969. Physical passkeys and assistive technology testing remain open. |
| 21 AUTHN-021 | Centralize all permissions in X-Center ID | Implemented | Sample mutations moved into the account-authenticated permissions API. Staged Chrome verified the old URL redirects. Recheck the complete sample grant and revoke flow. Third-party activation rejects issuer-host callbacks. |
| 22 AUTHN-022 | Add web and native account sections, private file browser and admin-controlled alias eligibility | Implemented | Native tabs open the canonical pages in the system browser. File isolation covered by API tests and staged Chrome verified upload and removal. Native device runtime remains pending. Admin role is a deployment allowlist of stable account IDs. Live mail routing is still blocked. |
| 23 AUTHN-023 | Animate service icons on sign-in | Verified | Six icons rendered in Chrome at 1366×900 and 390×844. The public sign-in is served from revision 9aa9969. |

| Order and ID | Request | State | Dependencies and next action |
| --- | --- | --- | --- |
| 24 AUTHN-024 | Fix web scrolling, fullscreen and mobile navigation, and orbit service icons | Verified | Staged Chrome verified compact scrolling, sticky header, orbit pause and Reduced Motion. Physical mobile browsers and standalone fullscreen remain unverified. |
| 25 AUTHN-025 | Suggest authenticator-based passkey names and allow rename/removal | Implemented | Staged Chrome verified rename, default suggestion on second enrollment, name override and removal. Provider resolution and fallbacks covered by automated test. Real hardware verification remains open. |
| 26 AUTHN-026 | Add private file folders | Verified | Staged Chrome verified folder creation and upload. API tests covered nesting, account isolation, root listing and denying non-empty removal. |
| 27 AUTHN-027 | Improve third-party sign-in, consent, permissions and sample apps | Implemented | Staged Chrome verified delegated signup and consent, durable app data access, structured notes, own record deletion and sample sign-out. Native library rendering remains unverified. |

Native preview for deployed revision 9745b7f was queued in [run 43934382712](https://github.com/Xarber/xcenter-id/actions/runs/43934382712). Verify each artifact and exercise the installed app after the run. The previous run produced an iOS Simulator artifact, canceled its device job, and failed both Android variants because release signing was missing.

### Native account controls and registered app linking

| Order and ID | Request | State | Dependencies and next action |
| --- | --- | --- | --- |
| 28 AUTHN-028 | Replace browser links with native account controls and secure sign-in | Implemented | Native account controls use a device-confined session. Isolated Chrome and API QA verified fixed return, code exchange, profile, sessions, folders and logout. Device installation and actual app interactions remain pending. |
| 29 AUTHN-029 | Show registered app and developer metadata at consent, auto-login linked apps, allow unlinking | Implemented | Isolated cross-site QA verified branding registration, linked-app SSO, sharing, unlink and consent on relink. Native client callback and relying-party in-app email sign-in remain pending. |
| 30 AUTHN-030 | Route username sign-in to verified-email code or passkey | Implemented | Username lookup, fallback and code lifecycle tested. External code delivery still requires working SMTP submission. |
| 31 AUTHN-031 | Enable mailbox receiving and sending, show account storage categories | In Progress | Storage categories verified. Local SMTP certificate and isolated on-appliance submission, receipt and inbox retrieval verified. Public TCP 25 timed out, as did outbound direct connections to Gmail and iCloud. Public MX ingress and upstream submission remain blocked. |
| 32 AUTHN-032 | Publish two external test apps with distinct hostnames | Implemented | Distinct origins, callback URLs, access grants and unlinking verified using isolated accounts. Public revision 4637889 passed HTTPS and exact OAuth callback initiation checks on both dedicated hostnames. |

The earlier revision 9745b7f produced both iOS artifacts in run 43934382712. The Android jobs failed at the release signing configuration step. This is historical build evidence only.

Native account controls and the registered sign-in component were submitted in [run 44055741615](https://github.com/Xarber/xcenter-id/actions/runs/44055741615) from 72e60f8. Both Android jobs failed at the release signing gate. The iOS device and simulator jobs succeeded and both artifacts are present. Installed-device checks remain pending because no usable simulator runtime or physical test device was available.

| Order and ID | Request | State | Dependencies and next action |
| --- | --- | --- | --- |
| 33 AUTHN-033 | Dedicated app permission pages and profile save feedback | Verified | Isolated Chrome verified app URLs and grants, profile save and rejected writes, 320 px dark layout, and Reduced Motion. |
| 34 AUTHN-034 | Revise developer app profiles and add admin review, verification and storage controls | Implemented | Browser tests covered app editing, callbacks, global developer profile, review eligibility and admin access denial. API tests covered role and recency checks, app/developer verification and changing account quotas. Production admin access awaits a configured account. |
| 35 AUTHN-035 | Create the Implement X-Center ID skill | Verified | Skill Creator validation passed after installing PyYAML in a temporary environment. |
| 36 AUTHN-036 | Give mail composition a separate window and keep New email reachable | Verified | Isolated Chrome with an inbox fixture verified fixed launcher, separate dialog, Escape and draft retention. Local STARTTLS delivery was separately verified on X-Center. |
| 37 AUTHN-037 | Evaluate external SMTP delivery | Verified | Transport evaluation completed. Implementation and external delivery verification continue under AUTHN-039. |

Public web revision bd6b402 is deployed on the account and sample origins. Both iOS artifacts are from the native preview source 72e60f8. The Admin dashboard awaits an authorized production account assignment. External SMTP delivery remains deferred by the user.

### 17 November follow-up

Mail confidentiality and mailbox transport move ahead of the compact navbar fix at the user's request. Independent account and repository work can proceed while public mail routing is blocked.

| Order and ID | Request | State | Evidence, dependencies and next action |
| --- | --- | --- | --- |
| 38 AUTHN-038 | Read and clean up mail in web and native, with attachments and safe formatting | Implemented | Owner-scoped reader, downloads, pagination and confirmed deletion. Compose accepts optional formatting and an attachment. Chrome independently verified the message URL, passkey return, pagination and persistent deletion. Native reader and composer typechecked and still need installed-device testing. |
| 39 AUTHN-039 | External delivery, Hide My Email and mail-client interoperability | In Progress | Reopened AUTHN-037. User-approved Iliadbox TCP 25 rule and Cloudflare subdomain MX are active. STARTTLS and authoritative DNS passed; apex remains iCloud. Source implements Hide My Email management. Next perform independent external delivery, then enable alias issuance. Outbound IPv4/IPv6 SMTP and external verification remain blocked; submission and IMAP are unfinished. |
| 40 AUTHN-040 | Mobile and web parity, device labels, signup/passkey naming, localized dates and Italian plus other main languages | Implemented | Shared overview, friendly native device labels, native localized date picker, and six-language navigation/date labels. Signup options validate the username and use it for passkey creation. Clean dependency install, source checks and signup option regression passed. Full translation and installed-device testing remain open. |
| 41 AUTHN-041 | Permission toggles, incremental authorization and full unlink revocation | Implemented | Chrome on an isolated issuer verified selected token scopes, incremental authorization, revoked token denial, absence of the published app from Permissions after unlink, and relink. Production deployment and native verification remain open. |
| 42 AUTHN-042 | Friends, share files and app data, and polish web and native file browsers | Implemented | At 390 px, an isolated issuer with two accounts verified invitations, saved-place sharing and revocation, nested folder creation, file upload, scoped download, file grant revocation, and deletion. Native device and production publisher verification remain open. See [Friends](FRIENDS.md). |
| 43 AUTHN-043 | Preserve horizontal scroll in the compact account navbar | Verified | Replaced by fixed main tabs and a vertical sidebar. Phone-width Chrome verified all four admin tabs fit without horizontal scrolling and the selection updates after navigation. |
| 44 AUTHN-044 | Grant the production account xarberyt admin and rename it to xarber | Implemented | Targeted production rollout assigned xarber and the Admin allowlist to the existing stable account. Verified isolated re-encryption and rollback, live deployment, database assignment and anonymous denial. Authenticated Admin tab remains to verify. |
| 45 AUTHN-045 | Rename and brand the GitHub repository | Verified | GitHub confirmed Xarber/xcenter-id remains private. Updated topics, description, homepage, origin, README and banner. |
| 46 AUTHN-046 | Fix Android signing and prepare AltSource and distribution | In Progress | No matching release identity or prior signed distribution found. User authorized a new key; local identity verified and four GitHub secrets configured. AltSource generator passed fixture checks. Build start gate remains pending independent work, then verify APK/AAB and device artifacts and generate metadata from release receipts. |

### 17 November usage checkpoint

The five-hour window reached 9% remaining and resets at 17:28:55 CET on 17 November. The weekly window had 43% remaining and resets at 11:05:56 CET on 23 November. UADS §0 pauses new work.

- Mail ingress is live. The updated SMTP receiver from `94ccae4` accepted an isolated fixture over TLS and persisted the message. The production public hostname then accepted the local mailbox recipient and refused external relay. The earlier container is stopped and retained for targeted rollback. Inbound delivery from a truly independent external mailbox still needs a test. The direct outbound path times out to Gmail and iCloud from the appliance on both address families. Next establish an outbound route before configuring verification codes, public SMTP submission or mail-client access. Router internet settings exposed no SMTP egress control.
- The dashboard changes are on `testing`. API suite passed 20 tests, dashboard suite passed 2, TypeScript and Expo dependency checks passed. When work resumes, finish publisher-approved friend app-data sharing and the remaining localization, then stage the smallest necessary web export and exercise mail, signup, consent, unlink and sharing on isolated accounts. The compact navbar fix remains ordered after email.
- A dedicated Android signing identity and four GitHub secrets are ready. No app build started during this assignment. Apply §8 after remaining independent work. Then verify installed native behavior and generate the AltSource from a validated release artifact.

### 17 November resumption

Usage permit confirmed. Added publisher-approved friend sharing for saved places and the associated API isolation test. Production web still reported bd6b402, and DNS and signing configuration were present. Browser staging and native artifacts remain pending.

Friend app-data sharing landed on `testing` at `be44dc9`. Chrome at 390 px passed mock-API sharing and revocation. A separate Chrome run against an isolated HTTPS issuer passed username-first signup with a virtual passkey, paging to the 101st stored email, opening it, deleting it, and confirming the deletion after reload. Both clients now expose older email. API suite passed 21 tests, dashboard suite passed 2, and dashboard typecheck and web export passed. External transport, a real publisher UI run, native verification and production deployment remain open.

The subsequent isolated issuer run verified persisted friend sharing and revocation with two separate Chrome accounts. Core mailbox controls and birthday labels now use the shared six-language catalog. Direct outbound TCP 25 also timed out from the Mac, while inspection found accepting IPv4 and IPv6 OUTPUT chains on the appliance. The location of the outbound failure remains unconfirmed. Public web cutover needs a verified recovery snapshot under UADS §24. The production storage mount currently has about 1.5 GiB free, below the existing backup job's 2 GiB guard. Inspect disposable app-specific caches and recheck snapshot readiness before cutover.

Italian Chrome passed the isolated birthday and mailbox flow. Added a dedicated native composer with isolated status, draft retention and keyboard-aware layout. Android workflow now rejects APKs and AABs signed by a different certificate. Verified workflow syntax and comparable signatures with a synthetic signed JAR. No Android or iOS device was available for the new UI, and no native build was dispatched.

Dedicated mailbox readers now use individual web URLs and native modal screens. Isolated Chrome verified passkey return, direct reload, return to a paged inbox and persistent deletion. File sharing and recipient-only downloads also passed in isolated Chrome. The dashboard dependency audit identified a moderate transitive advisory in Expo fingerprint tooling. A scoped override resolved it and the clean-install audit passed.

### 17 November weekly usage checkpoint

The weekly window reached 34% remaining with no reset credits and a reset scheduled for 23 November at 11:05:56 CET. UADS §0 applies a 35% minimum with five to six days until reset. The five-hour window had 49% remaining and resets 17 November at 22:45:39 CET. Implementation and verification commits through `7821843` were confirmed on `origin/testing`. No native release workflow was dispatched.

When usage permits, resume AUTHN-039 first. Verify public delivery with an independent sender, confirm outbound TCP 25 availability with the line provider, and validate outbound delivery before enabling verification mail. Recheck production snapshot readiness on the low-space mount before staging a cutover. Continue independent localization and native release preparation, then apply the UADS §8 build gate and verify the Android certificate and both iOS artifact formats. AUTHN-043 remains ordered after email. Generate distribution metadata from validated release receipts.

### Admin and support continuation

The user waived the weekly pause for this assignment and requested the native preview build after changes. The five-hour checkpoint still applies.

| Order and ID | Request | State | Dependencies and next action |
| --- | --- | --- | --- |
| 47 AUTHN-047 | Admin photos, account locks and deletion | Implemented | API and isolated 390 px Chrome verified admin JPEG access, lock, session loss, unlock and confirmed deletion. Identity information is removed and separate encrypted data remains subject to retention. Installed native and production verification remain open. |
| 48 AUTHN-048 | Member feedback, shared admin support inbox and mailbox replies | Implemented | Two admins could open the same request on an isolated issuer. Chrome and API checks confirmed one reply reaches the requester's Mail and role checks reject unauthorized readers. Native runtime and production remain open. |
| 49 AUTHN-049 | Accept support email at the requested domains | Implemented | Isolated SMTP accepted both exact opt-in addresses and denied other recipients on their domains. Public `id.xcenter.it` is a CNAME. Apex MX remains iCloud. Public delivery and external replies depend on inbound routing and an authorized outbound sender. |
| 50 AUTHN-050 | Start the native build after implementation | Verified | [Run 44138528022](https://github.com/Xarber/xcenter-id/actions/runs/44138528022) was dispatched for `207627d`. Both Android jobs started while both iOS jobs were queued. Artifact validation and release remain under AUTHN-046. |

Build gate reconciliation. Admin and in-app support implementation and source preparation are complete. The isolated browser and SMTP checks passed. Public routing, external mail, production backup headroom and installed-device checks depend on services or artifacts outside this source change. This user explicitly requested a native preview after changes. Dispatch it on the tested development revision without release publication.

### Remaining queue continuation

AUTHN-038 gained confirmed bulk mail cleanup on web and native. API tests passed for ownership, cross-origin denial, malformed input, request bounds and retry safety. Isolated Chrome at 390 px verified cancel and persistent selected-only deletion. Native runtime remains open. The latest native run targets an earlier commit and remains separate from this batch. Public web still reports `bd6b402`, and the production storage mount still has 1.4 GiB free.

| Order and ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| 51 AUTHN-051 | Preserve sessions under account lock and add separate sign-out-all | Implemented | API tests and isolated Chrome verified the locked state, unlock restoring the same session, and separate revocation. Device and production checks pending. |
| 52 AUTHN-052 | Account-holder-confirmed username request with admin approval | Implemented | API and Chrome verified request, dashboard confirmation, restricted admin approval and changed mailbox username. Email OTP is transport-dependent. |

The user reaffirmed priority for external internet mail, followed by authenticated mail client access. Outbound TCP 25 from X-Center still timed out to Gmail and iCloud. Public support routing remains pending. The Italian shared overview, pluralized status, and revised admin controls passed 390 px isolated Chrome. The 22 API tests and dashboard typecheck passed. The prior native run built the AAB and both iOS variants. The universal APK job failed and is being diagnosed.

AUTHN-046 build diagnosis. Run 44138528022 completed three artifact jobs. Gradle assembled the APK, then its final certificate assertion failed. The workflow now explicitly signs the final APK and retains its independent fingerprint and architecture checks. Next validate a fresh run on the new source revision. The previous artifacts omit the bulk-inbox, lock and username changes.

### Five-hour checkpoint

The five-hour window reached 8% remaining and resets on 17 November at 22:45:39 CET. UADS §0 pauses new work. The user's weekly override remains in effect. [Native retry 44145142129](https://github.com/Xarber/xcenter-id/actions/runs/44145142129) was confirmed queued for `31891c3`. The earlier AAB and both iOS artifacts passed their SHA-256 checks and the AAB signer matched the expected Android certificate. Physical devices, release publication and AltSource remain unverified.

Resume the user's priority order with AUTHN-039. Establish and verify an external inbound delivery path and a usable outbound route, then finish authenticated SMTP submission and mailbox access for external clients. Continue support address routing with the existing iCloud apex route preserved. Recheck the production snapshot guard and verify the retry's Android APK, AAB and iOS artifacts before any release. AUTHN-043 remains sequenced after mail.

### 18 November follow-up

Production revision 861128c is now live at id.xcenter.it and both sample hosts. A checked six-database rollback snapshot is at the protected host path recorded in the operations runbook. New priority is the reusable integration skill, then native crash, authenticated admin access and account detail moderation, locked account support, and inbound email verification while external sending remains unavailable.

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-053 | Integrate X-Center ID skill | Verified | Installed and source-controlled skill validated with Skill Creator. Independent review completed and clarified native versus confidential backend registration. |
| AUTHN-054 | Native accountStatus crash | Implemented | Unsupported Intl constructor dependency removed; missing-constructor regression passed. Native run 44245479618 is building; installed-device verification remains open. |
| AUTHN-055 | Admin authentication, icons, avatar fallback and user detail controls | Implemented | Isolated Chrome and API checks passed. Deployed d4de743; authenticated production and native-device checks remain open. |
| AUTHN-056 | Support access while account locked | Implemented | Browser/API verified preserved and fresh passkey support-only sessions with reply history. Deployed d4de743; native device remains unverified. |
| AUTHN-057 | Temporary verification using mailto and authenticated inbound mail | Implemented | Signed SMTP regression and descriptive browser draft passed. Live service accepts verify@mail.xcenter.it over TLS and rejects relay; first real independently sent message remains unverified. |


18 November batch checkpoint: AUTHN-054–057 are implemented. API tests passed 24/24, dashboard tests 3/3, TypeScript and the UADS structural validator passed. Isolated Chrome passed in-session browser/native confirmation, cross-account denial, default avatars, account detail moderation, warnings, locked passkey support-only access and replies, descriptive mailto, and cross-client PKCE redemption/replay denial. The signed loopback SMTP regression verifies the matching sender and code, rejecting forged headers, changed content and replay. Native runtime and the first independently sent external verification message remain unverified.

Build gate: independent implementation and preparation for this batch are done. Production export and the requested four-job native preview are the next verification steps. No stable release or public artifact publication is planned. APK certificate verification remains to validate on the new run. External outbound transport, submission/IMAP, complete localization, physical devices and distribution publication remain outstanding; the compact navbar item remains ordered after mail by the user.

Dependency gate: the dashboard audit reports the high picomatch advisory GHSA-fc5q-39xc-vjpf (CVE-2026-112366), including transitive Expo/Metro build tooling. The affected upstream releases extend through 4.0.7 and no patched npm release is currently available. Do not force a framework downgrade or disable the audit. API audit reports zero vulnerabilities. Stable publication remains gated on resolution or an authorized, justified exception. The diagnostic native preview and targeted runtime deployment remain distinct from stable release publication.


Production receipt: API/Web d4de743 is live with old versions retained and six checked recovery snapshots. Native preview [44245479618](https://github.com/Xarber/xcenter-id/actions/runs/44245479618) targets the same source and has all four jobs running. It has not been reported as built or released. Commits dd78ce5 and d4de743 were pushed to testing. Hardware-backed signing was attempted and failed with device-not-found; unsigned commits were used under UADS §36. No main/beta promotion or new distribution publication occurred.

Final 18 November checkpoint: API/Web d4de743 and SMTP diagnostics 8bd6b7c are deployed. Public Chrome signed-out routing passed without JS exceptions; SMTP STARTTLS/verification recipient/relay denial passed; all live databases passed quick_check. The receiver has zero restarts. Both fresh Gmail and iCloud TCP25 probes timed out. First real incoming verification, external sending, mail-client submission/IMAP, complete translation and installed-native verification remain outstanding. No background monitoring is promised; the actual four-job GitHub build is running. Deployment and recovery details are in operations/XCENTER_ID_PRODUCTION.md.


### 18 November administration, app backend and navigation expansion

New requests are ordered below; external direct mail investigation (AUTHN-039) has explicit priority and runs first. The user prefers fully local mail and asks for actionable network remediation rather than automatically introducing a relay. No relay account creation or external provider is authorized by this preference.

| ID | Request | State | Acceptance and next action |
| --- | --- | --- | --- |
| AUTHN-058 | Explain admin controls; verify any user/app; delegate admin; capacity units | Implemented | Labeled accessible controls, server-enforced roles and audit trail, root-admin protection, verification controls independent of developer review requests, KB through TB quotas and formatting. |
| AUTHN-059 | Verified app hosted private database and public data | Implemented | Encrypted app-isolated collections, bounded authenticated writes, revoked app denial, explicit per-record and profile-field publication, anonymous public reads, quotas and management. No arbitrary SQL or automatic publication of existing records. |
| AUTHN-060 | Sidebar plus Account/Apps/Settings/Admin navigation, preferences, icons, progressive editing | Implemented | Shared navigation model; native and responsive web sidebar, main bottom tabs; persistent language/theme, support under Settings, app-icon fallback, samples only under temporary Developer Options; edit buttons or dedicated grouped forms. |
| AUTHN-061 | Developer documentation website | Implemented | Public documentation route for installation, registration and secure integration, hosted-data API and credential boundaries; working links and accurate examples. |
| AUTHN-062 | Verified/admin sender badges in mailbox | Implemented | Mailbox badges use server-authenticated internal sender provenance on web and native. |

Inspection clarified the third control on the protected administrator's own profile is premium-alias entitlement, while regular-account controls begin with lock, sign-out-all, deletion. Existing icon title attributes are insufficient for touch discoverability.

| AUTHN-063 | Show current Hide My Email state | Implemented | Alias status is explicit in web and native mailbox views. |
| AUTHN-064 | App-to-app permission toggles during linking and incremental authorization | Implemented | Developer-declared source collection requests, publisher opt-in, exact user consent, live grant checks and unlink/restriction revocation. No decorative toggles. |

Mail network findings: A matches measured outbound IPv4; IPv4 has no PTR. Both local IPv4/IPv6 OUTPUT chains accept traffic. Appliance-interface capture observed 8 outbound SMTP SYN packets and no SYN-ACK; IPv4/IPv6 attempts timed out. Iliadbox Internet and IPv6 configuration were inspected while signed in; no SMTP unblock setting exists in those screens, IPv6 inbound firewall is already disabled. No network/firewall/mail settings changed. The full incoming port allocation and static IP do not establish permission for outbound SMTP. Exact drop location remains unconfirmed. Iliad may need to enable outgoing TCP25 and delegate/configure PTR; this cannot be configured in ordinary forward DNS.

| AUTHN-065 | Per-user external email limits, administrator override/removal | In Progress | Persist UTC day/month counters; external recipients only, default 10/day and 100/month; separate global free-plan ceiling; admin-editable limits and visible usage. Reserve before delivery and retain ambiguous/failed attempt reservations to prevent retry overrun. |

User selected further self-hosting investigation followed by SMTP2GO fallback, then created and signed into the free relay account. Domain verification and protected credential setup are the next mail actions. Receiving and the iCloud apex route stay local/existing.


### Email pause and non-email completion batch

The user explicitly paused email work at 2% reported weekly usage and asked to finish the other items. This pause applies to email implementation, relay setup and email runtime verification, not the whole assignment. The prior request not to stop solely for session usage remains applicable to the remaining authorized batch. Email changes already made are preserved for review; do not activate the external relay while paused.

Relay state: mail.xcenter.it and id.xcenter.it are verified in the signed-in SMTP2GO account; their approved CNAME records were published without changing apex/iCloud MX. hme.xcenter.it was submitted in the browser but its DNS details and verification remain unfinished. No SMTP/API sending credential was created or copied, no relay was enabled, and no external test message was sent. Resume from the Safari verified-sender page.

| AUTHN-066 | Premium Hide My Email address format and dashboard creation | Implemented | Premium regular-format addresses are creatable from the dashboard, and the delivery/visibility controls use the live alias state. |

Non-email implementation: dynamic administrator roles and user verification, pending/active app verification independent of DNS activation, KB–TB quotas, encrypted app-owned/user-owned collections with explicit public flags and recipient ACLs, publisher-enabled cross-app collection grants, public profile name flags, mobile sidebar and bottom screens, language/theme preferences, progressive profile editing, private developer sample entry, and developer documentation are being finalized. Source and browser verification and push are the next actions. Native runtime evidence remains outstanding.

APK diagnosis: run 44245479618 built both iOS variants and the Android AAB. The APK was assembled and signed with the expected certificate; the verification parser missed the actual `V3.0 Signer: certificate SHA-256 digest:` prefix and produced an empty observed hash. The parser now accepts the certificate-digest line independently of that prefix, retaining fingerprint comparison. A new native run remains subject to the build start gate.


Non-email verification checkpoint: 28 API tests passed, 4 dashboard regressions passed, dashboard TypeScript and Expo Web export passed, and both workflow YAML files parsed. Isolated 390px Chrome passed persisted Italian/dark preferences, Account/Apps/Settings tabs and admin-only fourth tab, drawer navigation, read-only profile/Edit/Cancel, user verification, 2 GB quota and live role changes, hidden sample entries, and public developer docs. Real registered public clients obtained app_data access tokens; declared source-collection consent granted the intended cross-app read. Wrong-client redemption, replay and app restrict/restore/delete checks passed. Screenshots were visually inspected.

Hosted API tests additionally verify private recipient messaging and withdrawal, no recipient writes/deletes, ciphertext at rest, failed publication-flag tampering, service-key namespace isolation, source-grant revocation and restriction. Physical iOS/Android runtime, physical FIDO2, full accessibility review and changed-code coverage percentages remain unverified. Dashboard audit still fails on the unpatched build-tool picomatch advisory; API audit is clean. No stable publication is permitted by these checks.

Build gate reconciliation: non-email implementation/preparation is complete. Email setup and premium-alias changes are explicitly paused by the user. New native preview is now the next applicable build verification; it will remain a private preview from testing. Production deployment is intentionally deferred because the current source also preserves email behavior changes from before the pause; deploying this combined revision would activate paused email work. Prior production remains d4de743 API/Web and 8bd6b7c SMTP. The next safe rollout must explicitly reconcile the paused email configuration and database migrations, take seven checked database snapshots (including app-data.sqlite after its creation), and retain prior versions.

Final source receipt: feature batch `b6b4f84`, APK parser `65031be` and sparse-checkout fix `2a92156` are pushed to `origin/testing`. Confirmed remote preview [44325257679](https://github.com/Xarber/xcenter-id/actions/runs/44325257679) uses exact source `2a92156e0d3fd4a676c02af112f68720b4e931c9`; Android APK/AAB jobs have started and both iOS variants are queued. Do not infer build completion. Final web export passed. No new production deployment, stable release or distribution metadata publication occurred. All remaining email work stays explicitly paused; native runtime and remote artifact results remain dependent verification.


### Email resumption

The user explicitly resumed all email work. Resume AUTHN-039 and AUTHN-062/063/065/066: finish approved sender-domain verification and protected relay credentials; test external delivery; implement dashboard-created regular-format premium aliases with shared username reservation; finish the unverified-address transfer workflow and sender trust badges; then authenticated external mail-client submission and mailbox access. Production rollout and a fresh native preview follow independent implementation and verification. Preserve the prior email-pause history.


### Resumed mail implementation checkpoint

AUTHN-039/062/063/065/066 are implemented in source with runtime verification outstanding. Thirty API regressions passed, including actual loopback SMTP authentication/sender isolation and TLS IMAP fetch/folder/flag/append/revocation, signed versus forged-header sender badges, competing inbound verification and premium namespace collision/reservation. Dashboard typecheck passed. The user confirmed the external relay test arrived. Mail client public ports and dedicated id.xcenter.it DNS were explicitly approved; DNS is published and router rules await verified saving after a control timeout. SMTP2GO tracking is Off. Existing production source remains d4de743 API/Web and 8bd6b7c ingress until staged rollout passes.

Preview 44325257679: simulator succeeded; iOS device canceled (cause unestablished), APK failed because the script path was relative to android/, AAB still running at inspection. The script now uses GITHUB_WORKSPACE. Reapply the build start gate after current mail preparation, then launch a fresh private preview. No stable release or distribution claim.

Storage inspection: SharedData has about 870 MB free; root about 2.08 GB. No disposable X-Center ID cache large enough to resolve this was found. Another project's temporary build storage is large but has not been altered. Preserve all retained release dependencies and existing backup guard. Targeted checked snapshots can use root; the nightly shared-volume backup guard remains blocked by space. Record rollout-specific recovery evidence before cutover.


Both approved router rules are now saved and visibly Active: TCP465→192.168.1.30:465 and TCP993→192.168.1.30:993, all source addresses. No DMZ or unrelated rule changed. Source checks and preparation for the current batch are complete; the smallest web export is now required for real browser verification and staging. Private native preview follows this integration. Pending hardware/real-mail-client tests and provider/inbound round-trip evidence are recorded dependencies. Existing backup limitation remains explicit.


Mail source 5c3187f is pushed to testing. Both public mail-port rules are saved. Six pre-migration databases plus the new seventh app-data database passed online snapshot quick_check at `/var/lib/xcenter-id-rollbacks/pre-mail-5c3187f.nxq70s3m`. Staged API/OIDC, incoming STARTTLS/support acceptance/relay denial and IMAP/submission TLS passed. Browser alias and mail-client credential flows passed. Thirty API tests passed in the actual Linux image after correcting test-environment prerequisites. Final visual polish wraps long addresses and clears stale reactivation feedback. Old preview is finished: simulator/AAB succeeded, APK failed script location, device canceled; replacement preview follows final preparation.


Production email milestone: API/SMTP/client listeners5c3187f and Webc27d386 are live. Public TLS465/993, exact revision/issuer, anonymous admin/mail denial and external relay→publicMX→support-inbox receipt passed. The user independently confirmed iCloud delivery. First rollout auto-restored prior services because a stale check expected public samples200; corrected hidden-sample404 check passed on retry. Prior containers/proxies and seven checked snapshots retained. Detailed receipt: operations/XCENTER_ID_PRODUCTION.md. Nightly backup remains space-blocked; actual third-party mail client login, external owner verification proof, physical FIDO2/native runtime and full localization remain unverified.

Current implementation and preparation are complete for this mail batch. The next required native verification is a private four-format preview from testing; no stable release/public source publication is authorized by this batch. Physical/runtime checks depend on artifacts/devices, and external mailbox ownership proof requires the mailbox owner. The unpatched dashboard build-tool picomatch advisory continues to fail the stable release gate; the API runtime dependency audit is clean. New build requested explicitly by the user and allowed as a private diagnostic preview.


New private native preview [44335880160](https://github.com/Xarber/xcenter-id/actions/runs/44335880160) is confirmed queued for exact9aa4ee94031b36b575ddc14256682016cb87c999. Four-format results remain pending. [Mail verification report](reports/MAIL_ROLLOUT_2026-11-18.md) records checks and missing evidence. Commits5c3187f/c27d386/9aa4ee9 are confirmed onorigin/testing and unsigned because the configured hardware signing identity was unavailable. No temporary branch/worktree created; unrelated Finder metadata remains untracked.

### Dashboard polish and publication review

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-067 | Fix app linking, authorizations and developer documentation | Implemented | Isolated Chrome exercised a registered client, code exchange, and visibility in Apps and Permissions. Linked sample apps are visible to their owner, while the public sample directory stays hidden. Apps links to the platform-neutral OIDC and HTTPS API guide. |
| AUTHN-068 | Polish onboarding, profile, controls and identity prompts | Implemented | Four shared introduction steps, row-sized selection controls, profile avatar and age group, and automatic confirmation for mail-client actions and confirmation of a pending username change. Submitting a username change request requires the signed-in session. Broader review of remaining legacy controls and admin prompt flows is open. |
| AUTHN-069 | Improve friends and sharing | Implemented | Ten-character single-use invites, fragment-based links, web/native invitation dialogs and username requests. Existing 32-character invites remain accepted. Profile photos respect public profile settings. Separate file share groups. Verify installed-device sharing and profile-photo rendering. |
| AUTHN-070 | Improve mailbox and private email choices | Implemented | Mail index includes bounded subject, sender and text preview, with a default web sender icon. Composer adds formatting and attachment controls. Consent offers the primary address, verified emails and one Hide My Email choice. Generated aliases are available without premium, custom names are limited to eligible admins, and disabled aliases can be permanently deleted on web. Verify current mail UI and consent choices in production before marking verified. |
| AUTHN-071 | Scrub sensitive history and publish if safe | Blocked | All five remote branch histories were rewritten and verified. Reviewed 18 artifact archives and logs for 10 runs. An authenticated request still retrieved an excluded historical file by its old commit ID after the rewrite. Keep the repo private while GitHub purges retained history. See the [publication review](reports/REPOSITORY_PUBLICATION_2026-11-19.md). |

The earlier native build stopped before runner allocation because GitHub rejected the account's billing setup. No replacement native build was submitted for this batch.

Dashboard follow-up: AUTHN-067–070 source is deployed as 310186a. Isolated Chrome exercised registered-client authorization, linked apps and permissions, onboarding, friend invitation, profile navigation and inline checkbox layout. Thirty-one API tests, four dashboard tests, typecheck and Expo Web export passed. Live discovery, revision and the rendered manual guide passed. A development integration can now be attempted. A real app's callback ownership, token exchange and unlink behavior must still be tested for that app. Native release builds and publication review remain pending.

- App registration management follow-up: developer deletion for pending and active registrations; separate account and global admin inventories; database icon action for eligible apps. Record rollout and browser evidence after verification.
- The installed integration skill and tracked copy cover framework-neutral OIDC and link to the manual developer guide, alongside the optional Expo adapter.

- App management source `8f1fca2` pushed to testing. Isolated phone-width Chrome passed a single scoped admin inventory, database navigation, administrator deletion, and owner deletion of a pending registration. The skill passed its validator and the installed copy matches the tracked version. Production rollout at 18806 stopped during unpack with ENOSPC. The live shared data volume had zero free file entries despite reporting hundreds of MB free. Public revision 310186a and discovery remained available. Next retry staging after file entry headroom is restored.
- External storage extension: add XHDD alongside primary, retain identities and durable routing indexes on primary, report unavailable storage as 503. The admin volume health inventory is implemented as a prerequisite. Remaining placement and volume setup are tracked in [additional volumes](operations/STORAGE_VOLUMES.md). Confirmed 4 TB XHDD hardware exists on the host, but the VM cannot see it and the documented APFS mounts are read-only. Writable presentation and indexed placement are required before allocations are enabled.

- App management and storage health deployed at d595995 after file entry recovery. See [rollout and rollback](operations/XCENTER_ID_PRODUCTION.md). 33 API tests, 4 dashboard tests, typecheck and web export passed. XHDD attachment and indexed placement remain open.
- The installed skill now covers dedicated app storage, per-user records, same-app recipient grants, cross-app consent, public interfaces, and the unsigned-app browser handoff. An isolated Chrome run completed confidential OIDC through a browser-only HTTPS callback, verified issuer/audience/nonce/signature, and tested the fixture product session pickup before completion, with an incorrect verifier, on first use, and on replay. Each integrating backend must implement its own expiring atomic pickup.

### App profile and email verification

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-072 | Share the standard profile and photo with all signed-in apps | Verified | Chrome completed a registered app sign-in using only `openid`, checked UserInfo and the protected JPEG, and confirmed that anonymous and unlinked access were denied. Email and age stay separately consented. Developer docs and integration skill updated. Production 3faa812 returned 401 to signed-out avatar requests and rendered the updated public guide. |
| AUTHN-073 | Restore email verification and give Check delivery feedback | Implemented | Chrome added an unverified address, submitted a link through an isolated authenticated SMTP fixture, confirmed it in a second tab and saw Verified in the original tab. API tests covered wrong-account confirmation, replay and rejected SMTP submission. Production relay authenticated over TLS. The original mailbox attempt and installed native UI are unverified. |

The web export is deployed. See the [production receipt](operations/XCENTER_ID_PRODUCTION.md). Physical native UI verification depends on an updated installation. Work usage percentages were unavailable.

| ID | Request | State | Evidence |
| --- | --- | --- | --- |
| AUTHN-074 | Make the integration skill perform registration preparation, DNS activation and target-app sync work | Verified | Installed and tracked copies match and pass skill validation. Checked the portal action labels against the dashboard source and the storage and permission instructions against the API contract. The unnamed target app was not changed. |

Usage checkpoint under UADS §0. The five-hour window has 4% remaining and resets on 2026-11-19 at 01:26 CET. The weekly window has 70% remaining and resets on 2026-11-25 at 15:25 CET. The verified local skill update is published to testing as d72aa7c. Next runnable checks after the short-window reset require the target app repository for its integration, the mailbox owner's real verification attempt for production inbox confirmation, or an updated installed native build for native UI validation.

### App and profile badges, permissions refresh and mail controls

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-075 | Show verified-app, verified-profile and administrator badges and refresh linked-app branding in Permissions | Implemented | One current registry snapshot supplies both linked-app views. Account badges use server state in the dashboard, friend profiles, consent and UserInfo. Phone-width Chrome verified name/icon/description refresh on focus, app and profile badges, and the OIDC role claims. Live discovery exposes the claims. Installed native verification is pending. |
| AUTHN-076 | Hide Check delivery when no verification is pending | Implemented | Shared web/native predicate covers idle, superseded, expired and active requests. Native alias deletion is available after disabling. Isolated Chrome and SMTP fixture verified hidden before request, visible while pending, and hidden immediately after confirmation. Native alias deletion and badge rendering await an installed build. |

Queue reconciliation before the web build under UADS §8. Compact horizontal tab navigation was superseded by four fixed main tabs and a vertical sidebar. Browser verification is next. The XHDD still does not appear as a writable guest disk, so production placement cannot be enabled. Public repository work still depends on historical secret and artifact remediation. Native build verification previously failed at runner allocation. Independent badge and email implementation is ready for an isolated browser run using the web export.

AUTHN-004 follow-up. Added a public offline fallback for non-root dashboard navigation while keeping private API and identity traffic outside the service worker cache. The smallest required build is the web export for a browser disconnect/reconnect check. Native preview [44462753022](https://github.com/Xarber/xcenter-id/actions/runs/44462753022) for dbb1d6c finished with all four jobs failing before allocation. GitHub reported failed payments or a spending-limit problem. The nightly snapshot job resumed successfully on 19 November at 04:22 CET. All seven produced databases passed read-only quick_check.

Latest reconciliation. Production d430aad includes AUTHN-075/076 and the PWA fallback. API tests (33), dashboard tests (6), typecheck, UADS validation, web export, and authenticated fixture browser flows for branding and verification passed. Public revision, offline fallback HTML, service worker, discovery and signed-out restrictions passed. Chromium failed to launch for the final offline disconnect test because the Mac ran out of writable space. The startup and recovery checks for the new worker on a real browser remain open.

Remaining queue dependencies: the XHDD is absent from the guest block-device list, so indexed placement remains unimplemented and unavailable. The next storage action is writable disk presentation followed by indexed placement and disconnect/reconnect tests. Public visibility remains blocked on historical secrets and retained artifact review; GitHub still reports this repository as private. Native preview allocation requires fixing GitHub Actions billing, then rerunning the four jobs and verifying installed devices. PWA update prompts, full installed-device coverage, and broader UADS rollout remain open.

The repository publication assignment is blocked on GitHub server-side cleanup. The four-job native workflow is enabled and ready to dispatch on the sanitized testing branch once public visibility can be enabled safely. The last private run failed at runner allocation due to the account billing or spending-limit check.

GitHub Support displayed a successful submission confirmation for the historical-data purge request. The ticket list had not shown a ticket number at verification. Publication and the native build depend on GitHub completing the purge and a fresh check of the old file URLs.

### Consent requirements and friend import

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-077 | Show app and developer badges separately, use the developer profile name, and make email and age requirements editable | Implemented | Required claims are enforced by the issuer and managed by the registration owner. Verified developer name edits require review. Phone-width Chrome verified editable requirements, blocked missing scopes and email approval without a selected address, a locked age switch, developer name and separate app badge, and the dashboard button row. |
| AUTHN-078 | Support optional friend sharing and describe the full integration surface | Implemented | Linked app bearer tokens can read accepted friends after independent consent. Same-registration friends can be matched using their pairwise subjects. Chrome verified pairwise subject matching, omission for an unlinked friend, scope denial and revocation. The installed skill was refreshed and validated. |

Build gate. The implementation and fixture preparation for the current consent and Friends batch are ready. A web export is the next prerequisite for browser and deployment checks. The private repository publication and native preview remain pending GitHub support cleanup.


UADS §0 checkpoint on 19 November. The weekly window has 54% remaining and resets on 25 November at 15:25 CET, six days and about three hours away. Its applicable minimum is 55%, with no weekly reset available. The five-hour window has 97% remaining and resets today at 17:23 CET. API tests (34), dashboard tests (6), TypeScript, UADS validation, web export and isolated browser end-to-end checks passed. An earlier hosted-data test returned 503 while the local disk was nearly full and passed on rerun. Next, stage this tested export and API on 18811, take and verify the seven production snapshots, test discovery and anonymous Friends denial, then cut over from d430aad with rollback retained. Production remains on d430aad. Installed native behavior remains unverified.

### Persistent app sessions and Expo account overview

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-079 | Keep linked app sessions active and renew on activity | Verified | Rolling 14-day refresh was verified and deployed in 5ddcb7a. See the subsequent rollout receipt. |
| AUTHN-080 | Add a configurable Expo account overview and update the integration skill | Implemented | Configurable Account Overview and secure browser sign-in are in the published SDK and integration skill. Installed integration verification remains separate. |
| AUTHN-081 | Deploy the consent and Friends release together with the session update | Verified | Consent, Friends and sessions were verified and deployed in 5ddcb7a. |

19 November usage checkpoint. The five-hour window has 94% remaining and resets at 17:23 CET. The weekly window has 53% remaining and resets 25 November at 15:25 CET, just over six days away. The applicable minimum is 55%, with no weekly reset available. Source inspection confirmed a ten-minute relying-party OIDC access token, no registered refresh grant, and a separate twelve-hour first-party account session. New implementation and deployment are paused. Resume with AUTHN-079 when usage permits or the user explicitly overrides the checkpoint.

The user explicitly overrode the weekly checkpoint for AUTHN-079 through AUTHN-081. The five-hour checkpoint still applies. The issuer supports opt-in 14-day rolling refresh, with 10-minute access tokens, client binding, encrypted renewal and reuse revocation. The Expo package includes a host-configurable account overview and the tracked skill covers the preferred secure browser and session handling. The isolated refresh flow passed. The next build is the web export for final combined regressions and deployment. The native preview still awaits the separate repository publication dependency.

AUTHN-077 through AUTHN-081 are deployed as 5ddcb7a. Isolated consent, Friends and rolling-session flows passed, and production discovery and anonymous restrictions were verified. The tracked and installed integration skill both document the complete flow. The Expo overview passed package typecheck and React Native Web rendering. Physical native UI and the existing publication/build dependency remain open. The one-batch weekly checkpoint override ends here. See the [deployment receipt](operations/XCENTER_ID_PRODUCTION.md).

### Storage navigation, developer identity links and consent management

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-082 | Align action groups and keep app storage navigation in its originating section | Implemented | Consolidated actions at the row end and kept storage return origin separate from admin role. Pending browser verification of both entry paths. |
| AUTHN-083 | Show a GitHub profile link for developers | Implemented | Stored an optional validated GitHub profile URL, with verified status reset when identity changes. Added portal display and admin review link. Pending browser verification. |
| AUTHN-084 | Manage app consent and confirm returning sign-ins | Implemented | Added first-party linked permission controls and explicit repeat consent. Isolated API tests passed owner, required permission and optional scope cases. Pending full browser and installed native checks. |
| AUTHN-085 | QR and short-code approval for input-constrained devices | Implemented | Added OAuth device authorization for confidential registered apps, manual and QR entry, native scanner, and integration skill instructions. Isolated tests passed token binding, repeat consent, cancellation, code replay, and scanner URL validation. Pending real browser and native camera checks. |
| AUTHN-086 | Separate user app data from service storage | Implemented | User-owned records now count toward the account quota and list under account app containers. Service DB quota counts service-owned records. Isolated tests passed quota and owner separation. Pending live storage page check. |
| AUTHN-087 | Styled account mail and app security notices | Implemented | Added multipart HTML templates and security notices for linked, changed, and unlinked apps. MIME, escaping and support regressions passed. Pending rendered mailbox and real delivery verification. |

19 November usage checkpoint. The weekly window has 47% remaining and resets on 25 November at 15:25 CET. Between now and 19 November at 15:25 CET, the 55% minimum applies and no reset is available. The five-hour window has 52% remaining and resets at 17:23 CET. The previous override applied to the completed session and overview batch only. Investigation confirmed the storage return link uses the user's administrator role to choose its destination. The next implementation is to separate route origin from that role and cover both storage entry points before moving on to developer identity and consent.

Batch source validation passed 38 API tests, seven dashboard tests, dashboard TypeScript, UADS manifest validation and skill validation. Production and native builds remain pending. Next, export the eligible web candidate and run the isolated browser flows for storage navigation, GitHub profile, browser and device sign-in, and mailbox notices before staging production with rollback.

19 November UADS §0 checkpoint. The five-hour window has 9% remaining and resets at 17:23 CET on 19 November. The weekly window has 40% remaining and resets at 15:25 CET on 25 November. The batch-only override cannot override the five-hour pause. Implementation and source evidence are pushed at `632861f` on `origin/testing`. Resume by checking both windows, exporting the dashboard, exercising QR and manual authorization against the actual isolated browser route, and validating activity messages and both storage back links before a staged production cutover. The production website and native distribution remain pending.

The user requested immediate production deployment and took over feature testing. AUTHN-082 through AUTHN-087 are live in web/API revision `b4ca80c49ccd6a4b2c6c70d13b1fce58668b1067`. Production checks covered verified backups, deployment revision, service startup and public issuer routes. Feature acceptance and installed native verification remain open. See the [production receipt](operations/XCENTER_ID_PRODUCTION.md#account-storage-and-device-sign-in).

### Device navigation, app access, mail clients and account SDK

| ID | Request | Status | Next action |
| --- | --- | --- | --- |
| AUTHN-088 | Repair device back navigation, sidebar, returning OIDC form and read-only linked email | Implemented | Verify actual browser POST origin and signed-out device links. |
| AUTHN-089 | Remove user-owned app data on unlink, remove misleading file-browser link and show capacity editing only from administration | Implemented | Verify owner/app separation, including service-owned records and unrelated user records. |
| AUTHN-090 | Developer-managed OAuth client credentials | Implemented | Add recent-authenticated renewal and revocation. Keep app registration and subject IDs stable. |
| AUTHN-091 | Shared mail-client settings UI and Spark reconnect investigation | Implemented | Verify production TLS and service status, then review credential lifetime and rate limiting. |
| AUTHN-092 | Private apps, approved membership and access requests | Implemented | Enforce membership across authorization, token exchange and existing app access before exposing owner controls. |
| AUTHN-093 | Self-contained account overview and host customization | Implemented | Add SDK sign-in states and secure browser integration hook, followed by account and app links and sign-out. |
| AUTHN-094 | Unverified local/custom installations and cross-data trust settings | Implemented | Design restricted app identity independent of DNS proof, explicit warnings, and source-owner trust policy enforced on reads. |

AUTHN-088 through AUTHN-093 source implementation checkpoint. The live IMAP and SMTP ports answered with a valid TLS certificate, and the mail-client container reported zero restarts. Source and tests identified a reconnect rate-limit issue and no password expiration. Local TypeScript and all 38 API tests passed. Native developer management links to the authenticated web portal. Full browser/device verification, Spark compatibility and production rollout remain open.

AUTHN-094 implementation note. A DNS-free registration must be a separately identified registration with an exact loopback callback and PKCE or a confidential backend using device authorization. The issuer must label it before consent and keep its credentials and subjects separate from verified registrations. Keep default publisher policy secure registrations, allow a stricter verified-only policy, and require explicit publisher opt-in and consent warnings before permitting a DNS-free registration to read cross-app records. Apply that policy to both permission mutation and every subsequent authorized read. The registry, developer portal, consent warning and hosted-data policy are implemented. API tests verify secure-by-default, the publisher opt-in and verified-only exclusion. Real browser and native verification remain pending.

Follow-up deployment receipt for AUTHN-088 through AUTHN-094. Production web, API and TLS mail-client service use `f465477`. Expo web export, Chrome mobile device-page return and sidebar layout, actual browser issuer form consent, returning email picker absence, the refresh lifecycle, 38 API tests, seven dashboard tests, TypeScript, UADS declarations and integration skill conformance passed. Local registration and trust settings have API coverage. Actual Spark setup, Velunivo production login with a user account, and the installed native/SDK screens remain pending user acceptance.

### Mail credential notice, sign-in polish and release history

| ID | Request | Status | Next action |
| --- | --- | --- | --- |
| AUTHN-095 | Restore the generated mail password to its notice and add icon-only copy controls | Verified | The 0.12.0 rollout verified the one-time mail password notice and icon-only copy control in mobile web. |
| AUTHN-096 | Email OTP autofill and independent sign-in loading states | Implemented | The 0.12.0 rollout verified separate username progress and web OTP input. Physical native AutoFill remains to verify. |
| AUTHN-097 | Put Mail clients beside Create private email address and fix mailbox spacing | Implemented | The mailbox includes Mail clients beside address controls. |
| AUTHN-098 | Remove the top divider on the first mail-access settings row | Implemented | The first mail settings row uses the leading-border exception. |
| AUTHN-099 | Write a changelog and assign UADS versions across project history | Verified | Structured source history and full version notes are present with release provenance. |
| AUTHN-100 | Investigate Spark's failed second sign-in and server-supplied name and avatar | Blocked | Isolated IMAP reconnect passed in the 0.12.0 rollout. Spark-specific second sign-in and profile presentation still require the installed client and account owner. |

UADS §0 checkpoint at 18:24 CET on 19 November 2026. Weekly usage remaining is 33%, below the 35% minimum for the 25 November 15:25 CET reset, with no reset credit available. The five-hour window has 65% remaining. The prior rollout override ended with that rollout. The new requests are recorded above and implementation resumes at AUTHN-095 when the usage gate permits. Production remains on `f465477`.

| ID | Request | Status | Next action |
| --- | --- | --- | --- |
| AUTHN-101 | Show signed-in user and app developer in separate consent sections | Implemented | Isolated issuer check verifies distinct sections. |
| AUTHN-102 | Add direct administrator verification for developers | Implemented | Test verifies registered developers are listed and can be verified before requesting review. Developer and user badges remain independent. |
| AUTHN-103 | Replace the private-app friend picker with a searchable list and switches | Implemented | Verify on a mobile-width account page with accepted friends and exact username search. |

Batch override authorized on 19 November. AUTHN-095 through AUTHN-100 source work and 0.12.0 history implemented. Isolated TLS IMAP test reconnects with the same credential and reads the same mailbox using another authentication mechanism. Spark acceptance and installed native OTP AutoFill remain to verify.

AUTHN-095 through AUTHN-103 web/API and mail-client changes are live in 0.12.0 revision `418f89c`. Chrome at phone width verified icon-only copying from the one-time password notice, independent username progress, OTP field and numeric paste, the mailbox link and settings divider, private-app friend and username switching, separate consent sections and version history including one-time update highlights. API and dashboard suites passed 39 and seven tests. UADS manifest and TypeScript passed. The changelog appendix covers every source commit through the implementation revision. Isolated TLS IMAP verified reconnect and continued mailbox access with the same password. Native installed UI, OS-supplied email OTP suggestions and Spark's actual reconnect remain unverified. See [production receipt](operations/XCENTER_ID_PRODUCTION.md#dashboard-0120-and-mail-reconnect-compatibility).

### AUTHN-104 · Preferred account overview and secure sign-in completion

Implemented under the user's final one-batch usage override. The integration skill recommends one AccountOverview in Settings, mandates ASWebAuthenticationSession on iOS, and documents verified callback and backend pickup completion. Expo SDK 0.3.0 adds managed iOS backend pickup with automatic sheet dismissal and a managed same-origin HTTPS website redirect. Eleven dashboard tests, the freshly packed SDK typecheck and skill validation passed. Installed iOS and Android behavior and an actual relying-party browser redirect remain unverified.

### Native dashboard parity and standalone public SDK

| ID | Request | State | Next action and verification |
| --- | --- | --- | --- |
| AUTHN-105 | Match the mobile web dashboard on native, especially Administration, and preserve native features | Implemented | Native Overview and Administration source in `48d0420`. Added bordered groups, row dividers, restored status colors and the profile hero, and included web Administration inventory controls. Dashboard TypeScript and eleven tests passed. Native preview and installed iOS/Android checks remain. |
| AUTHN-106 | Publish reusable X-Center ID modules in a separate public GitHub repository and update the integration skill | Implemented | [Public SDK](https://github.com/Xarber/xcenter-id-sdk) tested source `816b0f3` covers Expo, SwiftUI, Compose, Flutter, HTML and Next.js/Vercel. Browser, Node, Swift macOS and iOS Simulator compilation, Android library compilation, Flutter analysis and widget tests passed. Real registered-device sign-in remains to verify. |

20 November checkpoint under UADS §0. Weekly usage had 21% remaining, with no reset credit and a 35% minimum until the reset moves to under five days away. The weekly reset is 25 November at 15:25 CET. The five-hour window had 84% remaining, with a reset at 15:15 CET on 20 November. The prior one-batch override has expired. Resume by rechecking both limits, then compare mobile web and native Administration for AUTHN-105. No implementation, build, or SDK publication began in this checkpoint.

The user overrode the usage gate for this assignment on 20 November. The standalone SDK was created from a fresh Git history with reviewed source, branding and synthetic tests. Its integration skill is also installed locally and maintained in both repositories.

Verification links for AUTHN-105 and AUTHN-106 are in the [native dashboard and SDK report](reports/NATIVE_DASHBOARD_SDK_2026-11-20.md). The dashboard's first run was rejected before setup. After anonymous verification showed the repository was public, a second preview was dispatched from `fdde5ca`. A native install is still required to verify presentation and real account actions.

### Consent presentation and app file access

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-107 | Add a still night background and group cross-app permissions by linked source | Implemented | Static consent art and source-linked consent and resource checks. Isolated issuer tests cover linked and unlinked source states. Rendered phone scrolling remains to verify. |
| AUTHN-108 | Register and test an actual app requesting two Velunivo exports | Implemented | Live registration is active. Both Velunivo collection declarations are saved. The test app homepage, PKCE redirect and rejection of an unauthenticated callback passed. Live approval and successful code exchange require the account holder. |
| AUTHN-109 | Add delegated owned-files read, owned-files read/write, and shared-files read | Implemented | Scoped resource and consent tests cover isolation and revocation. Authenticated native and web host flows remain to verify. |
| AUTHN-110 | Show read-only app data folders in Files when the verified developer opts in | Implemented | Storage tests cover owner-only browsing, download, mutation denial and opt-out. Installed dashboard testing remains. |
| AUTHN-111 | Remove legacy AuthNJS from the current source | Verified | `16512dd` removes tracked retired files. Its parent retains the original tree. See [verification report](reports/CONSENT_AND_RETIRED_TREE_2026-11-23.md). |

23 November checkpoint at the user's direction. Five-hour usage was 4% remaining, with reset at 16:09 CET on 23 November. Weekly usage was 85% remaining, with reset on 30 November at 11:09 CET. The legacy cleanup is on the default branch as `8df94c4`, with history preserved.

AUTHN-112 · **Implemented.** Active registered apps can use private user-owned records with a linked user grant and `app_data` before app verification. Service database keys, public publication and cross-app publishing still require verification. Focused hosted storage and issuer tests passed after this correction. Next action is to run full checks for the correction, sync the standalone SDK documentation and scope allowlist, and resume the pending production test app's DNS and callback setup when access is available. No feature deployment or new native build was started.

### Devices, Files and integration icon guidance

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-113 | Dedicated native device sign-in with opt-in QR scanning and six web/native code slots | Implemented | Local issuer confirms one code input and six visual slots. Native requires a review action and the issuer still requires approval. Installed-device camera and layout verification remain. |
| AUTHN-114 | Show app container icons and usage and limit content editing to the developer's own account | Implemented | Files, Data usage and admin show icon and usage. First-party routes enforce verified publisher ownership, opt-in and user link. See hosted storage tests. |
| AUTHN-115 | Finder-style Files with upload icon, multiple uploads and inline create/rename | Implemented | Native and web changes, with owner and content-preservation API tests. Verify chooser, keyboard, layout and accessibility on installed devices and browser. |
| AUTHN-116 | Make the real app icon a high-priority recommendation in the integration skill | Implemented | Registration guidance prioritizes the product's real icon and leaves it optional. Local and repository skill copies updated. |

Follow-up for AUTHN-108 and AUTHN-113–116. The live test registration is already active and verified, and the public issuer accepts its authorization start. Confirm the developer passkey to save the two requests, then verify the saved state before attempting live consent. The registered HTTPS callback still returns 404. Local 390-pixel browser checks passed for the Files workflow and the issuer's code form. iOS and Android bundles exported successfully. Installed-device verification remains open. See [verification report](reports/DEVICE_FILES_2026-11-23.md).

### Reopen consent settings, refresh native sign-in and release

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-117 | Reopen and redo the live Velunivo Consent Test settings | Verified | Read-only production configuration verification confirmed both Recent neighborhoods and Ride insights are saved. |
| AUTHN-118 | Refresh the native sign-in screen with a subtle, slowly animated night background | Implemented | Native sign-in preserves the existing form, adds a fixed background and pauses its subtle opacity animation when inactive or Reduce Motion is enabled. Source checks pass. Verify layout and input behavior on an installed build. |
| AUTHN-119 | Deploy the updated app and start the native build | Verified | Web/API revision `fcea370` is live and passed the staged and public checks. [Native preview 45264711602](https://github.com/Xarber/xcenter-id/actions/runs/45264711602) is running all four jobs from the same commit. Check artifacts and native runtime after completion. |

23 November usage checkpoint under UADS §0. The five-hour window has 7% remaining and resets at 21:45 CET on 23 November. The weekly window has 70% remaining and resets at 11:09 CET on 30 November. No portal mutation, new implementation, production deployment or build started for this follow-up. Resume with AUTHN-117 and AUTHN-118 before the release gate.

### Onboarding and release history

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-120 | Apply updated UADS §§16, 37, 40 and 44 to onboarding and past changelogs | Implemented | Added full-screen replayable tours, concise archive cards, per-version links and Developer Mode Git notes. Chromium exercised desktop and mobile with a synthetic account. Native capture, runtime checks and stable release evidence remain pending. |

[Verification report](reports/ONBOARDING_RELEASE_HISTORY_2026-11-23.md) records production, preview and screenshot evidence.

### File transfers, developer settings and device-code follow-up

| ID | Request | State | Next action and verification |
| --- | --- | --- | --- |
| AUTHN-121 | Use remaining account storage as the file limit and upload simultaneously with per-file progress and cancellation | Implemented | Web browser verified parallel rows, per-file cancel and large downloads. API tests verify quota and encrypted transfer handling. Native runtime remains pending. |
| AUTHN-122 | Drag files in or between folders, add Move and remove the redundant Download button | Implemented | Web local upload drop and internal drag-to-folder verified. Both platforms have Move pickers. Native uses the system document picker for incoming files. |
| AUTHN-123 | Give changelog pages Back, put Developer notes on full notes, and expose Developer Mode | Verified | Web archive Back, gated full-version commit notes and explicit Developer Mode passed browser checks. Native source passed TypeScript. |
| AUTHN-124 | Replace the simulated device-code slots with six actual inputs | Implemented | Production web exposes six inputs. Staged 320 px browser verified independent fields, focus and combined code entry. Native runtime remains pending. |
| AUTHN-125 | Reconcile previous requests, including the test registration and unverified app storage | Implemented | Earlier requests reconciled against source and deployment receipts. Test registration and callback tracked by AUTHN-108 and AUTHN-117. Linked unverified apps retain user-owned private storage. |

Usage checkpoint under UADS §0 on 23 November. Five-hour usage has 9% remaining and resets at 02:46 CET on 24 November. Weekly usage has 55% remaining and resets at 11:09 CET on 30 November. Resume with AUTHN-121 and AUTHN-122 before any deployment or native build. The consent callback still returned HTTP 404. The passkey-gated sharing save is unverified. The active-unverified-app rule for user-owned storage remains implemented and covered by the API suite.

### Administration, account lifecycle, consent and switching

| ID | Request | State | Dependencies and acceptance criteria |
| --- | --- | --- | --- |
| AUTHN-126 | Show app pictures in Administration and keep app icons current | Implemented | Admin app lists show canonical, versioned icon URLs or a fallback. Auth and Permissions also use current app artwork. |
| AUTHN-127 | Open directly to login and show onboarding after first sign-in | Implemented | Browser verified direct login and onboarding after sign-in at desktop and phone widths. Native runtime remains pending. |
| AUTHN-128 | Let users delete their own accounts | Implemented | Own-account delete requests require fresh identity and matching username. Tombstone and durable cleanup implemented. Synthetic authenticated and cross-account tests passed. |
| AUTHN-129 | Match the app container browser to the Files UI | Implemented | Container lists match Files layout with compact unframed artwork and filename download. Existing JSON record and owner boundaries retained. |
| AUTHN-130 | Use app-requested cross-app permissions and current app identity | Implemented | Linked views show requested app-to-app access with incoming/outgoing switches. Existing older grants can be revoked. Consent uses live app names and icons. |
| AUTHN-131 | Animate the native sign-in night wallpaper subtly | Implemented | Two native star layers drift and change brightness slowly. Reduce Motion and background lifecycle are respected. Native visual evidence pending. |
| AUTHN-132 | Add a three-account switcher to the dashboard website and native app | Implemented | Browser and native switchers retain up to three local sessions and show selection and active-only sign-out. Browser isolation tests passed. Native install checks pending. |
| AUTHN-133 | Match the main web sign-in background to the other authentication screens and remove Pause animation | Verified | Web browser verified direct night sign-in and no Pause animation button, with fixed backdrop in the production export. |
| AUTHN-134 | Fix the split native sign-in background and review rows of buttons | Implemented | Native background is continuous and Theme and Language use single-choice pickers. Installed phone and tablet visual verification pending. |

Paused at the user’s explicit request. Only the queue was updated in this turn. When usage permits and work resumes, continue AUTHN-121 through AUTHN-125, then the follow-up items above. The persisted consent settings and live callback remain tracked under AUTHN-117 and AUTHN-125.

24 November resumption checkpoint under UADS §0. The five-hour window recovered to 99% remaining and resets at 11:28 CET on 24 November. The weekly window has 54% remaining, resets at 11:09 CET on 30 November, and has no reset credits. The 55% weekly threshold applies until 24 November at 11:09:58 CET. At 11:10 CET, recheck both windows and resume AUTHN-121 by tracing the current file upload and download format and implementing streaming quota enforcement. No code, deployment or build began.

24 November authorization. The user resumed the saved batch and explicitly waived both usage thresholds for this batch only. Source validation and live test configuration proceed before the native build.

0.15.0 rollout and [verification report](reports/FILES_AND_ACCOUNTS_2026-11-24.md). Web/API revision `ddee010` is live. Native preview [45338367140](https://github.com/Xarber/xcenter-id/actions/runs/45338367140) started from the same revision. Pending gates are live consent and installed native tests. This batch-only usage override ends at the checkpoint.

### Sign-in, file deletion and dashboard follow-up

| ID | Request | State | Acceptance criteria |
| --- | --- | --- | --- |
| AUTHN-135 | Restore the desktop sign-in animation and subtly animate web stars | Verified | Browser verified desktop-only constellation, fixed backdrop, star motion and Reduced Motion. |
| AUTHN-136 | Fix account addition and keep the switcher inside the sidebar | Implemented | Popup fits both web widths. API confirms passkey and signup options with explicit add intent and completes email-code addition while preserving the previous session. User-account passkey addition remains to verify. |
| AUTHN-137 | Delete a folder and its contents | Implemented | API and isolated browser verified recursive removal, including cancel preserving data and cleanup of a pending upload. Installed native runtime remains pending. |
| AUTHN-138 | Restore the triple-tap Developer Mode panel | Implemented | Web browser verified triple tap, separate options panel, hiding the entry on exit and commit notes after navigation. Native source checked. |
| AUTHN-139 | Accept all six-character alphanumeric device-code input | Implemented | Staged browser and shared input tests accept the requested letters and numbers. Production serves the updated form. Installed native runtime remains pending. |
| AUTHN-140 | Polish Administration, data permissions and changelog layout | Verified | Browser verified grouped permission toggles, empty panels, Back placement and Administration alignment on both widths. |
| AUTHN-141 | Verify the scope, deploy and start a new native build | Verified | 0.15.1 web/API live as `2c931ed`. [Native preview 45342155437](https://github.com/Xarber/xcenter-id/actions/runs/45342155437) submitted from that revision. |

The user explicitly waived the weekly and session thresholds for this batch only.

The batch-only usage override ends here. See the [0.15.1 verification report](reports/SIGNIN_AND_DASHBOARD_2026-11-24.md).

### Authorization account choice and native confirmation

| ID | Request | State | Acceptance criteria |
| --- | --- | --- | --- |
| AUTHN-142 | Open consent immediately for the current signed-in browser account and offer explicit account switching | Implemented | Browser OAuth fixture verified direct consent, explicit selection, stale form rejection and the selected account’s independent grant. Private-app denial includes selection. |
| AUTHN-143 | Confirm native administration for the native account | Implemented | Synthetic signed passkey assertion verified confirmation and replay controls for the requesting native session. Installed device verification remains open. |
| AUTHN-144 | Align the orbit, permission chevron and grouped permission switches | Verified | Chromium verified centered orbit tiles, edge-aligned permission arrow and visible switches at desktop and mobile web widths. |
| AUTHN-145 | Verify and deploy this batch | Verified | Dashboard 0.15.2 web/API deployed as `316c79e`. Public revision and readiness confirmed, candidate had zero restarts. Native preview [45349747460](https://github.com/Xarber/xcenter-id/actions/runs/45349747460) passed all four jobs. |

Usage thresholds were waived for this batch only.

### Profile and application configuration improvements

| ID | Request | State | Acceptance criteria |
| --- | --- | --- | --- |
| AUTHN-146 | Accept dots, underscores, dashes and digits in usernames | Implemented | API regression covers normalized punctuated handles, mailbox routing and valid dot placement. Chromium verified the username forms. Real mail-client paths remain to verify. |
| AUTHN-147 | Count profile photos and offer camera, photo library and Files | Implemented | API verifies upload and removal accounting, and preserves the prior photo and usage on quota failure. Camera, Files and photo library need an installed build. |
| AUTHN-148 | Replace system confirmation prompts with reusable dashboard dialogs | Implemented | Dashboard uses a shared in-app modal. Chromium verified cancellation, confirmation, focus and small-screen layout. Installed native checks remain open. |
| AUTHN-149 | Build a visual data permissions editor and editable app configuration | Implemented | API verified the full configuration round trip, owner checks, confirmation, stale edits and grant revocation. Chromium verified the portal fields, JSON formatting, Save and clipboard. Installed native checks remain open. Repository and installed integration skill updated. |

24 November 11:43 CET usage checkpoint under UADS §0. The older 0.15.2 override ended with that deployment. This batch has 34% weekly usage left and no reset credits. The weekly reset is 30 November at 11:09:58 CET. The 35% weekly threshold applies until 25 November at 11:09:58 CET. The five-hour window has 70% remaining and resets on 24 November at 16:33:38 CET. All 47 API tests passed. The profile and configuration changes have not been deployed or built for native.

Next action when usage allows: export the web dashboard from `testing`, run the existing Chromium capture and regression script, then exercise both username flows, modal cancellation and focus, the visual permission editor and the code screen with isolated app fixtures. Prepare version and release notes, verify Expo's native permission configuration, and use a preview build for installed iOS and Android verification. If promoting this batch, stage and verify inbound SMTP plus SMTP/IMAP client service dependencies along with the web/API because mailbox routing changed.

The user waived the weekly threshold for this batch. Source, isolated Chromium, picture quota and registration configuration checks passed. See [verification report](reports/PROFILE_AND_APP_CONFIGURATION_2026-11-24.md). The next stage is a native preview, then installed confirmation, library, camera and Files checks when devices are available. This batch leaves production at 0.15.2.

The 0.16.0 [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45378307774) was submitted from `308747c`. Next check the job results, then install and exercise photo selection, account confirmation and developer tools on an available device. The weekly usage override ends with this batch.

| ID | Request | State | Evidence |
| --- | --- | --- | --- |
| AUTHN-150 | Deploy 0.16.0 to production and start a native build if needed | Verified | `308747c` is live for the website, API and mail. Staged mail passed with a punctuated handle and public 465/993 TLS checks passed. Reused the running [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45378307774) for the same revision. Build completion and installed checks remain open. |

| ID | Request | State | Evidence |
| --- | --- | --- | --- |
| AUTHN-151 | Add browser CORS for delegated files and anonymous public profiles | Implemented | Scoped to public and delegated routes. Uses bearer grants for delegated files and preserves dashboard session boundaries. |
| AUTHN-152 | Let admins approve callbacks without DNS and let the owner claim credentials | Implemented | Recent admin approval is scoped to pending HTTPS callback lists. The owner confirms identity before activation and credentials are returned only once. Registry regression checks stale and revoked approvals. |

25 November verification for AUTHN-151–152. All 49 provider API tests and 15 dashboard tests passed, as did TypeScript and the Expo web export. The full provider fixture proved the admin approval path skipped DNS, rejected claims by a different account or stale owner session, issued a confidential secret only once, and issued only a public client ID for a native registration. It also exercised delegated file CORS and anonymous profile responses. Chromium exercised approval, cancellation and the credential claim at 390 and 1280 pixels with isolated fixtures. Both tasks are on `testing`. Production remains `308747c`; the new browser CORS and administrator flow are awaiting provider deployment. Native behavior still needs device verification.

25 November deployment complete. AUTHN-151 and AUTHN-152 are live as 0.17.0 on revision `7124b6b`. Chromium verified cross-origin responses on production and both registration screens with isolated sessions. The full provider test used an isolated admin and developer. Installed native app verification remains open. See [production rollout and rollback](operations/XCENTER_ID_PRODUCTION.md#25-november-dashboard-0170-rollout).

### Public SDK documentation

| ID | Request | State | Next verification |
| --- | --- | --- | --- |
| AUTHN-153 | Publish a navigable SDK reference with per-operation guides, arguments, examples, sample outputs and flow diagrams | Verified | 77 guides at `/docs/sdk` for SDK revision `0a03c74`. Index, examples, diagrams, clipboard and reload verified in Chromium at 320, 390 and 1280 px. Production runs `48a3885`. |

The [quality workflow](https://github.com/Xarber/xcenter-id/actions/runs/45661098061) passed for the deployed source. All 17 dashboard and 49 API tests passed, along with TypeScript and Expo web export. Local and production HTTP checks passed for all 77 deep links. The first production sweep hit the existing per-IP rate limit. A paced sweep passed without changing server limits. Chromium verified the production reference at desktop and two mobile viewport widths with light and dark appearance. The examples are illustrative and the docs update applies to the website. See [production and rollback](operations/XCENTER_ID_PRODUCTION.md#25-november-sdk-reference-rollout).

| AUTHN-154 | Add a coding language switcher and audit every SDK reference page against its platform API | Verified | The catalog checks all 410 guide and language combinations. Chromium checked switching, exact signatures, copying, persistence and availability at desktop and mobile widths on production revision `d6527c0`. |

The [quality workflow](https://github.com/Xarber/xcenter-id/actions/runs/45664607522) passed for the deployed source. All 20 dashboard tests and 49 API tests passed, along with TypeScript and the Expo web export. Representative Swift data and token snippets type-checked against the published SDK module. The catalog and browser checks verify what the docs render. They do not execute every snippet against an authenticated service. See [deployment and rollback](operations/XCENTER_ID_PRODUCTION.md#25-november-sdk-language-views-rollout).

### Email removal, native sign-in, and SDK account capabilities

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-155 | Open authentication when removing a verified or unverified address from account settings | Queued | Trace the email removal mutation and existing web and native step-up handlers. Reuse the confirmation flow, preserve the account's recovery protections, and verify deletion and cancellation on both surfaces. |
| AUTHN-156 | Zoom native QR scanning and keep account approval inside the app | Queued | Inspect `apps/dashboard/src/DeviceSignIn.tsx`, the existing native account handoff and issuer device actions. Add camera zoom and preserve the active account session when opening an in-app approval surface. Keep passkey and login flows on supported authentication surfaces. |
| AUTHN-157 | Upload files from registered apps and SDKs up to remaining account quota | Queued | Extend the existing chunked upload contract in `services/api/account-files.mjs` to properly scoped delegated tokens, including quota reservations, cancellation, interruption recovery, owner isolation and live grant checks. Verify each SDK against the same contract and keep the current small upload method compatible. |
| AUTHN-158 | Flag trusted administration apps and add essential account controls to Account Overview | Queued | Inspect app registry, admin routes, and native session boundaries. Design an administrator-controlled trust flag and separate, revocable, account-scoped grants with an explicit action allowlist and step-up on sensitive actions. Add scoped SDK and Account Overview support after the grant contract is verified. |
| AUTHN-159 | Update integration guidance and SDK reference | Queued | Update the provider, public SDK and installed integration skill with live reference links and the verified upload and management contracts. Publish only after implementation and relevant source checks. |

26 November, 05:14 CET. UADS §0 checkpoint before implementation. The weekly window had 53% remaining and resets 2 December at 15:33 CET. With more than six days until reset and no reset credits available, the 55% minimum applies. The five-hour window had 74% remaining and resets 26 November at 09:58 CET. The weekly threshold drops to 35% on 26 November at 15:33 CET. No implementation, build, release, or deployment began. Resume by checking both windows, then start AUTHN-155 at the email removal mutation and its account confirmation handler.

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-160 | Shared WebRTC signaling for verified apps, with generated app-isolated peer IDs and optional discovery | In Progress | The draft adds HTTPS signaling, verified-app owner controls, opaque IDs and app-scoped discovery. Add direct isolation, expiry, revocation and discovery tests, complete the SDK guide and verify a real WebRTC connection before rollout. |

26 November, 05:30 CET. The user waived the weekly threshold for this assignment. The five-hour window has 6% remaining and resets 26 November at 09:58 CET. The weekly window has 42% remaining and resets 2 December at 15:33 CET. UADS §0 requires a five-hour checkpoint now.

- AUTHN-155 is implemented in source. Web runs passkey confirmation before removal when required. Native checks confirmation and stops on cancellation. Verify the real removal and cancellation paths with isolated browser and device fixtures.
- AUTHN-156 has native camera zoom buttons and an in-app browser sheet. Installed-device verification and reuse of the signed-in native account are open.
- AUTHN-157 has draft delegated chunk transfer routes and a JavaScript upload helper in the public SDK checkout. Verify revocation, cross-app isolation, quota and resumption. Add the native SDK methods, then update the reference.
- AUTHN-158 and AUTHN-159 are queued. No trusted administration credentials or account permissions were enabled.
- Dashboard TypeScript, the existing 49 provider tests and the existing Node SDK tests passed. Two SDK browser tests skipped when no Chrome executable was specified. The new peer feature, new transfer paths and installed flows need their own verification. No application build or production rollout started.

When usage permits, start by verifying AUTHN-155, then add regression coverage for delegated chunk and peer authorization before completing the SDK and developer guides.

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-161 | Add page browsing to Administration, Apps, and other long lists | Queued | Inventory long lists and existing API result limits. Add shared pagination for web and native, with page-size presets and an editable **Page** number. Keep filters and sorting consistent across pages and test boundary values and list mutations. |
| AUTHN-162 | Search across Administration from one search bar | Queued | Query authorized users, registered apps and support requests across all pages. Inventory other searchable Administration sections. Group results by section and link to each result's existing detail view. Verify access controls and paged search beyond the first page. |

26 November, 06:35 CET. Five-hour usage is exhausted and resets at 09:58 CET. Weekly usage has 41% remaining and resets 2 December at 15:33 CET. Under UADS §0, only this queue checkpoint was made. Continue the earlier account and SDK verification first, then AUTHN-161 and AUTHN-162.

### 26 November implementation checkpoint

The weekly threshold was waived for this assignment. The five-hour window still applies. The provider and dashboard were checked locally using isolated fixtures. The SDK changes are on `testing` at `b595357`.

| ID | State | Evidence and next action |
| --- | --- | --- |
| AUTHN-155 | Implemented | Account confirmation opens when needed. Provider tests enforce confirmation before removing either kind of email. Check the real dashboard cancellation and passkey interaction on installed clients. |
| AUTHN-156 | Implemented | Native QR zoom and an in-app approval sheet use a one-use handoff tied to the current native session. Tests cover replay and isolation from ordinary web sessions. Verify on a physical mobile device and a second screen. |
| AUTHN-157 | Implemented | Delegated chunk routes and all SDK adapters use remaining quota. Provider regression uploads more than 2 MiB and verifies isolation, resume, quota and byte integrity. Run the native-language CI matrix and verify a deployed transfer. |
| AUTHN-158 | Implemented | Active verified registrations explicitly designated by an administrator can request **Administrative App Permissions**. The user may grant and revoke scopes individually. Sensitive grants require a file-delete-style confirmation in the linked-app UI and issuer consent. Device and browser authorization regressions cover ineligible apps, consent, and revocation. Chrome on a 390×844 viewport exercised cancel, confirm, Escape and turning the switch back off. Verify native rendering and authenticated end-to-end application requests. |
| AUTHN-159 | In Progress | Updated provider, published-repository checkout and installed skill instructions. Added language-switchable guides for overview, management, resumable upload and peer registration. Add individual references with exact arguments and outputs for the remaining transfer and peer operations, then verify deployment. |
| AUTHN-160 | Implemented | Verified-app WebRTC signaling with namespace-bound opaque IDs and optional discovery. Tests cover policy enforcement, app isolation, visibility and expiry. Verify signaling between two real WebRTC clients and document dataset limits and TURN dependencies. |
| AUTHN-161 | Implemented | Added shared page-size presets and editable page numbers on web and native for connected apps, devices, and long Administration lists. Existing list endpoints retain their server limits. Verify rendered navigation and extend server-side pagination where those limits can hide results. |
| AUTHN-162 | Implemented | Unified Administration search across users, apps, developers, support, username requests and storage. An isolated regression verifies permission denial, normalization, paging and grouped results. Verify real result navigation on both platforms. |

Local checks passed for 54 API tests, 20 dashboard tests, dashboard TypeScript, 12 SDK tests including Chrome, and Swift OAuth/data-client type checking. No native application build or production deployment was started. Keep AUTHN-159 and native/production evidence open.

UADS §0 pause recorded at 9% five-hour usage remaining, resetting 26 November at 15:09 CET. Weekly usage had 27% remaining and resets 2 December at 15:33 CET. Provider implementation `e81fdca` and SDK implementation `b595357` were pushed to their respective `testing` branches. Next, complete AUTHN-159’s per-operation SDK pages, run the provider and SDK quality workflows, and exercise a two-client WebRTC exchange. Reconcile the native and deployment queues before any build-triggering promotion.

### 26 November verification and rollout

| ID | State | Evidence and remaining check |
| --- | --- | --- |
| AUTHN-155 | Implemented | Provider regression confirms authentication for verified and unverified email removal. Physical-device passkey and cancellation remain unverified. |
| AUTHN-156 | Implemented | Native session handoff and QR parsing tests passed. Verify camera zoom, sheet reuse and second-screen approval on a physical device. |
| AUTHN-157 | Implemented | Provider upload regression, SDK resume and commit regression, and the SDK platform source matrix passed. Authenticated production transfer remains unverified. |
| AUTHN-158 | Implemented | Consent, revocation and trust regressions passed. Isolated Chrome verified the confirmation popup. Production discovery advertises both scopes and denies anonymous access. No production app trust was changed. Native rendering and a production trusted-app session remain unverified. |
| AUTHN-159 | Verified | Every new account, resumable-upload and peer operation has a dedicated SDK page with exact calls and outputs. Catalog checks passed for every language, public Chrome validated all five examples for Append a file chunk, and the SDK skill and source are updated. |
| AUTHN-160 | Verified | Two real Chrome WebRTC peers exchanged an offer and answer through the loopback API and delivered a data-channel payload. API regressions cover app isolation, visibility and invalidation. Production denies unsigned peer requests. TURN and cross-network behavior remain environment-dependent. |
| AUTHN-161 | Implemented | Server-side account listing passed a 520-account fixture. Staging Chrome verified next-page and page entry against the server. Other lists paginate returned records. Server caps still apply to legacy app, developer, support and username lists. Unified Administration search can locate items outside those Administration list windows. Native interaction remains unverified. |
| AUTHN-162 | Implemented | Fixed a same-origin GET rejection found before deploying. The search now uses recent administrator read authorization. Isolated staging Chrome verified a search and navigating to the matching user. Native navigation remains unverified. |

Web and API 0.18.0 are live at `be221b0`. Provider quality passed and SDK source is available on `main`. The native [preview run 45808671453](https://github.com/Xarber/xcenter-id/actions/runs/45808671453) was submitted and is running. After completion, inspect the four jobs and verify APK/AAB signing, iOS package formats and native flows before recording a release. See [release status](RELEASES.md#26-november-0180-preview-and-deployment) and [production verification and rollback](operations/XCENTER_ID_PRODUCTION.md#26-november-dashboard-0180-rollout).

### App container files and folder sizes

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-163 | Allow actual file uploads to an app’s user container and verified service storage. Show files alongside records in the developer browser. Give app files a Browseable flag for account holders. | Queued | Trace transfer transactions, quota accounting, unlink cleanup, delegated access, service keys and the developer browser. Reuse encrypted chunked uploads with separate app/account and app/service namespaces. Use existing app branding in the account browser. Enforce Browseable in server-side listings and downloads. Document the contract in the SDK, hosted reference and integration skill. |
| AUTHN-164 | Calculate and display folder sizes. | Queued | Compute recursive byte totals server-side for ordinary folders and app container folders. Count only the descendants that the viewer can see in a Browseable-only view. Check nested files, moves, deletions and legacy data. Document the size fields. |

Acceptance for AUTHN-163: a registered app with user consent can save a Beat Saber backup in its own branded user container and charge the linked user’s quota. Verified apps may also use their separate service quota. Developer inspection keeps the existing own-account boundary for user records and may show authorized files alongside records. Turning off record browsing hides records in the account file browser even for the developer. A Browseable user file makes the app container visible regardless of that setting. Ordinary users see and can download only Browseable user files in their own account. Visibility does not make service files public. Test app, account, and service isolation and direct downloads when Browseable is disabled before any build or deployment.

26 November, 13:33 CET. The five-hour window is exhausted and resets at 17:07 CET. The weekly window has 84% remaining. UADS §0 requires a checkpoint. Only queue documentation changed. Resume by tracing account-files, file-transfers, application-data, and both app-container browser implementations, then implement AUTHN-163 and AUTHN-164 together.

### App container implementation

| ID | State | Evidence and remaining checks |
| --- | --- | --- |
| AUTHN-163 | Implemented | Encrypted quota-limited transfers in app-owned user and service namespaces, with scoped SDK methods and web/native browsers. Isolated HTTP regressions cover completion, retry, quota, role and credential boundaries, Browseable visibility, direct downloads, and unlink cleanup. Verify the staged web UI and native build separately. |
| AUTHN-164 | Implemented | Ordinary folder rows include recursive byte totals. Container and collection rows show scoped sizes. The API regression verifies nested sizes update after moving a subfolder. Verify both platform layouts. |

The user authorized work despite the five-hour checkpoint. Provider API, dashboard TypeScript and tests, Node SDK tests, and Swift protocol source checks passed locally. The SDK scripts and app tests are linked from the [container file guide](APP_CONTAINER_FILES.md). Record CI and deployment evidence before marking the verification complete.

### App container verification on 26 November

- AUTHN-163 is verified for web and the API at `2a8f51d`. The [provider quality check](https://github.com/Xarber/xcenter-id/actions/runs/45822919661) passed for the functional source. All 56 local provider tests passed including visibility-tampering denial. Staging verified authenticated account and service transfers and subsequent visibility changes. Chrome verified a fixture backup download, absence of record controls in Browseable-only mode and service files alongside record collections. Physical native checks remain open.
- AUTHN-164 is verified in the API and web. The nested-folder move regression passed, and Chrome verified recursive sizes at mobile and desktop widths. Physical native layout remains open.
- Hosted SDK pages cover the new operations in five languages. SDK source `70c3b31` is on `testing`. All 15 JavaScript tests passed locally. The [SDK quality run](https://github.com/Xarber/xcenter-id-sdk/actions/runs/45822473099) passed web, Android/JVM and Flutter/Dart. Both changed Swift modules passed targeted compilation. The local full package build was blocked by the Command Line Tools installation’s missing SwiftUI macro plugin. The remote Swift job is pending. Promote the SDK after it passes.
- [Native preview 45822837633](https://github.com/Xarber/xcenter-id/actions/runs/45822837633) is running. Review iOS device and Simulator artifacts and verify the Android APK and AAB. No native release was published.

### App browser and Peer connections follow-up

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-165 | Show records above files in the app container browser. | Queued | Render record collections and rows first, followed by files, in both user containers and service storage on web and native. Verify the Browseable-only view still shows its files and that pagination keeps each group in order. |
| AUTHN-166 | Fix duplicate Peer connections panels after returning from a registered app and opening another. | Queued | Reproduce App A → Back → App B → Back → App A in Developer Apps. Unmount the panel when leaving an app and clear app-scoped state and pending requests. Verify one panel appears and its settings belong to the current registration. |
| AUTHN-167 | Make discoverable peers easy to list within the same app. | Queued | Audit the existing directory route and SDK methods. Clarify how developers enable discovery and how a peer opts in. Demonstrate listing with two peers on one registration, and verify a different registration cannot list or discover them even with the same account. Document the developer setting, the SDK call, and the no-cross-app boundary. |
| AUTHN-168 | Expand Peer connections to cover the capabilities offered by PeerJS, including voice calls, video calls, screen sharing and, if feasible, file transfers. | Queued | Map the [PeerJS API](https://peerjs.com/) against current X-Center signaling. Preserve app isolation while adding or adapting media and data APIs. Verify two-peer calls, screen-sharing consent and stop behavior on supported platforms. Evaluate bounded chunked file transfer through data channels and document supported platforms, permissions, and ICE/TURN requirements in the SDK and integration guide. Depends on AUTHN-167 for discovery examples. |

The user requested a queue-only checkpoint. Resume these items after usage resets. No implementation, build or deployment started for this batch.

### Browser and peer verification

| ID | State | Evidence and remaining checks |
| --- | --- | --- |
| AUTHN-165 | Implemented | Web and native app storage render record collections and rows above binary files. Chrome at 390 and 1,280 pixels verified service row order and Browseable-only downloads. Native layout still needs installed verification. |
| AUTHN-166 | Verified | The portal uses separate keyed list and app views. Peer settings cancel their requests on unmount. In Chrome at 390 and 1,280 pixels, App A → Back → App B → Back → App A displayed a single panel and the correct app settings. |
| AUTHN-167 | Verified | The portal and SDK explain both discovery opt-ins. Provider tests verify same-app listing and refusals for cross-app discovery and signaling even when the account is the same. |
| AUTHN-168 | Implemented | The browser SDK accepts app-managed invitations and connects independent WebRTC sessions through one tenant-isolated signaling service. Chrome tests cover audio/video tracks, a synthetic screen-track replacement, ordered file chunks, and hanging up one of two parallel connections. Verify real system screen selection, cross-network TURN, and native platforms separately. The adapter uses X-Center's API. Compatibility with the unmodified PeerJS client protocol remains open. |

The shared service derives the namespace from the live authenticated client registration for every operation. Each app receives the same feature surface within its namespace. Running a server process per app is unnecessary.

Provider `c5beb38` is live as 0.20.0 after staged and public checks. The provider quality workflow passed. SDK source `7371295` passed all four quality jobs. The [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45838931627) remains pending. See [release evidence](RELEASES.md#26-november-0200-peer-update) for scope and remaining verification. No separate PeerServer processes were created.

### Stock PeerJS interoperability

| ID | State | Evidence and next action |
| --- | --- | --- |
| AUTHN-169 | Implemented | One WebSocket gateway supports stock PeerJS 1.5.5 with app-scoped session issuance, renewal, discovery, ID generation, candidate and offer/answer forwarding. One account in two apps used the same peer ID without cross-app discovery or signaling. A local Chrome test used the unmodified library for same-app listing, a data connection, and an audio/video call. Verify the production WebSocket upgrade and document rollback. |

Existing X-Center HTTP peer sessions remain on their protocol. Stock PeerJS uses its own transport namespace within the same authenticated registration, with no per-app processes. The stock client's disconnect and reconnect use the open lease. Reissue a lease when it expires.

AUTHN-169 is verified for stock PeerJS 1.5.5 in Chrome and the staged issuer. Provider tests enforce app and account partitioning, source canonicalization, discovery opt-in, origin binding, lease renewal and revocation. The [provider quality run](https://github.com/Xarber/xcenter-id/actions/runs/45840795644) and [SDK quality matrix](https://github.com/Xarber/xcenter-id-sdk/actions/runs/45840723271) passed. Provider `bc98bb6` is live. SDK `aa2f7e1` is on `testing`, `beta` and `main`. The stock and existing HTTP signaling transports have separate directories. No new native build was needed for the gateway.

### Editable app files

| ID | State | Evidence and next action |
| --- | --- | --- |
| AUTHN-170 | Implemented | App-uploaded user files require both Browseable and Editable for dashboard rename, replacement and deletion. Browseable-only and older files remain read-only. Service files stay private. API tests cover revocation during upload, stable IDs, quota, read-only access, and owner and request-header checks. Chrome exercised rename, chunked replace and delete confirmation at 390 px, and read-only controls at 1,280 px. The 0.21.0 web and API rollout includes this feature. Native installed verification remains open. |

Updated the provider docs, SDK reference, cross-platform SDKs and installed integration skill. The user waived usage limits for this change. A replacement preserves the public file ID and atomically switches the encrypted content pointer. Keep a pointer-aware API during any future web rollback.

### File content hashes

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-171 | Include content hashes in all file metadata and listings for app-owned indexes, then deploy to production. | Verified | Provider 0.21.0 is live at `6be04fe`. Synthetic authenticated API tests covered all file namespaces, rename and replacement. Public HTTPS and Chrome confirmed the new documentation and unauthenticated metadata denial. SDK `19da834` passed quality checks and reached testing, beta and main. |

The SHA-256 digest follows the exact downloaded bytes. File and share permissions still gate access to metadata. The digest cache is encrypted and keyed by immutable content; replacement preserves the public ID while switching the hash. See [file metadata and hashes](APP_CONTAINER_FILES.md#file-metadata-and-content-hashes).

### App snapshots, protected storage and authorization

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-172 | Add app opt-in, incremental backups, app access and a shared backup UI. | Implemented | App and user snapshot creation, scoped list/delete, restore requests, dashboard approval, compatibility and rollback are in source. File content counts once across live files and snapshots. Run provider/SDK checks and verify dashboard rendering before release. |
| AUTHN-173 | Propose optional Advanced Data Protection before changing encryption. | Verified | [Design proposal](ADVANCED_DATA_PROTECTION.md) describes account key custody, trusted-device enrollment, recovery, temporary web access, app compatibility and staged migration. Review with the user before implementing key changes. |
| AUTHN-174 | Approve third-party app authorization by QR on another device and return to the initiating browser. | Implemented | Two-browser HTTP integration verified scope review, wrong-code and changed-account refusal, single-use pickup, original callback/state and PKCE exchange. The provider quality run passed. Real camera and installed-device checks remain open. |
| AUTHN-175 | Add account activity and permission history. | Implemented | Sign-in and security shows recent owner-scoped activity on web and native. Permission events include changed scopes where available. Verify physical native layout and deploy after the batch is ready. |
| AUTHN-176 | Add an isolated developer sandbox. | Queued | Design separate test registrations, credentials, accounts and storage. Add consent preview, safe request diagnostics, and test fixtures for callbacks and permissions. |
| AUTHN-177 | End connected-app sessions with no new app integration requirement. | Implemented | Web and native issue an authenticated provider-side sign-out that preserves links and permissions. Integration checks verify access and refresh revocation and that another account is unaffected. An independent app session expires according to that app’s own policy. |

QR authorization was moved ahead of the storage implementation to complete and verify the independent browser flow. Snapshot captures and restores are separate from trusted-device key management.

### 27 November verification checkpoint

Provider `04e5439` and SDK `57c4930` are pushed to their respective `testing` branches. The [provider checks](https://github.com/Xarber/xcenter-id/actions/runs/45960745371) and [SDK quality matrix](https://github.com/Xarber/xcenter-id-sdk/actions/runs/45960643139) passed. The SDK matrix verified browser, Swift, Android and Flutter source. This batch has no production or native release.

- AUTHN-172. The API regression verified developer opt-in, user permission, cross-app and cross-owner isolation, app-created snapshot deletion, user-approved restore, version refusal, and separate exact record and collection selection. Three snapshots of an unchanged 600,000-byte file added 3,072 bytes of manifest overhead while the file stayed live. All four file policies passed. A partial restore kept unrelated data and rejected a file that had lost Editable visibility. Chrome using synthetic responses verified the shared backup route, opt-in, create, delete and restore prompts at 390 and 1,280 px.
- AUTHN-174. Two isolated Chrome contexts completed QR consent and the original browser's callback. The issuer integration test independently checked replay, wrong code, changed account, missing origin, callback state and PKCE redemption. No physical camera was used.
- AUTHN-175. Source tests verified account isolation, retention ordering and deletion. The activity UI loaded a synthetic permission event in Chrome at both viewport sizes.
- AUTHN-177. An issuer integration test revoked access and refresh credentials while preserving permissions and another account's grant. Dashboard source checks passed. Native installed testing is still required.
- AUTHN-176 remains queued. Next action is a separate issuer/storage design for sandbox credentials, fixtures and safe request diagnostics.

### Sandbox and Advanced Data Protection implementation

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-176 | Isolate developer sandbox from production | Implemented | Independently generated keys and bound state, separate issuer, client ID prefix, sandbox-only diagnostic events, and portal labels. Local startup verified discovery, noindex and denial of anonymous diagnostics. Verify independent passkey/PKCE round trip and deploy on the separate host before advertising the URL. |
| AUTHN-178 | Implement opt-in Advanced Data Protection | In Progress | Developer capability and live account/app eligibility are implemented. The next implementation is device-owned key generation and signed device enrollment, recovery envelope creation, and an encrypted pilot vault that calls the existing eligibility check at commit time. Privately verify lost-device recovery and approvals before migrating any production data. |
| AUTHN-179 | Deploy the sandbox and ADP batch to X-Center | Queued | Depends on verified sandbox and ADP. Verify synthetic flows and production state, preserve rollback, then enable the two isolated upstreams and check public service behavior. |

### 27 November usage checkpoint for sandbox and ADP

UADS §0 paused new work when the five-hour window reached 9% remaining. It resets on 27 November at 12:29 CET. Weekly remaining was 59%. Provider sandbox and compatibility source `149f61e` and ADP design checkpoint `b5f8071` were pushed to `testing`. The full local suite passed 60 API tests and 20 dashboard tests, plus type checking and manifest validation. The [source quality run](https://github.com/Xarber/xcenter-id/actions/runs/45962038174) was submitted. No production change was made. The public revision still reports `e147522`.

Resume at AUTHN-178 with the client-generated device and recovery-envelope round trip described in [the vault implementation boundary](ADVANCED_DATA_PROTECTION.md#first-implementation-boundary). Keep production migration disabled until trusted-device enrollment, recovery, temporary browser access and protected app access are verified. Finish a WebAuthn-based sandbox sign-in and PKCE exchange on its separate origin, then apply the deployment gate for AUTHN-179.

### Sandbox deployment and protected-vault pilot

| ID | State | Evidence and remaining work |
| --- | --- | --- |
| AUTHN-176 | Verified | The sandbox issuer is deployed. Chrome virtual WebAuthn and PKCE succeeded with a synthetic account and loopback callback. Production rejected its session and token. The registered developer could view test-request outcomes. |
| AUTHN-178 | Implemented | The sandbox-only API and Web Crypto pilot cover encryption, client-side recovery, signed device enrollment and scoped browser handoff. The production compatibility declaration is live and defaults to off. Still implement native key custody and trusted-device lifecycle, approval notifications, temporary web key cleanup, and the app SDK and migration. No production data was moved. |
| AUTHN-179 | Implemented | The verified prior batch and sandbox are deployed. Production ADP remains pending the AUTHN-178 rollout prerequisites. The earlier checkpoint's aggregate deployment dependency has been split to let independently verified changes ship. |

Production is on `b12b22b`, sandbox API on `a4e2e6d`, and SDK main on `57c4930`. The [provider gate](https://github.com/Xarber/xcenter-id/actions/runs/45964160611) passed. See the [rollout and rollback record](operations/XCENTER_ID_PRODUCTION.md#27-november-sandbox-and-snapshot-rollout).

### QR entry selection and sandbox pause

- **AUTHN-180** separates dashboard QR account enrollment from app-only QR consent. The authorization screen shows two actions and generates a QR only after selection. Web and native scanner routes support manual six-digit pickup and exact-approval browser handoff. Verify production Web and native installed behavior separately.
- **AUTHN-181** pauses the public developer sandbox. Public requests return 410. Both sandbox containers were stopped and databases, credentials and the previous site configuration were retained. Portal and hosted documentation links were removed. Resolve SDK issuer and callback configuration before re-enabling.
- **AUTHN-178** adds signed, single-use device revocation to the isolated ADP implementation. Test coverage verifies signature, replay rejection and loss of approval privileges. Native protected key custody, key rotation, notification and data migration remain open.

**Verification.** Provider `8ee2a37` is live. The [quality run](https://github.com/Xarber/xcenter-id/actions/runs/45973951190) passed 64 API and 21 dashboard checks. Public Chrome verified the opt-in QR screen and six-digit lookup. AUTHN-180 is verified for web and source, with physical scanner and native installed verification pending. The [native matrix](https://github.com/Xarber/xcenter-id/actions/runs/45974131772) was submitted. AUTHN-181 is verified. AUTHN-178 device revocation is verified in isolation. Continue with vault key rotation after device revocation and native custody before enabling the production vault.

### Inline QR sign-in

- **AUTHN-182 — Implemented.** The main sign-in route retains its animated background and username/passkey form, shows registered app branding, and swaps the form for QR only on request. Add another account and native browser sign-in reuse this page.
- **AUTHN-183 — Implemented.** Code entry and scanning open the review directly. Explicit approval checks the approving session and the pending request. The default-off switch can save a dashboard account at app callback pickup. Native approval returns to the signed-in app when submitted. Numeric lookup is rate-limited on web and native.

**Evidence.** 64 API checks, 21 dashboard checks, TypeScript, 16 UADS declarations and the Expo web export passed. Two isolated Chrome contexts verified app branding, default sign-in, in-place QR, single code entry, both save choices, original-state callback, and the second-account QR action at 390 px and 1280 px. The native completion redirect passed an API test. Installed phone scanning, keyboard and browser-sheet dismissal remain pending.

**Production.** AUTHN-182 and AUTHN-183 are verified for the web scenarios above. The deployed `8b9d250` includes the QR image namespace correction. Public Chrome verified rendering and six-box entry. The [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45978670614) is in progress. See [cutover and rollback](operations/XCENTER_ID_PRODUCTION.md#27-november-inline-qr-cutover).

### Native approval review

- **AUTHN-184 — Implemented.** Account, app and TV sign-in approvals now render in native Devices and use the current native account and issuer consent checks. API tests verified explicit submission, session binding, replay rejection, original callback pickup, TV token issuance and decline. Installed UI and camera remain unverified.
- **AUTHN-185 — Implemented.** Supported browsers now register a conditional passkey request for the username field. An isolated Chrome harness verified conditional mediation, cancellation and both finish routes with a virtual authenticator and a simulated selection. The actual OS popover was not exercised.

**Source evidence.** 64 API checks, 21 dashboard checks, TypeScript, Expo web export and 16 UADS declarations passed.

**Production.** `d09ca93` is live. The browser initiated conditional mediation and cancelled it when switching to QR. The live native review API rejected anonymous requests. The [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45982724771) is running. See the [operations record](operations/XCENTER_ID_PRODUCTION.md#27-november-native-device-review-and-passkey-autofill).

### Backup fingerprints and developer reference

- **AUTHN-186 — Implemented.** Backup create and list return the existing UUID and a versioned SHA-256 manifest fingerprint. Existing backups gain hashes on list. API coverage verified identical captures, changed captures, existing-row backfill, account isolation and restore. Web and native Backups expose copyable metadata.
- **AUTHN-187 — Implemented.** Hosted Encryption and ADP distinguishes standard encryption, the inactive pilot and the compatibility declaration. Removed Saved Places from active guides and examples. Chrome verified the new routes and backup output across all five SDK language choices.

The documentation review compared the live developer guide, language-switchable SDK catalog, SDK coverage matrix and maintained API index with snapshots, protection, native authorization, peer access, app settings and account controls. It filled the missing hosted encryption guide, snapshot management URL, account activity and connected-app sign-out, and stale resumable upload/trusted-scope guidance. Historical records and implemented compatibility routes were preserved.

**Source evidence.** 64 API and 22 dashboard checks, Expo web export, TypeScript and structural UADS validation passed. SDK source and documentation updated at `146c4fd`.

**Production.** `a227d2c` is live. AUTHN-186 passed isolated API behavior, migration and restore checks. AUTHN-187 passed live Chrome checks. The [native preview](https://github.com/Xarber/xcenter-id/actions/runs/45987159108) has started. Installed backup details and clipboard verification remain pending. See the [cutover record](operations/XCENTER_ID_PRODUCTION.md#27-november-snapshot-fingerprints-and-documentation).

### Mail clients, storage defaults and sign-in choices

- **AUTHN-188 — Implemented.** Add standard IMAP folder discovery, flags, organization, search and sorting. Verify the protocol over TLS and record installed-client gaps.
- **AUTHN-189 — Implemented.** Add account and service storage defaults with explicit application scope and a per-entry reset. Retain historical manual settings, including values equal to the old default.
- **AUTHN-190 — Implemented.** Require explicit email-code delivery, support disabling it, reject self-delivery, and target username-specific passkeys.
- **AUTHN-191 — Implemented.** Expose SHA-256 on record responses, confirm existing file coverage and update SDK types and feature documentation.

The full SDK coverage request spans additional first-party and platform capabilities. The batch updates the shared record and component contracts and adds Node mail transport configuration. Administrative storage and mailbox operations keep their separate authentication. Full SDK parity and installed Spark testing remain to verify.

### Dashboard mailbox workspace

- **AUTHN-192 — Verified in isolated web and API tests.** Responsive mailbox workspace, folders, archive and Trash, flag/read, filters, paged search and sorting, drafts and Sent. See [mail behavior and limits](MAIL.md#web-mailbox). All 65 API and 22 dashboard tests, TypeScript, structural UADS validation and Expo web export passed. Chrome at 390 and 1280 px exercised search and filters, reader and flags, archive, reply, draft/resume, fixture delivery and Sent, permanent deletion and custom folder creation. Production serves `dddcd77`. Chrome repeated the workflow using the publicly served bundle and isolated mailbox data. Live HTTPS, issuer discovery, anonymous inbox denial and public IMAP and SMTP TLS probes passed. [Cutover and rollback](operations/XCENTER_ID_PRODUCTION.md#4-december-dashboard-mailbox). Native retains its existing inbox. Installed Spark behavior and real external sending from the new composer remain unverified.

- **AUTHN-188–191 deployment checkpoint.** Release-source checks [47335230217](https://github.com/Xarber/xcenter-id/actions/runs/47335230217) passed. All four [native preview jobs](https://github.com/Xarber/xcenter-id/actions/runs/47335292869) passed for `a87610b`. Installed-device verification remains pending. Live `0f2a122` includes the email-code settings spacing verified in Chrome at 390 and 1280 px. Mail clients serve `a87610b`; public TLS IMAP and submission handshakes passed. SDK changes through `aa2e512` were pushed to its testing branch and passed 18 checks.
- **AUTHN-193 — Verified (web).** Added the 0.22.0 mailbox notes with three overview highlights, comprehensive full notes and Git-derived developer history. Changelog generation check, TypeScript, 22 dashboard tests, 16 UADS declarations and web export passed. Chrome at 390 px verified the announcement, persistent acknowledgment, archive and direct links to 0.22.0 and 0.21.0 against both the local export and production. Production serves `7c815ed`. Native 0.22.0 release artifacts have not been published. [Deployment receipt](operations/XCENTER_ID_PRODUCTION.md#4-december-mailbox-changelog).

- **AUTHN-194 — Verified (skill).** Require official SDK authentication, renewal and data APIs where supported, and mount the supplied AccountOverview in supported account-facing apps. Keep the headless SDK-only case and the explicit unsupported-stack/operation exception. Reconciled the installed, provider and public SDK copies and validated all three with the skill validator. The documentation-only public SDK update is on both beta and main at `3ebf93b`; testing is `1e320ff`. The provider copy is pushed to testing at `3240396`. No new application build was needed for the skill-only change. Reviewed Actions failure 47334375584: Expo and expo-file-system version mismatches were corrected by a87610b; run 47335230217 passed both jobs and native run 47335292869 passed all four jobs. SDK run 45822473099 had a canceled Swift job; subsequent run 45960643139 passed all four SDK jobs.


- **AUTHN-195 — Verified (skill).** Require real username, given name, surname and authenticated profile picture in the official AccountOverview, and every applicable account-specific sync setting in its Manage account & data panel. All three skill copies validated; SDK public beta/main `566425a`, testing `df1f38e`; provider testing `bf7bac7`.
- **AUTHN-196 — Implemented.** The last native build at `a87610b` preceded the integrated mailbox. Extend the native Mail tab with the same API for organizing, reading and composing mail. TypeScript, 22 dashboard tests, 65 API tests, Expo dependency alignment and structural UADS validation passed. Native preview [47503082020](https://github.com/Xarber/xcenter-id/actions/runs/47503082020) and source quality [47503084961](https://github.com/Xarber/xcenter-id/actions/runs/47503084961) were submitted for `82ac8e4` and confirmed queued. Native preview 47503082020 and source quality 47503084961 both completed successfully. Installed interaction and screenshots remain outstanding. The production server and web mailbox already support these operations.


- **AUTHN-197 — Implemented.** Email sign-in is opt-in with a chosen eligible verified email, signed incoming proof plus a distinct pickup ticket, five-minute challenge expiry, three wrong attempts per OTP and three requests per UTC day, persistent five-failure restriction, passkey/support recovery and separate assurance for sensitive actions. Tests cover choice, address removal, signed proof, mismatched sender, expiry, daily allowance, lock and verified passkey unlock while preserving administrator lock. Web/native interfaces updated. 68 API tests and 22 dashboard tests passed; TypeScript, UADS validation, web export and generated changelog verification passed. Isolated Chrome at phone width verified the default-off setting, explicit address selection, outbound destination, incoming proof and original-browser completion against the local and live web bundles. Public web, inbound SMTP and mail-client listeners now serve `37a5aeb`; issuer, origin rejection, TLS IMAP/submission and inbound verification recipient probes passed. [Source quality 47518962164](https://github.com/Xarber/xcenter-id/actions/runs/47518962164) passed. [Native preview 47518959464](https://github.com/Xarber/xcenter-id/actions/runs/47518959464) is running for the same runtime source. External end-to-end delivery with a real selected address and installed native interaction remain unverified.


- **AUTHN-198 — Implemented.** Investigate pending incoming-email sign-in. Production challenge was expired and unapproved; the selected address domain had no DMARC TXT record. The prior strict DMARC-pass predicate rejects correctly DKIM-signed messages from domains without a DMARC policy. Accept only exact-domain full-body signed messages with DMARC pass or none; allow HTML-only message text decoding. Add independent default-off incoming sign-in setting (preserve existing OTP opt-in), shared verified address, automatic polling, separate method choice step and automatic single-method initiation on web/native. 68 API tests passed (including exact-domain DKIM with absent DMARC and independent switches), 22 dashboard tests, TypeScript, Expo web export, and isolated Chrome at 390px passed. Chrome exercised separate settings, shared selected address, method page/back, prepared email and automatic pickup. Single-method automatic passkey initiation passed a further Chrome check. Native installed interaction remains to verify. Changes are pushed to testing at `78c1894`. The original message was unavailable for definitive diagnosis. Production remains `37a5aeb`.


**Usage checkpoint — 5 December.** Five-hour allowance 9% remaining, resets 15:01 CET on 5 December. Weekly allowance 86% remaining, resets 10:01 CET on 12 December. UADS §0 requires pausing new work. The implementation and local checks are saved and pushed. Next runnable action after the reset: verify single-method passkey browser flow, then stage the 0.23.1 deployment with the known tested export and matching commit. The prepared local script `/tmp/xid-incoming-fix-deploy.sh` stages all three services, using 18869 for stage, 18868 for production and preserving the 18866 web upstream. After successful validation, switch production and verify TLS, issuer, and live UI. Start native preview and source quality only after the build gate and renewed usage check. No new deployment or build started for 0.23.1.


**Deployment continuation.** The user explicitly overrode the usage checkpoint for this deployment batch only. Production web, SMTP and IMAP now serve `78c1894`. Staging checks, live issuer/revision and inbound STARTTLS verification recipient, IMAP and SMTP submission probes passed. All three production containers reported zero restarts. [Native preview 47520416687](https://github.com/Xarber/xcenter-id/actions/runs/47520416687) and [source quality 47520419367](https://github.com/Xarber/xcenter-id/actions/runs/47520419367) submitted. Actual external email approval and installed native UI need acceptance testing.


- **AUTHN-199 — Verified (web and API).** Verified active apps can set three independent email restrictions in Developer Apps and versioned configuration. Consent shows requirements and blocks approval with a separate profile link when no address is eligible. Linked accounts can reauthorize with a replacement while preserving the pairwise subject and hosted data. All 68 API and 22 dashboard tests, type checking, structural UADS checks, changelog validation and web export passed. Chrome at 390 px checked verified-only controls, independent saving and reload against the local and production bundles with an isolated account and registry. The 0.24.0 web/API revision is `e13979d`. The maintained integration skill and public SDK documentation were updated. [Deployment receipt](operations/XCENTER_ID_PRODUCTION.md#5-december-verified-app-email-eligibility). [Source quality 47522251719](https://github.com/Xarber/xcenter-id/actions/runs/47522251719) and [native preview 47522262372](https://github.com/Xarber/xcenter-id/actions/runs/47522262372) were submitted. A real School Manager account migration and installed native UI remain unverified.

- **AUTHN-200 — Verified (web and API).** Approval requires the user to select an eligible email. Hide My Email remains unselected, Cancel works before selecting, and a compact banner shows the rules and an external-link profile action when blocked. Developer Apps now explains that the option makes email sharing mandatory and shows when an eligibility policy already enabled it. The API suite (68), dashboard tests (22), TypeScript, structural UADS and changelog checks passed. Chrome at 390 px exercised isolated issuer pages and the developer form on both the local and public dashboard bundles with synthetic account data. Production 0.24.1 serves `3e7d984`. [Source quality](https://github.com/Xarber/xcenter-id/actions/runs/47523992825) and [native preview](https://github.com/Xarber/xcenter-id/actions/runs/47523992882) were submitted. Installed native behavior remains unverified. [Deployment receipt](operations/XCENTER_ID_PRODUCTION.md#5-december-required-email-consent-polish).

- **AUTHN-201 — Verified (web, API and SDK source).** The issuer reports an email-related access pause, retains the refresh credential, and restores access and the protected avatar when the original address becomes eligible. Account Overview can show a Reauthorize action with the existing profile. Verification links and completed OTP input confirm automatically, and the sign-in Back button has spacing. All 68 API tests, 22 dashboard tests and Chrome fixtures passed. SDK quality passed on web, Swift, Android and Flutter, with the Expo overview also type-checked. Public SDK source is `9b7af00` and the provider runs `e61676d`. The app's [native preview](https://github.com/Xarber/xcenter-id/actions/runs/47525888027) is in progress. A physical-device check and adoption by existing relying apps remain unverified. [Deployment receipt](operations/XCENTER_ID_PRODUCTION.md#5-december-email-verification-and-session-recovery).

- **AUTHN-202 — Verified.** Populated account and service collections had returned HTTP 500 because the digest code received a row without its encrypted payload. Load the complete row while preserving owner checks and SHA-256 metadata. The regression reproduced the failure, then passed along with all 68 API tests. The owner-access regression also passed with synthetic data inside the deployed container. Production runs `912a543`, with `e61676d` as its sole running web/API rollback. No dashboard code changed. [Deployment receipt](operations/XCENTER_ID_PRODUCTION.md#5-december-app-collection-listings).

- **AUTHN-203 — Verified (web and API).** Secure folders use a dedicated PIN or folder passkey. The owner can hide a folder, reveal it through New folder, and browse after unlocking. Delegated file APIs and friend shares cannot reach secure descendants. The native feature opens the website with an explanation. The server removes the folder passkey on deletion and the browser signals compatible credential managers. All 69 API tests and 22 dashboard tests, type checking, structural UADS and changelog checks passed. Chrome at mobile width passed PIN and virtual-passkey setup, unlock, hide, reveal, naming and credential deletion. Production 0.25.0 runs `a2768a5` with one folder-aware rollback and no legacy file readers. The [native build](https://github.com/Xarber/xcenter-id/actions/runs/47550484032) and [source quality](https://github.com/Xarber/xcenter-id/actions/runs/47550483995) workflows were submitted. Physical authenticator, password-manager sync, and installed native behavior remain unverified. Usage override applied only to this batch.

- **AUTHN-204 — Verified (web and API).** Secure scopes remain open for subfolder navigation and close when leaving the tree. Hidden entries disappear again. Folder settings sit beside Upload and support hide/unhide, replacement phrase or PIN, and unlock-protected rename and deletion. PINs accept 4–12 digits with six recommended. Username sign-in excludes folder credentials, and Chrome’s virtual authenticator created a non-discoverable folder credential. The 69 API tests, 22 dashboard tests, type checking and mobile-width Chrome scenario passed. Production 0.25.1 serves `0fdbf3a` with `a2768a5` as its sole running rollback. [Source quality](https://github.com/Xarber/xcenter-id/actions/runs/47551667412) targets the deployment. Real password-manager picker behavior remains provider-dependent.

- **AUTHN-205 — Verified (web and API).** Personal folder settings use a list menu. Owners can switch between PIN and passkey or convert between regular and secure folders without moving any files. Converting to secure revokes existing shares, and converting to regular preserves separately secured descendants. Replacing a passkey removes the old credential. API (69), dashboard (22), TypeScript and Chrome checks passed. Chrome verified in-place conversion in both directions and switching through a virtual passkey. Production 0.26.0 runs `a7b253f` with `0fdbf3a` as its sole running rollback. [Native preview](https://github.com/Xarber/xcenter-id/actions/runs/47552552761) and [source quality](https://github.com/Xarber/xcenter-id/actions/runs/47552552476) use the deployed revision. The installed native settings entry remains unverified.

### X-Center ID 1.0.0

| ID | Request | State | Evidence and next action |
| --- | --- | --- | --- |
| AUTHN-206 | Set X-Center ID to 1.0.0 with native Home, Devices, Apps, Files and Mail tabs and a scoped sidebar | Implemented | Web/API 1.0.0 deployed at c400fda. [Native preview](https://github.com/Xarber/xcenter-id/actions/runs/47585371119) builds version 1.0.0 / build 33. Installed-device layout and interaction remain pending. |
| AUTHN-207 | Archive the X-Center homepage and redirect the root domain | Verified | HTTPS and HTTP root requests return 308 to X-Center ID. Former deep links retain their path at the legacy host. Legacy HTML and its internal home page return 200. |
| AUTHN-208 | Add Windows, Linux and macOS desktop clients and connect regular account files to macOS Finder | Implemented | macOS opened the desktop client and read a synthetic Finder-mounted file. [Desktop retry](https://github.com/Xarber/xcenter-id/actions/runs/47585570868) passed all four jobs with corrected Linux package metadata. Apple Silicon DMG checksum, bundle metadata and live sign-in launch passed. Live account mounting and Windows and Linux execution remain pending. See the [verification report](reports/compliance/2026-12-06-xcenter-id-1.0.0.md). |
| AUTHN-209 | Fix passkey sign-in in the Electron desktop app | Verified (virtual passkey and packaged macOS handoff) | 70 API tests and 22 dashboard tests passed. A virtual passkey in a separate Chrome session verified authentication, explicit approval, and desktop session redemption. The packaged Apple Silicon 1.0.0 app verified the browser handoff against production revision fcd6c97. Real passkeys and Windows and Linux execution remain unverified. |
| AUTHN-210 | Reinstall the Apple Silicon desktop app and rerun desktop builds | Verified | Reinstalled 1.0.0 at /Applications/X-Center ID.app, repaired the old preview’s ad hoc signature and verified its live browser handoff without changing the user profile. The [desktop preview](https://github.com/Xarber/xcenter-id/actions/runs/47586933558) passed all four jobs for 33f736f, including strict signature checks for both macOS bundles. Windows and Linux execution remain unverified. |
| AUTHN-211 | Replace the mobile sidebar with a left-sliding drawer above every native tab | Implemented | Expo-compatible Gesture Handler drawer replaces the modal, covers the bottom safe-area background, and keeps the existing page and account controls. TypeScript, Expo package check and 22 dashboard regressions passed. [Native 1.1.0 preview](https://github.com/Xarber/xcenter-id/actions/runs/47589363470) submitted; installed gestures, safe areas and accessibility remain pending. |
| AUTHN-212 | Make the macOS Finder mount read/write where supported, including secure and hidden folder workflows | Verified (live mount, synthetic writes and virtual passkey) | NetFS mounts /Volumes/X-Center-ID. Real macOS synthetic filesystem checks passed create, write, replace, rename, delete, PIN folder open/rename/delete, and hidden passphrase reveal. Chrome virtual passkey approved a separate mount. API regression tests cover one-use operation approval, stale replacement and stable file IDs. Deployed 1.1.0 at d2de8ca. [Desktop retry](https://github.com/Xarber/xcenter-id/actions/runs/47589765490) passed all jobs at 91c1fb0. Reinstalled Apple Silicon package, fixed the observed LaunchServices deadlock, and verified the live writable mount with responsive directory enumeration. See [verification report](reports/compliance/2026-12-06-finder-navigation-1.1.0.md). |

**Usage checkpoint, 6 December.** Weekly usage reached 34% remaining with a 35% minimum, no reset credit, and a reset on 11 December 2026 at 13:13 CET. The five-hour window had 27% remaining. The drawer implementation at `1573126` passed source validation and was pushed to `testing`. No app build was started. Resume by implementing Finder's regular write operations with server-side authorization and WebDAV locks, then the mount-scoped hidden and secure folder approval flow. Verify an isolated macOS mount before applying the native and desktop build gate. Production Finder access remains read-only.

**Resumed 6 December.** The new usage reading permits work. Implemented native Finder mounting, writes, and folder approval. See [desktop documentation](DESKTOP.md) for Finder caching and mount expiry behavior.

| AUTHN-213 | Reflect visible account app containers in the macOS Finder volume with each app's current icon | Implemented | Desktop 1.2.0 mounts visible containers with Browseable/Editable binary-file policy. Four desktop tests passed; real synthetic macOS mount verified app file reading, native branded alias creation with custom icon flag, and prior secure-folder workflows. Direct volume custom icons are blocked by macOS WebDAV metadata behavior (identical NSWorkspace icons despite AppleDouble data). Native branded shortcuts are available via Go → App containers in Finder. Previous Desktop 1.2.0 preview 47590938189 passed all four jobs. Superseded by AUTHN-214; installed validation consolidated into the 1.3.0 preview. |

**Usage checkpoint, 6 December 2026.** AUTHN-213 implementation `d24a1d4` is committed and pushed to `testing`; the desktop-only [preview run 47590938189](https://github.com/Xarber/xcenter-id/actions/runs/47590938189) was verified in progress for the same commit. All four desktop tests, both real synthetic macOS mount smoke tests and diff validation passed. Structural UADS validation could not run in the default Python environment because `jsonschema` is missing; use the existing CI check or an isolated environment with the pinned dependency. Five-hour usage is 9% remaining, resetting 6 December at 06:28:56 CET; weekly usage is 70% remaining, resetting 12 December at 10:01:23 CET. UADS §0 requires pausing new work. Resume by checking the desktop preview result, verify the Apple Silicon artifact and source revision, install it safely without interrupting active writes, and exercise Go → Mount Files in Finder and Go → App containers in Finder against the signed-in account. Direct icon display on WebDAV folders remains blocked; the native alias view is the tested alternative. Native 1.1.0 preview 47589363470 remains in progress at last check (device IPA job succeeded); confirm its final matrix separately. No provider/mobile source change or production deployment is necessary for desktop-only app-container access.

### Desktop account volumes and mobile navigation

| ID | Request | State | Acceptance / next action |
| --- | --- | --- | --- |
| AUTHN-214 | Automount all signed-in accounts, name volumes by username, expose branded app shortcuts directly in the Finder experience and provide a grouped branded X-Center ID location | Implemented | Two real isolated named mounts, active-account switch and sign-out passed. Native local stable service group uses profile/app custom icon flags; direct WebDAV icons and signed File Provider registration remain platform limitations. Desktop 1.3.0 installed: real named account volume auto-mounted, group icons and Finder Favorites pin verified. User requests true native service and direct volume aliases instead, superseded layout tracked in AUTHN-221; live listing failure tracked in AUTHN-220. |
| AUTHN-215 | Optional menu-bar background lifecycle and launch at login | Implemented | Desktop settings window, menu-bar access, background lifecycle and login item API implemented; packaged Settings opened, background on and launch at login off status verified; actual boot behavior remains pending. |
| AUTHN-216 | Mobile sidebar primary-tab highlighting and direct linked-app permissions navigation | Implemented | Route mapping and permission target tests passed, native type checking passed. Installed mobile validation pending. |
| AUTHN-217 | Finish current authorized preview and installation validation | Implemented | Previous previews completed all jobs. New desktop 47628692127 passed all four, installed 1.3.0 with source and checksum verification; native 47628692149 in progress (device job passed). Source quality 47628687964 passed. Production 2484e3b deployed with d2de8ca as sole rollback. |
| AUTHN-218 | Show app records and collections in Finder, with developer-authorized JSON read/write | Implemented | API tests and real synthetic macOS JSON listing, creation, revision-safe direct and staged replacement, deletion and cross-account denial passed. Provider deployed at 2484e3b; actual live collection listings succeeded intermittently, EINVAL reproduced. Stability fix AUTHN-220 pending live validation. |
| AUTHN-219 | Eliminate the blocking “Opening your account…” screen on ordinary web/desktop navigation; use skeleton loading throughout | Implemented | Source route tests and type checking passed. Browser export and both 1280×800 and 390×844 fixture checks passed: same document and shell, delayed identity skeleton, browser Back/Forward, direct permissions, secure-folder leave, existing onboarding/settings/changelog regressions. Refreshed genuine screenshot assets. Production and installed desktop navigation/settings link passed. Verified web/desktop behavior. |

### File Provider migration and mount stability

| ID | Request | State | Next action |
| --- | --- | --- | --- |
| AUTHN-220 | Fix intermittent disappearing files and failed directory listings on the installed desktop mount | Verified | Apple Silicon desktop 1.3.1 from [run 47629750498](https://github.com/Xarber/xcenter-id/actions/runs/47629750498), revision 84d283b, was checksum-verified and installed. Five live read-only scans returned three app folders, 15 collections and 22 records each, with zero errors. Rate limiting is still a hypothesis, not a confirmed root cause. |
| AUTHN-221 | Build a native Apple File Provider service under Finder Locations | Blocked | Swift provider and control tool link for both Mac architectures. Source includes isolated account domains, direct account roots, on-demand downloads and scoped writes. Thirteen desktop tests pass, including the broker contract and stale-version checks. macOS terminated the local Apple Development-signed fixture before its registration call. Next: use a working team-signed validation host to verify registration and file sync. Dynamic app icons and durable directory changes still need work. See [FILE_PROVIDER.md](FILE_PROVIDER.md). |
| AUTHN-222 | Remove the temporary Finder Favorites location and Account files alias | Verified | Removed the Finder favorite on the user's Mac. Installed checksum-verified 1.3.2 and then 1.3.3; the prior bundle was preserved at each installation. The installed 1.3.3 Go menu no longer offers the manual WebDAV shortcut. Finder showed the automatically mounted account under Locations and 16 root entries, with no Account files alias or X-Center ID favorite. Thirteen desktop tests, three Finder API tests and the synthetic two-account macOS mount passed. [1.3.3 build](https://github.com/Xarber/xcenter-id/actions/runs/47632004078) passed all four desktop jobs at becdc4c. |
| AUTHN-223 | Keep the Mac app running on Command–Q, open Desktop Settings with Command–comma, and make the installed desktop version clear | Verified | The live dashboard labeled 1.2.0 as its web build. Desktop package 1.3.4 at dbcf0fd passed all four [preview jobs](https://github.com/Xarber/xcenter-id/actions/runs/47633011319), was checksum-verified and installed, and preserved the previous app bundle. On the Mac, Command–comma opened native Desktop Settings showing version 1.3.4. Command–Q left the app running with the WebDAV mount still readable and alias-free. All 13 desktop tests and manifest validation passed. |
| AUTHN-224 | Restore Mac window shortcuts and trackpad gestures, and align web and desktop versions | Implemented | Mac menu roles and navigation gestures implemented. Web Release 1.3.5 aligns with Desktop 1.3.5. Web 1.3.5 deployed after 15 staged API tests and public revision checks. Desktop preview 47633994488 submitted for c6bba52. Verify the installed shortcuts. |
| AUTHN-225 | Pin the account row to the bottom of short web and desktop sidebars | Verified | Navigation owns the scroll area. The footer and account switcher remain outside it. Native mobile layout is excluded at the user's request. Production Chromium fixture verified the pinned account and switcher while links scrolled at 1100×360 and 390×440. |
| AUTHN-226 | Push mobile file subpages onto a native stack | Implemented | Personal folders, app folders, and app collections have separate native screens and native back affordances. Source tests and types passed. Native 1.2.1 preview 47633994545 submitted for c6bba52. Verify physical gestures after build. The mobile account sidebar is unchanged. |
| AUTHN-227 | Add a Finder integration enable/disable setting to the macOS desktop settings | Implemented | Persist the preference; disconnect account WebDAV volumes and revoke their mount grants when disabled; prevent automatic reconnection on launch, cookie changes or background polling while disabled. Re-enable to reconnect all saved accounts. Keep the account dashboard and web file browser usable. Test with open files and preserve unsynced work. Apply the setting to the future native File Provider lifecycle as appropriate. |
| AUTHN-228 | Priority: actual branded folder icons in mounted Finder account storage | Implemented | App container folders must display their registered app icons directly on the actual folders in each account volume or File Provider domain. If supported, regular secure folders should display lock icons and revealed hidden secure folders the eye-off icon; avoid exposing hidden names or metadata before authorized reveal. Investigate supported File Provider icon metadata and filesystem protocols with real macOS icon/resource-fork support, including alternatives to WebDAV if appropriate. Verify actual folder icons using Finder on the user's Mac, rather than aliases, Favorites, or a separate shortcut tree. Preserve read/write policy, account isolation, on-demand access where supported, and secure-folder lock behavior. Coordinate with AUTHN-221; do not retire working access until the replacement is validated. |

| AUTHN-229 | Extend native push navigation throughout the mobile application | Implemented | User clarification: the previous router.push request applies to all hierarchical subpages, not only Files (AUTHN-226). Inventory native navigation in Account, Devices, Apps, Permissions, Mail, Profile, Friends, Settings, Administration, developer portal, and any other feature with nested screens. Reuse or extend the existing native stack architecture with actual push/pop history, interactive iOS back swipes, Android system Back and native header Back; preserve parent state, tab selection, deep links, pending transfers, security boundaries and existing modal workflows. Avoid duplicate in-content back buttons wherever a native header supplies Back. Preserve the approved native sidebar, and verify that its drawer gesture does not intercept stack back navigation. Test representative paths across the whole app on native platforms. |

| AUTHN-230 | Evaluate and integrate the proposed native macOS filesystem architecture | In Progress | User supplied a drive design proposal on 6 December; preserve its requirements and evaluate it together with AUTHN-221, AUTHN-227 and priority AUTHN-228. Provide true file/directory R/W, actual file/folder/volume icons, xattrs, resource forks, Finder tags and colors, permissions, timestamps, safe symbolic links, live content/metadata notifications and native Finder integration. Preferred existing product behavior is a remotely backed, account-scoped drive with on-demand contents, since the user previously rejected full local replication. Compare signed Apple File Provider, Swift FSKit with authenticated Electron/Node IPC and the proposed APFS sparse bundle plus FSEvents approach; investigate macFUSE/fuse-napi and NFS/mountx only as alternatives. Validate actual SDK/OS support, signing, icon behavior and remote read interception before selecting a backend. APFS is a candidate for isolated local metadata/icon experiments or explicitly bounded encrypted caching, but a sparse image alone cannot intercept remote reads or enforce secure-folder approval. Do not switch to full replication, require paid services, install third-party drivers or reduce startup security without approval. Reuse existing storage API, quota/encryption/revision checks and per-account capabilities. Persist permitted metadata with safe names and scope; prevent symlinks, xattrs, resource forks or Icon files from bypassing permissions or revealing protected items. Test native icon rendering, metadata and change events, remote on-demand reads, editing and revocation on the actual Mac with isolated fixtures before replacing WebDAV. |

| AUTHN-231 | Open secure and revealed hidden folders inside the first-party native account manager | Implemented | User clarified that only passkey authentication should use the existing trusted website/browser flow. PIN creation and unlock should use native UI, and after successful PIN or browser passkey confirmation the app itself must open the folder and allow browsing and authorized operations. Use an account/session/folder-bound approval handoff for passkeys, safely verify completion and return to the originating native stack screen. Support PIN and passkey folder settings and existing protected operations; preserve unlock scope across descendants and revoke it when leaving the secure subtree, including native back gestures, account switching, sign-out and applicable lifecycle limits. Hidden folders re-hide on exit and remain undisclosed before reveal. Reuse server-side secure-folder authorization and rate limits; permit this through the trusted first-party native account manager only, with third-party app access still forbidden. Validate PIN and passkey workflows, denied access, cancellation, relock and hidden-folder behavior on iOS and Android. Keep ordinary sign-in and the approved mobile sidebar behavior unchanged. Coordinate with AUTHN-229 and the separate Finder filesystem tasks. |

| AUTHN-232 | Move file actions into a context menu on narrow native Files lists | Implemented | On compact native layouts, hide inline file action controls in the file list. Keep the filename tappable for the existing open action. Long-press or secondary-click the filename to open its available actions, including Rename, Move, Delete and Share. Expose the same actions to assistive technology and preserve current permissions and delete confirmation. Retain the wide layout and controls outside the file list. Implement in the next run alongside AUTHN-231. |


**Usage checkpoint, 6 December 2026 at 09:48 CET.** Five-hour remaining 9%, resets 14:08:58 CET today; weekly remaining 56%, resets 12 December at 10:01:23 CET (55% minimum at checkpoint). UADS §0 requires stopping new work. Source reliability fix 210618d and evidence 84d283b are pushed to testing. Desktop-only [1.3.1 reliability preview 47629750498](https://github.com/Xarber/xcenter-id/actions/runs/47629750498) verified in progress at source 84d283b; it is the required installed regression check for the current live WebDAV issue and not a File Provider build. The currently installed 1.3.0 mount remains unchanged. Native 1.2.0 [47628692149](https://github.com/Xarber/xcenter-id/actions/runs/47628692149) has successful device IPA job and other jobs in progress. Web/API remains verified 2484e3b. Resume by checking 1.3.1 artifact, safe reinstall and repeated live enumeration without writing real data; if failures persist capture sanitized status/timing to establish cause. Then implement AUTHN-221 using the native signed Apple File Provider extension/domain manager and secure local broker in [FILE_PROVIDER.md](FILE_PROVIDER.md), starting with stable item IDs and domain-scoped broker protocol. The user clarified that the account root must contain real personal files and branded app entries, never a separate Account files alias; hide raw containers. The user prefers File Provider, not the current local Favorites workaround. No new extension or signing change has been performed yet.

**Finder verification update, 6 December 2026.** The installed 1.3.1 Finder path is WebDAV. The separate [dashboard native preview 47628692149](https://github.com/Xarber/xcenter-id/actions/runs/47628692149) succeeded for iOS device, iOS Simulator, Android APK and Android AAB. This verifies build jobs only. No signed File Provider package was installed and no release or server changes were needed for the desktop source work.

**Desktop 1.3.2 preview submitted.** The desktop-only [preview 47631609631](https://github.com/Xarber/xcenter-id/actions/runs/47631609631) uses f766f7a on testing. Its purpose is to verify the alias-free upgrade and compile the unsigned File Provider components on both Mac architectures. A real team-signed File Provider package remains a separate blocked gate. The temporary signing fixtures were removed, including a re-signed copy of a system utility that macOS blocked. No security settings were changed.

**Five-hour checkpoint, 6 December 2026.** Remaining 8%, reset 14:52:25 CET. Web 1.3.5 is live. Desktop 1.3.5 run 47633994488 passed all four jobs. Its checksum-verified Apple Silicon artifact was installed and Command–W closed Desktop Settings while the app and Finder volume remained available. The first install attempt waited for the prior app to exit gracefully, then the staged copy was installed. Native 1.2.1 run 47633994545 is in progress. Resume by checking the four artifacts and verifying physical iOS back gestures, Android Back, and macOS trackpad input. Other mobile subpages still await navigation review.

| AUTHN-233 | Remove revoked sign-in and secure-folder passkeys from local password managers where supported | Implemented | User requested cleanup everywhere, including account deletion, individual sign-in credential deletion, recursive folder deletion and lock changes. Server-side revocation is authoritative; remote administrator deletion must not send another user's credentials to the administrator's password manager. Browser WebAuthn signals are best effort. Implemented one-use cleanup receipt and browser handoff, native/web/Finder call sites, stale credential detection and accepted-login reconciliation. Next: exercise actual platform password managers and deploy the matched web/API revision. Do not promise physical/keychain removal for unsupported providers. |

**6 December — current development batch evidence.**

- AUTHN-227: Finder toggle persisted and applied to background mounts, including graceful eject before grant revocation. Real two-account isolated macOS mounts verified account switch, sign-out, disable, cookie change while disabled, re-enable and read. Installed package remains 1.3.5 pending preview.
- AUTHN-228: Actual app folder icons confirmed from `NSWorkspace.icon(forFile:)` on both remotely backed account volumes. Both rendered PNG SHA-256 hashes matched the APFS fixture, not an ordinary folder icon. Generated AppleDouble sidecars are read-only and isolated from user files; test rejects shadowing real entries and writes/moves into metadata. Lock and eye-off symbols implemented, still need installed visual checks including hidden reveal.
- AUTHN-229: Main native screens and app permission details now push; app backups also push and use the native header. Files retain the nested native stack. Sidebar selection still selects the appropriate main tab and its drawer gesture yields to nested stacks. Remaining: developer app/config/storage details, administrator user/app/support details, mail reader, profile edit and other in-place subpages need native route conversion and physical iOS/Android back tests.
- AUTHN-230: APFS icon/resource-fork experiment and actual remote sidecar projection verified. Full replicated APFS drive is not a substitute for synchronous remote reads. FSKit/File Provider signing and installation remain outstanding (AUTHN-221); arbitrary metadata, symlinks, tags and live change notifications are not delivered by the icon projection. Preserve existing working drive while evaluating these capabilities.
- AUTHN-231: Trusted native account sessions use independent folder unlock scope with PIN in the app; passkey approval/enrollment in trusted website returns a session-bound one-use handoff. Native settings, moves, unlock/reset and hidden reveal implemented. Tests verify native and browser scope isolation, wrong-account/wrong-session denial, revoked session, actual synthetic P256 enrollment/assertion and credential removal. Native physical interaction remains unverified.
- AUTHN-232: Compact native file/app-container rows use long-press and secondary-click with accessibility actions, wide rows keep controls. Records' edit action also moves into the compact menu. Physical touch and right-click remain to verify.
- AUTHN-233: 11 account/admin tests including receipt scope/replay and stale login key versus valid folder credential; 13 account-file tests including folder credential cleanup; all 75 API tests passed. Supporting WebAuthn managers receive removal signals; their local deletion cannot be guaranteed or directly observed by X-Center ID. See [credential cleanup](SECURE_FOLDERS.md#credential-cleanup).

Source commits: `70b6cac` Finder lifecycle/icons; `a166c21` native navigation, secure folders and passkey cleanup. 28 dashboard tests, TypeScript, 14 desktop tests, actual two-volume icon/render/read-write/toggle smoke, and structural UADS validation (16 declarations with existing validator dependency) passed. Initial macOS test asserted mount removal before physical unmount completed; corrected it to wait for the actual mount to disappear and reran successfully. Relevant UADS requirements: §21/43 access controls and credential handling; §22/23/42 native and regression verification; §10/18/36 platform UI; §51 evidence. Local storage is about 1.2 GiB free, below §8's threshold; only project-specific disposable material should be removed. No user data or signing keys touched. Source work is not yet deployed or included in a new native binary. Build gate remains closed until independent native subpage work is advanced and relevant security/browser checks and release preparation are complete.

**Follow-up validation:** Extracted the browser signal functions and verified duplicate IDs, unsupported/rejected signal behavior, and exact authenticated user-handle reconciliation; stale keys selected during reauthentication also signal removal. All 30 dashboard tests and TypeScript passed. The actual two-account Finder smoke was repeated with independently rendered secure-lock and revealed-hidden icons; both matched their respective local fixtures, were distinct from each other, and the hidden entry was absent from the other account. All isolated mounts were removed. Current native/web production binaries are unchanged.

**Continuation checkpoint, 6 December 2026 at 14:36 CET.** Five-hour allowance at 10% remaining at last check (reset 19:09:55 CET); weekly allowance 40% remaining (reset 12 December 10:01:23 CET, current minimum 35%). The additional Finder deletion-receipt test passed (15 desktop tests total), and source is safely pushed to testing at `888c61c`. No production cutover or new native release was started. Next runnable task: convert the remaining developer/admin subpages to actual native routes using the existing dashboard `ScreenStack` and per-route stable IDs, then convert mail reading and other existing in-place subpages; preserve parent state and avoid nested scroll-view stacks. Run native checks and inspect browser cleanup and protected-folder handoffs in an isolated account. After the UADS §8 gate opens, assign matched web/desktop and native versions and structured changelogs, stage the matching backend/web export with the LAN appliance SSH path and keep one rollback, then start the authorized native and desktop preview workflows. Check physical password-manager signals with a disposable credential, not any of the real user's sign-in keys. Remaining FSKit/File Provider registration requires signed extension verification. The already verified AppleDouble icon path needs no protocol replacement to show actual folder icons. 

**Pause under UADS §0:** Follow-up usage check reported five-hour **9%** remaining, weekly **40%** remaining, with the same reset times above. Stop new implementation until the five-hour window resets. The continuation checkpoint was pushed and verified. No full build or production deployment is in progress.

**Usage checkpoint, 6 December 2026 at 14:52 CET.** The five-hour window has 99% remaining and resets at 19:52:36 CET. The weekly window has 18% remaining and resets on 11 December at 13:13:16 CET, with no reset credit available. At 4 days and about 22 hours until reset, UADS §0 requires at least 20% weekly remaining. The minimum falls to 5% just after 13:13:16 CET on 7 December. No implementation, build, or deployment was started. Resume with AUTHN-229 developer and administrator native detail routes from the continuation checkpoint above, then finish the remaining native navigation and release verification.

**6 December continuation with weekly threshold waived for this batch.** AUTHN-229 implementation `70082be` adds native push screens for developer and administrator details, databases and collections, mail reading, profile changes, shared app records and device sign-in review. Tests cover route identity, stale async navigation, multi-pop and prior-screen preservation. TypeScript, all 32 dashboard tests, 75 API tests, 15 desktop tests and 16 UADS declarations passed. The first local API run hit the upload reserve as available disk fell below its guard. The rerun passed after removing the two older, locally cached desktop preview DMGs. No iOS or Android runtime check was possible on this host. The Xcode installation points to an unavailable volume and ADB listed no devices.

Web/API 1.4.0 deployed at `f88a909` with `c6bba52` as the sole running rollback. Isolated Chrome verified secure-folder UI and the Signal API handoff. The new [native preview](https://github.com/Xarber/xcenter-id/actions/runs/47658496791), [desktop preview](https://github.com/Xarber/xcenter-id/actions/runs/47658496801) and [source quality checks](https://github.com/Xarber/xcenter-id/actions/runs/47658531863) were submitted. Remaining verification includes physical swipe/back, compact menus and secure folders on mobile, real password-manager cleanup, and a signed File Provider domain. The local keychain has no Developer ID Application identity for the latter.

Source quality completed successfully at the shipped revision. The isolated two-volume macOS smoke was repeated from that revision and passed for actual app, secure and revealed-hidden folder icons, named mounts, account separation, developer JSON read/write and Finder disable/re-enable. A repeat Chrome smoke called its real Signal API and observed removal from the virtual authenticator.

Desktop preview 47658496801 completed successfully for Apple Silicon, Intel Mac, Windows and Linux. GitHub lists all four non-expired artifact groups for `f88a909`. Production Chrome rendered both the cleanup route without a receipt and the 1.4.0 changelog without page errors. Native preview 47658496791 is still running. No installed preview or production account was used in the verification.

**Shared release version.** User clarified that web, desktop, iOS and Android must share one marketing version. Revision `30f9f35` aligns the active changelog, manifests and package metadata on 1.4.0; iOS and Android use build 38. The platform-specific entries remain as historical preview records. All 33 dashboard tests, TypeScript, UADS validation and changelog generation passed. Web/API deployed at `30f9f35` with `f88a909` as rollback. Live Chrome verified the shared notes. The [mobile preview](https://github.com/Xarber/xcenter-id/actions/runs/47659009629) is building, and [source quality](https://github.com/Xarber/xcenter-id/actions/runs/47659059734) was dispatched.

**6 December follow-up.** The user reported three regressions or refinements on mobile and Finder.

- **AUTHN-234 — Root cause identified.** Mobile Files waits for `POST /account/files/secure/reset`. The account-files handler supports it, but `services/api/account-web.mjs` leaves `reset` out of the public dispatcher allowlist. Add the route to that allowlist while retaining session and origin checks. Test the public routing boundary as well as the existing handler before rolling out the API fix, which can restore Files for installed mobile builds.
- **AUTHN-235 — Root cause identified.** Sidebar selections replace the entire stack with the selected page, leaving a secondary screen as the root and hiding its Back header. School Manager's current Expo SDK 58 Home layout anchors the stack at `index`. Apply the same structure to X-Center ID's existing native stack by seeding the relevant tab root and pushing the selected sidebar page. Preserve Home and Apps tab selection, normal tab presses, gestures and account-switch resets.
- **AUTHN-236 — Queued.** Render protected Finder directory icons as colored folders with high-contrast lock or eye-off glyphs inset into them. Leave existing app icons intact and verify dark appearance and small sizes. When a folder name matches a hidden reveal phrase, acknowledge Finder's creation or rename request successfully and invalidate its listing. For Finder's create-then-rename flow, remove only the tracked newly created empty placeholder using the current revision precondition. Do not delete pre-existing folders, raced non-empty placeholders, or the real protected folder. Verify real Finder operations, the lack of an error dialog and no residual folder.

**Usage checkpoint:** The five-hour window started this follow-up at 11% and reached 7%. It resets at 19:52:36 CET on 6 December. Weekly remaining is 4%, under the existing temporary user override. UADS §0 requires pausing new work under 10% in the five-hour window. No implementation or deployment changes were made. Start with the missing API dispatcher route and add an endpoint-level regression test, then implement the native stack and Finder changes before preview builds.

**6 December library requests.** Queue only. Implement the photo library after the current mobile Files, navigation and Finder fixes. Voice recordings and notes remain deferred ideas.

- **AUTHN-237 — Queued. Photo library folder.** Add a photo-only folder type in Files. Keep the existing folder behavior wherever it applies, including hiding and passphrase reveal, PIN or passkey protection, and the same session-scoped unlock and permissions. Replace the ordinary file list with a photo library display and the upload action with a system photo picker that supports multiple selections on mobile. Use platform-native integration where available and a multi-image picker on web. Accept photos only and enforce the folder type on the server for uploads and moves. Preserve the original image bytes and all embedded metadata, including EXIF, location, orientation, timestamps, color profiles and camera data. Generate separate previews without changing originals and protect previews and metadata with the same access checks as the photos. Account for system pickers that only provide a transcoded copy. Consider favorites and filtering as optional enhancements. Verify multi-photo import, original metadata retention, and secure and hidden access on the supported platforms.
- **AUTHN-238 — Deferred idea. Voice recording library.** Explore a dedicated folder type for recording, importing and playing back audio, using system recording and playback integrations where appropriate. Carry forward folder protection and hiding where applicable. Await separate implementation approval.
- **AUTHN-239 — Deferred idea. Notes library.** Explore a dedicated folder type for writing, editing and browsing notes with native integrations where appropriate. Carry forward folder protection and hiding where applicable. Await separate implementation approval.

**Additional Finder and installer requests — queue only.** Prioritize the secure-folder deletion regression and visibility behavior with AUTHN-236 before the photo-library feature (AUTHN-237). Prepare the DMG artwork in the same desktop build batch.

- **AUTHN-240 — Queued. Secure-folder deletion regression in Finder.** User reports deletion previously triggered an X-Center ID authorization prompt but now fails with Finder's “folder is in use” error and no prompt. Reproduce against an isolated mount, compare the last working implementation, and trace Finder/WebDAV delete, lock, enumeration, and approval handling. Restore a reliable native-to-account-manager confirmation flow for locked and unlocked secure folders (PIN and passkey as applicable), including cancellation and expired approvals. Preserve server-side ownership, revision checks, passkey revocation/cleanup, and existing recursive deletion protections. Never delete a real protected folder as a test. Verify the authorization prompt and actual confirmed deletion from Finder.
- **AUTHN-241 — Queued. Finder protected-folder visibility.** Ordinary secure folders must always be listed in the account volume with their protected-folder icon. They appear empty until explicitly unlocked; after authorization, populate the directory and refresh Finder. Hidden folders must be omitted until the user reveals one through the existing passphrase-as-folder-creation workflow (AUTHN-236). Preserve session-scoped unlock, re-lock and concealment behavior. Ensure the empty presentation does not imply deletion or allow writes/deletion without authorization, expose protected names, or cache unlocked contents across revoked access. Verify locked, unlocked, re-locked, hidden and revealed states in actual Finder.
- **AUTHN-242 — Queued. Themed macOS DMG installer.** Add an original X-Center ID-branded background to the existing DMG installer, using the app's current colors and branding. Preserve the application-to-Applications drag-and-drop flow, readable labels, appropriate icon positioning and package signing behavior. Keep editable artwork in source and validate the packaged DMG appearance on macOS, including dark appearance where applicable.

**Account switcher follow-up — 6 December.** Include these fixes in the next authorized implementation batch.

- **AUTHN-243 — Queued.** Add an explicit Back/Cancel action on the add-account sign-in and sign-up pages reached from the account switcher, including cancellation of pending conditional passkey requests. Return to the original account/dashboard or chooser without signing out, adding an account, or losing the active session. Preserve validated continuation URLs and test standalone and native/browser handoffs.
- **AUTHN-244 — Queued.** When a passkey sign-in opens in a browser with an already authenticated account, show a chooser with the existing account, other saved accounts, and an add-account option where capacity permits. Allow cancellation and selecting or adding the intended account before finishing the original authorization request. Preserve challenge/state validation, issuer origin, existing account isolation, and explicit approval. Verify browser/native callback completion and cancellation for multiple accounts.

### 6 December implementation and usage checkpoint

- **AUTHN-234 — Implemented / deployed.** `f345130` routes the native secure-reset endpoint through the public account API. 14 focused local tests and 28 staged API tests passed; anonymous production request now returns 401. Web 1.4.0 unchanged. Physical authenticated mobile Files retest outstanding. See [production receipt](operations/XCENTER_ID_PRODUCTION.md).
- **AUTHN-235 — Implemented.** `ac76dd8` anchors sidebar selections at the appropriate Home or Apps root. TypeScript and six navigation tests passed; installed mobile back-button/gesture check requires next build.
- **AUTHN-236 — Implemented.** `c5739eb`, `fefa902`, `c6a0161` acknowledge hidden-folder reveal and safely remove only a newly created empty placeholder using its revision. Native colored folder icons with high-contrast lock/eye-off badges compile using AppKit. Desktop tests passed; macOS Finder visual and live reveal verification remain.
- **AUTHN-240 — In Progress.** `c5739eb` makes synthetic Finder icon-sidecar deletes harmless and successful; this addresses a possible cause of the reported Finder deletion error, not yet confirmed to be its root cause. Reproduce on an isolated Finder mount; verify an actual authorization prompt, cancellation and authorized deletion without deleting any real folder.
- **AUTHN-241 — Implemented / verification pending.** `fefa902`, `206f204` present locked folders as empty listings and exclude these placeholders from cache. Verify Finder refresh after unlock, relock and hidden folder visibility, and isolation. Desktop regression suite: 16 passed.
- **AUTHN-242 — Implemented / verification pending.** Editable SVG and raster artwork configured for the 600×400 DMG with separate app and Applications positions. Verify packaged installer appearance and drag-to-Applications flow in the next desktop build.
- **AUTHN-237, 243, 244 — Queued.** Photo library and account-switcher cancel/chooser behavior remain unimplemented. Voice and note libraries remain explicitly deferred.

**Usage checkpoint:** 6 December 21:06 CET, weekly 34% remaining, reset 12 December 10:01:23 CET (no reset credits); five-hour 68% remaining, reset 7 December 02:01:30 CET. Weekly is below the UADS §0 threshold of 35% (five to six days until reset). Pause new work. No application build is started because independent implementation remains under §8. Next runnable action: reproduce Finder deletion and unlock/reveal against an isolated mount; then complete photo-library and both account-switcher fixes, synchronize marketing version and changelog, run relevant checks, and start the mobile and desktop previews only after the build gate is satisfied. All checkpoint commits are unsigned; no promotion to beta/main.

### 6 December — resumed under explicit weekly override

The user waived only the weekly threshold for this batch. Five-hour cutoff remains active.
- AUTHN-240 and AUTHN-241: isolated real macOS WebDAV mount passed locked-folder deletion (distinct approval), PIN unlock, rename, deletion, hidden reveal and absence of hidden entries before reveal. The native icon helper and two branded account volumes passed AppKit icon hash comparison, account isolation, switch, sign-out and disable/re-enable. Real user UI approval and expiry still need runtime verification.
- AUTHN-243 and AUTHN-244: implemented in `f67bf03`. Desktop browser and native-session account choices preserve original authorization, and add-account cancellation returns to prior dashboard or pending chooser. Named requests enforce the target user. Three navigation tests and two server approval tests passed; browser fixture verification pending exported app.
- AUTHN-245: new request to label WebDAV volumes as X-Center ID. `7d66ce5` uses X-Center-ID-username mount names without changing loopback host security; real isolated branded mount passed. macOS may still display its network transport address separately.
- AUTHN-237: `64244cf` implements photo libraries across API, web and native; original bytes and EXIF fixture preserved, nonphoto uploads/moves rejected, protected thumbnails bounded and denied after relock. Native system picker and appearance require physical device verification. Voice and notes deferred.
- Shared 1.5.0 release preparation: `8efabd7`, build number 39. Source gates: 36 dashboard, 76 API, 16 desktop tests passed, TypeScript passed. Remaining: web export, browser regression and capture, staged production deployment, native and desktop previews, packaged and device runtime evidence. No main/beta promotion or external publication implied.

### Follow-up, 6 December

- 1.5.0 deployed at `b3c0662`; quality run 47696642937 passed. Mobile 47696646215 and desktop 47696648849 previews started for build 39; last observed in progress. The rollout passed 31 staging checks, public revision and issuer, and anonymous photo-preview denial. Sole rollback f345130.
- AUTHN-243/244 browser fixtures passed desktop and mobile cancellation and continuation. User clarification: chooser only for new-account sign-in; management passkey confirmation remains explicitly account-bound. Production Chrome verified the /reauth screen has no chooser. Real native browser session exchange still requires device test.
- AUTHN-246 (user photo-library visual refinement and in-app fullscreen preview): implemented `630790a`, version 1.5.1 build 40 `e5b6003`. Desktop adaptive and mobile dense thumbnail grids, in-app rendition viewer and no mandatory local download. Original bytes preserved; supported photos within bounded decoder limits get 2048px JPEG preview. 36 dashboard / 14 focused API tests and TypeScript passed; browser fixture passed selection, fullscreen, Previous/Next and cancel at both widths. Updated web captures. Remaining deployment and replacement previews, plus native runtime verification.

**Final 1.5.1 checkpoint — 6 December.** Web/API live revision `bcb1aead542668e4098261f96dd9b7acba01f3da` confirmed by public revision endpoint; 31 staged tests and Nginx validation passed, sole rollback b3c0662 on 18904. Native preview [47697193465](https://github.com/Xarber/xcenter-id/actions/runs/47697193465), desktop [47697196575](https://github.com/Xarber/xcenter-id/actions/runs/47697196575), source quality [47697199564](https://github.com/Xarber/xcenter-id/actions/runs/47697199564) submitted for this exact revision. Physical mobile picker, full-screen viewer and navigation, and packaged DMG/installed Finder validation remain. Weekly 25% remaining, overridden this batch; five-hour 8% remaining (reset 7 December 02:01:30 CET), requiring pause under UADS §0. Next action: inspect the three workflows, verify artifacts and install/test the macOS build, then validate physical mobile behavior when available. Do not rebuild successful artifacts unnecessarily.

### 6 December — user-tested 1.5.1 follow-up (queue only)

The user explicitly requested saving the entire follow-up for the next execution. Preserve the currently approved UI, switches, sidebar, navigation, hidden-folder reveal, and other working features. Do not treat the attached screenshots as application data or publish them; use them as visual references only.

- **AUTHN-247 — Queued, high priority (reopens AUTHN-240).** Actual Finder still reports secure folders “are in use” on deletion, despite isolated command-line mount tests passing. Reproduce using Finder's real Trash/Delete interaction on a synthetic locked directory, trace DAV locks/enumeration/sidecars/DELETE and macOS behavior; implement a reliable handoff that permits the Finder operation to complete only after the app receives and confirms the folder-specific PIN/passkey authorization. Never perform an actual destructive deletion before authorization; preserve cancellation, stale revision protection, recursive lock boundaries and credential cleanup. Test with actual Finder, not only rmdir. Hidden folder creation/reveal now works; preserve it.
- **AUTHN-248 — Queued.** Desktop/web photo viewer: support Left/Right keyboard arrows, unobtrusive chevron controls centered at the left/right edges, horizontal scroll/swipe carousel with snapping and reduced-motion support. Preserve full-screen authenticated preview, original download and existing actions.
- **AUTHN-249 — Queued.** Replace the old low-quality DMG artwork with the existing sign-in night-sky background alone (no sign-in UI); keep editable source, crisp high-resolution export and the installer icon placement, verify actual DMG.
- **AUTHN-250 — Queued.** Make Cancel adding account a compact accessible back-arrow + active-account avatar control beside the sign-in fingerprint icon; use default avatar when absent. Preserve original-account session and validated continuation. Make the passkey login account switcher visually consistent with the existing authorization account selector; only offer switching/adding during actual sign-in, never during account-bound management confirmation.
- **AUTHN-251 — Queued.** Increase the recognizable lock/eye-off glyph inside Finder's colored folder icons; verify at real small Finder list icon sizes in light/dark appearance. Maintain existing folder icon styling and hidden/secure semantics.
- **AUTHN-252 — Queued.** Native folder settings and file long-press options must share the same icon-led list action menu, with consistent dividers, destructive styling and cancellation. Web/desktop at compact widths should use long press and right-click contextual actions rather than cluttered inline controls; keep keyboard-accessible entry points. Preserve working file actions and authorization. Enable drag/drop uploads of files and photos on desktop/web and native wherever the installed platform supports system drop APIs, with secure/quota/photo-validation and multi-upload behavior; document platform limitations and test with actual drops.
- **AUTHN-253 — Queued, high priority.** Electron secure-folder passkey creation and admin reauthentication currently fail because the WebAuthn request appears to run within Electron. Trace both flows, route credential operations through the trusted system browser using account- and operation-bound, one-use callbacks/approval and existing folder/passkey rules; management authentication must remain bound to the correct account without the account switcher. Confirm secure folder enrollment and admin access in installed desktop app, including cancellation and wrong-account denial.
- **AUTHN-254 — Queued, high priority (reopens AUTHN-237/246 native verification).** Native photo thumbnails AND full previews fail to load on the user's device. Trace actual native request authorization, response decoding, native image source/rendering and lifecycle; do not assume web success proves native. Fix both grid and fullscreen display without requiring explicit local download; preserve no-store access, metadata/originals and secure-folder boundaries. Mobile viewer should be photo-first with a dark immersive canvas, compact top navigation/info, horizontal swipe carousel, thumbnail strip and a bottom icon action toolbar inspired by the supplied reference while retaining original X-Center ID styling. No exact copy, no unrelated photo-editing feature commitment. Verify on device with synthetic photos.
- **AUTHN-255 — Queued.** Native new-folder name editor: text input on its own row, photo-library, lock, confirm and cancel controls aligned horizontally together below it, with adequate touch targets and little wasted space. Preserve controls and all combinations.
- **AUTHN-256 — Queued.** Convert regular photo-only folders to photo libraries and photo libraries back to regular folders through folder settings. Existing non-photo files or nested incompatible content must prevent conversion atomically; empty folders may convert. Validate actual file types on server, enforce existing permissions and secure-folder unlock, preserve originals, IDs, hashes, quota and access; protect against concurrent upload/move races and test both directions. Update API/SDK documentation if public contract changes.
- **AUTHN-257 — Queued.** Polish mobile buttons only: consistent icon-led button groups with purposeful placement, hierarchy, spacing, alignment and touch targets matching the web design where appropriate. Do not change switches, other UI components, navigation or the visual style already approved. Test light/dark and narrow screens.
- **AUTHN-258 — Queued.** Mobile app-container file/collection list must match regular Files rows: remove individual filled rounded backgrounds from names, align icon/name/size and separators, and preserve record-first ordering, permissions and contextual actions. Review web/desktop parity only where affected; do not redesign unrelated areas.

**Checkpoint:** Five-hour remaining 5% at 21:59 CET, resets 7 December 02:01:30 CET; weekly remaining 24%, resets 12 December 10:01:23 CET. No new implementation or release started. Prior 1.5.1 builds and deployment remain unchanged. Resume by checking current usage and existing workflow outcomes, then prioritize actual Finder deletion and native photo loading/desktop passkey regressions, followed by the related UI and conversion batch. Use the build gate before new builds and synchronize versions and changelog.

### 7 December — 1.6.0 implementation checkpoint

User authorized the queued follow-up and waived the weekly limit for this batch; five-hour limit remains. Source changes are integrated on testing.

- **AUTHN-247 — Verified (isolated Finder).** `cc3a8b3`: actual Finder GUI delete on a nonempty synthetic locked folder reproduced error -47 from reappearing virtual icon sidecars. After suppression, the real DELETE waited for folder-specific confirmation and completed; contents remained unchanged before approval. 16 desktop tests passed. Physical passkey/PIN interaction in installed new build remains pending.
- **AUTHN-248 — Verified (web).** `7145384`: real Chromium fixture at desktop and mobile widths passed fullscreen preview, keyboard arrow, centered next control and carousel scrolling. Captures in onboarding assets.
- **AUTHN-249 — Implemented.** `4c37305`: 1x/2x night background generated, TIFF high-density validation passed; actual packaged DMG inspection pending.
- **AUTHN-250 — Verified (web fixture).** Compact cancel/avatar control and consistent account selector; both viewport tests passed cancellation to Settings and original approval continuation. Management proofs do not offer account switching.
- **AUTHN-251 — Implemented.** Larger Finder glyphs compiled; new installed-build light/dark Finder appearance pending.
- **AUTHN-252 — Implemented.** Native icon menus, compact web right-click/hold controls, native file drop adapter and existing web drop upload. Autolinking and Swift syntax checked; target native builds and physical drop/hold verification outstanding.
- **AUTHN-253 — Implemented.** Account-bound system-browser reauth and scoped folder proof; synthetic signed WebAuthn tests passed wrong account denial, one-use receipt and scope isolation. Installed Electron real passkey verification pending.
- **AUTHN-254 — Implemented.** Confirmed actual synthetic HEIC failed Sharp HEVC decoding. Server fallback and native image fallback, native full-screen swipe viewer, thumbnail rail. HEIC container test pending staging; physical device previews/swipe pending (local Xcode SDK volume unavailable).
- **AUTHN-255 — Implemented.** Single control row beneath input; native rendering pending.
- **AUTHN-256 — Verified (API).** Both conversion directions, nested/nonphoto/pending transfer rejection, original bytes and secure access checks passed. UI verification on native pending.
- **AUTHN-257 — Implemented.** Shared icon action buttons and aligned groups, unchanged switches; native visual verification pending.
- **AUTHN-258 — Implemented.** App container row backgrounds removed, ordinary Files alignment preserved; native visual verification pending.

Source checks: 76 API tests passed, 1 skipped locally because HEIC binary absent; 36 dashboard and 16 desktop tests passed; TypeScript and web export passed; actual browser carousel and account fixtures passed. Documentation and 1.6.0/build 41 synchronized. Next: stage HEIC runtime and API tests, deploy if passed, run preview workflows for exact revision and verify available evidence. Native device verification cannot be established from browser tests.

**1.6.0 deployment and build receipt.** Public `https://id.xcenter.it/revision.txt` reports `f20a2a0b181a19a5b728ec43559f197be72e757c`; testing push confirmed. Staged 32/32 API tests passed, including the real HEVC-to-JPEG runtime decoder; public OIDC issuer and anonymous preview denial (401) verified. Nginx configuration passed and exactly one previous live API remains available as rollback (`bcb1aea`, 18906); mail-client and SMTP containers were untouched. Preview builds for the exact deployed revision submitted: [native matrix](https://github.com/Xarber/xcenter-id/actions/runs/47783515324), [desktop matrix](https://github.com/Xarber/xcenter-id/actions/runs/47783520138), [source quality](https://github.com/Xarber/xcenter-id/actions/runs/47783524565). Pending native artifacts, actual DMG and installed-device tests are not considered complete or published. Follow up with workflow status and failed-job recovery if required; then inspect DMG and install/test desktop and native when available. Voice/notes remain deferred.

**Additional verification:** source quality run 47783524565 succeeded for all three jobs. Exported web fixture also passed actual right-click context action and a synthetic browser drop with start/chunk/commit requests correctly addressed to the current photo folder at both viewport widths. This is browser evidence, not native drag/drop evidence. Persisted regression in `apps/dashboard/scripts/check-photo-library-web.py`. At last check both desktop and native preview matrices were still in progress/queued; no release published.

### 7 December — photo viewer and container preferences follow-up
- **AUTHN-259 — In Progress.** Immersive original X-Center photo viewer with icon actions, persistent favorite, actual EXIF shoot time and location when available; no expanded gallery row; action forms stay in viewer.
- **AUTHN-260 — Queued.** Desktop browser chooser matching authorization account card and account-bound passkey enrollment outside Electron.
- **AUTHN-261 — Queued.** Hide native drop area until actual drag, align data usage app icons.
- **AUTHN-262 — Queued.** Account-wide container listing preference default on, including empty linked apps; developer-wide own-record browsing preference, never expose private records to non-owner, keep browseable files visible. Remove old per-app setting, preserve compatibility for old API clients. Test owner/nonowner/access settings and both platforms.
User temporarily overrides weekly threshold and sets five-hour pause threshold to 5% for this batch. Prior preview validation remains pending.

**1.7.0 implementation checkpoint:** AUTHN-259 web fixture verified equal-size gallery after viewer close, keyboard swipe/edge navigation, metadata, favorite/unfavorite and friend sharing without closing the viewer. API passed owner-only favorite and EXIF capture time/GPS fixture tests. AUTHN-260 synthetic WebAuthn verified existing-account confirmation, wrong browser account isolation, registration of a new credential to the requesting account and single-use receipt. Browser account chooser tested at both viewports. AUTHN-261 implemented native drag-only toolbar feedback and aligned app usage rows; native runtime verification remains. AUTHN-262 API tests verify default empty containers, user hide preference, browseable files overriding hide, developer-wide access scoped to their own account/app; old per-app visibility setting retired. TypeScript, dashboard tests and browser export passed. Prior 1.6.0 native and all desktop builds succeeded. New preview matrices and physical target verification remain. Version 1.7.0/build 42 synchronized.

**1.7.0 deployment receipt:** live at `https://id.xcenter.it`, public revision `fa13ad4ee3e3020e5c2c40538a69d45175c5f82a`; 33/33 staged API checks passed (including HEIC, scoped WebAuthn registration and container preferences), anonymous preference endpoint 401, OIDC issuer correct, Nginx validated. Retained exactly one prior API rollback (`f20a2a0`, 18908). Native preview [47792042429](https://github.com/Xarber/xcenter-id/actions/runs/47792042429), desktop preview [47792048235](https://github.com/Xarber/xcenter-id/actions/runs/47792048235), source quality [47792053208](https://github.com/Xarber/xcenter-id/actions/runs/47792053208) submitted and confirmed for that revision. Native/desktop physical UI, drag/drop and system browser real passkey remain pending. Previous 1.6.0 build matrices both succeeded; new ones are in progress. No stable artifact publication claimed.

### 7 December — 1.7.0 user follow-up
- **AUTHN-263 — In Progress.** Never list data-empty containers; nonempty opaque containers are inert, preference hides only non-browseable entries. Separate title/body lines; discoverable developer toggle.
- **AUTHN-264 — Queued.** Favorite star on gallery tiles and favorites-only filter; maintain unexpanded grid.
- **AUTHN-265 — Queued.** Native drop target includes gallery/file list, not just toolbar; test supported OS drag providers.
- **AUTHN-266 — Queued.** Web/desktop bottom tabs match native; server-rendered desktop approval uses consent account card (actual screenshot route).
User waived weekly and retained 5% five-hour threshold for this run.

**1.7.1 checkpoint:** AUTHN-263 verified API nonempty-only listing, opaque containers inert, visibility preference and browseable override; developer preference now in Developer Apps and Developer Options. AUTHN-264 verified browser star and favorites-only filter, selection and restoration. AUTHN-265 expanded native drop target and file URL support; Swift parse and TypeScript passed, real device drop remains pending. AUTHN-266 verified actual server-rendered desktop approval route by regression test (name, username, card, switcher) and matching five web bottom tabs at desktop/mobile viewports. 76 API passed, 1 local HEIC skip; 36 dashboard tests passed, export and browser tests passed. 1.7.0 previous native/desktop/source runs all completed successfully. 1.7.1 build 43; next stage and deploy, then native/desktop preview matrices.

**1.7.1 rollout:** public revision `e05c67e8855b5da436e6604d3a4ca57142966776` confirmed, 33 staged API tests passed. Preview runs [native](https://github.com/Xarber/xcenter-id/actions/runs/47800004417), [desktop](https://github.com/Xarber/xcenter-id/actions/runs/47800011948), [quality](https://github.com/Xarber/xcenter-id/actions/runs/47800018322) submitted. Actual device drop and installed desktop testing pending; no claim of native runtime verification.

### Sidebar and Files selection
- **AUTHN-267 — Implemented.** Pin the web/desktop sidebar account footer to the bottom safe area and center the desktop navigation within the content area.
- **AUTHN-268 — Implemented.** Add selection mode to account Files on web, desktop and native with Select All, Cancel, bulk move, delete, share and download. Reuse existing file authorization and export. Native runtime verification remains pending.

**Verification:** 36 dashboard tests, TypeScript, web export, and UADS manifest validation passed. Chromium fixtures at desktop/mobile widths passed Select All, individual deselection, Cancel, and bulk share/move/delete requests. Desktop viewport fixture confirmed the account footer meets the sidebar bottom. Browser download initiation and native device behavior remain unverified. Next release can include these changes after target-device checks.

**AUTHN-269 — Implemented.** Restore photo gallery contextual menus on native, desktop and web. Select preselects the held item; rename and friend sharing use separate dialogs rather than opening the viewer. User explicitly requests deployment and builds without checks or verification. Version 1.8.0, build 44. User will test the new version.

**1.8.0 deployment receipt:** production cutover command completed for `8e8c77d955526c944900fbafbf392d05bae357a1`; prior live container `e05c67e` retained. [Native preview](https://github.com/Xarber/xcenter-id/actions/runs/47831361233) and [desktop preview](https://github.com/Xarber/xcenter-id/actions/runs/47831366987) submitted. User expressly waived testing and verification for this deployment and will perform the checks. Deployment health and build outcomes remain unverified.

### Media library and selection follow-up — 7 December
- **AUTHN-270 — Queued.** Select All becomes Deselect All when all currently visible selectable items are selected. Keep selection mode active when deselecting all; use slightly rounded square checkboxes with a filled selected state, on web/desktop/native.
- **AUTHN-271 — Queued.** Accept GIFs and supported video formats in photo libraries across uploads, moves, replacement and conversion. Preserve original bytes/metadata; validate formats instead of trusting extensions. Add animated GIF playback and minimal video playback with actual media duration on thumbnails. Use authorized, no-store media access, bounded processing, and secure/hidden folder isolation.
- **AUTHN-272 — Queued.** Add photo and video crop editing, video trim, and export current video frame as a picture. Save edited copies by default, preserve originals, respect quotas and authorization; consider explicitly confirmed replacement using existing replacement semantics. Verify supported format and platform behavior independently. Dependencies: AUTHN-271, compatible native playback/decoder and bounded media processing.
- **Checkpoint.** User requested execution now. At assignment start five-hour remaining 91%, weekly remaining 7%, reset 12 December 2026 10:01:23 CET (4 days, 19 hours away), no weekly reset credits available. UADS §0 weekly threshold is 20% when 4–5 days remain. No current-batch override was supplied. No code, deploy or builds started. Resume directly with AUTHN-270, then media format/transport design and implementation.

**1.9.0 checkpoint:** User explicitly authorized weekly override. AUTHN-270 implemented square checkbox and all/deselect-all controls on native/web; AUTHN-271 implemented native/web media playback, GIF animation and video duration thumbnails, signature and range access. AUTHN-272 implemented normalized crop, trim, and frame export as independent originals-preserving copies through bounded FFmpeg processing. Added 8px sidebar inset per latest steering. TypeScript, 36 dashboard tests and 76 API tests passed, with one local HEIC skip; focused API suite 14/14 passed with synthetic actual MP4 tests. Actual native playback/editor and production runtime verification remain. Version 1.9.0/build 45.

**1.9.0 web verification:** exported Chromium desktop/mobile fixtures passed Deselect All, thumbnail context selection, sidebar inset, gallery navigation, video duration, actual browser playback source metadata, frame export request, crop editor preview and trim request. Synthetic screenshots refreshed. The production runtime image with FFmpeg installed was built on X-Center. Next step staged release validation and native/desktop preview matrices.

**1.9.0 production receipt:** public revision `5e1dd0705d60c17764c9b5c0e606da24820ed6fe` confirmed, 33 staged API tests passed with FFmpeg/HEIC runtime and Nginx validation. Native [47834795358](https://github.com/Xarber/xcenter-id/actions/runs/47834795358), desktop [47834800024](https://github.com/Xarber/xcenter-id/actions/runs/47834800024), source quality [47834808816](https://github.com/Xarber/xcenter-id/actions/runs/47834808816) submitted. Physical native video/GIF rendering and editing, actual installed desktop and final artifacts remain pending. Current playback uses platform codecs; thumbnails/edits bounded at 128 MB and original media retained.

### Deferred native-feeling media editor
- **AUTHN-273 — Queued for next run, do not start now.** Replace the current numeric/slider crop UI with a photo/video preview and directly draggable, resizable crop rectangle with corner/edge handles and a grid overlay. Retain aspect ratio/rotation correctness, accurate normalized crop mapping, touch/mouse gestures, accessibility, and original preservation. For videos, provide a compact filmstrip timeline with draggable start/end trim handles and a playhead, visual preview and playback of the chosen segment. Use the existing media processing API and retain frame export. User explicitly asked to disable crop/trim now; source editor retained for replacement, server rejects crop/trim until re-enabled.

**1.9.1 receipt:** production switched to `66d3a54ed4c7c261be52ddb6ffd67f05522fe601`; revision and 33 staged checks confirmed. Previous 1.9.0 live retained as sole rollback. Native [47835103888](https://github.com/Xarber/xcenter-id/actions/runs/47835103888) and desktop [47835108678](https://github.com/Xarber/xcenter-id/actions/runs/47835108678) submitted for editor-disabled version 1.9.1/build 46. Do not begin AUTHN-273 until next user-authorized run.

### 1.9.2 immersive preview and next-build fixes — 7 December
- **AUTHN-274 — Implemented.** Tap the fullscreen media surface to toggle all viewer/playback controls and expand media to the available viewport, preserving aspect ratio and playback. Tapping video no longer toggles playback. Web/desktop/native implementation: `0d910b2`. Runtime verification explicitly deferred by user for this run.
- **AUTHN-275 — Queued for next build, do not start now.** Correct the video seek timeline thumb alignment with the filled track, particularly in Safari. Inspect range styling and account for the thumb's radius and actual usable track geometry. Preserve scrubbing and playback behavior.
- **AUTHN-276 — Implemented; verify next build.** The user's existing `z-index: 1` change in `account-web.css` keeps selection checkboxes above loaded gallery thumbnails; included unchanged in `0d910b2`. Confirm selection remains visible before and after thumbnail loading.
- **1.9.2 deployment receipt.** Cutover command succeeded for revision `9d1b14a9a3a418e76cad856457481df916c6eb7a` (version 1.9.2/build 47). Prior live retained as rollback; older rollback stopped. [Native preview](https://github.com/Xarber/xcenter-id/actions/runs/47838684131) and [desktop preview](https://github.com/Xarber/xcenter-id/actions/runs/47838690906) submitted. User explicitly waived tests, deployment verification and build monitoring for this run only. Next authorized run: address AUTHN-275, verify AUTHN-276, and resume deferred AUTHN-273 gesture editor when requested.

### Finder volume icon and Locations integration — 8 December
- **AUTHN-277 — Verified (isolated macOS mounts) / desktop build pending.** `icon.m`, `finder-icons.mjs`, and `finder.mjs` now serve read-only virtual `._.` (AppleDouble `kHasCustomIcon`) and `.VolumeIcon.icns` (generated via ImageIO from `authnjs-512.png`) at the volume root without writing to cloud storage or shadowing real account files. `finder-accounts.mjs` removes the `X-Center-ID-` prefix from volume labels (`<username>`, guarding leading dots). 17 desktop unit tests and `multi-account-smoke.mjs` passed on real isolated macOS mounts with matching `NSWorkspace.shared.icon(forFile:)` SHA-256 hashes.
- **AUTHN-278 — Verified (platform constraint documented).** Investigated macOS Finder Locations mechanisms (`NetFS.h`, `LSSharedFileList.h`, `sfltool`, and Finder scripting dictionary). `mount.m` already mounts with `volumeIsBrowsable = true` so macOS shows WebDAV mounts under Locations / Connected servers per the user's Finder Sidebar preferences; `LSSharedFileList` (`kLSSharedFileListFavoriteVolumes`) is deprecated (`API_DEPRECATED("No longer supported", macos(10.5, 10.11))`), `com.apple.sharedfilelist` is TCC-protected (`Operation not permitted`), and Finder exposes no Locations pinning API. Top-level Locations registration remains the signed Apple File Provider path (`AUTHN-221`, [FILE_PROVIDER.md](FILE_PROVIDER.md)).

### 1.9.3 gesture media editor and seek alignment — 8 December
- **AUTHN-273 — Verified (web, API and unit checks) / native runtime pending.** Re-enabled crop and trim editing in `services/api/account-files.mjs`, `media-rendition.mjs`, `AccountSections.web.tsx`, and `NativeSections.tsx`. Added `apps/dashboard/src/media-editor.ts` and replaced numeric/slider inputs in `MediaEditor.web.tsx` and `MediaEditor.tsx` with a direct-manipulation 8-handle crop rectangle, 3×3 rule-of-thirds grid, aspect presets (`Free`, `Original`, `1:1`, `4:3`, `16:9`), and a compact video filmstrip timeline with draggable start/end handles, clamped playhead, segment playback, and frame export. Originals stay preserved.
- **AUTHN-275 — Verified (Chromium and Playwright WebKit).** Reset inherited input padding/borders on `.xc-media-seek` and aligned the filled track gradient (`calc(progress * (100% - 14px) + 7px)`) to the 14 px thumb center across `MediaPlayer.web.tsx` and `account-web.css`. Confirmed `paddingTop: 0px`, `borderTopWidth: 0px`, `-webkit-appearance: none`, and exact thumb-to-track center alignment at 0%, 50%, and 100% in Playwright WebKit 27.2 and Chromium. Physical Safari browser test remains open.
- **AUTHN-276 — Verified (Chromium desktop and mobile).** Confirmed `.xc-file-selection-mark` (`z-index: 1`) passes `document.elementFromPoint` hit-testing above loaded `.xc-photo-preview img` thumbnails at both 1280×800 and 390×844 viewports.
- **1.9.3 deployment & CI receipt.** Live production cutover succeeded for `d62bb3addb5abf2626ad9b7eebb627c825758ec8` (`xcenter-id-public-d62bb3a` on `18922`; `35/35` staged API checks inside `xcenter-id-photo-runtime:1.9.0`; `xcenter-id-public-9d1b14a` on `18920` retained as rollback). All 3 CI workflows succeeded on `testing`: [UADS source quality](https://github.com/Xarber/xcenter-id/actions/runs/48048986029), [Desktop preview builds](https://github.com/Xarber/xcenter-id/actions/runs/48048991682), and [Native preview builds](https://github.com/Xarber/xcenter-id/actions/runs/48048997785).

### 1.9.4 unified libraries, app container management, landscape viewer, rounded icon and native session persistence — 8 December
- **AUTHN-279 — Verified (isolated macOS mounts) / packaged DMG pending.** Updated `apps/desktop/macos/icon.m`, `finder-icons.mjs`, and `package.json` to render `.VolumeIcon.icns` from the packaged Electron `.app` bundle icon via `NSWorkspace.shared.icon(forFile:)` with the extracted rounded liquid-glass `apps/desktop/macos/volume-icon.png` fallback, added multi-res `apps/desktop/macos/volume-icon.icns` as `build.dmg.icon`, and updated `writeVolumeIcns` to encode sRGB 512px representations reliably. `17/17` desktop unit tests and `multi-account-smoke.mjs` passed with matching isolated Finder volume SHA-256 digests and confirmed mismatch vs uncropped `authnjs-512.png`.
- **AUTHN-280 — Verified (Chromium and WebKit at `844×390`) / physical device rotation pending.** Added `supportedOrientations={['portrait', 'landscape']}` and responsive landscape adjustments to `NativePhotoViewer` and `MediaEditor` in `NativeSections.tsx` and `MediaEditor.tsx`, plus `@media (max-height: 520px) and (orientation: landscape)` rules in `account-web.css`.
- **AUTHN-281 — Verified (API unit tests, Chromium and WebKit E2E) / native mobile handset playback pending.** Added `services/api/libraries.mjs` (byte-verified magic headers & strict UTF-8 classification for `photos`, `music`, `recordings`, `notes`, `pdfs`, and `code`, plus empty generic `library`), auto-adoption on first file, automatic reset to `library` when emptied, and mixed-type rejection with disabled button + tooltip + red `.xc-error-footprint` warning. Replaced the creation toggle with one single `"Library"` switch and built shared `LibraryViewer.web.tsx` and `LibraryViewer.tsx` players/viewers/editors (audio playback, Web/Desktop WAV voice recording, UTF-8 note/code editing, and inline PDF reader).
- **AUTHN-282 — Verified (API integration & Playwright E2E).** Extended `services/api/application-files.mjs`, `application-data.mjs`, `oidc.mjs`, `AppFileContainer.web.tsx`, and `AppFileContainer.tsx` to support container folders, unified libraries, folder↔library conversion, and separate `manage_*_libraries` OAuth permissions including verbatim `"Manage photo libraries"` (`manage_photo_libraries`) across both `/v1/files` and `/v1/apps/:client/files`.
- **AUTHN-283 — Verified (API session TTL & renewal test).** Decoupled native session creation in `services/api/accounts.mjs` from short browser session expiry (`nativeSessionAge = 30 days`), added active sliding renewal when `< 15 days` remain, and preserved explicit sign-out, revocation, and account deletion checks (`6/6` in `native-signin.test.mjs`).
- **AUTHN-284 — Verified (Chromium and WebKit touch/mouse styles & `SE` freeform drag) / physical mobile device pending.** Removed the edge-to-edge `position: absolute` overlay in `NativePhotoViewer` so `MediaEditor` renders cleanly inside `SafeAreaView` insets, moved crop handles outside `overflow: hidden` with 40×40 (native) / 36×36 (web) touch targets and `onPanResponderTerminationRequest: () => false`, and added `-webkit-user-select: none` / `-webkit-touch-callout: none` / `selectable={false}` to suppress mobile text-selection callouts.

### Follow-up after Antigravity library implementation — implemented 8 December (`1.9.5`)
Implemented across `feat/library-followup-8dec` (`eager-forest` worktree) and reviewed/integrated onto `testing`. Per explicit user instruction, codebase re-verification, automated test execution, and runtime verification remain **deferred** to the next run.

- **AUTHN-285 — Implemented.** `apps/desktop/finder-icons.mjs` and `apps/desktop/macos/icon.m` (`libraryFolderIcon`) draw indigo rounded badges with distinct white SF Symbols for generic `library` and each detected library kind (`photos`, `music`, `recordings`, `notes`, `pdfs`, `code`, `zip`) matching the `protectedFolderIcon` visual family.
- **AUTHN-286 — Implemented.** Web, desktop, and native replace the file table with `LibraryViewer` when inside any non-photo library folder (fixed `AppFileContainer.web.tsx` so `photos` app-container libraries keep showing rows cleanly), and wire `Rename`, `Share`, `Move`, `Delete`, `Download`, and ZIP folder icons alongside existing uploads and favorites.
- **AUTHN-287 — Implemented.** Empty generic libraries (`kind === 'library'`) show only upload/add-content instructions in `LibraryViewer.web.tsx` and `LibraryViewer.tsx`; `New note` and `Record audio` remain hidden until content sets the library kind.
- **AUTHN-288 — Implemented.** Added `zip` libraries (`manage_zip_libraries`) in `services/api/libraries.mjs`, `account-files.mjs`, `application-files.mjs`, `media-library.ts`, `LibraryViewer.web.tsx`, and `LibraryViewer.tsx` with `readZipDirectory` central-directory-only parsing (no payload extraction, EOCD bounds check, entry/CD size caps, ZIP bomb ratio/uncompressed size guard, and traversal/drive/control-character rejection) via `?zip=1`.
- **AUTHN-289 — Implemented.** Added a persisted wrap/horizontal-scroll toggle (`xc-code-wrap` / `xc-code-scroll`, `localStorage` `'xc-code-wrap'` on web, `horizontal={kind==='code'&&!wrapCode}` on native) to `LibraryViewer.web.tsx`, `LibraryViewer.tsx`, and `account-web.css`.
- **AUTHN-290 — Implemented.** Added consistent toolbar and row action spacing (`fileToolbarGroup`, `finderActions` `gap`) in `apps/dashboard/src/NativeSections.tsx`.
- **AUTHN-291 — Implemented.** Finder chunked uploads reserve and commit through `services/api/account-files.mjs` (`upload`), adopting the first file's detected kind and rejecting mixed-kind uploads with HTTP `422`.
- **AUTHN-292 — Implemented.** `AccountSections.web.tsx` realigns `.xc-photo-track` on `resize`, `orientationchange`, and `visualViewport.resize`, paired with `key={'pager-' + Math.round(width)}` on native `NativePhotoViewer`.
- **AUTHN-293 — Implemented.** Creating a folder with `.library` (in `finder-client.mjs`, `account-files.mjs`, and `application-files.mjs`) strips `.library`, validates the name, and creates an empty generic library; renaming any folder with `.library` or `.folder` converts it between folder and library via `parseFolderSuffix` / `convertFolderType` and strips the suffix cleanly on persistence.
- **AUTHN-294 — Implemented.** Added app-container folder `Browseable` patching (`PATCH /folders/:id` in `services/api/application-files.mjs`) honoring library scopes and account visibility rules.

### Library selection, rename, code formatting & ZIP tree — implemented 8 December (`1.9.6`)
- **AUTHN-295 — Implemented.** Enabled multi-item `Select` / `Select All` / `Deselect All` / `Cancel` and bulk actions across specialized library views (`AccountSections.web.tsx`, `NativeSections.tsx`, `LibraryViewer.web.tsx`, `LibraryViewer.tsx`), displaying rounded-square checkboxes in the library item lists.
- **AUTHN-296 — Implemented.** Fixed the rename (`Pencil`) button in web specialized libraries by rendering the inline rename form above `LibraryViewer` when `specializedLibrary` is active (`AccountSections.web.tsx`) and loading friends cleanly for native library sharing (`NativeSections.tsx`).
- **AUTHN-297 — Implemented.** Fixed unwrapped code-library `<pre>` and `<textarea>` width expansion inside CSS Grid (`min-width: 0` and `grid-template-columns: minmax(0, 1fr)` on `.xc-library-viewer`, `.xc-library-stage`, and `.xc-stack` in `account-web.css`, plus `wrap="off"` on `<textarea>` when unwrapped), and separated the line-number column with `border-right` and bottom padding on `.xc-code-view` and `.xc-code-num` across web and native.
- **AUTHN-298 — Implemented.** Updated the copy-code button in `LibraryViewer.web.tsx` and `LibraryViewer.tsx` to display a checkmark icon for two seconds after copying.
- **AUTHN-299 — Implemented.** Added shared `buildZipTree` in `media-library.ts` and updated `LibraryViewer.web.tsx` and `LibraryViewer.tsx` to render ZIP contents as an expandable nested folder tree (`>` / `v` toggles) inside the existing list/table layout. Verification and tests remain deferred per user request.

### Library preview, sharing, Finder import/export, and review — queued 9 December
The user reports the Antigravity implementation works as intended; re-verify the affected library code during this queued batch. The user also requested a code review covering all changes since the first Antigravity batch and a review of the entire NVIDIA-model code contribution. Identify those exact commit ranges and authorship before reviewing; record findings with file/line references and fix actionable issues. After implementation and review fixes, deploy production and start the native mobile and desktop builds.

- **AUTHN-300 — Implemented in source; proxy cutover and runtime verification pending.** Fix authenticated PDF preview on X-Center: `X-Frame-Options: DENY` currently prevents inline PDF display. Use a safe same-origin preview route or PDF renderer so every page can be viewed in-app, with proper authorization, pagination, zoom, and no weakening of download response security.
- **AUTHN-301 — Implemented in source; verification deferred.** Ensure every library kind has a full-screen preview path. Provide a true full-screen editing workspace for editable text/note files. Add syntax coloring for supported source formats using a safe renderer that does not execute content.
- **AUTHN-302 — Implemented in source; verification deferred.** Replace the separate web/desktop library rename row with inline editing of the existing filename in the header; while editing, replace other header actions with Confirm and Cancel. Preserve native behavior or align it where appropriate.
- **AUTHN-303 — Implemented in source; native verification deferred.** On native mobile, show a simple library file list with a right chevron; tapping a row opens its full-screen viewer/editor as a pushed navigation route so back-swipe works. Keep library browsing and navigation stack behavior consistent with folder browsing.
- **AUTHN-304 — Implemented avatar-based selection; verification deferred.** Improve friend selection while sharing a library item. Prefer a searchable/selectable friend list modeled on folder settings and show each friend’s profile photo; retain usability for long friend lists and match the photo-library share flow.
- **AUTHN-305 — Implemented single-file sharing in source; native verification deferred.** Add a system share-target flow for apps sharing a file to X-Center ID. Let the signed-in user choose an eligible account-files destination; exclude app containers and libraries that cannot accept the incoming file kind. Enforce eligibility, authorization, quotas, and content validation on the server as well as in the picker.
- **AUTHN-306 — Attempted Finder correction; runtime verification deferred.** Fix Finder/WebDAV mutations inside library folders: upload, rename, and delete currently fail although library-level edits work. Preserve detected-kind rules, folder/library state, Browseable behavior, and authorization.
- **AUTHN-307 — Implemented viewport-based correction; verification deferred.** Correct mobile landscape photo carousel snapping after rotation and scroll completion so exactly one photo occupies the viewport and the offset aligns to the selected item.
- **AUTHN-308 — Implemented poster loading; verification deferred.** Show a video’s first frame immediately when opened in a photo library before playback starts. Keep playback paused until the user explicitly presses Play; cover platform decoder/loading states gracefully.
- **AUTHN-309 — Deferred.** Add full-library download as a `.library` archive with manifest metadata (library kind, names, item paths, sizes, hashes and relevant safe metadata). Uploading a `.library` file into regular account files should securely import it as a library. Validate archive structure and paths, limits, compression ratios, entry counts, uncompressed sizes, and available quota before extraction; extract only in a bounded isolated server operation and prevent traversal, symlinks, and ZIP bombs.
- **AUTHN-310 — Historical review deferred; production deployed and all mobile builds succeeded. Desktop rebuild submitted.** Re-verify the changes from the first Antigravity library batch through the latest library implementation, then perform a code review of the complete NVIDIA-model contribution. Determine exact source commits/ranges before review; report scope and findings, fix confirmed issues, and add regression coverage. Once implementation and review fixes are complete, deploy to production and start the native mobile and desktop build workflows. Preserve a rollback and verify release/deployment evidence under the current UADS.


### 9 December — version 1.9.7 implementation checkpoint

Recovered Antigravity's implementation and integrated subsequent
PDF, sharing, navigation and container restrictions.

- Users may rename or delete eligible existing app-container files.
  Uploading, overwriting, creating folders and modifying file
  metadata are application-only. Developer database-record
  management remains separate.
- Native incoming sharing accepts one file per operation.
  Protected destinations are excluded by the picker. Existing
  server authorization, library validation and quotas apply.
- iOS share-extension signing and App Group compatibility with
  sideloaded IPAs remain unverified.
- Native PDF previews render individual pages using PDFKit and
  Android PdfRenderer with a 128 MiB document limit.
- Video posters use the existing bounded rendition endpoint;
  decoder behavior remains unverified.
- Finder transient operations and library mutations require
  real macOS mount verification.
- Secure .library archive import/export remains queued under
  AUTHN-309. No unbounded archive extraction has been added.
- Per user instruction, standalone tests, runtime verification
  and historical Antigravity/NVIDIA code reviews are deferred.
  Existing build workflow checks remain unchanged.
- Production deployment and build submission receipts remain
  pending. Source implementation does not establish runtime
  correctness.


### 9 December — 1.9.7 deployment receipt

Production deployment completed at revision `a63d8d6`.
All four mobile builds succeeded. Corrected desktop builds
were dispatched at `fb2807f`.

Desktop status at receipt capture: success

See docs/RELEASES.md and the production operations runbook
for rollback paths and build receipts.

Remaining operational follow-ups:
- Investigate inactive or unscheduled automatic backups.
- Address appliance root filesystem capacity.
- Review the four reported default-branch dependency
  vulnerabilities (two high and two moderate).

These operational issues were not modified during this release.
Historical reviews, feature verification and secure library
archive import/export remain deferred.


### 9 December — 1.9.7 user acceptance findings

User manually tested the deployed web dashboard, desktop and
native mobile applications. Everything else appears to work,
subject to remaining detailed verification and historical reviews.

Target follow-up release: 1.9.8, mobile build 53.

#### Desktop and web

- Selection toolbar regression (AUTHN-301/302):
  Selecting items inside a library removes the ellipsis overflow
  control and causes toolbar buttons to overflow. Preserve the
  responsive overflow menu in selection mode and ensure selection
  cancellation remains accessible.

#### Native mobile

- Preview dialog presentation (AUTHN-303/304):
  Share with friends and Move dialogs are not visible until the
  user closes the current preview. Present these dialogs above
  the active preview, preserving navigation and selection state.
  Searchable friend selection also remains outstanding.

- Keyboard and editor layout (AUTHN-301):
  Add an explicit keyboard dismissal action to the native editor.
  Respect safe-area and keyboard insets so Save and Cancel remain
  accessible while typing, including multiline and landscape
  editing.

- Native PDF gestures (AUTHN-300):
  Add pinch-to-zoom, document scrolling and panning while zoomed.
  Prefer platform-native document interaction where practical.
  Keep bounded memory usage, authenticated downloads and graceful
  failure handling.

- Incoming sharing (AUTHN-305):
  User reports that incoming sharing does not work under
  LiveContainer. Investigate share extension installation,
  entitlements, payload delivery and hosting limitations.
  Distinguish application defects from LiveContainer limitations.
  Direct-install iOS and Android functionality remain unverified.

- Landscape photo carousel (AUTHN-307):
  Horizontal snapping and rotation now work correctly.
  High-quality previews reload when switching between photos.
  Cache previews with bounded, account-isolated storage and
  recalculate vertical alignment when the selected item changes.
  Preserve the working horizontal snapping implementation.

#### Desktop Finder

- Library uploads remain broken (AUTHN-306, highest priority):
  Finder reported success when uploading TXT into a photo library
  and an image into a notes library. The files disappeared after
  reconnecting the volume.

  A compatible photo upload also reported success but was not
  observed in the dashboard. Uploading through X-Center ID works.

  Finder must propagate actual server upload failures. It must
  never acknowledge an incompatible or uncommitted real file as
  a successful upload. Investigate transient metadata and
  zero-byte probe handling, upload finalization and MOVE behavior.

  Preserve working Finder deletion and rename operations.
  Maintain strict app-container mutation restrictions.

#### Preserved outstanding work

- Secure .library archive import/export (AUTHN-309).
- Historical Antigravity and NVIDIA contribution reviews
  (AUTHN-310).
- Remaining detailed regression and security verification.
- Inactive automatic backup timer and appliance root capacity.
- Reported dependency vulnerabilities.

Do not mark untested edge cases verified solely because no
additional user-facing defects were reported.


### 9 December — desktop authorization link handling

Target release: 1.9.8.

- Accept external X-Center ID links in the Electron application.
- Ordinary supported dashboard links should open the app directly.
- Incoming authorization links should generate a local
  notification titled "Sign-in requested". Clicking it must
  open the exact authorization request for explicit review.
- Preserve the complete authorization request, including its
  state and other required protocol parameters.
- Never grant consent automatically.
- Never expose authorization parameters in notifications or logs.
- Reject non-HTTPS targets, deceptive domains and invalid links.
- Support cold starts and already-running instances.
- Deduplicate repeated notifications for the same request.
- Preserve app-initiated external browser authentication,
  passkeys, account linking and existing callback handling.
- Do not register as the operating system's default HTTPS browser.
- Provide a custom-protocol browser-to-app handoff.
- Investigate signed macOS associated domains separately:
  ad-hoc preview builds cannot establish a trusted HTTPS
  association merely by registering a URL scheme.
- Evaluate an opt-in browser integration for transparent
  interception of ordinary HTTPS links on unsupported platforms.
- Preserve a browser fallback whenever the desktop app is
  unavailable or notification delivery is unsupported.

Status: URL parser and application-protocol packaging prepared.
Main-process routing, notification delivery, browser handoff,
authentication exclusions and platform verification pending.

Native PDF follow-up: iOS PDFKit continuous document view,
pinch zoom and panning implemented in source. Android gesture
support and physical-device verification remain pending.


### 9 December — cross-platform xcenter-id protocol

Extend the application-specific URL protocol to iOS and Android,
including ad-hoc and sideloaded builds wherever the host permits
registration of guest application schemes.

Supported examples:

- xcenter-id://
- xcenter-id://files
- xcenter-id://settings
- xcenter-id://devices
- xcenter-id://device?code=ABC123
- xcenter-id://open?url=<percent-encoded first-party HTTPS URL>

Desktop packaging registers xcenter-id and the Electron main
process handles initial launch, second-instance arguments and
macOS open-url events.

Incoming desktop authorization links generate a generic local
notification. Clicking a device approval request opens the app.
OAuth interactions that require browser state retain a browser
fallback. No authorization parameters are shown in notifications.
Pending notification state is bounded and expires after five
minutes. Click delivery after process termination is not assumed.

Native configuration registers xcenter-id in addition to the
existing authnjs-dashboard callback protocol. Supported dashboard
routes navigate inside the app. Incoming authorization links
currently open an explicit review prompt with browser fallback;
integration into the existing native approval screen is pending.

Private passkey callbacks and browser-initiated authentication
flows remain unchanged. Reject untrusted domains, unsupported
routes, private handoff fragments and credential-bearing ordinary
navigation links.

Remaining:
- Integrate incoming device links with the existing native
  DeviceSignIn review component.
- Add an explicit Open in X-Center ID browser handoff without
  redirecting app-initiated browser authentication.
- Verify installed protocol registration and notification clicks.
- Verify LiveContainer guest scheme handling separately.
- Never treat custom schemes as cryptographic proof of ownership.


### 9 December — dual authentication callback compatibility

Support both authnjs-dashboard:// and xcenter-id:// for the
existing native authentication return routes.

Required equivalent routes:
- session
- reauth
- folder-approval
- passkey-cleanup
- device-review

The initiating transaction selects its expected scheme.
The server must return through the selected scheme and
preserve existing state, proof, verifier, expiry, ticket,
session and account-binding checks.

Do not globally replace the legacy scheme or weaken exact
callback validation. Do not treat either custom scheme as
verified application ownership.

Old installed versions must continue working. Keep the
legacy scheme registered even when changing the preferred
scheme to xcenter-id in a later migration.

Batch 19:
- Added native and server callback construction helpers.
- Added exact native callback parsing.
- Added selectable passkey cleanup callbacks.
- Reserved authentication callbacks outside public navigation.
- Added incoming account and application approval links.
- Connected supported native approval links to the existing
  authenticated device-review endpoint and review interface.

Still pending:
- Session/login callback negotiation.
- Reauthentication callback negotiation.
- Protected folder callback negotiation.
- Device review return callback negotiation.
- All installed-device and browser compatibility verification.

The new scheme is not yet a complete replacement for the
legacy authentication protocol.


### 9 December — authentication callback integration

Batch 20 connects the selected callback scheme to:

- Native passkey sign-in and signup.
- Browser-based native account authorization.
- QR sign-in native continuation validation.
- Protected folder approval and passkey enrollment.
- Folder approval browser account switching.
- Existing device-review redirect construction helper.

Legacy clients continue using authnjs-dashboard. New code can
explicitly select xcenter-id. The central default remains legacy.

Native callback scheme selection does not replace state,
PKCE verification, single-use authorization codes, folder
ticket validation or server-side approval.

No SecureStore keys, account identifiers or application
bundle identifiers have been changed.

Remaining callback integration:
- Reauthentication request-bound scheme selection.
- Legacy browser-based device-review scheme negotiation.
- Check every remaining native-session and finder-approval
  continuation validator for compatibility.
- Verify old and new schemes before making xcenter-id default.

Installed-device, browser and server verification remain
outstanding.


### 9 December — dual callback implementation complete in source

Batch 21 integrates selectable native reauthentication and
the existing browser-based device-review return callbacks.

Both callback schemes are supported by the authentication
implementation. The native callback default remains legacy
until an explicit migration changes that preference.

The reauthentication callback preference is bound to the
server-side confirmation request. Device browser review
preferences follow the one-time handoff ticket into its
authenticated browser context.

Protected folder callback preferences are bound to their
server-side approval tickets. Existing folder status checks,
account binding, credential verification and cancellation
remain unchanged.

The additional SQLite tables preserve the column layouts of
existing confirmation and device handoff tables for rollback
compatibility. Database migration and rollback behavior have
not yet been verified.

For a subsequent migration:
- Change defaultCallbackScheme to publicCallbackScheme.
- Keep the legacy scheme registered and accepted.
- Retain the old-server and old-client compatibility paths.
- Do not rename storage keys or unrelated application IDs.
- Never route authentication returns as public dashboard links.
- Verify both schemes against the real authentication flows.

Current native device review continues to use the direct
authenticated review API. The browser fallback is supported
through openNativeDeviceBrowserReview.

All new callback flows remain unverified on installed devices.


### 9 December — Android native PDF interaction

Added a native Android PdfRenderer document view with:
- Continuous vertical page scrolling.
- Pinch-to-zoom and horizontal panning.
- Double-tap zoom.
- Individual page dimensions.
- Approximate rotation reading-position preservation.
- Worker-thread rendering of visible pages.
- A bounded 24 MiB bitmap cache.
- A single outstanding rendering operation.
- Validated private PDF cache paths.

The Android reader supports documents up to 128 MiB and
5000 pages. It is a raster document view, unlike the iOS
PDFKit reader. Selectable PDF text and kinetic scrolling
are not implemented in the Android reader.

The external download option and existing authenticated
PDF download remain available.

Both native PDF implementations require compilation and
physical-device verification.

Batch 21 completed dual callback source integration and
passed JavaScript syntax checks. The legacy callback scheme
remains the default. Authentication runtime verification
and SQLite migration/rollback verification remain pending.


### 9 December — incoming document fallback and browser handoff

Batch 23 stopped before applying changes because an existing
cache-cleanup source anchor did not match. Batch 23A replaces
that approach with cleanup inside the native document receiver.

Added an iOS document-opening receiver independent of Expo
Sharing. It accepts actual OS-delivered file URLs with
security-scoped access or files in the standard Documents Inbox.

Files are copied into private temporary storage, bounded to
512 MiB and checked against available storage. Abandoned copies
older than one hour are cleaned on receiver initialization.
Pending documents expire after 30 minutes.

One incoming document is supported at a time. Uploads use the
existing authenticated destination picker and require explicit
user confirmation. Public custom-protocol links cannot supply
local file paths.

LiveContainer compatibility remains unverified. Guest file
forwarding must deliver a compatible OS file URL with the
required access. Do not weaken the local-file access checks
merely to accommodate an unverified forwarding implementation.

Added an explicit Open in X-Center ID link to external account
approval pages, excluding desktop-initiated sign-in and native
browser review. Existing browser approval remains available.

Added version-specific changelog links under both URL schemes.
Fixed the React Native absoluteFillObject compatibility error.

Remaining: native document delivery verification, LiveContainer
verification, equivalent explicit handoff affordances for app
authorization and ordinary dashboard pages, compilation
corrections, release preparation and deployment.


### 9 December — 1.9.8 final source preflight

Batch 23A successfully implemented the iOS incoming-document
fallback, explicit external account approval handoff and
dual-protocol changelog links.

The dashboard TypeScript compiler completed successfully
with exit code 0 after correcting the video poster style.

Batch 24 adds explicit browser-to-app handoff for delegated
application approval requests and the web Settings page.

Ordinary OAuth interactions remain in their originating
browser. Desktop-initiated browser authentication is not
automatically redirected into the desktop or mobile app.

The shared xcenter-id protocol supports explicit links on
desktop and native mobile. Automatic system-wide HTTPS
association or browser interception is not implemented.
A custom protocol alone cannot provide that capability.

Finder upload acknowledgement now additionally binds
unfinished temporary probes to the write lock and verifies
the expected committed file identifier returned by the API.

Release target remains 1.9.8, mobile build 53.

Source implementation is not physical-device verification.
Outstanding verification includes:
- Real Finder uploads, including incompatible library files.
- Native preview Share and Move presentation.
- Keyboard dismissal, safe areas and editor layout.
- PDFKit and Android PDF gesture behavior.
- High-quality photo caching and vertical alignment.
- Direct-install and LiveContainer incoming sharing.
- Desktop protocol registration and notification delivery.
- Native protocol registration and incoming authorization.
- Both authentication callback schemes and database rollback.
- Preservation of browser authentication initiated by the app.

The legacy authentication callback remains the default.
Both schemes remain registered.

Secure .library archive import/export, historical contribution
reviews and detailed regression suites remain deferred.


### 9 December — version 1.9.8 release preparation

Implementation revision: 0674001fffb42e95815e859dc865168417746475

Marketing version 1.9.8; iOS build 53; Android version code 53.

Batch 24 preflight passed:
- Dashboard TypeScript compilation.
- JavaScript syntax checks for all twelve changed or new modules.
- Swift source parsing for PDFKit and incoming document modules.
- Git diff whitespace validation.

The implementation and release-preparation commits are unsigned.

Runtime acceptance is still required. Swift parsing is not
equivalent to native compilation, and successful packaging
does not establish real-device authentication, Finder or
LiveContainer functionality.

Keep authnjs-dashboard as the default authentication callback
until the subsequent explicit migration. Preserve support
for both callback protocols.

Deferred work remains:
- Secure .library archive import/export.
- Historical Antigravity and NVIDIA contribution reviews.
- Detailed regression suites.
- Transparent HTTPS-domain association or browser interception.
- Operational backup timer and appliance root-storage follow-up.
- Previously reported dependency vulnerabilities.

Native and desktop build workflows are requested as part of
release preparation. Their results and production deployment
must be recorded separately after actual confirmation.


### 9 December — 1.9.9 acceptance follow-up

User acceptance feedback from deployed 1.9.8.

P0 — Finder upload regression:
- Restore new compatible-file uploads inside libraries.
- Restore file duplication.
- Existing-file renaming works.
- Moving an existing file out of a library and back works.
- Moving a TXT file into a library failed.
- Investigate visible ._<filename> AppleDouble artifacts.
- Do not report uncommitted uploads as successful.
- Preserve incompatible-file rejection and app-container
  upload, overwrite and folder-creation prohibitions.
- Test actual mounted Finder workflows, not only mock HTTP.

Web and desktop:
- Filename ellipsis in selected LIBRARY FILE LIST rows,
  not an overflow menu for selection actions.
- Restore Move, Share, Download and Delete buttons.
- Avoid an expanding overflow menu that shifts content.
- Audio fullscreen artwork and metadata in the middle.
- Timeline above previous/play/pause/next controls.
- Compact right-aligned volume slider.
- Music artwork and artist/title when available.
- Centered music or microphone fallback for recordings.
- Fullscreen playback controls aligned to the bottom.
- ZIP table immediately beneath the archive summary.
- Correct name-cell and other column alignment.
- Preload adjacent photo previews before selection and
  display them while dragging the carousel.
- Improve video first-frame poster quality.
- Add searchable friend selection to web sharing.
- Use the rounded glassy Finder volume icon as the macOS
  menu bar icon rather than the square application icon.

Native mobile:
- Keep PDF external-opening button above the navigation bar.
- Respect all safe areas in portrait and landscape across
  all library item preview types.
- Add Edit at the top as well as bottom of text previews.
- Provide Save and Cancel at both ends of editable content.
- Do not pin Save and Cancel above the keyboard.
- Keep the entire editable text reachable above the keyboard.
- Provide a short keyboard accessory toolbar for dismissal.
- Preserve the now-working native photo carousel unchanged.
- Preserve the now-working native Move and Share dialogs.

All platforms:
- Compatible destination filtering for move operations.
- Display correct per-kind library icons.
- Replace flat destination lists with a hierarchical folder
  browser, breadcrumbs/back navigation, and Move here.
- Support ordinary nested folders and multi-item selections.
- Preserve authorization and protected-folder boundaries.
- Server-side content validation remains authoritative.

Incoming sharing:
- File sharing works on both cold and warm starts.
- OGG was incorrectly offered a Music library destination,
  then correctly rejected by the server.
- Regular-folder upload worked.
- Align incoming-share media classification with server
  library classification, including Audio/recordings.
- Sharing a photo directly from Photos failed on both cold
  and warm starts.
- Investigate actual incoming photo attachment types, URI
  resolution and LiveContainer forwarding behavior.

Batch 29:
- Restore original web selection actions.
- Correct selected library filename truncation.
- Rearrange web audio playback controls and timeline.
- Add centered fallback artwork and a volume slider.
- Correct ZIP table name-cell structure and top alignment.

Embedded artwork and artist/title extraction are still
pending. The fallback uses the actual filename, not invented
metadata.

Target release 1.9.9, proposed mobile build 54.
Do not bump versions or dispatch builds until the follow-up
implementation is complete.


### 9 December — acceptance clarification and fullscreen corrections

User clarified that AppleDouble artifacts appear in the WEB
account file list, not only in Finder. They must not be
persisted into account storage. Existing files are not
automatically deleted.

The user approved the audio layout illustration.

All mobile fullscreen library previews should hide redundant
application headers, especially in landscape, and calculate
their layout using actual safe-area and viewport dimensions.

DO NOT modify native photo library carousel offsets or
orientation calculations. The user confirmed these work
correctly.

Batch 30:
- Restore Finder's provisional empty-file handshake.
- Permit preliminary PUT requests before a write lock.
- Keep provisional resources local to Finder.
- Preserve actual server upload receipt validation.
- Add validated account-file COPY support.
- Intercept new AppleDouble metadata in regular account
  folders and libraries.
- Add privacy-preserving Finder mutation diagnostics.
- Hide the duplicate native library stack header.
- Add a compact back control to the preview toolbar.
- Calculate portrait/landscape safe areas through the
  existing native safe-area system.
- Remove artificial PDF minimum height.
- Add top and bottom Edit, Save and Cancel actions.
- Replace guessed keyboard-height subtraction with native
  keyboard insets and measured text content size.
- Add a compact iOS keyboard accessory toolbar.

Actual mounted Finder verification remains required. An
unlocked preliminary empty PUT is provisional, and cannot
be represented as a committed account file. macOS behavior
when it abandons that preliminary transaction remains
subject to verification.

The Android keyboard dismissal fallback is not yet a
keyboard-attached accessory toolbar.

Existing photo offsets, native photo navigation and the
working native Share/Move presentation were not changed.


### 9 December — web media performance and sharing refinements

Batch 30 passed JavaScript syntax, TypeScript and diff checks.
NativeSections.tsx remained unchanged.

Batch 31:
- Honor the full-resolution video poster request.
- Keep ordinary video thumbnails at 320 pixels.
- Render fullscreen first frames at up to 1920 pixels
  without intentionally upscaling small source videos.
- Pass detected video format to the media renderer.
- Cache up to six web photo renditions in viewer memory,
  with a 16 MiB encoded-character budget.
- Preload full-resolution adjacent static photos and video
  posters before selection.
- Reuse cached first frames in the web video player.
- Add friend search to all account file sharing dialogs.
- Use the existing glassy Finder volume image in the macOS
  menu bar, with a Retina-sized image representation.
- Classify Ogg Opus incoming shares as recordings instead
  of music by examining their initial file bytes.

The web rendition cache is scoped to the open viewer and its
current authorized file listing. No persistent media cache
or cross-account storage is added.

Animated GIF neighbors still use thumbnails until selected
to avoid starting several large animations simultaneously.

A newly opened or uncached preview still requires a server
request. Instant availability cannot be guaranteed before
that request finishes.

No changes to native photo carousel offsets, dimensions,
rotation or swipe calculations.

Outstanding:
- Real embedded audio artwork and metadata extraction.
- Cross-platform hierarchical destination picker.
- Match other incoming format classification to the server.
- Diagnose direct Photos sharing and attachment forwarding.
- Installed Finder upload and duplication verification.
- Physical-device fullscreen and keyboard verification.
- Collect final 1.9.8 build receipts.


### 9 December — approved hierarchical destination browser

The user approved the illustrated destination browser:
breadcrumbs/back navigation, library-specific icons,
nested folder rows, destination summary and Move here.

Batch 32 implements shared destination filtering and
matching web/desktop and native browser components.

Integrated into individual and bulk account moves,
fullscreen library preview moves, photo action moves
and incoming native file uploads.

Stored file eligibility uses the server-provided
libraryKind, falling back to the known source library
only when that classification is absent.

Folders cannot move into themselves, descendants or
specialized libraries. Mixed file selections cannot
move into single-kind libraries. Unknown file types
remain eligible for ordinary folders.

Incoming uploads exclude protected and hidden folder
trees. The account API's existing authorization and
mutation validation remain authoritative.

Fixed asynchronous OGG header reading and the accidental
extra regex escape from Batch 31. Ogg Opus and other
Ogg streams are distinguished using their contents.

Native photo viewer changes are limited to the Move
action interface. Carousel offsets, orientation and
swipe calculations must remain unchanged.

1.9.8 desktop: all four jobs passed.
1.9.8 native: all four jobs cancelled, not passed.
Do not report cancelled builds as successful.

Remaining: TypeScript validation, embedded music
metadata/artwork, direct Photos sharing, installed
Finder verification and native fullscreen acceptance.


### 9 December — embedded audio metadata and Photos sharing

Batch 32 applied the hierarchical destination picker to
seven selection locations. TypeScript reported three errors
related to library kind validation and inferred incoming
destination item types.

Batch 33:
- Correct the runtime library kind type guard and explicitly
  type incoming destination items.
- Add an authenticated account audio metadata endpoint.
- Reuse the existing FFmpeg/FFprobe runtime.
- Extract embedded title, artist, album and attached artwork.
- Limit processing to one audio metadata request at a time,
  input up to 32 MiB and JPEG artwork up to 1 MiB.
- Recheck authorization and file revision after extraction.
- Display centered artwork and real music metadata in the
  approved web/desktop audio layout.
- Keep filename and icon fallbacks for unsupported formats,
  large tracks and missing artwork or tags.
- Preserve playback volume across selected tracks.
- Prefer Photos media representations before generic URLs.
- Copy temporary media files while the provider grants access.
- Keep existing loadItem/Data/UIImage fallback behavior.
- Show a visible failure instead of silently dismissing the
  share extension when no usable item can be prepared.
- Persist the Expo template patch as a tracked script.
- Run the script before iOS prebuild in native CI.

Local iOS build preparation:
  npm run prepare:ios-sharing
  npx expo prebuild --platform ios --no-install

The audio metadata route currently covers account libraries,
not app-container-specific metadata routes. No external
artwork lookup, persistent metadata cache or new dependency
is introduced.

The Photos correction addresses the application's own share
extension. LiveContainer uses its own forwarding mechanism
and still needs a real-device acceptance check. Its forwarding
behavior must not be assumed identical to the native extension.

Native photo carousel geometry and offset calculations
remain unchanged.

Remaining: compilation validation, mandatory build checks,
Finder mounted-volume verification, Photos sharing acceptance,
release preparation and production deployment.


### 9 December — final 1.9.9 corrections

The user approved the audio presentation layout and noted
that the remaining direct Photos sharing problem may be
specific to LiveContainer.

Batch 33 successfully applied the native share-extension
template preparation script. JavaScript syntax and Swift
source parsing passed. TypeScript reported one redundant
library-kind comparison, corrected in Batch 34.

Batch 34 connects specialized native fullscreen preview
visibility to the application shell, hiding the outer
branding header in addition to the native stack header.

Fullscreen library safe-area padding is delegated to the
inner preview surface to avoid duplicate inset calculations.
Normal application header and safe-area behavior are restored
when the preview closes.

The separate native photo carousel and its positioning,
rotation, swipe and offset calculations are unchanged.

The native bottom tab bar remains managed by its existing
navigation component. Its actual fullscreen safe-area
behavior requires installed-device verification.

Direct Photos sharing must be tested separately for:
- Directly installed X-Center ID with its own share extension.
- X-Center ID running as a LiveContainer guest.

Do not attribute the failure definitively to either component
until this comparison has been performed. Preserve the
currently working incoming file reception and upload flow.

The audio layout and hierarchical destination picker designs
have been approved by the user. Actual rendered layouts
remain subject to acceptance testing.

Target release: 1.9.9, mobile build 54.


### 9 December — 1.9.9 release preparation

Implementation revision: 6d8eb01aa3d2114442cb323081744baf7f8403e7

Marketing version 1.9.9.
iOS build 54; Android version code 54.

Implementation preflight completed before release preparation:
- TypeScript compilation.
- JavaScript syntax validation.
- Swift source parsing when the compiler was available.
- Git diff validation.
- Native photo viewer diff inspection.

These checks do not establish physical-device behavior.

The new iOS Photos share-extension preparation is included
in the native build workflow. LiveContainer-specific media
forwarding remains an acceptance item.

The previous 1.9.8 desktop builds passed. Its four native
jobs were cancelled. Do not treat those jobs as successful
or reuse their incomplete artifacts.

New native and desktop packaging is requested for 1.9.9.

The legacy authentication callback remains the default,
with xcenter-id supported alongside it.

Outstanding acceptance:
- Actual mounted Finder compatible and incompatible uploads.
- Finder duplication and committed-file persistence.
- Native PDF and editor safe areas in both orientations.
- Hierarchical destination picker on all platforms.
- Embedded audio artwork and fullscreen positioning.
- Web photo preloading and video poster quality.
- Direct-install versus LiveContainer Photos sharing.
- Both authentication callback protocols.

Existing AppleDouble files are not automatically deleted.
Historical contribution reviews, secure library archive
import/export and detailed standalone regression suites
remain deferred.


### 9 December — 1.9.9 desktop build correction

Initial desktop workflow 48291684554 failed on all four
platforms because synthetic folder and volume icon sidecars
incorrectly accepted PUT requests with HTTP 204.

Restored the original HTTP 403 read-only behavior for
synthetic icon metadata. Existing regression assertions
remain unchanged.

Ordinary AppleDouble interception remains separate from
synthetic icon handling. No existing user files are deleted.

The mandatory local desktop test suite passed before
committing this correction.

Native workflow 48291679801 remains associated with the
original 1.9.9 release revision f7f8dcd. The desktop
correction does not modify native, web or API source.

A replacement desktop workflow will build the corrective
revision without another marketing version increment.

Initial isolated staging passed all seven SQLite snapshot
checks and HTTP readiness checks, but the synthetic media
validation script used an incorrect hard-coded Sharp
internal module path. Resume staging using Node package
resolution instead.

The successful 1.9.8 native retry workflow is 48281604010.
The earlier cancelled workflow must not be used as evidence
that all 1.9.8 native packaging failed.


### 9 December — 1.9.9 production deployment receipt

Version 1.9.9, mobile build 54.

Production web/API revision: `f7f8dcdebe245fb1e8e5e2a485ba3bfecc443b62`.
Live container: `xcenter-id-public-f7f8dcd`.
Loopback port: 18934.
Previous release retained: `xcenter-id-public-c7d40c3`.

Production revision, OIDC discovery, anonymous file
and audio metadata denial, default anti-framing
protection and Nginx configuration all passed.

Zero container restarts at cutover.
SMTP and IMAP services unchanged.

All seven SQLite databases backed up and validated.
Database snapshot: `/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-f7f8dcd.cn05_ijy`.
Proxy backup: `/srv/xcenter/infra/changes/pre-dashboard-f7f8dcd.h8y5b4m4`.

Isolated media runtime validation passed:
- Embedded title, artist and album extraction.
- Embedded JPEG album artwork extraction.
- Gallery video poster: 320 x 180.
- Full video poster: 1920 x 1080.
- FFmpeg and FFprobe 8.1.4.

Corrected desktop regression suite: 17/17 passed.

Build receipts:

- [Workflow 48291679801](https://github.com/Xarber/xcenter-id/actions/runs/48291679801)
  - Revision: `f7f8dcdebe245fb1e8e5e2a485ba3bfecc443b62`
  - ios (simulator): in_progress
  - ios (device): success
  - android (aab): in_progress
  - android (apk): in_progress
  - [authnjs-ios-device-f7f8dcdebe245fb1e8e5e2a485ba3bfecc443b62](https://github.com/Xarber/xcenter-id/actions/runs/48291679801/artifacts/16277962858)
- [Workflow 48292958304](https://github.com/Xarber/xcenter-id/actions/runs/48292958304)
  - Revision: `4fbb4639d2fc518529e3f66c7b3900639794200b`
  - macOS Intel: success
  - macOS Apple Silicon: success
  - Windows: success
  - Linux: success
  - [X-Center-ID-desktop-linux-x64-4fbb4639d2fc518529e3f66c7b3900639794200b](https://github.com/Xarber/xcenter-id/actions/runs/48292958304/artifacts/16279777606)
  - [X-Center-ID-desktop-mac-x64-4fbb4639d2fc518529e3f66c7b3900639794200b](https://github.com/Xarber/xcenter-id/actions/runs/48292958304/artifacts/16279707578)
  - [X-Center-ID-desktop-windows-x64-4fbb4639d2fc518529e3f66c7b3900639794200b](https://github.com/Xarber/xcenter-id/actions/runs/48292958304/artifacts/16279166740)
  - [X-Center-ID-desktop-mac-arm64-4fbb4639d2fc518529e3f66c7b3900639794200b](https://github.com/Xarber/xcenter-id/actions/runs/48292958304/artifacts/16276993261)

Successful packaging jobs: 5/8.

Physical-device and mounted Finder acceptance remain
outstanding. Native photo carousel offsets are preserved.

Direct Photos sharing through LiveContainer remains
unverified separately from the native share extension.

Operational follow-up: root storage remains constrained,
the backup timer is inactive, and older rollback
containers remain running against shared state.

No existing rollback containers or backups were deleted.


## Agentic model — distribution and branch maintenance

Explicitly requested by the user on 9 December 2026.

Read AGENTS.md, the complete applicable UADS instructions,
the documentation index and existing release conventions
before beginning. Reconcile this queue with any existing
task identifiers and dependencies.

### AUTHN-311 — AltStore distribution source

Priority: P1
Status: Queued for agentic implementation

Create an official X-Center ID AltStore-compatible source.

Requirements:
- Inspect and follow the current AltStore source specification.
- Publish valid source JSON using an approved HTTPS location.
- Include real application identifiers, icon, screenshots,
  descriptions, developer information and version metadata.
- Generate source version entries from verified release data.
- Include release dates, changelogs, minimum supported OS,
  correct IPA sizes and direct download URLs.
- Preserve the existing application bundle identifier.
- Support appropriate stable and nightly distribution channels.
- Do not use expiring GitHub Actions artifacts as permanent
  installation URLs.
- Publish only appropriate device IPA builds.
- Never substitute simulator builds for device installation.
- Document actual signing, sideloading and entitlement
  limitations, including share-extension compatibility.
- Do not claim AltStore PAL distribution without meeting
  its applicable requirements.
- Validate the source against supported AltStore clients.
- Add a documented Add to AltStore action where appropriate.

Deliverables:
- Published and validated source URL.
- Stable and nightly installation documentation.
- Automated source updates from successful release workflows.

### AUTHN-312 — Obtainium distribution support

Priority: P1
Status: Queued for agentic implementation

Create and document an official Obtainium-compatible
distribution method for X-Center ID on Android.

Requirements:
- Inspect the current Obtainium supported source formats.
- Provide working GitHub release discovery and, where
  appropriate, an importable Obtainium configuration.
- Publish actual installable APK assets, not only AAB files.
- Ensure APK names and release filtering select the correct
  architecture, variant and distribution channel.
- Preserve the Android package identifier.
- Use consistent signing for installable Android updates.
- Secure signing keys in approved protected secrets.
- Never commit signing keys, passwords or credentials.
- Ensure Android versionCode increases monotonically.
- Support stable and nightly update channels.
- Document any required migration if previous preview
  builds use a different signing identity.
- Verify that Obtainium detects the intended APK update.
- Provide clear installation and update instructions.

Deliverables:
- Official Obtainium-compatible source/import URL.
- Stable and nightly configuration instructions.
- Verified release discovery and Android update behavior.

### AUTHN-313 — Synchronize testing into main

Priority: P1
Status: Queued for agentic implementation

The user explicitly requests merging all outstanding testing
changes into main because main is becoming outdated.

Requirements:
- Fetch both branches and inspect their complete divergence.
- Review commits unique to main and commits unique to testing.
- Preserve legitimate main-only changes.
- Include the completed 1.9.9 implementation, desktop fix
  and subsequent approved distribution infrastructure.
- Preserve commit history rather than replacing main.
- Resolve conflicts deliberately and document decisions.
- Do not force-push either branch.
- Do not bypass repository branch protection.
- Use an appropriate merge or pull request workflow.
- Preserve the user's unsigned-commit preference.
- Verify version synchronization and generated changelogs.
- Identify any workflows triggered by updating main.
- Avoid unintended production deployments or duplicate
  publishing jobs.
- Keep testing available for future development.

Deliverables:
- Successfully synchronized main branch.
- Merge commit or pull request receipt.
- Verification that required testing changes are included.
- A documented future branch and release strategy.

### AUTHN-314 — Automated nightly releases

Priority: P1
Status: Queued for agentic implementation

Create automated nightly GitHub releases after synchronizing
main and establishing distribution infrastructure.

Suggested default: build nightlies from main, with testing
remaining the development branch. Document the selected
policy and avoid mixing stable and development channels.

Requirements:
- Scheduled nightly workflow with manual dispatch support.
- Reuse the existing native and desktop build workflows
  wherever practical rather than duplicating build logic.
- Resolve the exact source revision for each nightly.
- Run mandatory build and security checks before publishing.
- Publish nightly builds as GitHub prereleases.
- Include iOS device IPA and Android APK.
- Include Android AAB and iOS simulator builds as separately
  identified assets where useful.
- Include macOS Apple Silicon, macOS Intel, Windows x64
  and Linux x64 distributions.
- Publish permanent release asset download links.
- Generate SHA-256 checksums and build provenance metadata.
- Include complete nightly changelogs and source revisions.
- Maintain monotonic Android version codes and appropriate
  iOS build numbers without corrupting marketing versions.
- Update AltStore and Obtainium distribution metadata only
  after the referenced release assets are available.
- Skip redundant nightly builds when there are no relevant
  source changes, unless manually requested.
- Use concurrency controls to prevent overlapping publication.
- Never publish an incomplete or failed build as successful.
- Preserve stable releases and existing release history.
- Define a conservative retention policy before deleting
  any old release or artifact.
- Do not automatically deploy nightly web/API builds to
  the production server.
- Review repository visibility and distribution permissions
  before publishing public source URLs.
- If repository access prevents public downloads, obtain
  approval for a separate authorized distribution location.
- Do not expose private repository contents or secrets.

Deliverables:
- Working automated nightly release workflow.
- First successful nightly GitHub prerelease.
- Verified downloadable assets and checksums.
- Updated AltStore and Obtainium distribution sources.
- Documentation for stable versus nightly channels.

### Agentic execution order

1. Inspect existing distribution, signing and branch policies.
2. Implement AltStore/Obtainium source generation and
   nightly release infrastructure in testing.
3. Validate workflows and perform required authorized checks.
4. Reconcile and merge testing into main.
5. Produce the first verified nightly release.
6. Publish and verify the corresponding source metadata.
7. Document installation URLs and ongoing release procedures.

These tasks are queued, not completed.

Existing deferred secure library archive import/export,
historical contribution reviews and expanded acceptance
testing remain in the queue.


### 9 December — 1.9.10 acceptance follow-up

Target marketing version 1.9.10; mobile build 55.

User-confirmed working in 1.9.9:
- Hierarchical destination browser.
- Photo previews and caching.
- Web and desktop audio player redesign.
- Rounded glassy macOS menu bar icon.

Preserve these features and existing native photo offsets.

Outstanding corrections:
- P0: Finder copying into libraries remains broken.
  Capture actual mounted filesystem mutation traces before
  changing the protocol again. Identify whether the failing
  operation uses WebDAV or the native File Provider.
  Preserve server content classification and committed-file
  receipt checks, incompatible-file denial, synthetic icon
  read-only behavior, and app-container restrictions.
- P0: Standalone iOS sharing fails for both Photos and Files.
  User signs using Keep app extensions (use main profile).
  Investigate App Group availability, actual signed
  entitlements, shared storage, attachment representations
  and main-app handoff. Do not bypass sandbox restrictions.
- LiveContainer Photos sharing also fails in LiveContainer
  itself, independently of X-Center ID. Do not change the
  working guest file reception unnecessarily.
- Native fullscreen note editing scrolls incorrectly.
  Use one bounded internally scrolling, non-resizing editor.
- Native PDF external-opening button is obscured by the
  system navigation bar. Move it above the PDF viewport.
- Native audio player did not receive the approved web
  redesign. Implement centered artwork and track metadata,
  timeline and bottom playback controls.
- Increase the glassy menu bar icon slightly.

Batch 39 implements the native preview layout changes,
native audio presentation, larger tray icon, improved generic
iOS attachment loading and clearer share-extension errors.

The shared App Group signing issue remains a hypothesis
until the actual signed IPA and device behavior are checked.

Finder mutation logic deliberately remains unchanged
pending a real failed-copy trace.

Distribution queue remains AUTHN-311 through AUTHN-314.
Reuse the existing AUTHN-046 Android signing work and
scripts/generate-altsource.py rather than generating a
replacement signing identity or duplicating the generator.

The recorded branch divergence before queue publication:
main had one unique commit; testing had 300 unique commits.

No merge, nightly release publication, production deployment
or version increment is performed in this batch.


### 9 December — Finder mounted-volume trace and correction

Batch 39 applied native fullscreen editor, native audio,
PDF action positioning, share-extension diagnostics and
larger menu bar icon changes.

The user approved the bounded editor illustration.

Batch 39 TypeScript reported an unsupported TextInput
nestedScrollEnabled property. Batch 40 removes it and the
explicit scroll-indicator property while retaining internal
native scrolling and the bounded editor layout.

All eight 1.9.9 packaging jobs completed successfully.

Mounted Finder acceptance:
- MP3 into music library: failed.
- Markdown into notes library: failed.
- Markdown into photo library: failed, as expected.
- Ordinary folder copy: produced a separate longer trace.

The library diagnostic log confirms repeated:
  PUT 201 with zero declared bytes
  LOCK 200
  UNLOCK 422
  LOCK 201

The ordinary folder sequence also contains PUT 411,
showing that a PUT was rejected by the Content-Length
validation before the server upload could proceed.

Batch 40 separates WebDAV lock release from content commit.
Provisional library files remain local across UNLOCK and
subsequent LOCK, with bounded expiry and stable identity.

Chunked account file PUT requests are measured using a
private, immediately unlinked temporary file, with a
512 MiB limit for unknown-length uploads. Existing
known-length uploads retain their normal limits.

Actual content is submitted through the existing
server-validated upload protocol. The incompatible-library
denial, commit receipt checks, application storage policies
and synthetic icon protections are unchanged.

New diagnostics report HTTP framing, measured byte count,
folder kind, resource category and mutation phase without
private names, paths, identifiers or credentials.

The Finder correction still requires mounted-volume
acceptance after packaging. The ordinary-folder trace
alone does not establish that its final uploaded content
persisted correctly.

Production remains on 1.9.9. No deployment or version
increment is performed in this batch.


### 9 December — Finder protocol regression validation

Batch 40 passed TypeScript and JavaScript syntax checks.
The existing desktop suite stopped at 16/17 because an
incorrectly escaped Content-Length regex rejected valid
numeric headers with HTTP 400.

Batch 41 corrected the regex without changing the existing
lock, revision or synthetic icon assertions.

The complete original desktop suite passed.

Added finder-upload.test.mjs to retain the observed Finder
write sequence as a narrow automated regression test:
- Preliminary zero-byte library PUT.
- Lock, unlock and relock without committing an empty file.
- Chunked Notes and Music uploads.
- Actual committed content readback.
- Incompatible library rejection and provisional cleanup.
- Unknown-length ordinary folder uploads.
- AppleDouble metadata isolation.
- Account-file COPY duplication and readback.

The expanded desktop suite passed.

The test uses synthetic content and a mock backend. It
does not establish the real mounted macOS volume behavior
or validate the actual server content classifier.

Native TypeScript and share-extension preparation passed.
Native photo offsets, approved web audio presentation,
destination browsing and server authorization were not changed.

Standalone iOS sharing now has improved file-representation
fallbacks and diagnostics that distinguish unavailable shared
App Group storage from attachment-copy failures.

Compatibility with re-signing using Keep app extensions
(use main profile) remains unverified. If the required
App Group entitlement is unavailable, the signing issue
must be addressed without bypassing iOS sandbox restrictions.

LiveContainer Photos sharing is independently broken in
LiveContainer itself, according to user acceptance.

Proceed with 1.9.10, mobile build 55, packaging.


### 9 December — 1.9.10 release preparation

Implementation revision: 808da73a3ac8b7581f098efe948f8615552a94c4

Marketing version 1.9.10.
iOS build 55; Android version code 55.

Original and expanded desktop regression suites passed.
TypeScript, JavaScript syntax and iOS template preparation
passed before release preparation.

Outstanding installed-device acceptance:
- Compatible Finder uploads into Notes and Music.
- Incompatible Markdown upload into Photos.
- Finder duplication and committed content persistence.
- Native fullscreen editor and keyboard behavior.
- Native audio artwork, controls and landscape layout.
- PDF external-opening action accessibility.
- Standalone iOS sharing with the user's signing method.
- Revised macOS menu bar icon size.

Production API source is unchanged in this release.

Distribution tasks AUTHN-311 through AUTHN-314 remain
queued for the agentic model, alongside previously deferred
archive, historical review and infrastructure tasks.


## Agentic model — native icon and synchronized releases

Requested explicitly by the user on 9 December 2026.

### AUTHN-315 — Genuine layered Apple Liquid Glass app icon

Priority: P1
Status: Queued for agentic implementation

Create an official layered Apple Icon Composer .icon
package for the X-Center ID iOS application.

The user wants real system-rendered Liquid Glass effects,
not a flattened PNG with a simulated glass effect.

Requirements:
- Preserve the existing X-Center ID brand and symbol.
- Separate background, symbol and foreground layers.
- Use native Icon Composer composition and glass effects.
- Create appropriate default, dark, clear and tinted
  appearances supported by the current Apple tooling.
- Preserve correct readability, alignment and optical size.
- Commit the editable .icon source and original layers.
- Integrate the actual .icon package into the iOS Xcode
  application target and supported asset compiler workflow.
- Configure the correct app icon build setting.
- Make integration persistent across clean Expo prebuild.
- Use a supported config plugin or other reproducible
  native build preparation mechanism.
- Do not rely on manual edits to ignored generated projects.
- Validate both device and simulator packaging.
- Verify that the final device IPA contains the compiled
  native icon resources, not just a flattened PNG.
- Maintain appropriate fallback icons for older iOS
  versions and existing supported platforms.
- Preserve Android, web, desktop, Finder volume and
  menu bar icons unless separately requested.
- Preserve signing identities, bundle identifiers and
  share-extension entitlements.
- Verify actual Home Screen appearance on supported iOS
  devices, including clear and tinted appearance modes.

Official documentation:
https://developer.apple.com/icon-composer/
https://developer.apple.com/documentation/xcode/creating-your-app-icon-using-icon-composer

Deliverables:
- Editable layered .icon package.
- Reproducible Expo/Xcode integration.
- Successful native packaging.
- Installed-device appearance verification.

Do not mark this task complete solely because a PNG
export resembles Liquid Glass.

### AUTHN-316 — Keep production web synchronized with releases

Priority: P0
Status: Required release policy; automation queued

The user explicitly requires the production web dashboard
to remain up to date with every prepared release, even
when the API source has not changed.

The website, Electron desktop application and native mobile
application must expose the same prepared marketing version
for cross-platform acceptance testing.

Requirements:
- Include web export and production deployment in the
  standard release process.
- Never skip a web deployment merely because services/api
  is unchanged.
- Compare API and runtime dependencies independently from
  web source and release metadata.
- If the API is unchanged and remains compatible, deploy
  only the web dashboard without unnecessary API restarts,
  database migrations or Nginx configuration changes.
- If the API changes, retain the established isolated
  staging and rollback process before production cutover.
- Publish complete HTML, JavaScript, CSS, assets, release
  metadata and the exact web revision.
- Stage and verify the exported bundle before publishing.
- Publish referenced versioned assets before activating
  the new HTML.
- Preserve previously referenced assets for open clients.
- Ensure stale browser caches do not prevent release updates.
- Validate actual publicly served HTML and referenced
  JavaScript/CSS, not merely revision.txt.
- Retain an immediately usable previous web release.
- Record web and API revisions independently.
- Record the native and desktop build revisions separately
  where corrective platform-only commits differ.
- Avoid modifying running API code or database state for
  web-only updates.
- Add a repeatable, documented, concurrency-safe deployment
  command and automate it in an approved release workflow.
- Preserve existing authentication and anti-framing policies.
- Do not publish arbitrary development pushes or nightly
  builds to production automatically. This requirement
  applies to deliberately prepared acceptance releases.

This release policy applies immediately, including 1.9.10.

Coordinate with AUTHN-311 through AUTHN-314 to ensure
stable and nightly distribution do not accidentally trigger
production deployment.

Deliverables:
- Synchronized production web release.
- Reusable web-only deployment workflow.
- Independent API and web revision receipts.
- Verified public HTML and asset checks.
- Documented rollback procedure.


### 9 December — 1.9.10 web-only deployment

Marketing version 1.9.10, mobile build 55.

Web revision: `a63c8015389dce1666b07854ddc8091441d69336`.
API revision: `f7f8dcdebe245fb1e8e5e2a485ba3bfecc443b62`.
Container: `xcenter-id-public-f7f8dcd`.
Previous web backup: `/srv/xcenter/data/.xcenter-id-rollbacks/pre-web-a63c801.huttpp4b`.

Public HTML references, JavaScript and CSS verified against the prepared export.
OIDC discovery, anonymous access denial and anti-framing protection passed.
No API restart, database migration or Nginx change.
Previous hashed assets retained.

The existing bind-mounted web directory now serves the new web revision.
Its directory name still corresponds to the original API deployment.
Use the independent web deployment receipt for web revision and rollback provenance.


### 9 December — 1.9.11 acceptance follow-up

Target marketing version 1.9.11; mobile build 56.

User-confirmed 1.9.10 acceptance:
- Bounded note editor and text scrolling work.
- Portrait and landscape work.
- Native audio presentation works.
- External Finder uploads now work but can be very slow.
- Internal Finder copying and file management work perfectly.
- Incompatible library files are rejected.
- No new AppleDouble artifacts observed on the website.
- Everything else works fine.

Preserve all of these successful behaviors.

#### P0 — Native preview interaction and safe areas

- Hide the actual native bottom tab bar in specialized
  fullscreen file previews.
- Restore it when returning to the ordinary file browser.
- Respect system safe areas and keyboard bounds.
- Do not change the working independent photo viewer offsets.
- Remove the redundant bottom Save/Cancel button pair.
- Diagnose why the top Save and Cancel actions do not work.
- Verify Save persists the exact edited content.
- Verify Cancel discards the draft without changing the file.
- Keep the bounded, internally scrolling text editor.
- Ensure music playback controls are completely visible
  and tappable in portrait and landscape.

#### P1 — Persistent music library playback system

Implement a genuine account-scoped music playback system
rather than a screen-local audio file preview.

Native playback:
- Keep playback alive after closing the track preview,
  navigating elsewhere in the dashboard or backgrounding
  the application.
- Use a single persistent playback controller.
- Evaluate the installed Expo Audio and Expo Video versions
  and their supported background playback APIs.
- Prefer an appropriate audio playback implementation
  without unnecessarily changing working video playback.
- Configure iOS background audio and the Android foreground
  media playback service where required.
- Publish accurate Now Playing title, artist, album,
  embedded artwork, duration, elapsed time and playback state.
- Support play, pause, seek, previous and next through
  the operating system and supported headphone controls.
- Handle audio interruption and route changes properly.
- Do not promise playback after force termination.

In-app music navigation:
- Add a small music indicator at the top right of the
  X-Center ID header whenever a music session exists.
- Show a subtle animated waveform while playing.
- Show an appropriate stationary state while paused.
- Respect reduced-motion accessibility preferences.
- Tapping returns to the exact active track and its library.
- Restore the existing player and position without
  restarting playback.
- Keep previous/next and automatic track advancement
  within the originating music library.
- Never traverse into another library automatically.
- Reconcile deleted, moved and inaccessible tracks safely.
- Do not expose protected-library contents after access
  has been revoked.
- Clear playback and system media metadata when signing
  out or switching to a different account.

Music favorites:
- Implement server-backed per-account music favorites.
- Follow the existing photo favorites authorization,
  persistence and interface conventions.
- Add appropriate favorite controls and filtering to
  the music library and active music preview.
- Synchronize favorites across native, web and desktop.
- Use system media feedback commands where supported.
- On iOS evaluate MPRemoteCommandCenter.likeCommand
  and MPFeedbackCommand active-state synchronization.
- On Android use supported media-session custom commands.
- System UI decides which controls it can display.
- Do not introduce duplicate competing Now Playing sessions.
- Do not publish private artwork or authentication tokens
  through public URLs.

Existing web and desktop audio presentation must remain
working. Native persistent playback is the primary new
player requirement.

#### P0 — Standalone iOS incoming sharing

Confirmed error:
"Shared app storage is unavailable. The app and its share
extension must be signed with compatible App Group
entitlements."

User tested both:
- Keep app extensions (use main profile).
- Independently signed extension.

Neither standalone signing configuration resolved the issue.

LiveContainer incoming file forwarding works separately.
LiveContainer's own Photos sharing problem is independent.

Required investigation:
- Inspect the configured App Group identifier in both
  main-app and share-extension Info.plist files.
- Compare generated, embedded-profile and effective signed
  App Group entitlements.
- Determine whether the signing process rewrites or removes
  group identifiers, or whether the group is unavailable.
- Use a compatible authorized App Group where possible.
- Retain the successful LiveContainer forwarding path.
- Do not bypass iOS sandbox restrictions.
- Never transmit arbitrary attachment contents through
  unbounded custom URL scheme payloads.
- Never silently upload files to a public staging service.

User requests that selecting X-Center ID in the share
sheet transition into the app's import and destination
flow rather than showing the Cancel/Post social composer.

Replace the default composition UI with an appropriate
minimal import interface. Use supported handoff mechanisms.
Where automatic containing-app launch is unavailable,
provide an explicit, usable import continuation fallback.

Do not mark sharing fixed until a standalone signed app
receives Photos and Files attachments successfully.

#### P1 — External Finder upload latency

External files now copy successfully, but Finder can show
zero bytes copied and an indeterminate remaining time
for a long period. Speed is inconsistent.

- Measure chunked input reception, upload transaction
  initialization, chunk submission and commit latency.
- Investigate serialized WebDAV requests, listing refreshes,
  network round trips and transfer chunk sizing.
- Avoid repeated requests and unnecessary full-file buffering
  where the exact length is already known.
- Preserve bounded private temporary storage where needed.
- Improve feedback without acknowledging uncommitted content
  as successfully uploaded.
- Reject obviously incompatible file extensions early where
  the server's canonical supported-format policy allows it.
- Continue validating actual content before committing.
- Preserve app-container restrictions and icon protection.
- Preserve successful internal COPY, MOVE and rename.
- Do not persist AppleDouble files.

Batch 44 begins targeted native tab-bar correction and
Finder timing instrumentation. Remaining implementation
requires inspection of the exact current source.

Existing agentic tasks AUTHN-311 through AUTHN-316 remain
queued, including distribution, main merge, nightly releases,
layered iOS icons and synchronized production web releases.

No release bump or deployment performed in this batch.


### 9 December — Shared fullscreen viewport correction

Additional user acceptance findings:
- Native ZIP preview table occupies only half the screen.
- The lighter fullscreen preview background extends below
  the native navigation bar and then stops prematurely.
- The user observes the same lower viewport cutoff across
  all specialized fullscreen previews.
- Code editing has the same unresponsive action problem
  as Notes.

The shared parent geometry is therefore a primary suspect,
rather than independent safe-area failures in each viewer.

Batch 44 passed TypeScript and all 18 desktop tests.
Its final diff check found only trailing whitespace after
removing the bottom editor action pair.

Batch 45:
- Retains native tab-bar hiding for specialized previews.
- Creates one screen-local safe-area provider and bounded
  fullscreen viewport for PDF, ZIP, Music, Recordings,
  Notes and Code.
- Keeps ordinary folder scrolling separate.
- Removes the ZIP table's 300-point limit in fullscreen.
- Gives ZIP entries an independent vertical scroll surface.
- Preserves the bounded internally scrolling text editor.
- Removes duplicate bottom Edit and Save/Cancel actions.
- Keeps editor status and operation feedback accessible.
- Distinguishes committed saves from refresh failures.
- Adds anonymous safe-area, layout and editor-action
  diagnostics.

Preserve the independent photo carousel and its exact
working offsets. Do not modify its layout.

The shared viewport and action corrections require
installed-device acceptance. A parent hit-testing problem
is suspected but not yet established.

Continue the persistent music system using an Expo
SDK-compatible audio dependency. Expo Audio was not
installed in the 1.9.10 application.

The standalone iOS App Group authorization failure and
external Finder upload latency investigation remain open.

No production deployment or version increment in this batch.


## Agentic model — offline availability and music lyrics

Explicitly requested by the user on 9 December 2026.

Batch 45 passed TypeScript, all 18 desktop regression
tests and diff validation. Expo Audio 58.0.12 was
installed successfully using the Expo SDK installer.

Shared fullscreen viewport, ZIP sizing and editor
interaction corrections are ready for device validation.

Native persistent music playback remains part of the
current 1.9.11 implementation. The following larger
features are queued separately for the agentic model.

### AUTHN-317 — Persistent offline file availability

Priority: P1
Status: Queued for agentic implementation

Implement first-class offline availability for account
files, particularly Music libraries.

User-facing requirements:
- Add Keep Downloaded / Make available offline actions
  to individual account files and libraries.
- Support downloading an entire music library.
- Provide progress, cancellation and retry.
- Show a clear downloaded indicator.
- Distinguish downloaded, downloading, stale and failed
  states.
- Add a downloaded-only view or filter.
- Provide Remove Download without deleting cloud files.
- Keep ordinary external file exports separate from
  managed offline copies.
- Add local storage usage and management settings.
- Support explicit user-controlled Wi-Fi-only downloads.

Persistent storage:
- Store managed downloads in durable application-private
  storage, not merely the evictable preview cache.
- Track account, file ID, library ID, revision, size,
  integrity digest and download completion state.
- Commit downloads atomically after successful validation.
- Never expose incomplete files as available offline.
- Use bounded streaming downloads, cancellation,
  appropriate quotas and resumable transfers where safe.
- Refresh stale local copies after server revisions change.
- Preserve the previous complete copy during replacement.
- Handle renamed, moved and deleted files correctly.
- Prevent path traversal, symlink misuse and filename
  collisions.
- Prevent managed offline files from being uploaded again
  accidentally.

Offline application behavior:
- Support reopening previously downloaded content after
  application restart without network connectivity.
- Cache only the metadata required for offline navigation.
- Show offline status and last successful synchronization.
- Distinguish unavailable remote files from deleted files.
- Do not require a successful network refresh merely to
  play an authorized, already downloaded track.
- Preserve the current account and library boundaries.

Music integration:
- Prioritize local files over network streaming.
- Preserve normal playlist navigation while offline.
- Download embedded artwork and track metadata.
- Include lyrics when available and caching is permitted.
- Integrate with the persistent playback controller.
- Keep next/previous within the originating library.
- Handle non-downloaded tracks gracefully while offline.
- Allow background playback of downloaded songs.

Security:
- Keep offline stores isolated by account.
- Preserve authorization and secure-folder policies.
- Define explicit offline authentication and revocation
  semantics before allowing access to protected content.
- Default to excluding secure, hidden, delegated and
  app-container content unless a reviewed policy
  explicitly supports it.
- Do not treat cached authorization as permanent access.
- Recognize that remote revocation cannot be detected
  immediately while disconnected.
- Use appropriate at-rest protection and platform
  data-protection facilities.
- Remove or lock private cached content when signing out
  or switching accounts, according to the reviewed policy.
- Prevent sensitive copies from entering device backups
  unintentionally.
- Never bypass server-side access restrictions.
- Never store credentials inside download manifests.

Platform implementation:
- Native: use durable app-private filesystem storage.
- Desktop: use an isolated application-managed store
  with an authenticated renderer/main-process interface.
- Web/PWA: evaluate OPFS or IndexedDB, persistent-storage
  requests, browser quotas and eviction limitations.
- Keep platform-specific filesystem code separate.
- Avoid globally caching authenticated API responses
  through the production service worker.

Acceptance:
- Download individual tracks and complete libraries.
- Enable airplane mode and restart the native app.
- Play downloaded songs with artwork and metadata.
- Seek and skip within the downloaded library.
- Remove downloads without modifying remote files.
- Verify account isolation, stale revisions, interrupted
  downloads and quota handling.
- Verify protected content never leaks across accounts.

Coordinate with AUTHN-318 for offline lyrics availability
and with the persistent music playback system.

### AUTHN-318 — Apple Music-style synchronized lyrics

Priority: P1
Status: Queued for agentic implementation

Implement an optional lyrics mode in the Music library
player, including genuine word-by-word and syllable-level
synchronization where source timing data exists.

Visual and interaction requirements:
- Apple Music-inspired large, readable typography.
- Smooth automatic scrolling to the active line.
- Progressive word or syllable highlighting.
- Subtle active-line scaling and surrounding-line blur.
- Smooth seeking by tapping a timed lyric line.
- Correct synchronization after seeking, pausing,
  resuming and changing playback speed.
- Lyrics toggle returning to the existing artwork view.
- Preserve timeline and playback controls.
- Respect safe areas, orientation and reduced motion.
- Support translations, romanization, right-to-left text,
  background vocals and multiple singers when supplied.
- Per-song timing offset adjustment.
- Manual scrolling without fighting automatic scrolling.
- Preserve the existing working audio presentation.

Research and reusable implementations:
- Apple Music Like Lyrics:
  https://github.com/amll-dev/applemusic-like-lyrics
- AMLL TTML database:
  https://github.com/amll-dev/amll-ttml-db
- LRCLIB API:
  https://lrclib.net/docs
- Chroma / spoti.pw:
  https://github.com/skopevoj/spoti.pw
  https://chroma.pw/

AMLL provides React bindings and TTML parsing with
Apple Music-style lyrics rendering. Its library is
AGPL-3.0-only; review licensing against the project
before integration.

Evaluate AMLL directly for web and Electron. Do not
assume DOM-based React bindings work in React Native.
Use an appropriate native renderer sharing the same
normalized lyric model and playback clock.

Chroma is a useful interaction and implementation
reference, but the currently published source is under
PolyForm Strict and newer development is private.
Do not reuse restricted code. Older releases through
v0.21.1 retain GPL-3.0 licensing; inspect the exact
historical revision and compatibility before any reuse.

Lyrics resolution:
- Detect embedded synchronized or plain lyrics first.
- Support manually imported TTML, LRC, enhanced LRC,
  and other documented timed-text formats.
- Associate imported lyrics with an existing music file.
- Do not add incompatible arbitrary files to music
  libraries or weaken their content classification.
- Automatically resolve lyrics using track title, artist,
  album, duration and ISRC when available.
- Prefer matching authorized word/syllable-timed sources.
- Evaluate AMLL TTML and current LRCLIB Lyricsfile APIs.
- Fall back to line-timed LRC and then plain lyrics.
- Never misrepresent estimated timings as original
  word-synchronized data.
- Support selecting another source or correcting matches.
- Handle instrumental tracks and unavailable lyrics.
- Preserve source attribution and provider provenance.
- Verify exact track/version matching using duration.
- Avoid automatically matching live, remastered or
  extended versions to incompatible timestamps.

Provider security and privacy:
- Use documented and authorized provider interfaces.
- Review API terms, lyric-content rights, attribution,
  licensing and permitted offline caching separately.
- Open-source renderer licensing does not automatically
  grant rights to the lyrics it displays.
- Never require extraction of private Spotify or
  Apple Music credentials.
- Do not bypass provider authentication or access limits.
- Send only necessary track metadata after an appropriate
  user-facing privacy setting or consent.
- Never send private audio files, library contents,
  account identifiers or X-Center credentials.
- Use fixed provider allowlists, bounded responses,
  timeouts and rate limits.
- Sanitize all lyrics and treat provider data as untrusted.
- Disable external entities and network resolution when
  parsing TTML/XML.
- Validate time ranges, text size and nesting depth.

Persistence:
- Cache lyrics by account, track identity and revision
  where the source permits caching.
- Store provider attribution and user timing adjustments.
- Keep locally imported lyrics available offline.
- Coordinate offline retention with AUTHN-317.
- Do not cache unrelated private account responses.

Acceptance:
- Verify genuine per-word timing against a known fixture.
- Verify line-synced and plain-text fallbacks.
- Verify seeking by tapping a timed lyric line.
- Verify playback synchronization after interruptions.
- Verify translations and complex Unicode text.
- Verify offline playback with permitted cached lyrics.
- Verify portrait, landscape and desktop layouts.
- Preserve existing background playback and favorites.

Neither AUTHN-317 nor AUTHN-318 blocks the current
1.9.11 release. Their implementation is deferred to
the agentic model after the persistent music controller
and remaining acceptance corrections are established.


### 9 December — Persistent music implementation foundation

Batch 46 completed successfully. Offline availability
(AUTHN-317) and synchronized lyrics (AUTHN-318) are queued.

Batch 47 implements:
- Independent user_music_favorites SQLite table with
  cascading file deletion.
- Music favorite state in authorized account listings.
- Personal Music library favorite mutations using the
  existing authenticated file PATCH route.
- Existing photo favorite permission behavior retained.
- Native Music library favorites filter, row indicators
  and song-title favorite control.
- Explicit Expo Audio background playback configuration.
- Reusable native-music.ts account-scoped playlist
  controller using the installed native playlist APIs.
- Scoped playback sources, pause/resume, previous/next,
  seeking, volume and metadata retrieval.
- Session generation checks and cleanup on account
  scope change.

The persistent controller is not yet connected to the
application or LibraryViewer. Existing playback remains
active until that integration is completed.

Next integration:
- Mount the controller above native navigation.
- Bind it to the authenticated, unlocked account lifecycle.
- Validate eligible personal Music library scope.
- Exclude protected, hidden, delegated and app-container
  content from persistent playback unless separately
  reviewed.
- Connect the fullscreen player and header waveform.
- Restore the active track through fresh authorized
  navigation without restarting playback.
- Reconcile moved, deleted and revoked tracks.
- Integrate web/Electron music favorites.
- Validate authenticated system artwork loading using
  private local storage or a supported native bridge.
- Implement supported system favorite feedback commands.

The public Expo Audio lock-screen options support next
and previous, but do not expose a favorite command.
System artwork and favorite feedback therefore remain
open integration tasks.

The API now has an additive SQLite schema change.
Use isolated staging and fresh production backups before
deploying it, even though no existing table is replaced.

TypeScript and API syntax validation passed. Runtime
authorization and installed-device acceptance remain
necessary before marking the new music features complete.

No version increment, build dispatch or deployment
performed in Batch 47.


### 9 December — Persistent music integration validation

The first Batch 48 attempt stopped before writing files
because a web toolbar patch matched two code-only buttons
instead of one.

The corrected Batch 48 applied all six source changes and
created MusicIndicator.tsx. TypeScript subsequently found
one nullable navigation target captured by a nested
refresh function.

Batch 49 captures the validated request as a non-null
MusicReturnRequest and completes the TypeScript and
desktop regression validation.

Integrated source features:
- Account-level persistent native playlist controller.
- Music playback survives ordinary preview closure
  and native tab navigation.
- Library-specific previous and next track navigation.
- Native background playback and system media controls.
- Animated now-playing header indicator.
- Freshly authorized return-to-track navigation.
- Native, web and desktop server-backed music favorites.
- Music favorites filtering and row indicators.
- Account-scope cleanup and foreground reconciliation.

The persistent controller is restricted to ordinary
personal Music libraries. Secure and hidden library
ancestors are excluded from persistent playback.

Remaining work:
- Validate music favorites API authorization at runtime.
- Complete system Now Playing artwork integration.
- Complete system favorite feedback commands.
- Review queue races, track changes during return navigation,
  account switching and stale favorite state.
- Verify native background playback, interruptions and
  system player behavior on installed devices.
- Investigate standalone iOS App Group signing and
  supported share-extension presentation.
- Investigate external Finder upload latency.
- Package 1.9.11 / mobile build 56.
- Stage the additive database schema and deploy API/web.

The independent photo carousel and its working offsets
remain unchanged.

Offline availability and synchronized lyrics remain
queued for the agentic model as AUTHN-317 and AUTHN-318.

No version increment, build dispatch or deployment
performed by Batch 49.


### 9 December — Private system artwork and playback consistency

Batch 49 passed TypeScript, API syntax validation,
all 18 desktop regression tests and git diff validation.

Batch 50 adds private local JPEG artwork for system
Now Playing metadata.

Artwork is bounded to 1 MiB, decoded from the existing
authenticated metadata response, stored in a dedicated
app-private cache and removed on track or account changes.
Stale files are removed when the account controller mounts
or changes scope.

The iOS Expo Audio artwork loader is patched reproducibly
before prebuild to support file URLs. The patch checks
the installed Expo Audio version and exact source anchor.
The native preview workflow executes it after npm ci.

Android retains its existing URL-based artwork loader,
which can read the application-owned local file URL.
Installed-device validation is still required on both
platforms.

No artwork URLs are made public, and account tokens are
not embedded in the artwork URI.

Playback preparation now supports cancellation when a
preview closes. Player controls are scoped to the current
library session during preparation.

Returning from the header indicator resolves the actual
playing track after the authorized library lookup and
attaches to the existing playlist without selecting an
older captured track or restarting playback.

The existing generic-library integration fixture now
checks music favorite persistence and denies delegated
favorite mutations.

System favorite feedback commands remain outstanding.
They require a native event bridge and synchronization
with committed server favorite state.

Standalone iOS sharing, Finder transfer optimization
and installed-device acceptance also remain outstanding.

Offline downloads and synchronized lyrics remain
AUTHN-317 and AUTHN-318.

No release increment, build dispatch or deployment
performed in Batch 50.


### 9 December — Native iOS music favorite feedback

Batch 50 recovery confirmed all implementation markers,
TypeScript, Swift parser, targeted music favorites API
regression, all 18 desktop tests and git diff validation.

Batch 51:
- Adds reproducible Expo Audio iOS playlist favorite
  feedback integration using MPRemoteCommandCenter.
- Keeps the existing Now Playing session.
- Associates favorite actions with the active track
  index and playlist instance.
- Disables repeated favorite commands while a request
  is pending.
- Uses the authenticated account file PATCH API.
- Revalidates personal library membership and secure
  or hidden ancestor restrictions before mutations.
- Synchronizes committed favorite state back to the
  system feedback command.
- Rejects native queue mappings with different counts.
- Removes stale artwork during new artwork loading.
- Discards metadata responses belonging to a song that
  is no longer active.
- Applies the native patch automatically in CI.
- Verifies patch idempotence.

The Apple system decides whether to display feedback
controls in each Now Playing surface. The command
implementation cannot force a favorite button to appear.

The native request requires delivery to the JavaScript
runtime. Actual device testing must confirm behavior
while locked, backgrounded and during track changes.
A Swift parser pass does not establish native compilation.

The Android custom favorite action remains outstanding.
Its existing MediaSession callback and shared object
interfaces are collected for the next implementation.

Remaining:
- Android system favorite command.
- Installed-device music acceptance.
- Standalone iOS App Group and sharing interface.
- Finder external upload latency and early format rejection.
- Version 1.9.11, mobile build 56.
- Isolated API staging and synchronized production release.

Offline availability and synchronized lyrics remain
AUTHN-317 and AUTHN-318.

No release increment, build dispatch or deployment
performed by Batch 51.


### 9 December — Native Android music favorite feedback

Batch 51 completed successfully:
- iOS native feedback patch applied and idempotent.
- TypeScript passed.
- Swift parser passed for all three modified Swift files.
- Music favorites API regression passed.
- All 18 desktop regressions passed.
- Git diff validation passed.

Batch 52 implements Android system favorite feedback
through the existing Expo Audio Media3 session.

The Android implementation:
- Uses the same server-backed music favorite mutation
  and committed-state synchronization as iOS.
- Adds native filled and unfilled heart command icons.
- Preserves previous, play/pause and next controls.
- Uses an additional media button rather than replacing
  an existing transport action.
- Adds a favorite action to older Android expanded
  playback notifications.
- Identifies the active native playlist and track index.
- Rejects stale session, index and favorite-state actions.
- Rejects untrusted external media-controller feedback.
- Prevents duplicate feedback requests while pending.
- Clears stale feedback state on track transitions.
- Prevents artwork from a previous track appearing
  when a different album cover is loading.
- Rejects stale asynchronous artwork callbacks.
- Applies the version-checked native patch after npm ci
  in Android preview builds.
- Verifies patch idempotence.

Android controls are subject to operating-system
media-button layout and controller argument delivery.
The exact Android system UI decides which extra controls
are visible.

The Kotlin changes require an actual Gradle compilation
and installed-device testing. TypeScript validation and
successful dependency preparation do not prove that the
native Android implementation compiles or functions.

The iOS implementation likewise requires actual Xcode
compilation and installed-device validation.

Remaining current-release work:
- Review native build and runtime compatibility.
- Improve Finder external transfer latency.
- Reject incompatible library uploads as early as the
  canonical file classification safely allows.
- Investigate standalone iOS signing and replace the
  default share composer where supported.
- Package 1.9.11 / mobile build 56.
- Stage the additive music favorites database schema.
- Deploy API and web alongside desktop and native builds.

AUTHN-317 offline availability and AUTHN-318 synchronized
lyrics remain queued for the agentic model.

No version increment, build dispatch or deployment
performed by Batch 52.


### 9 December — Bounded Finder upload batching

Batch 52 completed successfully:
- Android native feedback patch applied and idempotent.
- TypeScript passed.
- Music favorites API regression passed.
- All 18 desktop regressions passed.
- Git diff validation passed.

Batch 53:
- Preserves the existing 512 KiB encrypted storage chunks.
- Advertises up to four chunks per request only to an
  authenticated Finder mount.
- Bounds each batch to the existing proxy body capacity.
- Keeps the original single-chunk protocol compatible.
- Uses SQLite savepoints to roll back failed batches.
- Reuses the existing appendTransferChunk validator.
- Validates the first complete storage chunk with the
  canonical library classifier before accepting the rest.
- Retains all final commit validation and authorization.
- Replaces repeated Buffer.concat operations with a
  fixed-size upload assembly buffer.
- Requires exact server acknowledgements.
- Retains cancellation and failure cleanup.
- Records anonymous initialization, submission, commit
  and total transfer timings.

For a 20 MiB file the negotiated protocol reduces the
upload API request count from 42 to 12, excluding separate
WebDAV and listing requests.

The encrypted storage format, library classifier and
application-container write policy remain unchanged.

Desktop mock-server regressions cover batching, legacy
fallback, exact content, invalid acknowledgements,
interrupted transfers and app-container restrictions.

Existing Finder replacement and unified-library API
regressions are retained. The new server batch path
still requires its own real integration fixture, including
savepoint rollback and unauthorized batching denial.

Real mounted Finder performance remains unverified.
The unknown-length WebDAV spool is intentionally retained.
A provisional zero-byte Finder entry may still appear
before actual content becomes available for classification.

The standalone iOS App Group authorization failure
remains unresolved. The current share-extension source
is collected for the next correction.

System music controls still require native compilation
and device acceptance.

Offline availability and synchronized lyrics remain
queued as AUTHN-317 and AUTHN-318.

No release increment, build dispatch or deployment
performed by Batch 53.


### 9 December — Finder server validation and automatic share presentation

Batch 53 passed both targeted API regressions and all
23 desktop tests.

Batch 54 adds a real SQLite-backed Finder batch test
covering:
- Negotiated upload capability.
- Existing encrypted storage chunk format.
- Savepoint rollback of partially accepted batches.
- Correct replay of already submitted chunks.
- Rejection of incomplete commits.
- Exact downloaded file contents.
- Denial of Finder-only batching to ordinary clients.
- Compatibility with ordinary single-chunk uploads.
- Early rejection of incompatible library contents.
- Cleanup without creating a visible account file.

The iOS share extension now uses a minimal custom
UIViewController instead of SLComposeServiceViewController.
The text composer and Post/Cancel controls are removed.

The extension prepares the shared payload automatically,
once per invocation, and checks App Group container access
before attempting to load the attachment.

An unsuccessful shared metadata write prevents app handoff.
The existing Expo callback and actual file representation
handling remain intact.

The presentation patch is reapplied through the existing
prepare:ios-sharing command in clean CI builds.

A read-only audit-ios-share-signing.py utility inspects
the final signed application and Share Extension, including
their configured App Group identifiers, code-signing
entitlements and available provisioning profiles.

The actual standalone installation's signing issue is
NOT considered fixed. LiveContainer acceptance does not
prove standalone App Group access.

No entitlement bypass, public attachment URL, credential
sharing or insecure pasteboard transfer was introduced.

Automatically foregrounding the containing app continues
to use the existing Expo handoff behavior. This is not a
guaranteed public iOS Share Extension capability and must
be tested on installed devices.

Remaining acceptance:
- Audit a final signed standalone app and extension.
- Confirm automatic sharing presentation in Photos and Files.
- Confirm actual shared-container access on the device.
- Confirm real Finder upload performance.
- Compile and validate both native music integrations.
- Prepare synchronized 1.9.11 / mobile build 56 release.
- Stage and deploy the API and web changes.

Offline availability and synchronized lyrics remain
AUTHN-317 and AUTHN-318.

No release increment, build dispatch or deployment
performed by Batch 54.


### 9 December — 1.9.11 implementation preflight

Batch 54 completed successfully:
- Three targeted SQLite-backed API regressions passed.
- Real Finder batch storage, rollback, replay, exact
  content and early incompatible-file rejection passed.
- All 23 desktop regression tests passed.
- TypeScript passed.
- Automatic iOS share presentation preparation and
  idempotence passed.
- Share controller Swift parsing passed.
- Git diff validation passed.

The 1.9.11 implementation includes:
- Shared native fullscreen viewport and safe-area handling.
- Native bottom tab-bar hiding during specialized previews.
- Expanded fullscreen ZIP table.
- Bounded note and code editors with one action pair.
- Improved editor action feedback.
- Account-scoped persistent native music playback.
- Background music playback and native media sessions.
- Library-specific previous and next track navigation.
- Animated now-playing header indicator and return navigation.
- Private system player artwork.
- Server-backed personal Music favorites across platforms.
- Native iOS and Android system favorite commands.
- Bounded Finder upload batching with legacy fallback.
- Early canonical library content rejection.
- Minimal automatic iOS share-extension presentation.
- Read-only final signed App Group entitlement auditor.

Batch 55 repeats the narrow release preflight before
committing the implementation and preparing build 56.

Outstanding device acceptance:
- Fullscreen touch interaction and system safe areas.
- Persistent playback, system artwork and remote controls.
- Native system favorite action visibility and delivery.
- Real Finder upload latency on the mounted volume.
- Standalone sharing and actual shared-container access.

The installed standalone iOS signing failure remains
unresolved. No final signed app was supplied for auditing.
Removing the composer does not grant App Group access.

Native Swift parser and TypeScript checks are not a
substitute for actual Xcode and Gradle compilation.

Agentic tasks AUTHN-311 through AUTHN-318 remain queued.
Offline files and synchronized lyrics are not implemented
in this release.

The music favorites schema and Finder protocol changes
require isolated API staging before production deployment.

Do not deploy the new API merely because local source
validation has succeeded. Preserve existing database
contents, authentication behavior, mail services and
rollback routes.


### 9 December — 1.9.11 release candidate

Marketing version: 1.9.11
Native mobile build: 56
Implementation revision: 431840edea7f833602ea9d65e5d1f9190048ae7c

Prepare synchronized native, desktop and web builds.

The release candidate includes an additive music
favorites database schema and negotiated Finder batching.
Stage the API against an isolated copy of the account
databases before switching production routing.

Current production before this release:
- API: 1.9.9, revision f7f8dcd, loopback port 18934.
- Web: 1.9.10, revision a63c801.

Keep those independent revisions distinct.

Standalone iOS sharing remains subject to final signed
App Group access. System music behavior, fullscreen touch
interaction and real Finder performance await device
acceptance.

Offline availability (AUTHN-317) and synchronized lyrics
(AUTHN-318) are deferred to the agentic model.


### 9 December — Post-build music acceptance and library archive metadata

User acceptance feedback from the 1.9.11 native build:

- Embedded music artwork does not load.
- Attempting to favorite music displays "Photo unavailable".
- Move the music favorite button below the timeline, to the
  left of the centered transport controls, opposite volume.
- Provide background audio playback for voice recordings
  as well as music.
- When leaving a paused song or recording, remove the
  persistent player indicator from the application header.
- Preserve the header indicator and playback when leaving
  an actively playing song or recording.
- Return navigation must open the correct song or recording
  without unexpectedly restarting playback.
- Favorite state must be scoped to each individual library,
  rather than a global collection of favorites.

Production version mismatch at time of feedback:

- Native and desktop artifacts: 1.9.11 / build 56.
- Production API: 1.9.9 / f7f8dcd.
- Production web: 1.9.10 / a63c801.

The old API does not include the new music favorite mutation.
The reported favorite error must be retested after deployment.
Embedded artwork extraction already exists in API 1.9.9,
so artwork loading must also be investigated independently.

Do not consider the missing web deployment harmless:
Electron loads the production dashboard, so an outdated
production web revision means an outdated desktop UI.

Current-release follow-up:
- Complete synchronized API and web deployment.
- Retest favorites and embedded artwork.
- Correct the native audio control layout.
- Extend persistent playback to recordings.
- Correct paused-player header visibility.
- Enforce library-scoped favorites, with an explicit
  migration and regression tests where necessary.
- Preserve current photo behavior and app-container security.

Additional mandatory agentic requirement for the existing
deferred .library import/export task:

- Include favorite metadata in the archive manifest.
- Preserve the association between each favorite and the
  corresponding exported file within that library.
- Restore favorite metadata during validated import.
- Remap archive-local file references to newly created IDs.
- Never import arbitrary account IDs, server file IDs,
  credentials, permission grants or external library references.
- An exported library must not contain favorite metadata
  belonging to another library.
- Import must remain transactional, permission-checked
  and compatible with the supported archive versions.
- Include photo and music favorites where supported.
- Test archive round trips and malformed metadata.

Retain the existing agentic queue, including offline files,
word-synchronized lyrics, layered Apple icons, AltStore,
Obtainium, main-branch integration and nightly releases.

The current 1.9.11 build artifacts remain associated with
release revision 5b73fd54fbe241473f8b60bd482cfcaf2e19d1ff.
This documentation update does not increment the version
or represent a new executable release.


### 9 December — 1.9.11 synchronized production deployment

Production API and web are synchronized at version 1.9.11.
Mobile build: 56.
API revision: 5b73fd54fbe241473f8b60bd482cfcaf2e19d1ff
Web revision: 5b73fd54fbe241473f8b60bd482cfcaf2e19d1ff
Previous API revision: f7f8dcdebe245fb1e8e5e2a485ba3bfecc443b62
Previous web revision: a63c8015389dce1666b07854ddc8091441d69336

Production container: xcenter-id-public-5b73fd5
Production loopback port: 18936
Retained rollback container: xcenter-id-public-f7f8dcd
Rollback loopback port: 18934

Fresh database snapshot:
/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-5b73fd5.l9m61hwc

Nginx configuration backup:
/srv/xcenter/infra/changes/pre-dashboard-5b73fd5.xo7jxa3w

Validated isolated staging receipt:
/srv/xcenter/data/.xcenter-id-releases/5b73fd5/staging-receipt.json

Deployment validation:
- Seven database integrity checks passed.
- Music favorites schema and foreign keys verified.
- Existing native authentication callback tables retained.
- Finder batching and replacement regressions passed in staging.
- Public OIDC discovery verified.
- Anonymous file and audio metadata access denied.
- Default anti-framing protection retained.
- Public HTML, JavaScript and CSS verified.
- API and web deployed together for Electron compatibility.
- Previous production container and mail services retained.

Server storage recovery completed by cancelling the stalled
Ollama refresh, archiving its inactive revision and removing
the verified obsolete download cache. The active Ollama
installation was preserved. The temporary refresh hold
requires future infrastructure maintenance.

Latest user acceptance remains outstanding:
- Retest music artwork and favorites against the new API.
- Relocate the favorite button opposite volume controls.
- Extend persistent playback to recordings.
- Hide the header player after leaving paused audio.
- Enforce per-library favorite associations.
- Preserve favorites in future .library archive exports/imports.
- Verify standalone iOS signing and shared App Group access.

All previously queued agentic tasks remain outstanding
unless separately marked complete.


### 9 December — 1.9.12 acceptance corrections

Production API and web 1.9.11 are live at revision
5b73fd54fbe241473f8b60bd482cfcaf2e19d1ff.

User acceptance after synchronized deployment:
- Finder file operations work.
- Finder transfer throughput is now good.
- Favorites work.
- Native share composer is removed successfully.
- Other tested functionality appears working.

Remaining defects and requested improvements:

Finder initiation latency:
- Approximately five minutes can pass between pasting
  a file into Finder and visible transfer progress.
- Once the transfer starts, it completes very quickly.
- Investigate WebDAV request arrival, directory listing,
  serialization, LOCK/UNLOCK handling, provisional
  zero-byte entries, request body receipt and HTTP
  timeout behavior separately from transfer throughput.
- Use timestamped anonymous diagnostics to identify
  the actual five-minute delay.
- Do not weaken write authorization, revision checks,
  library content classification or lock ownership.
- Preserve the working upload batching and existing
  Finder file operations.

Native note and code editors:
- Save and Cancel work during the first editing cycle,
  but subsequent editing attempts fail.
- Reproduce at least three consecutive Edit/Save cycles
  and three consecutive Edit/Cancel cycles.
- Test both with the keyboard visible and dismissed.
- Check keyboard accessory lifecycle, hit testing,
  saving state, request completion and preview refresh.
- Preserve the bounded internally scrolling text input.
- No duplicate bottom Save/Cancel actions.

Navigation persistence, all platforms:
- Switching primary bottom-bar tabs must not reset
  previously loaded pages to their root.
- Retain each tab's independent navigation history,
  folder selection, list scroll position and appropriate
  in-progress UI state.
- Mount tabs lazily on first visit, then preserve them.
- Back gestures and hardware back must affect only
  the currently active navigation stack.
- Do not allow inactive tabs to intercept touches,
  consume hardware back events or display modals.
- Account switches, logout, security lock and revoked
  access must still discard protected navigation state.
- Inactive tabs must not retain unauthorized secure
  folder contents or continue unauthorized operations.
- Apply equivalent behavior to native, responsive web
  and Electron navigation.

Music and recordings:
- Investigate artwork loading if still reproducible
  against the synchronized production API.
- Relocate the favorite button opposite volume.
- Preserve background playback for ordinary authorized
  Music libraries and add it for voice recordings.
- Hide the application header player while paused,
  without unnecessarily losing the playback position.
- Preserve correct return navigation for playing audio.
- Keep favorites scoped to individual libraries.
- Future .library exports/imports must preserve
  appropriate favorite associations.

Standalone iOS sharing:
- Automatic preparation interface is accepted.
- The standalone installation still reports that
  shared App Group storage is unavailable.
- LiveContainer Files sharing works.
- Standalone sharing remains broken for all file types.
- Inspect the final signed application and extension,
  including effective provisioning authorization.
- Do not attempt to bypass App Group isolation or
  weaken private attachment handling.

Electron bundled dashboard:
- Ship a complete web dashboard bundle in desktop
  distributions.
- Compare packaged, locally downloaded and hosted
  dashboard versions using explicit version metadata.
- Select the newest compatible verified bundle.
- If the packaged/local bundle is newer than hosted,
  prefer the local bundle.
- If hosted is newer, download and validate the
  complete release before activating it.
- Store downloaded bundles in managed application
  storage, with atomic activation and a last-known-good
  rollback bundle.
- Never trust arbitrary remote file paths, executable
  paths or unverified update origins.
- Validate a release manifest, file hashes, limits and
  compatibility before activation.
- Preserve the exact existing trusted authentication
  origin, passkeys, cookies, navigation allowlist,
  renderer isolation and IPC authorization.
- Do not relax Electron security settings, disable
  webSecurity or enable renderer Node.js access.
- Do not intercept or cache authentication, API,
  user-file or OAuth requests as static bundle assets.
- Never substitute an incompatible UI merely because
  its semantic version is numerically newer.
- Preserve backend API compatibility and independently
  deployed web revisions.
- Avoid replacing a running UI during unsaved edits.
- Include update failure, corrupted bundle, downgrade,
  offline startup and authentication regression tests.

This work expands AUTHN-316's synchronized release
requirement. Synchronized production deployments
remain mandatory even when Electron gains its own
verified dashboard bundle.

Existing agentic tasks, including offline downloads,
synchronized lyrics, layered Apple icons, AltStore,
Obtainium, main integration, nightly releases and
.library archive support, remain queued.

Batch 66 implements only:
- Hide the paused music header indicator.
- Move the existing native favorite button to the
  lower left, opposite the volume controls.

The other requirements remain pending implementation.
No production deployment or version increment is
performed by this batch.


### 9 December — Refined audio acceptance and universal favorites

User clarification after Batch 66:

- Missing music artwork is already fixed. Do not treat
  this as an outstanding defect.
- The persistent audio indicator must represent both
  songs and voice recordings.
- The indicator must disappear whenever audio is paused.
- Resuming playback must make the indicator reappear.
- Keep the system media player available temporarily
  after pausing, then clear it after prolonged inactivity.
- Preserve playback position when clearing system controls.
- Restore system controls on resumed playback.
- Provide favorites for every supported library kind,
  not just Photos and Music.

Batch 66 passed TypeScript and diff validation.
All eight 1.9.11 native/desktop build jobs succeeded.

Batch 67:
- Extends persistent native audio to ordinary personal
  Music and Recordings libraries.
- Retains secure, hidden, delegated and app-container
  playback restrictions.
- Returns from the header indicator to the correct
  recording or music preview.
- Uses a five-minute initial paused-media-session timeout.
- Cancels expiry when audio resumes.
- Clears controls without destroying the playback queue.
- Reconciles elapsed time when the app returns to foreground.
- Clears timers on account lock, logout and session disposal.
- Preserves the working embedded artwork implementation.
- Keeps current system favorite feedback restricted to
  supported Music mutations pending universal favorites.

The five-minute timeout is an initial implementation
choice, not a user-specified duration. Exact expiry while
the operating system has suspended the JavaScript runtime
requires native lifecycle validation and possibly native
timers.

The following work is assigned to the agentic model with
explicit acceptance criteria.

#### AUTHN-319 — Favorites for every individual library

Implement favorites for every supported specialized
library kind, including photos, music, recordings,
notes, code, PDFs and ZIP archives. Any other library
kind added in future must be able to use the same
favorite infrastructure.

Requirements:
- Scope associations to an authorized account, library
  and file, not just a globally identified file.
- Preserve all existing Photo and Music favorite data.
- Define migration and compatibility with older clients.
- Do not expose another account's favorite metadata.
- Enforce actual file membership and library permissions.
- Define move, copy, delete and empty-library semantics.
- Do not carry favorites accidentally into another
  library when moving or duplicating files.
- Provide consistent favorite actions and library-local
  filtering on native, web and Electron.
- Retain working music artwork and player controls.
- Enable recording system favorite feedback once
  authorized recording favorite mutations are supported.
- Include favorite metadata in future .library exports.
- Restore archive-local associations transactionally
  after validating and remapping imported file IDs.
- Never import account credentials or permission grants.
- Cover migration, cross-library isolation, delegated
  access, deleted files, and archive round trips.

#### AUTHN-320 — Verified Electron dashboard bundles

Implement the newest-compatible-bundle architecture
requested by the user. This is assigned to the agentic
model because it affects the authentication trust boundary.

- Package the complete web dashboard with every desktop
  distribution.
- Select the newest compatible packaged, cached or
  hosted release.
- Prefer the local bundle if it is newer than hosted.
- Download newer hosted bundles into private managed
  storage and activate them atomically after validation.
- Use explicit release and protocol compatibility metadata.
- Preserve a last-known-good bundle for rollback.
- Preserve HTTPS origin, WebAuthn/passkeys, cookies,
  redirects, renderer isolation and IPC authorization.
- Never disable webSecurity or enable renderer Node.js.
- Never intercept authentication or account API calls as
  static assets.
- Verify trusted update manifests, hashes, file sizes,
  traversal protection and update origin.
- Preserve unsaved edits and active user operations.
- Test corrupt packages, rollback, unavailable network,
  API incompatibility, and security-sensitive sign-in flows.

Retain AUTHN-316 synchronized production web deployment.
Local desktop bundle support does not replace that task.

#### AUTHN-321 — Native audio inactivity and lifecycle validation

Validate the persistent audio implementation on real
iOS and Android devices, including both Music and
Recordings.

- Header visible only while audio is playing.
- Header reappears when playback resumes.
- Lock-screen or system media controls remain available
  briefly after pausing.
- Clear system controls after five minutes of inactivity.
- Do not lose the current track or playback position.
- Re-register metadata, artwork and transport controls
  upon resuming.
- No stale timeout may clear a newer or resumed session.
- Pause timeout must work correctly when the JavaScript
  runtime is suspended or the app is backgrounded.
- If necessary, implement native iOS/Android inactivity
  deadlines using the existing reproducible native
  preparation system.
- Validate playback authorization, account switching,
  locking and app termination.
- Retain library-specific previous/next navigation.
- Review whether periodic foreground state publication
  causes unnecessary whole-app rerenders.

Existing editor, persistent-tab navigation, Finder
initiation latency and standalone iOS signing issues
remain open.

Electron bundle updates and universal favorites are
queued, not implemented by Batch 67.

No production modifications, new builds or release
increment performed.


### 9 December — Clarified individual library favorites

AUTHN-319 is promoted to the current 1.9.12
implementation scope.

Every library kind supports favorites.
Every individual library has an independent favorite list.
Two libraries of the same kind do not share favorite state.

Use library-local file associations, preserve existing
Photo and Music favorites, and support future archive
serialization without requiring a global favorites list.

Actual .library import/export remains deferred to
the agentic model, including serialization and restoration
of the individual library's favorite associations.

Electron bundle updating remains assigned to AUTHN-320.

Batch 67 passed TypeScript and diff validation.
Persistent recording playback and paused audio controls
are implemented, pending installed-device validation.

Batch 68 addresses repeated native editor lifecycle issues:
- Fresh text input identity for each editing session.
- Remove potentially stale native input accessory instances.
- Retain a compact keyboard-dismiss action.
- Separate committed Save requests from listing refresh.
- Prevent overlapping Save submissions.
- Preserve the bounded internally scrolling editor.

The editor correction requires repeated device acceptance.
The favorites storage migration and cross-platform controls
are the next implementation steps.


### 9 December — Library-local favorite associations

AUTHN-319 implementation advanced in Batch 69.

All seven existing specialized library kinds support
favorites: Photos, Music, Recordings, Notes, PDFs,
Code and ZIP.

Favorite associations are stored by account, library,
file and current library kind. The association depends
on actual file membership.

- Existing valid Photo and Music favorites are migrated.
- Legacy tables are retained and compatible favorite
  mutations are mirrored.
- Rename preserves favorites.
- Same-folder operations preserve favorites.
- Moving to another library removes the old association.
- Duplicated files do not automatically become favorites.
- Removing membership removes the corresponding favorite.
- Converting away from a specialized library clears its
  obsolete favorite associations.
- Cross-account and delegated authorization remain checked.
- Existing delegated Photo management remains supported.
- No new app-container favorite permissions are granted.

Native and web specialized library viewers now expose
favorite controls and library-local filtering.
The existing photo viewers remain unchanged.

Voice recordings can also use the existing native system
favorite feedback integration.

Actual .library import/export remains deferred. It must
serialize only the exported library's associations and
restore them after archive-local file ID remapping.

Remaining acceptance:
- Existing database migration against production snapshots.
- Repeated application initialization and migration safety.
- Verify old-runtime rollback compatibility, including
  membership-changing operations and legacy favorites.
- Native and web favorite controls for every library kind.
- Library navigation and filter isolation.
- Native recording favorite system action.

The move and conversion behavior is an explicit initial
implementation choice: favorite state is library-local,
rather than automatically following a file to another
library.

No release increment, build dispatch or production
modification is performed in this batch.


### 9 December — Persistent tab lifecycle and Finder initiation diagnostics

Batch 69 passed TypeScript, four API regression tests
and all 23 desktop tests.

Independent favorites were verified for all seven
specialized library kinds.

Batch 70 passed all five targeted API regressions,
including the persistent SQLite migration fixture.

Verified:
- Existing Photo and Music favorites survive migration.
- Repeated initialization does not duplicate associations.
- Legacy favorite insert/delete compatibility.
- Library membership isolation.
- Conversion cleanup and foreign-key integrity.

Production snapshot migration remains a separate
mandatory staging check.

Finder initiation diagnostics record authenticated
request timings, serialized mutation queue delays,
target resolution, listing durations, body receipt,
upstream writes and disconnects.

Diagnostics are bounded to approximately 512 KiB per
file, with one retained previous file, and exclude
file names, paths, account IDs, credentials and contents.

Real macOS Finder mounts record diagnostics in:
~/Library/Logs/X-Center ID/finder-timing.log

The arrival record is emitted after successful account
authorization, with elapsed time measured from the
original request handler entry.

Existing successful Finder upload protocol and lock
lifetimes are intentionally unchanged.

No real mounted Finder latency trace has yet been
captured using the new instrumentation.

#### AUTHN-322 — Persistent independent navigation tabs

Assign to the agentic model as a cohesive cross-platform
navigation and security lifecycle change.

The current native App explicitly renders only the
selected tab's content. Changing the selected tab
unmounts NativeFileStack and other previously loaded
screens. The root route state is also replaced by setTab.

NativeFileStack currently resets secure-folder access on
mount and unmount. Removing the conditional mount alone
would therefore change existing protection behavior.

Requirements:
- Mount ordinary tab contents lazily on first visit.
- Keep visited ordinary tabs loaded while switching.
- Retain each tab's independent navigation history.
- Preserve folder location, scroll position and
  appropriate unsaved ordinary editing state.
- Restore the previous Files location instead of root.
- Apply equivalent behavior to all primary tabs.
- Apply on iOS, Android, web and Electron.
- Do not let inactive tabs intercept hardware Back,
  gestures, keyboard interaction or modal presentation.
- Preserve currently working photo preview layout.
- Preserve full-screen safe-area and editor corrections.
- Keep active audio playback independent of tab lifetime.
- Preserve music/recording header return navigation.
- Do not pause active persistent audio simply because
  the Files tab becomes inactive.
- Account switch, sign-out and security lock must
  discard all protected screen and navigation state.
- Preserve secure-folder leave/reset authorization.
- Hide or discard protected previews and cached contents
  when their authorized scope is lost.
- Revalidate folder access before restoring a protected
  route or private preview.
- Prevent stale requests or inactive screens from
  modifying the current account's navigation.
- Incoming shares should refresh the affected folder,
  not unnecessarily reset the whole navigation stack.
- Include repeat tab-switching, nested folders,
  secure-folder revocation, hardware Back and account
  switching acceptance tests.

The entire persistent tab requirement remains open.
Do not mark it complete based only on removing the
selected-tab rendering conditional.

The verified Electron dashboard updater remains assigned
to its existing agentic task. Archive export/import,
offline downloads and synchronized lyrics remain queued.

Standalone iOS sharing still requires inspection of
the final signed application and Share Extension.

No version increment, build dispatch or production
deployment performed by Batch 70 recovery.


### 9 December — LiveContainer share extension comparison

Batch 71 inspected the user's LiveContainer27 fork
at revision e17c68568dd0941512c1b75e8e2f62c01bfb5e7d.

Confirmed implementation differences:

- LiveContainer LCSharedUtils dynamically resolves
  team-specific SideStore/AltStore App Groups.
- It prefers a usable store group with the Apps directory,
  then another usable store group, cached group or
  an entitlement-derived group.
- LiveContainer uses security-scoped bookmarks for
  shared-file forwarding.
- Its custom launcher uses private native application
  launching APIs.
- X-Center ID Expo sharing resolves a fixed group from
  Info.plist in both the app and Share Extension.
- The default configured group is
  group.com.xarber.authnjs.dashboard.
- The current standalone failure occurs before attachment
  processing, during the shared-container access check.

#### AUTHN-323 — Sideload-compatible private share handoff

Inspect the final effective signatures and provisioning
profiles before choosing a storage-resolution fix.

Implement consistent resolution of an authorized,
dedicated X-Center ID App Group on both sides when
signing changes its identifier.

Do not blindly select the first available App Group.
Do not place plaintext private files, account
credentials or session data in a general sideload-store
App Group.

If the signing process provides no common authorized
dedicated group, report that limitation accurately and
investigate a supported alternative handoff.

Evaluate security-scoped bookmark handoff where the
provider permits persistent file access. Temporary
Photos file representations must be preserved safely
before the provider callback expires.

Preserve the accepted automatic share presentation,
existing LiveContainer Files forwarding, URL callbacks,
app-container restrictions and destination picker.

Do not blindly transplant LiveContainer private
framework launching behavior into the normal release.
Evaluate platform compatibility and supported fallback
presentation separately.

Acceptance:
- Standalone sharing from Photos.
- Standalone sharing from Files.
- Retain extensions using main-profile signing.
- Separately provisioned Share Extension.
- Correct shared-container resolution in both targets.
- No unauthorized private-file storage.
- Safe handling when group access is unavailable.
- Existing LiveContainer Files forwarding still works.
- No stale handoff or unintended account upload.

Batch 72 is an entitlement audit and source findings
record only. The standalone sharing defect remains
unresolved until effective signing and device behavior
are verified.


### 9 December — 1.9.12 pre-release validation

Preparing version 1.9.12, mobile build 57.

Completed source implementation:
- Independent favorites for all seven library kinds.
- Migration of existing Photo and Music favorites.
- Recording playback through the persistent native audio
  controller, including system favorite feedback.
- Favorite button opposite volume controls.
- Header audio indicator visible only during playback.
- Five-minute paused media-session inactivity timeout.
- Editor lifecycle and repeated Save/Cancel corrections.
- Bounded anonymous Finder initiation timing diagnostics.

Recorded validation from Batch 70 recovery:
- TypeScript passed.
- Five targeted API regressions passed.
- All 25 desktop tests passed.
- Disposable persistent SQLite favorites migration passed.
- Diagnostic privacy and HTTP lifecycle tests passed.

Batch 72 found no relevant IPA files on the Mac.
The actual signed App Group entitlements are not verified.

Still outstanding:
- Production snapshot favorites migration validation.
- Synchronized API and web staging/deployment.
- Installed-device acceptance of repeated editor actions.
- Recording background playback and system controls.
- Media inactivity expiry during native suspension.
- Real Finder initiation latency capture.
- Persistent navigation tabs, AUTHN-322.
- Standalone iOS sharing, AUTHN-323.
- Verified Electron dashboard bundles, AUTHN-320.
- All other previously queued agentic tasks.

Do not claim that the Finder delay or standalone
sharing issue has been fixed. This release adds
Finder diagnostics and preserves the existing sharing
implementation.

Artwork loading was confirmed working by the user
and is not an outstanding defect.


### 9 December — 1.9.12 synchronized production deployment

Production API and web are synchronized at version 1.9.12.
Mobile build: 57.
API revision: 73ea607102f830a4a4b9e250701b3e02b5d1a1e1
Web revision: 73ea607102f830a4a4b9e250701b3e02b5d1a1e1
Previous revision: 5b73fd54fbe241473f8b60bd482cfcaf2e19d1ff

Production container: xcenter-id-public-73ea607
Production loopback port: 18938
Retained rollback container: xcenter-id-public-5b73fd5
Rollback loopback port: 18936

Fresh database snapshot:
/srv/xcenter/data/.xcenter-id-rollbacks/pre-dashboard-73ea607.zfc6pbei

Nginx configuration backup:
/srv/xcenter/infra/changes/pre-dashboard-73ea607.x23qu1gp

Validated staging receipt:
/srv/xcenter/data/.xcenter-id-releases/73ea607/staging-receipt.json

Deployment validation:
- All 108 committed API files verified.
- All 37 exported web files verified.
- Three previous static assets preserved.
- Five targeted API regressions passed in server staging.
- Independent favorites verified for all seven library kinds.
- Existing legacy favorites migrated without loss in staging.
- Live favorite migration and foreign keys verified.
- Seven database integrity checks passed.
- Existing authentication callback tables retained.
- Public OIDC discovery verified.
- Anonymous file and audio metadata access denied.
- Default anti-framing protection retained.
- Public HTML, JavaScript and CSS verified.
- API and web deployed together for Electron compatibility.
- Previous production container and mail services retained.

Migrated favorite associations at deployment:
1

Native build workflow: 48384906760
Desktop build workflow: 48384917127

Outstanding acceptance and agentic work:
- Repeated native editor Save/Cancel sessions.
- All seven library favorite interfaces.
- Persistent recording playback and system media controls.
- Paused media-session expiry during native suspension.
- Finder initiation latency diagnosis using installed desktop logs.
- Windows build failure investigation.
- Persistent navigation tabs, AUTHN-322.
- Standalone iOS sharing, AUTHN-323.
- Verified Electron dashboard bundles, AUTHN-320.
- Existing archive import/export, offline downloads, lyrics,
  icon, distribution, integration and review tasks.

The Finder initiation delay is not yet fixed.
The standalone iOS sharing defect is not yet fixed.
All outstanding agentic tasks remain queued.


### 9 December — 1.9.12 Windows build validation correction

Batch 75 successfully deployed synchronized API and
web version 1.9.12 at revision
73ea607102f830a4a4b9e250701b3e02b5d1a1e1.

Live favorite migration preserved all existing associations.
Seven database integrity checks passed.
Public HTML, JavaScript, CSS, OIDC discovery and anonymous
access restrictions were verified.

Desktop build run 48384917127:
- macOS Apple Silicon passed.
- macOS Intel passed.
- Linux passed.
- Windows failed one diagnostic filesystem permission test.

Windows job 148592658203 reported 438 rather than 384
when comparing POSIX mode bits. All other 24 tests passed.

Batch 76 adjusts the test to account for Windows
filesystem permission semantics while retaining strict
0600 validation on Unix systems and all anonymous-data
allowlist assertions on every platform.

No application runtime, authorization, logging behavior,
API, web bundle or release version is changed.

Dispatch a replacement desktop build from the corrected
commit. Existing successful desktop artifacts remain valid.

The native workflow remains associated with the original
1.9.12 release revision.

The actual Finder initiation delay remains unresolved.
Collect the persistent timing log from the new macOS
desktop build after reproducing the delayed transfer.

No additional production deployment is required for
this test-only correction.


### 9 December — 1.9.12 installed-device acceptance

User reported 60 passed, 5 failed and 28 pending
items in the 1.9.12 interactive acceptance checklist.

Confirmed working:
- Repeated native note/code Save and Cancel.
- Save and Cancel with the keyboard visible.
- Bounded text scrolling, code scrolling and syntax coloring.
- No duplicated editor actions.
- All native music and recording playback checks.
- Persistent playback when leaving previews.
- Header playback indicator and return navigation.
- Native embedded artwork and media details.
- Native system playback controls and favorite feedback.
- Five-minute paused media-session timeout, including
  backgrounded and locked-screen acceptance.
- Playback resume after inactivity expiry.
- Account lock and sign-out cleanup.
- All seven independent library favorite interfaces.
- Existing favorite migration and persistence.
- Favorite preservation on rename.
- Favorite isolation after move and duplication.
- Web favorite filters, editing and destination browser.
- Existing authentication callbacks.
- LiveContainer Files sharing.
- Unwanted native share composer remains removed.

New issues:
- Compact Done button is offset below the keyboard.
- Fullscreen preview title remains stale after rename,
  despite successful server rename.
- Safari on macOS does not display embedded artwork
  in system Now Playing.
- Electron crashes during startup because finder-timing.mjs
  was omitted from the application packaging allowlist.

Finder testing is blocked by the desktop startup crash.
All Finder checklist items remain pending.
The preview regression checklist remains pending.

Existing unresolved sharing issues:
- LiveContainer Photos sharing.
- Standalone Files sharing.
- Standalone Photos sharing.
- Effective signed App Group entitlement verification.

#### AUTHN-324 — Desktop package completeness

Include finder-timing.mjs in the Electron packaging
allowlist. Check relative runtime imports during source
tests and verify the actual packaged app.asar after
electron-builder packaging.

Do not mark the packaging correction accepted until
the packaged application launches successfully.
Preserve existing Finder diagnostics and runtime behavior.

#### AUTHN-325 — Native editor keyboard action positioning

Keep the successful editor lifecycle implementation.
Correct Done button positioning so it remains accessible
above the keyboard in repeated note and code editing
sessions, portrait and landscape.

Do not reintroduce duplicated Save/Cancel controls or
modify working photo geometry.

#### AUTHN-326 — Live fullscreen title synchronization

Status: Verified by user.

User confirmed this item is already implemented and verified.

Update the fullscreen title immediately after a
successful rename, including when displaying an audio
track from the persistent playback controller.

Keep file identity, playback position, queue, favorites
and editor lifecycle intact. Do not remount the viewer
as a workaround.

#### AUTHN-327 — Persistent web audio and Safari artwork

Status: Verified by user.

User confirmed this item is already implemented and verified.

Implement account-scoped persistent Music and Recordings
playback on web and Electron, independent of preview
component lifetime.

Preserve a single active audio session, original library
queue, selected track, position, favorites and controls.

Add the active-only playback indicator and a return
action to the originating preview. Match accepted native
behavior where browser APIs permit.

Investigate Safari system Now Playing artwork separately
from in-page artwork. Use authenticated, browser-compatible
artwork without publishing private artwork URLs or relaxing
file authorization. Preserve the native artwork path.

Clear audio, media-session metadata and object URLs on
sign-out, account switching or security revocation.
Protected audio must not survive loss of authorization.

Test Safari and Chromium media sessions, preview departure,
background playback, resume, queue isolation and account
cleanup.

Preserve the accepted native audio controller.

Future release acceptance must include the complete
1.9.12 checklist plus the newly reported corrections.

Batch 77 begins implementation. It does not represent
a completed 1.9.13 release.


### 9 December — Real Finder latency capture

Batch 77 packaging correction validated:
- All 26 desktop source tests passed.
- Local Apple Silicon application packaged successfully.
- Post-packaging validation verified 20 runtime files.
- User subsequently accessed Finder and reproduced
  actual mounted-volume transfers.

The original 1.9.12 packaged application omitted
finder-timing.mjs. The corrected local package includes it.

User performed Music and Notes upload tests.

Reported behavior:
- Both transfers took approximately four minutes.
- The MP3 disappeared from the Music library.
- The Markdown file remained in Notes.
- Attempting other Finder operations during a transfer
  caused Finder to become unresponsive.
- Regular-folder testing was not completed.

Do not assume the MP3 lacked required metadata.
A valid MP3 without title, artist or album tags must
remain a supported music file. Its disappearance
requires investigation.

The anonymous timing log captured 1788 events.

Confirmed timings:

Request suffix 258:
- PUT acquired the mutation queue immediately.
- Disconnected after 307557 ms.
- Lookup consumed only 28 ms.

Request suffix 263:
- PUT waited 307494 ms for the mutation queue.
- Completed shortly after obtaining the queue.
- Received 4096 bytes.

Request suffix 264:
- LOCK waited 149944 ms for the mutation queue.
- Completed shortly after obtaining the queue.

Request suffix 404:
- PUT received 229377 bytes.
- Request-body reception took 90056 ms.
- Upstream server upload took 102 ms.
- Completed with HTTP 204.

Request suffix 406:
- Subsequent PUT waited 90191 ms for the mutation queue.

The capture ended with another body-receiving PUT
and subsequent queued PUT. Their outcomes are unknown.

The log establishes prolonged request-body reception
while holding the shared mutation queue. It does not
establish why macOS delays producing or completing the
request body, or identify the exact filenames.

#### AUTHN-328 — Finder body reception and mutation concurrency

Priority: high. Assign to the agentic model as a cohesive
protocol, concurrency and storage-integrity task.

The present global serialized mutation callback receives
upload bodies, performs upstream writes, and manages
provisional resources and WebDAV locks.

This creates a head-of-line blocking problem. A stalled
request body prevents unrelated mutations from proceeding.

Investigate macOS WebDAV framing and interaction between
parallel metadata writes, LOCK requests and unknown-length
PUT body delivery.

Requirements:
- Receive slow upload bodies outside the global mutation
  critical section wherever safely possible.
- Keep short serialized sections for authorization-sensitive
  state transitions, destination checks and atomic commits.
- Preserve per-resource write ordering and revision checks.
- Allow unrelated mutations and metadata operations to
  proceed while another upload body is stalled.
- Revalidate destination identity, authorization, security
  scope, lock token, current revision and conditional
  headers immediately before committing.
- Do not let a queued operation commit after disconnection.
- Preserve existing zero-byte provisional resource behavior.
- Keep all provisional file cleanup correct on rejection,
  interruption, expiry and retry.
- Preserve Finder metadata isolation and sidecar behavior.
- Do not store plaintext metadata sidecars remotely.
- Preserve restrictions on app-container writes.
- Preserve protected-folder visibility and security behavior.
- Keep bounded buffering and enforce storage limits.
- Do not expose named plaintext temporary files.
- Prevent unbounded parallel upload buffering.
- Ensure all temporary handles are closed on failure.
- Preserve encrypted upstream upload batching and ACK checks.
- Preserve atomic server commits and stale-revision rejection.
- Investigate MP3 disappearance independently of optional tags.
- Add accurate anonymous framing and request lifecycle timing.
- Do not silently drop valid files to make Finder responsive.

Regression coverage:
- A deliberately stalled unknown-length PUT while another
  unrelated operation completes.
- A stalled known-length PUT and unrelated operations.
- Concurrent Finder metadata and actual file writes.
- Authorization revoked while the upload body is arriving.
- File modified, moved or deleted during body reception.
- Lock replacement and expiry during body reception.
- Client disconnect before commit.
- Interrupted transfer and malformed framing.
- Repeated zero-byte probes and lock/unlock cycles.
- Valid MP3 without optional ID3 metadata.
- Notes, Music and regular folder uploads.
- Large uploads retaining existing fast upstream batching.
- No orphaned partial files or metadata artifacts.
- Existing app-container and secure-folder restrictions.

Do not simply remove the queue, shorten every request
timeout, bypass the lock token, or increase the lock
lifetime as a speculative fix.

The user has provided sufficient reproduction evidence.
No additional 1.9.12 Finder reproduction is requested.

### 9 December — Native acceptance follow-up

Batch 78 moves the compact Done button into the existing
Save/Cancel editor toolbar while the keyboard is visible.

This avoids the previous bottom-positioned button being
obscured by the keyboard. It intentionally changes the
button position rather than restoring InputAccessoryView.

The repeated editor lifecycle remains unchanged.

For the native fullscreen audio preview, use the latest
library item filename when the persistent playback
controller still holds older track metadata.

Do not change track identity, playback state, queue,
favorites or embedded music metadata for this correction.

Both corrections require installed-device acceptance.

Native playback, background controls, inactivity expiry
and all library favorites have already passed user tests.

Outstanding:
- AUTHN-328: Finder concurrency and disappearing MP3.
- AUTHN-327: Persistent web audio and Safari artwork.
- AUTHN-322: Independent persistent navigation.
- AUTHN-323: Sideload-compatible standalone sharing.
- LiveContainer Photos handoff.
- AUTHN-320: Verified Electron bundle updates.
- All existing deferred tasks.

No version increment or production deployment is performed
by Batch 78. Keep the 1.9.12 acceptance results available
for the next release checklist.


### 9 December — AirPlay, PiP and filtered audio playback

Batch 78 passed TypeScript validation.

Retain the accepted native audio controller, music
artwork, system controls, favorite feedback, five-minute
paused-media expiry, repeated editor lifecycle and
independent library favorites.

#### AUTHN-329 — Audio-only AirPlay routing

Status: Verified by user.

User confirmed this item is already implemented and verified.

Music and recordings must route as audio rather than
external video playback.

The iOS AudioPlaylist build preparation sets
AVQueuePlayer.allowsExternalPlayback to false.

This does not intentionally disable system AVAudioSession
audio routing or remove audio playback controls.

Explicitly identify audio in the native Now Playing
metadata.

The legacy local-only audio preview must also disable
external video playback mode.

Do not expose protected media URLs, embed credentials
in query strings or relax server authorization.

Acceptance:
- Route a song to a HomePod.
- Route a recording to a HomePod.
- AirPlay audio to a Mac without entering external
  video display mode or blacking out its screen.
- Select an audio destination without unnecessarily
  starting an Apple TV video session.
- Change audio routes during playback.
- Disconnect AirPlay and continue local playback.
- Retain native artwork, system favorites, seeking,
  previous/next and playback position.

Actual receiver routing and device wake behavior
require installed-device tests.

#### AUTHN-330 — Fullscreen photo video session

Status: In Progress — user reports system controls do not
show the video's first-frame thumbnail.

All other acceptance behavior is confirmed by the user as
implemented and verified. Keep the remaining work narrowly
focused on first-frame artwork in system video controls.

A selected ordinary photo-library video owns the
video media session only while its fullscreen preview
is open.

Enable:
- System video playback controls.
- Native video AirPlay and route selection.
- Background video playback.
- Automatic Picture-in-Picture while playing.
- Return from Picture-in-Picture to the open preview.
- Platform-native lock-screen video behavior.

On closing the fullscreen preview, switching the
selected photo, changing account, locking the account
or signing out, stop and clear the video session.

Do not let the persistent audio controller and selected
video compete for system media controls. Opening a
selected video releases the persistent audio session
before claiming video controls.

Protected and hidden folder previews retain their
existing local-only behavior until their background
authorization lifecycle is explicitly validated.

Preserve photo pager geometry, immersive behavior,
first-frame poster, existing media editing actions and
download authorization.

Do not assume video AirPlay receivers can independently
retrieve an authenticated private media URL. Validate
actual receiver behavior. No public media link may be
introduced as a workaround.

Acceptance:
- Open video without autoplay; first frame visible.
- Play video and leave the app for the device home screen.
- Automatic PiP appears when supported and enabled.
- PiP controls pause and resume the video.
- Return from PiP to the correct preview.
- Close fullscreen preview; video and PiP stop.
- Swipe from a playing video to a photo; video stops.
- System video controls clear after closing the preview.
- Native video AirPlay route selection works.
- No concurrent audio/video media sessions.
- Account lock and sign-out clear video playback.
- Portrait and landscape retain working photo geometry.
- Protected media retains authorization boundaries.

#### AUTHN-331 — Favorites-scoped playback queues

Status: Verified by user.

User confirmed this item is already implemented and verified.

Opening an audio preview from the All files view uses
the full authorized library queue.

Opening from Favorites only uses only favorited files
from that authorized library.

Apply to Music and Recordings.

Previous, Next, automatic advancement and system media
controls all use the same scoped playlist.

Queue scope survives leaving and returning to the
fullscreen preview through the playback indicator.

Revalidate every queued file's authorization without
expanding the queue.

The queue is a snapshot of the opening filter. Later
favorite changes update metadata but do not unexpectedly
rebuild or expand an active session. Reopening from the
library creates the corresponding newly filtered queue.

If the selected favorite no longer exists in the fresh
authorized favorite listing, show an error rather than
silently switching to the entire library.

Acceptance:
- All-files queue includes nonfavorite tracks.
- Favorites-only queue skips every nonfavorite track.
- Same behavior for Recordings.
- System Previous/Next respects the filter.
- Natural track completion respects the filter.
- Returning via the header indicator retains queue scope.
- Opening from All files again restores the full queue.
- Empty favorites cannot accidentally play all files.
- Different libraries never share a queue.

#### Additions to AUTHN-327 — Persistent web audio

Implement the same opening-filter playback queue for
the future persistent web audio controller.

Use audio elements for music and recordings and video
elements for photo-library videos.

Keep audio and video Media Session ownership mutually
exclusive.

Support platform-native audio routing and system artwork
where browser APIs permit.

Keep photo videos preview-scoped, with supported browser
Picture-in-Picture behavior and explicit session cleanup.

Safari automatic PiP and remote video playback may
depend on browser settings and user interaction.

Batch 79 implements native source and build configuration.
Physical-device AirPlay, PiP and receiver compatibility
are not yet verified.

Production remains version 1.9.12.
The next release checklist must retain all previous
acceptance items and include the new playback tests.


### 9 December — Finder two-phase upload implementation

AUTHN-328 implementation advanced.

Known-length and chunked PUT request bodies are now
received outside the shared mutation queue.

Implemented:
- Serialized authorization and destination preflight.
- Concurrent bounded upload reception.
- Existing private unlinked-file buffering.
- Local disk capacity reservation.
- Four concurrent admitted PUTs per mount.
- Same-destination concurrent PUT exclusion.
- Destination, revision, authorization and lock
  revalidation before committing.
- Incomplete and disconnected request rejection.
- Retained atomic upstream writes and batching.
- Local-only Finder metadata.
- Temporary handle and reservation cleanup.
- Cache invalidation on rejected PUT preflight.

Batch 80 passed all seven new concurrency tests.
Batch 80A restored the previously failing volume-icon
regression without changing its test expectations.

The complete desktop suite now passes all 33 tests.

The real tagless MP3 fixture verifies:
- MPEG audio without optional ID3 tags.
- Finder upload into an untyped library.
- Automatic Music library classification.
- Subsequent upload into the specialized Music library.
- Continued visibility in ordinary account listings.
- Continued visibility in restricted Finder listings.
- Exact original downloaded bytes.
- Correct audio/mpeg media content type.
- HTTP byte-range audio streaming.
- Anonymous media access denial.

Batch 80A initially failed the new test because the
test incorrectly expected Finder responses to include
ordinary account breadcrumbs. Both uploads had already
committed successfully before that assertion.

Batch 80B corrects the test contract without changing
the server runtime or expanding Finder metadata access.

The original disappearing MP3 remains unexplained.
The anonymous Finder log cannot identify which request
belonged to the user's MP3. Do not treat this regression
test as proof of the original disappearance's cause.

Mounted Finder performance and stability still require
acceptance testing after the next release.

The four filtered audio queue tests, TypeScript, Swift
syntax checks and Expo video configuration previously
passed Batch 79.

Keep implementing the outstanding tasks before release:
- AUTHN-327 persistent web audio and Safari artwork.
- AUTHN-322 independent persistent navigation.
- AUTHN-323 standalone sharing.
- LiveContainer Photos sharing.
- AUTHN-320 verified Electron bundle updates.
- Previously queued distribution and library features.

No production data or routing was changed.


### 9 December — Persistent account-scoped web audio

AUTHN-327 implementation advanced.

The web dashboard now owns a persistent audio controller
above individual account navigation routes.

Music and Recordings in ordinary personal libraries
share one persistent audio element and controller.

Implemented:
- Playback survives unmounting individual library viewers.
- Account-scoped controller ownership.
- All-files and favorites-only playback queues.
- Same-element previous/next and automatic advancement.
- Preserve playhead when reopening the active track.
- Active-only header playback indicator.
- Return to the originating library and fullscreen preview.
- Media Session title, artist, album and artwork.
- Authenticated artwork bytes represented by data/blob URLs.
- Explicit audio element title for Safari Now Playing.
- System playback, seeking and track navigation actions.
- Five-minute paused media-session expiry.
- Background timer reconciliation on browser focus.
- Current-account and library revalidation every 15 seconds.
- Revalidation before advancing to another track.
- Preserve queue membership while refreshing file metadata.
- Stop and clear after authorization or account changes.
- Stop on pagehide, logout and account deletion.
- Local preview-scoped fallback for protected folders and
  app-container media.
- Selected photo video takes ownership from persistent audio.
- Explicit video pause/PiP cleanup on preview unmount.

Added eight web audio controller regression tests.

Safari and Chromium real media playback, system artwork,
AirPlay, background throttling and actual audio routing
still require browser/device acceptance.

The browser may suspend JavaScript or reject autoplay.
Do not claim guaranteed background execution or exact
paused-media expiry while the page is suspended.

The periodic authorization check fails closed if access
cannot be confirmed. Existing authenticated media endpoint
checks remain unchanged.

No public artwork or media URLs were introduced.

Still outstanding:
- Web photo-video Media Session and PiP controls.
- AUTHN-322 persistent independent navigation.
- AUTHN-323 standalone sharing.
- LiveContainer Photos sharing.
- AUTHN-320 verified Electron dashboard bundle updates.
- Remaining earlier queued tasks.

Batch 80B confirmed:
- 33 desktop regressions passed.
- Six targeted API regressions passed.
- Four filtered audio queue tests passed.
- Native TypeScript passed.
- Valid tagless MP3 files persisted through Finder upload,
  listing, download and byte-range audio streaming.

No production data or routing was changed.


### 9 December — Web video playback and media ownership

Batch 81 passed all 12 playback and queue tests
and TypeScript validation.

Batch 82 extends AUTHN-327 and the fullscreen video task.

Implemented:
- Exclusive account-scoped preview media ownership.
- Starting persistent audio releases an old video session.
- Opening a selected video releases persistent audio.
- Releasing an old preview cannot clear newer media controls.
- Preview-scoped local audio also participates in ownership.
- Video system title and poster artwork.
- Video play, pause, stop and seek system actions.
- Explicit Picture-in-Picture button where supported.
- Best-effort automatic PiP on page visibility changes.
- Safari video route picker and supported remote playback.
- Audio route picker using the actual HTMLAudioElement.
- Video authorization revalidation every 15 seconds and
  when returning to the foreground.
- Stop and clear after access is revoked.
- Account changes stop and release preview media.
- Close or leave the selected video preview: pause,
  exit PiP, remove media source and clear system controls.
- Protected or hidden previews retain local-only playback.
- Protected previews pause when the document becomes hidden.
- Filename updates preserve the video playhead.

Added four account media ownership/authorization tests
and four video system-control tests.

Physical Safari, Chromium and Electron acceptance remains
required. Browser automatic PiP is best effort; browser
permission, user activation, page suspension, background
throttling and receiver capabilities may limit it.

No public protected-media URL, credential-bearing query
parameter or server authorization change was introduced.

Continue AUTHN-322 independent persistent navigation,
AUTHN-323 standalone sharing, LiveContainer Photos
sharing, AUTHN-320 verified Electron bundle updates and
the remaining previously queued work.

The next release checklist must include all previous
1.9.12 acceptance items, the native playback additions
and the web media additions.

Production remains synchronized at version 1.9.12.


### 9 December — Independent native tab navigation

Batch 82 passed 20 media and queue tests,
33 desktop regressions and TypeScript.

Batch 83 advances AUTHN-322.

Implemented:
- Five independent native primary-tab route stacks.
- Resume previous bottom-tab navigation.
- Retain ordinary primary page components while inactive.
- Independent native Back and dismiss ownership.
- Reject stale inactive-tab navigation callbacks.
- Explicit sidebar and deep-link destinations.
- Session-bound navigation state.
- Reset navigation on account/security transitions.
- Discard transient device authorization reviews.
- Preserve the Files stack owner and transfer controller.
- Shared-upload refresh instead of resetting Files.
- Retain the verified ordinary folder prefix.
- Revoke secure-folder grants on tab departure.
- Revalidate folder ancestry, identity and visibility
  before restoring ordinary folder locations.
- Do not retain protected/unknown folder previews
  or blindly restore app-container contents.
- Gate direct inactive native modals.
- Preserve the separate persistent audio controller.

Added ten pure native navigation regressions.

Important implementation limitation:
The inactive Files stack retains navigation descriptors,
not its mounted private content views. Files contents
are reconstructed after secure-scope reset and fresh
authorization on reactivation. Consequently, Files
scroll position, transient filters and editor state
are not yet guaranteed to survive switching tabs.

Sensitive secondary screen content is not retained
while its owning primary tab is inactive.

This is a security-conscious first implementation,
not full acceptance of every navigation persistence
requirement.

Actual react-native-screens tab lifecycle, native
modal behavior, hardware Back and secure-folder
transitions require installed-device acceptance.

Outstanding:
- Web and Electron independent tab navigation.
- Further safe Files UI-state persistence.
- AUTHN-323 standalone sharing.
- LiveContainer Photos sharing.
- AUTHN-320 verified Electron bundle updates.
- All other previously queued work.

Production remains synchronized at version 1.9.12.


### 9 December — Persistent web and Electron navigation

Batch 83 passed all 30 native navigation and playback
tests plus TypeScript validation.

Batch 84 advances AUTHN-322 for web and Electron.

Implemented:
- Independent session-scoped primary-tab route memory.
- Restore the previous route when selecting a bottom tab.
- Same-tab selection retains its nested route.
- Preserve explicit ordinary link and browser history behavior.
- React Activity retention for Mail, Devices and Apps roots.
- Disconnect retained-screen effects while inactive.
- Preserve Mail local component state during tab changes.
- Close inactive Mail dialogs and restore their lifecycle.
- Prevent hidden Mail callbacks changing another tab's URL.
- Synchronize nested file and message history with the router.
- Remember ordinary file folders only after authorized listing.
- Revalidate remembered folder visibility before restoration.
- Reject protected, hidden or unavailable restored folders.
- Preserve existing secure-folder departure requests.
- Clear saved routes on account/security transitions.
- Retain account-scoped persistent audio independently.

Added eight web navigation model regressions.

Navigation retention is in memory only. Full browser reload,
account change or process termination does not retain history.

Files ordinary routes are restored, but the page is currently
reconstructed after authorization. Scroll position, filters
and unsaved editor state are not yet guaranteed to persist.

Sensitive secondary screen content is not retained while
inactive. Their applicable ordinary route descriptors may
be restored with fresh authorization.

Actual React Activity behavior, browser Back/Forward,
dialog lifecycle and desktop navigation require acceptance.

Outstanding:
- Further safe Files UI-state persistence on all platforms.
- AUTHN-323 standalone sharing.
- LiveContainer Photos sharing.
- AUTHN-320 verified Electron bundle updates.
- Previously queued distribution and library features.

Do not mark all navigation requirements complete until
the remaining Files UI state and device acceptance pass.

Production remains synchronized at version 1.9.12.


### 9 December — Photos providers and sideload signing

Batch 84 passed all 38 navigation and playback
tests plus TypeScript. React 19.3.0 supports Activity.

Batch 85 advances AUTHN-323 and Photos sharing.

Photos provider changes:
- Try multiple distinct advertised concrete formats.
- Retain the abstract media type as a fallback.
- Limit representation attempts.
- Try in-place image and video file representations.
- Copy temporary URLs before provider callbacks return.
- Preserve security-scoped file access.
- Preserve regular-file, symlink and size validation.
- Preserve existing Data and UIImage fallback behavior.
- Preserve the existing first-attempt Files/audio path.
- Preserve automatic sharing presentation and existing
  Expo parent-app handoff.
- Supply preferred media type to the existing URL copy
  fallback when filename extension information is missing.

These changes address a concrete provider-selection
weakness. LiveContainer Photos compatibility is not
yet established on an installed device.

Standalone sideload signing:
- Final signed-app audit now checks both code signatures
  and both embedded provisioning profiles.
- Missing or incompatible configuration is reported as
  a nonzero exit status.
- Added read-only-by-default signing configuration helper.
- An explicitly chosen dedicated X-Center ID App Group
  must be provisioned for both app and extension.
- The helper checks target bundle identities and teams.
- It can align both staging Info.plist values before
  final signing when explicitly requested.
- It does not change entitlements, sign an application,
  grant sandbox access, or install anything.
- It refuses generic SideStore, AltStore or LiveContainer
  group identifiers and wildcard group permissions.

Eight signing configuration regression tests added.

Standalone sharing remains blocked if the actual signing
process cannot provision a common dedicated App Group.

A final signed .app or IPA containing the signing
entitlements is still needed for a definitive diagnosis
of the user's sideload configuration.

No private attachment is redirected into a generic
sideload-manager shared container.

No production data or routing was changed.

Outstanding:
- Installed-device sharing acceptance.
- AUTHN-320 verified Electron dashboard bundle updates.
- Further safe Files UI-state persistence.
- Previously queued distribution and library features.

Do not prepare the next release until outstanding
implementation work has been reviewed.


### 9 December — Verified Electron bundle foundation

Batch 87 advances AUTHN-320 without activating a
local dashboard or changing production routing.

Implemented:
- Versioned static dashboard manifest validation.
- Detached Ed25519 signature verification.
- Verification against an explicitly supplied trusted key.
- SHA-256 and exact-length asset verification.
- Numeric stable-release version comparison.
- Strict static asset path allowlist.
- Traversal and platform-specific unsafe path rejection.
- Case-insensitive duplicate asset rejection.
- File/directory collision rejection.
- Bounded manifest, asset and cumulative bundle sizes.
- Immutable validated manifest descriptors.

All 18 new bundle security regressions and the complete
desktop test suite passed.

Still required:
- Trusted release signing and public-key provisioning.
- Reproducible manifest generation from web exports.
- Packaged initial dashboard bundle.
- Bounded authenticated-origin update retrieval.
- Complete verification before atomic activation.
- Persistent last-known-good bundle and recovery.
- Downgrade and same-version conflict policy.
- Secure same-origin Electron runtime integration.
- Service worker and stale-cache lifecycle management.
- Preserve existing authentication and Finder behavior.
- Packaging, cross-platform and installed-app acceptance.

No production signing key was created.
Test signing keys are ephemeral and remain in memory.

The new module is not yet connected to Electron runtime
or production deployment.

Provisional limits must be checked against the actual
dashboard export before release integration.

Production remains synchronized at version 1.9.12.


### 9 December — Bundle generation and update selection

Batch 88 passed 28 bundle security and generation tests
and all 61 desktop regressions.

Actual export verification initially refused the
Expo-generated root metadata.json file.

Batch 89:
- Validates the existing Expo metadata JSON.
- Allows the exact root metadata.json filename.
- Retains rejection of unrelated root JSON files.
- Completes full export verification with an ephemeral
  Ed25519 signature and per-file SHA-256 checks.
- Selects the newest compatible verified local bundle.
- Prefers the active bundle when identical releases exist.
- Retains a verified baseline on same-version conflicts.
- Rejects ambiguous cached releases without a baseline.
- Preserves newer local bundles when hosted is older.
- Rejects incompatible hosted manifests.
- Implements high-water downgrade and substitution checks.
- Allows recovery of the identical previously verified release.
- Separates download decisions from actual activation.

The 16 additional regression tests and the complete
desktop suite passed.

Important limitations:
- Selection inputs must come from trusted verification.
- Persistent high-water storage is not implemented yet.
- Hosted candidates require complete staged verification.
- Conflicting same-version manifests are not automatically
  ordered by Git revision or timestamp.
- Independent same-version web revisions require a signed
  monotonic release-sequence policy before automatic updates.
- The API and desktop protocol values remain provisional.
- Existing export validation uses a synthetic source revision.

Still required:
- Managed local storage and bounded download.
- Atomic activation and last-known-good recovery.
- Persistent downgrade protection.
- Trusted signing-key provisioning and release publication.
- Packaged initial dashboard bundle.
- Authoritative backend compatibility negotiation.
- Same-origin Electron runtime integration.
- Preserve unsaved edits and active user operations.
- Cross-platform packaging and authentication acceptance.

No production key was generated.
No Electron runtime behavior was changed.
No production deployment was performed.


### 9 December — Managed Electron dashboard bundle storage

Batch 89 passed:
- 44 dashboard bundle regressions.
- 77 complete desktop regressions.
- All 37 exported asset integrity checks.
- Total verified export size of 6,017,682 bytes.

Batch 90 extends AUTHN-320.

Implemented:
- Content-addressed managed bundle storage.
- Private staging directories and file permissions.
- Manifest signature and compatibility validation
  before requesting assets.
- Verification of incoming asset bytes.
- Complete revalidation of staged files.
- Atomic staging-directory publication.
- Separate staged, trial and confirmed activation states.
- Atomic persistent activation state replacement.
- File flushing before publication.
- Serialized operations within one store instance.
- Persistent high-water downgrade protection.
- Explicit trial confirmation and rejection.
- Recovery after an unconfirmed trial.
- Previous confirmed bundle retention.
- Verified recovery from a corrupted active bundle.
- Refusal to silently reset malformed activation state.
- Bounded cached asset reads.
- Cached symlink and unsafe identity rejection.

Added 17 managed storage regressions.

Implementation limitations:
- The asset reader is an injected interface, not yet
  the bounded HTTPS transport implementation.
- This module is not connected to Electron runtime.
- Trial confirmation must be gated by genuine runtime
  health and authentication checks during integration.
- The store assumes one trusted desktop main-process
  owner and application-managed storage.
- Existing Electron single-instance protection must
  remain in place.
- Local permissions do not defend against an attacker
  already controlling the same OS user account.
- Windows directory fsync is not available through
  the current portable implementation.
- Power-loss durability requires platform validation.
- Cache garbage collection and global storage quotas
  remain outstanding.
- Corrupt existing content-addressed directories are
  refused, not automatically overwritten.
- Same-version independent web revision sequencing
  remains outstanding.

Still required:
- Trusted-origin bounded HTTPS transport.
- Signed release sequence and compatibility contract.
- Production signing and publication infrastructure.
- Packaged initial verified dashboard.
- Cache repair and retention policy.
- Secure HTTPS-origin-preserving Electron integration.
- Service worker lifecycle and static asset isolation.
- Unsaved-edit and active-operation protection.
- Installed-app and authentication acceptance.

No production signing key was generated.
No Electron runtime behavior was changed.
No production deployment was performed.


### 10 December — Trusted HTTPS desktop bundle transport

Batch 90 passed all 17 managed storage regressions,
61 dashboard bundle regressions and 94 desktop tests.

Batch 91 advances AUTHN-320.

Implemented:
- Fixed trusted HTTPS update origin.
- Dedicated static update endpoint namespace.
- Exact response URL and HTTP status validation.
- Redirect rejection.
- Credential-free update requests.
- Explicit manifest and asset size restrictions.
- Bounded streaming response consumption.
- Content-length and exact asset-size verification.
- Refusal of unexpected content encodings.
- Per-request and whole-update abort deadlines.
- Caller-controlled cancellation.
- Content-addressed detached signature retrieval.
- Manifest verification before asset retrieval.
- Compatibility, downgrade and conflict decisions
  before downloading release assets.
- Per-asset cryptographic integrity verification.
- Integration with managed atomic bundle staging.
- Interrupted download cleanup.
- No automatic trial activation or renderer reload.

Added 20 HTTPS transport regression tests using
synthetic responses and ephemeral test keys.

Implementation decisions:
- Request timeout: 20 seconds.
- Overall update deadline: 120 seconds.
- Assets retrieved sequentially.
- No credentials, account cookies or authentication
  headers are required for static release downloads.
- Immutable release URLs use the SHA-256 digest of
  the exact signed manifest bytes.

Proposed endpoint contract:
- /desktop-bundles/current/manifest.json
- /desktop-bundles/releases/<digest>/manifest.sig
- /desktop-bundles/releases/<digest>/web/<asset>

The endpoint contract has not been deployed.
No real HTTPS connection was made by these tests.

The transport assumes a trusted main-process caller
supplies the verified compatible local baseline and
the authoritative runtime compatibility metadata.
The current protocol metadata is still provisional.

Storage and activation decisions remain independent.
Runtime integration must recover and select a verified
local baseline before invoking the transport.

The native fetch implementation supplies production
TLS validation and abort behavior. Real network
timeouts, proxy behavior and production response
headers still require integration validation.

Still required:
- Signed independent web release sequencing.
- Authoritative backend compatibility negotiation.
- Production signing and public-key provisioning.
- Immutable release publication and endpoint serving.
- Cache repair, quotas and garbage collection.
- Packaged initial verified dashboard.
- HTTPS-origin-preserving Electron integration.
- Service worker and stale-cache isolation.
- Safe activation and runtime health confirmation.
- Cross-platform authentication and packaging tests.

No production signing key was created.
No Electron renderer behavior was changed.
No production deployment was performed.


### 10 December — Signed independent web release sequencing

Batch 91 passed all 20 HTTPS transport regressions,
81 dashboard bundle regressions and 114 desktop tests.

Batch 92 applied the manifest, generator and selection
changes but stopped at an overly broad patch assertion
in the persistent state migration.

Batch 92A resumed from the verified partial checkpoint
and completed the implementation without reverting
previously successful changes.

Implemented:
- Versioned format 2 dashboard bundle manifests.
- Mandatory signed positive integer release sequence.
- Separate marketing-version and web-revision ordering.
- Deterministic generation with explicit sequence metadata.
- Compatibility checks independent of release order.
- Higher same-version sequences eligible for updates.
- Lower same-version sequences cannot replace newer ones.
- Equal version and sequence with different manifest
  digests remain a security conflict.
- Persistent activation state format 2.
- Persistent high-water protection includes the sequence.
- Same-version last-known-good recovery.
- Transport and storage support for independent web
  revisions without desktop version increments.
- Actual export integrity validation with the new format.

Added 13 sequence-related regressions.
All bundle and desktop regression commands passed.

Implementation decisions:
- Semantic marketing version is the primary ordering key.
- Release sequence orders revisions within that version.
- Each new marketing version may start at sequence 1.
- Sequence values are integers between 1 and 2147483647.
- Git timestamps and commit hashes are not ordering keys.
- Different manifests cannot reuse the same version
  and sequence.
- Release sequence allocation must be serialized by the
  trusted publication process, not generated from an
  arbitrary machine clock.
- All packaged and hosted copies of one release identity
  must reference the same canonical signed manifest.

The previous manifest and activation-state formats were
development-only and have not been shipped or deployed.
Format 1 is explicitly rejected; there is no established
production migration requirement.

No existing desktop user data or account session storage
is removed by this change.

Still required:
- Trusted release sequence allocation and publication.
- Authoritative backend compatibility negotiation.
- Cache quotas, garbage collection and corruption repair.
- Production signing and trusted public-key provisioning.
- Immutable release endpoint serving.
- Packaged initial verified dashboard.
- HTTPS-origin-preserving Electron runtime integration.
- Service worker and stale-cache isolation.
- Safe activation and runtime health confirmation.
- Cross-platform packaging and authentication tests.

The actual export test uses synthetic revision metadata
and an ephemeral in-memory signing key.

No production signing key was generated.
No Electron renderer behavior was changed.
No production deployment was performed.


### 10 December — Managed bundle cache maintenance

Batch 92A completed the release sequence migration.
All 94 bundle regressions and 127 desktop tests passed.
All 37 existing web export assets passed verification
using manifest format 2 and ephemeral signing.

Batch 93 implemented cache maintenance and repair.
29 of 30 managed storage regressions passed.

The abandoned staging cleanup test failed because
the generated directory recognition expression did
not recognize the expected staging directory name.

Batch 93A corrects the staging directory matcher.
The expression uses an explicit literal-dot character
class to avoid Python-to-JavaScript escaping ambiguity.

The matcher was checked against valid names, invalid
names, unrelated paths and 20 actual mkdtemp names.

All requested regression commands passed after
the correction.

Implemented:
- Explicit managed cache maintenance.
- Automatic admission checks before asset retrieval.
- Two additional unreferenced cached release limit.
- Default 2 GiB logical managed-cache byte budget.
- Configurable lower quota for isolated tests.
- Preserve confirmed active and previous releases.
- Preserve pending trials and high-water identity.
- Retain the high-water bundle when available.
- Bounded inventory and tree inspection.
- No symlink traversal during logical byte accounting.
- Refuse unsafe top-level bundle directories.
- Remove recognized abandoned staging directories.
- Preserve unrelated or unrecognized cache entries.
- Reject updates when protected releases prevent
  satisfying the cache quota.
- Verified reuse of existing valid cached releases.
- Repair corrupt unreferenced content-addressed bundles.
- Require recovery before repairing referenced bundles.
- Preserve downgrade protection during repair.
- Prevent malformed state from triggering collection.

Ten additional cache maintenance regressions are
included in the managed storage suite.

Implementation decisions and limitations:
- The cache limit measures logical managed-file bytes,
  including manifest and signature files, rather than
  physical disk allocation or filesystem overhead.
- Unknown entries are preserved and excluded from quota.
- Directory modification time controls eviction recency,
  never release version ordering.
- Protected bundles take precedence over the quota.
- The cache assumes one trusted desktop main-process
  owner with Electron single-instance protection.
- Running downloaded dashboards must remain referenced
  as active or trial bundles before maintenance runs.
- Packaged assets remain outside the downloaded cache.
- Startup recovery must precede repair of corrupted
  referenced bundles.
- Explicit maintenance must run even when no new
  update needs downloading.
- Same-OS-user filesystem compromise remains outside
  the current security model.
- Cross-platform filesystem behavior and power-loss
  durability still require installed-app validation.

Still required:
- Authoritative backend compatibility negotiation.
- Trusted signing-key provisioning.
- Canonical release sequence allocation and publication.
- Immutable bundle endpoint serving.
- Packaged initial verified dashboard.
- HTTPS-origin-preserving Electron runtime integration.
- Service worker and stale-cache isolation.
- Safe activation and runtime health confirmation.
- Authentication and cross-platform acceptance.

No production signing key was generated.
No Electron renderer behavior was changed.
No production deployment was performed.


### 10 December — Backend desktop bundle endpoint contract

Batch 93A passed all 30 storage regressions,
104 bundle regressions and 137 desktop regressions.

Batch 94 advances AUTHN-320.

Implemented:
- Explicit backend dashboard API protocol constant.
- Independent public compatibility endpoint.
- Strict desktop compatibility response validation.
- Credential-free bounded compatibility retrieval.
- Dedicated backend desktop-bundle namespace.
- Exact trusted forwarded-origin routing.
- Optional dedicated public release storage root.
- No fallback to ordinary user or account storage.
- Current manifest byte-for-byte delivery.
- Content-addressed detached signature delivery.
- Content-addressed release asset delivery.
- Exact raw-path and canonical encoding validation.
- Manifest membership and asset integrity checks.
- Refusal of unsafe paths and symlinked assets.
- Binary attachment responses with nosniff and CSP.
- No-store compatibility and current-manifest responses.
- Immutable cache directives for fixed release resources.
- Bounded request concurrency and file sizes.
- GET and HEAD support without mutation endpoints.

Added ten loopback HTTP backend regression tests
and four desktop compatibility regression tests.

All requested regression commands passed.

Implementation decisions and limitations:
- Dashboard API protocol 1 establishes the initial
  explicit contract; future incompatible API changes
  must increment it.
- Complete client/backend compatibility acceptance
  remains necessary before release.
- The release storage root must contain only dedicated
  public release material.
- Release endpoints are disabled unless an explicit
  AUTHNJS_DESKTOP_BUNDLE_ROOT is configured.
- The compatibility endpoint remains independently
  available on the configured trusted account origin.
- Server delivery verifies manifest identity, asset
  membership, length and hashes.
- Production signing and full manifest verification
  are responsibilities of the publication pipeline
  and desktop trust verifier.
- Server delivery does not establish a signing trust
  root or independently verify Ed25519 signatures.
- Publication must verify signatures and all assets
  before atomically updating the current manifest.
- The desktop compatibility retrieval method is not
  yet connected to startup or activation decisions.
- No offline compatibility assumption was introduced.
- Nginx forwarding, compression behavior, actual TLS
  and full account-server integration require testing.
- The backend endpoint tests use an isolated loopback
  HTTP server, not the running production account server.

Proposed dedicated release directory layout:
  current/manifest.json
  releases/<digest>/manifest.json
  releases/<digest>/manifest.sig
  releases/<digest>/web/<asset>

Still required:
- Trusted signing-key provisioning.
- Canonical release sequence allocation.
- Atomic signed release publication.
- Deployment and reverse proxy integration.
- Packaged initial verified dashboard.
- Authoritative compatibility negotiation at startup.
- HTTPS-origin-preserving Electron runtime integration.
- Service worker and stale-cache isolation.
- Safe activation and runtime health confirmation.
- Authentication and cross-platform acceptance.

No production signing key was generated.
No Electron renderer behavior was changed.
No production deployment was performed.


### 10 December — Canonical signed desktop bundle publication

Batch 94 passed ten backend endpoint regressions,
108 bundle regressions and 141 desktop regressions.

Batch 95 advances AUTHN-320.

Implemented:
- Canonical release publication module.
- Explicit isolated publication root.
- Independently supplied trusted signing public key.
- Serialized publication using a directory lock.
- Signed release inventory validation.
- Duplicate version/sequence conflict rejection.
- Sequence allocation from immutable release history.
- Refusal of marketing-version downgrades.
- Recovery-safe allocation after an interrupted
  current-manifest pointer switch.
- Reproducible export manifest generation.
- Detached Ed25519 signing.
- Independent signature trust verification.
- Source asset revalidation before copying.
- Complete staged release verification.
- Immutable content-addressed release publication.
- Atomic current-manifest replacement.
- File and supported directory flushing.
- Preservation of previous published releases.
- Failure cleanup for owned staging directories.
- Refusal to silently delete unknown or abandoned
  publication inventory entries.

Added twelve publication regression tests.

The actual existing dashboard export was also signed,
published into an isolated temporary directory and served
through the new backend endpoint implementation.

Every delivered asset passed signature-associated
SHA-256 and length verification.

Implementation decisions and limitations:
- The publication module receives its key material from
  a trusted release operator or future signing runner.
- No production private key is generated, embedded,
  committed, printed or provisioned by this batch.
- The publication root must be dedicated and writable
  only by the trusted publication process.
- The backend should receive read-only access.
- The publication lock is not automatically broken.
  Crash recovery requires verifying that no publisher
  remains active before an operator removes a stale lock.
- Unknown release inventory entries require inspection.
- Historical manifest identities and signatures are
  verified during sequence allocation; historical assets
  are fully verified when inspected with verifyAssets.
- Repeating a publication allocates a new sequence.
  Installer builds must instead reuse its canonical
  signed artifact without republishing.
- Old immutable releases are not automatically deleted.
  Server-side retention policy remains outstanding.
- Signing trust rotation has not been established.
- The module is not yet a production CLI or CI job.
- The current-pointer switch must ultimately be coordinated
  with the ordinary web export and API deployment.
- Filesystem power-loss guarantees require platform checks.
- Production reverse proxy, TLS and concurrent response
  lifetime enforcement require integration validation.

The integration test used loopback HTTP, synthetic source
revision metadata and an ephemeral in-memory signing key.
Its temporary publication directory was removed afterward.

Still required:
- Production signing key provisioning and trust embedding.
- Production release CLI and coordinated deployment.
- Canonical packaged initial dashboard integration.
- Authoritative compatibility negotiation at startup.
- HTTPS-origin-preserving Electron runtime integration.
- Service worker and stale-cache isolation.
- Safe activation and runtime health confirmation.
- Cross-platform packaging and authentication acceptance.

No Electron renderer behavior was changed.
No production deployment was performed.


### 10 December — Canonical packaged dashboard preparation

Batch 95 passed twelve publication regressions,
120 bundle and publication regressions,
153 desktop regressions and ten backend endpoint tests.

All 37 actual export assets were signed, published,
delivered over loopback HTTP and independently verified.

Batch 96 advances AUTHN-320.

Implemented:
- Dedicated packaged dashboard verification module.
- Explicit desktop dashboard protocol constant.
- Independent trusted public-key verification.
- Exact canonical release identity checks.
- Expected desktop marketing-version enforcement.
- Optional authoritative API compatibility checks.
- Complete verification before exposing a candidate.
- Per-read asset integrity verification.
- Immutable validated manifest descriptors.
- Defensive copies of signed identity buffers.
- Strict manifest membership enforcement.
- Bounded reads and symlink rejection.
- Canonical package preparation tool.
- Copy only signed release assets.
- Preserve exact manifest bytes and signature.
- Reverify the resulting packaged copy.
- Refuse overwrite of existing preparation output.
- Prepare the same signed release for all four
  supported desktop build targets.
- Add runtime verification, storage, transport and
  selection modules to desktop packaging allowlist.
- Keep publication and signing tools build-time only.

Added thirteen packaged dashboard regression tests.

The actual existing dashboard export was also
prepared into four isolated platform directories.
Each retained the same canonical signed identity.

Implementation decisions and limitations:
- Package preparation consumes an existing signed
  release instead of creating another release.
- The packaged dashboard marketing version must
  match the desktop installer version.
- Newer downloaded dashboards may subsequently
  use a different compatible marketing version.
- Desktop dashboard protocol 1 is the initial
  explicit desktop runtime contract.
- The trusted public key is explicitly supplied.
- A public key shipped beside an untrusted bundle
  is not sufficient to establish production trust.
- Production public-key embedding remains required.
- The package preparation output is not yet attached
  as an Electron extraResources directory.
- Actual installed-app resource verification and
  CI artifact distribution remain outstanding.
- The current preview workflow is unchanged.
- No installer binaries were built by this batch.
- Runtime verification rejects incompatible API
  protocols when authoritative metadata is supplied.
- Offline compatibility and online negotiation are
  responsibilities of the future runtime controller.
- Package preparation assumes an isolated build
  workspace with a single trusted writer.

Still required:
- Trusted production public-key embedding.
- Production signing and coordinated release CLI.
- Canonical release artifact distribution to CI.
- Mandatory verified resources for release installers.
- Verification of resources inside packaged apps.
- Startup compatibility negotiation.
- Safe activation and last-known-good runtime control.
- HTTPS-origin-preserving dashboard serving.
- Service worker and stale-cache isolation.
- Authentication and installed-app acceptance.

The actual export integration test used ephemeral
signing keys and synthetic revision metadata.
It did not produce production release artifacts.

No production signing key was generated.
No Electron renderer behavior was changed.
No production deployment was performed.


### 10 December — Desktop dashboard runtime controller

Batch 96 passed thirteen package preparation regressions,
166 desktop tests and ten backend endpoint tests.

All four isolated platform package inputs contained
37 verified assets with identical canonical identities.

Batch 97 advances AUTHN-320.

Implemented:
- Trusted main-process startup controller.
- Verified packaged dashboard discovery.
- Independent backend API compatibility negotiation.
- Compatible packaged and recovered active selection.
- Refusal of conflicting release identities.
- Startup cache maintenance.
- Verified hosted update staging.
- Per-read integrity verification for cached candidates.
- Explicit unconfirmed trial activation.
- Persistent trial confirmation and rejection.
- Verified fallback selection.
- Recheck backend compatibility before trial activation.
- Recheck backend compatibility before confirmation.
- Prevent stale fallback after backend protocol changes.
- Suppress automatic repetition of unsuccessful trials.
- Preserve eligibility of later signed releases.
- Refuse bypass of malformed persistent activation state.
- Serialize controller operations.
- Prevent repeated startup initialization.
- Include runtime controller in packaging allowlist.

Added fifteen runtime controller regression tests.

Implementation decisions and limitations:
- The controller is not yet attached to Electron.
- It does not intercept requests or render any dashboard.
- Update checks currently run during startup preparation.
  The final integration should avoid unnecessary startup
  delays and handle long downloads without disrupting UI.
- Unavailable compatibility does not establish that the
  device is offline or that the live backend is compatible.
- A verified packaged candidate may be returned separately
  for future strictly offline rendering.
- Confirmed cached offline startup selection and offline
  API isolation still require integration.
- The current persistent store recovery implementation
  can clear references to incompatible cached releases.
  Backend protocol transition handling requires review.
- Failed high-water identities are not automatically
  retried; explicit repair and retry remain outstanding.
- The controller exposes trial confirmation only as a
  trusted main-process operation.
- Genuine renderer health, authentication and navigation
  acceptance must precede trial confirmation.
- The runtime must never trust an unrestricted renderer
  IPC message as proof of health.
- No running dashboard is reloaded by this controller.
- Tests use isolated temporary stores, ephemeral signing
  keys and synthetic transport responses.

Still required:
- Same-origin local dashboard request handling.
- Service worker and stale-cache isolation.
- Actual Electron main-process integration.
- Offline behavior and compatibility enforcement.
- Runtime health and authentication acceptance.
- Trusted production public-key embedding.
- Production signing and coordinated release CLI.
- Canonical artifact distribution and installer resources.
- Cross-platform installed-app verification.

No production signing key was generated.
No Electron renderer behavior was changed.
No production deployment was performed.


### 10 December — Verified same-origin dashboard routing

Batch 97 passed fifteen runtime controller regressions,
181 desktop regressions and ten backend endpoint tests.

Batch 98 advances AUTHN-320.

Implemented:
- Dedicated verified local dashboard responder.
- Exact trusted HTTPS issuer restriction.
- Explicit dashboard SPA route allowlist.
- Top-level document navigation requirement.
- Supported Files navigation query parameters.
- Unknown and authentication-sensitive query rejection.
- Hosted authentication entry points.
- Network passthrough for account, API, OAuth,
  user-file and update-delivery routes.
- GET and HEAD restrictions.
- Signed static asset membership checks.
- Expo asset path encoding support.
- MIME type handling.
- Per-response cryptographic asset verification.
- No-store response cache policy.
- Existing frame denial and nosniff policy.
- Refusal of local dashboard service worker scripts.
- Fail-closed responses for corrupted signed assets.
- Missing-asset rejection for identified local referrers.
- Hosted fallback eligibility for unrelated static assets.
- Add responder to desktop runtime packaging allowlist.

Added nineteen same-origin routing regression tests.

The actual existing Expo export was independently
signed and prepared into an isolated temporary bundle.
Eligible local responses were verified byte-for-byte
against the signed asset descriptors.

Implementation decisions and limitations:
- The responder returns null for network passthrough.
  The Electron adapter must perform the real network
  request without recursively invoking its own handler.
- This module does not register a protocol handler.
- It does not change the Electron session or origin.
- Navigation metadata availability and semantics must
  be verified against the actual Electron version.
- Existing service worker registrations and HTTP cache
  isolation still require integration.
- Blocking new service worker script responses alone
  does not disable previously installed workers.
- Authentication pages remain hosted initially.
- Unlisted assets without an identified local referrer
  may pass through to the hosted server.
- Referrer-based missing-asset handling is not a
  security boundary or proof of document ownership.
- Mixed hosted/local document asset behavior needs
  real Electron acceptance testing.
- Local static responses do not implement partial
  range delivery. User-file media requests remain hosted.
- Cached offline rendering is not enabled.
- Live API compatibility can change after startup;
  the runtime contract and deployment coordination
  still need ongoing compatibility enforcement.
- Genuine WebAuthn, cookies, navigation and renderer
  health behavior have not been tested in Electron.

Still required:
- Electron protocol adapter and real request testing.
- Service worker and stale-cache isolation.
- Trusted main-process startup integration.
- Safe trial confirmation and failure recovery.
- Production signing and public-key provisioning.
- Canonical installer resource and CI integration.
- Coordinated production web and API deployment.
- Cross-platform installed-app acceptance.

No production signing key was generated.
No Electron protocol interception was enabled.
No production deployment was performed.


### 10 December — Ordinary Chromium network interception

Batch 99B established that Electron webRequest can
distinguish mainFrame from xhr requests.

The custom protocol fixture did not expose reliable
navigation metadata or produce Fetch.requestPaused
events during the experiment.

Batch 99C isolates the ordinary Chromium network stack
by removing custom protocol handlers from the probe.

The disposable loopback HTTP acceptance program passed:
- Chromium Fetch request interception.
- Main-frame and generic fetch distinction.
- Signed local document and static asset fulfillment.
- Original network continuation for API requests.
- Actual fixture cookie transmission.
- POST body preservation.
- Normal HTTP redirects.
- Hosted authentication asset separation.
- Subframe isolation.
- localStorage preservation.
- Renderer Node isolation.
- Explicit interception disposal.

The probe uses a test-only loopback-to-issuer mapping
for the existing signed dashboard responder.

It does not establish production HTTPS interception,
WebAuthn compatibility, actual account authentication
or production debugger lifecycle safety.

The previous adapter and production Electron main
process remain unchanged.

No production account data was opened.
No production signing key was generated.
No remote debugging port was opened.
No production deployment was performed.


### 10 December — Batch 100 milestone

X-Center ID reached its hundredth numbered development batch.

Batch 99C successfully established real Chromium Fetch
interception through the ordinary network stack.

Validated in an isolated loopback environment:
- Main-frame navigation and generic fetch distinction.
- Signed local dashboard and JavaScript fulfillment.
- Original network continuation for account API requests.
- Actual fixture authentication cookie transmission.
- POST body preservation.
- Normal HTTP redirects.
- Hosted authentication asset separation.
- Subframe isolation.
- localStorage preservation.
- Renderer Node isolation.
- Explicit interception disposal.

The milestone validation reran:
- Complete desktop regression suite.
- Backend desktop bundle endpoint tests.
- Dashboard playback and navigation regression tests.
- Dashboard TypeScript validation.
- iOS share group and signing regressions.
- Successful real Chromium network interception probe.
- Git whitespace validation.

AUTHN-320 implementation foundations:
- Signed release manifests and asset verification.
- Reproducible canonical export generation.
- Independent signed web revision sequencing.
- Compatible release selection.
- Managed storage and persistent rollback protection.
- Cache maintenance and corruption repair.
- Credential-free bounded HTTPS update transport.
- Independent backend compatibility endpoint.
- Immutable release delivery endpoints.
- Serialized atomic release publication.
- Canonical package preparation.
- Startup runtime controller.
- Verified local request responder.
- Experimental Electron interception implementations.

Architecture findings:
- Electron protocol handlers did not expose sufficient
  navigation metadata in the tested configuration.
- Electron webRequest distinguished mainFrame and xhr.
- Combining a custom protocol fixture with Chromium
  Fetch interception produced no paused request events.
- Chromium Fetch interception succeeded when using
  the ordinary network stack.

Remaining release blockers:
- Production-grade Chromium interception lifecycle.
- Document and frame ownership tracking.
- Concurrent navigation and cancellation safety.
- Debugger detachment and renderer crash recovery.
- Prevention of mixed hosted and local assets.
- Production HTTPS and WebAuthn acceptance.
- Safe service worker isolation.
- Runtime health confirmation and rollback.
- Offline behavior and compatibility enforcement.
- Trusted production public-key provisioning.
- Production signing and release CLI.
- Mandatory canonical installer resources.
- Cross-platform CI and installed-app acceptance.
- Coordinated production web, API and desktop deployment.

The experimental loopback probe is not a production
runtime implementation.

The production Electron main process remains unchanged.
No experimental interception is enabled in the live app.

No production signing key was generated.
No production account session was opened.
No production deployment was performed.
No commit or push was performed.

Continue from Batch 101 with production-grade request
interception lifecycle design and regression coverage.

Milestone achieved: 100 numbered batches.


### 10 December — Document ownership and navigation safety

Batch 100 completed successfully.

Milestone validation passed:
- 212 desktop regressions.
- 10 backend endpoint regressions.
- 38 playback and navigation regressions.
- 8 iOS share group regressions.
- Dashboard TypeScript validation.
- Real Chromium loopback interception acceptance.
- Git whitespace validation.

Batch 101 advances AUTHN-320:
- Independent document ownership state controller.
- Explicit main-frame and loader identities.
- Generation-specific navigation completion tokens.
- Pending, local and hosted ownership states.
- Late completion and cancellation rejection.
- Subframe isolation.
- Missing identity handling.
- Frame replacement and reset invalidation.
- Closed controller lifecycle.
- Fourteen document ownership regressions.

Added an independent instrumented copy of the successful
ordinary-network Chromium probe.

The probe captures Fetch, Network and Page event
identities, relative ordering, redirects and loader
correlation, including repeated same-URL navigations.

No request headers, cookies, bodies or query values
are included in the added ownership trace.

Implementation limitations:
- The pure ownership controller is not yet attached
  to Chromium events.
- The probe retains its original experimental
  localDocument boolean for baseline rendering.
- Fetch/Network event ordering is measured, not assumed.
- Ambiguous ownership is not permission to serve local
  assets; the future adapter must resolve or fail
  safely without mixing dashboard revisions.
- Main-frame replacement and debugger detachment need
  real integration coverage.
- Production HTTPS and WebAuthn remain unverified.

The production Electron main process is unchanged.
No production signing key was generated.
No production account session was opened.
No production deployment was performed.


### 10 December — Asynchronous Chromium request correlation

Batch 101 passed all fourteen document ownership
regressions and 226 desktop regressions.

Real Chromium instrumentation captured:
- Thirteen Fetch interception events.
- Thirteen matching Network metadata events.
- Twelve Network events delivered before Fetch.
- One JavaScript asset Fetch event delivered before
  its corresponding Network metadata.
- Network identity reuse across HTTP redirects.
- Distinct document loaders for successive
  navigations to the same URL.

Batch 102 advances AUTHN-320:
- Independent asynchronous request correlator.
- Support both Network-first and Fetch-first ordering.
- Exact Network and Fetch identity validation.
- Exact request URL, method and frame validation.
- Normalize observed Fetch/XHR classification difference.
- Return immutable verified document loader metadata.
- Validate redirect predecessor Fetch identity.
- Preserve loader and frame identity across redirects.
- Refuse ambiguous duplicate metadata.
- Refuse missing Network identities.
- Cancel pending correlations on terminal events.
- Bounded metadata lifetime and correlation timeout.
- Prevent immediate resurrection of timed-out requests.
- Bounded request inventory.
- Fail closed on inventory exhaustion.
- Explicit correlation shutdown.
- Sixteen independent correlation regression tests.

Added another isolated Chromium acceptance program
using the successful ordinary-network probe.

All intercepted fixture requests were correlated
with their real Chromium Network metadata.

Repeated same-URL navigations retained distinct
document loader identities.

Implementation decisions and limitations:
- The initial request-correlation timeout is one second.
- Metadata retention is thirty seconds.
- The initial inventory limit is 2048 entries.
- Capacity exhaustion closes the entire correlator
  instead of evicting potentially active identities.
- Terminal entries remain until their retention
  period expires.
- The live probe still uses the previous experimental
  localDocument boolean for response selection.
- The verified correlation results are not yet wired
  into the document ownership state controller.
- The production lifecycle must explicitly handle
  correlator closure, frame replacement, debugger
  detachment and renderer recovery.
- Long-lived requests, very large request bursts and
  cross-target Chromium events need further validation.
- The production main process remains unchanged.
- Production HTTPS and WebAuthn remain unverified.

No production signing key was generated.
No production account session was opened.
No production deployment was performed.


### 10 December — Integrated Chromium document ownership

Batch 102 passed sixteen correlation regressions,
242 desktop regressions and ten backend endpoint tests.

All thirteen intercepted Chromium fixture requests
were successfully correlated with Network metadata.

Batch 103 advances AUTHN-320:
- Connect verified loader correlation to the
  document ownership controller.
- Remove experimental localDocument boolean.
- Invalidate ownership before awaiting metadata.
- Generation-bound navigation completion checks.
- Refuse stale asynchronous navigation completion.
- Preserve hosted redirects, including redirects
  to otherwise eligible dashboard pages.
- Distinguish signed application assets from
  account and user-file resource requests.
- Verify document ownership again after asset I/O.
- Block ambiguous dashboard asset ownership.
- Block unsigned assets in verified local documents.
- Preserve original Chromium continuation for APIs.
- Explicit document ownership shutdown.

The isolated Chromium acceptance program passed
the previous network and correlation checks, plus:
- Hosted redirect to an eligible dashboard URL.
- Unsigned local-document asset blocking.
- No network fallback for the blocked asset.
- Verified document ownership decisions.

Implementation decisions and limitations:
- Redirected document requests remain hosted.
- The integration still uses an isolated loopback
  fixture, not the production HTTPS origin.
- Loader ownership is established before successful
  fulfillment to accommodate immediate asset requests.
- Browser document commit correlation, unexpected frame
  replacement and overlapping navigation acceptance
  require further integration testing.
- Debugger detachment and renderer crash recovery
  are not yet production-ready.
- The production Electron main process is unchanged.
- Production signing and deployment remain outstanding.

No production account session was opened.
No production signing key was generated.
No commit, push or deployment was performed.


### 10 December — Managed Chromium interception lifecycle

Batch 103 passed all 242 desktop regressions,
30 ownership and correlation regressions,
ten backend tests and the integrated Chromium probe.

Batch 104 advances AUTHN-320:
- Dedicated interception lifecycle controller.
- Explicit active, closed and failed states.
- Bounded outstanding request admission.
- Individual request watchdogs.
- Single terminal command enforcement.
- Reject duplicate outstanding request identities.
- Reject late response commands after invalidation.
- No automatic retry of uncertain terminal commands.
- Unexpected debugger detachment handling.
- Renderer process loss handling.
- Renderer destruction handling.
- Explicit listener and timeout cleanup.
- Fail closed on incomplete request settlement.
- Fourteen lifecycle regression tests.

Integrated the managed lifecycle into a separate
copy of the successful Chromium ownership probe.

The real Chromium acceptance program passed
normal interception and shutdown, followed by
unexpected debugger detachment handling.

Implementation decisions and limitations:
- The initial per-request timeout is fifteen seconds.
- The initial outstanding request limit is 128.
- Unexpected failure invalidates document ownership
  and request correlation.
- The disposable probe destroys the affected renderer
  rather than mixing hosted and local assets.
- Renderer crash handling is covered by unit tests,
  not an intentional real Chromium crash.
- Production recovery window creation is outstanding.
- The detachment experiment uses an isolated fixture.
- The lifecycle is not yet attached to the production
  Electron main process or installer configuration.
- Actual Expo rendering, production HTTPS, WebAuthn,
  authentication and service worker acceptance remain
  outstanding.

No production account session was opened.
No production signing key was generated.
No commit, push or deployment was performed.


### 10 December — Actual signed Expo dashboard acceptance

Batch 104 passed:
- Fourteen lifecycle regressions.
- 256 desktop regressions.
- Ten backend endpoint regressions.
- Real Chromium ownership and lifecycle acceptance.
- Unexpected debugger detachment recovery.

Batch 105 advances AUTHN-320:
- Rebuild the current complete Expo web dashboard.
- Generate an ephemeral signed release.
- Prepare the canonical verified packaged dashboard.
- Render the actual application in isolated Electron.
- Reuse the previously validated ownership,
  correlation and lifecycle implementation.
- Prevent external browser network requests.
- Use only a disposable loopback HTTP fixture.
- Verify signed real Expo JavaScript delivery.
- Verify React/Expo root mounting.
- Verify rendered content and interactive elements.
- Verify renderer Node isolation.
- Detect uncaught renderer exceptions.
- Refuse hosted fallback for application assets.
- Verify no fixture service worker registration.
- Destroy the local document during clean shutdown.

The actual Expo acceptance program completed
successfully, followed by desktop regressions,
backend regressions and TypeScript validation.

Implementation decisions and limitations:
- The public documentation page is the initial
  real application rendering acceptance target.
- The fixture does not simulate full authenticated
  account APIs or personal account data.
- The fixture refuses service worker delivery;
  this does not establish a production policy.
- Loopback acceptance is not production HTTPS
  or WebAuthn acceptance.
- The canonical test release uses ephemeral signing
  keys and a synthetic source revision identifier.
- The production Electron main process is unchanged.
- Production interception extraction, startup
  activation, trial confirmation and recovery,
  signing, packaging and deployment remain outstanding.

No production account data was opened.
No production signing key was generated.
No commit, push or deployment was performed.


### 10 December — Reusable Chromium dashboard adapter

Batch 105 passed actual signed Expo rendering with
36 signed assets, 6,043,277 bytes, 22 interactive
elements and zero renderer exceptions.

Batch 106 implemented:
- Reusable Chromium interception adapter.
- Fixed production HTTPS origin.
- Exact production request URL preservation.
- Restricted loopback test entry point.
- Main-frame document commit validation.
- Unexpected frame replacement invalidation.
- Bounded test diagnostics.
- No production request trace retention.
- Managed renderer destruction.
- Runtime packaging allowlist integration.
- Desktop service worker registration suppression.
- Preservation of ordinary browser registration.

Batch 106A removed obsolete diagnostic arrays
from the extracted adapter acceptance program.

Batch 106B removed the remaining duplicate
correlation controller declaration and unused
controller imports.

The corrected acceptance program completed
successfully, followed by desktop regressions,
backend regressions and TypeScript validation.

Outstanding:
- Existing service worker and cache isolation.
- Production startup activation.
- Trial confirmation and recovery.
- Real HTTPS and authentication acceptance.
- Production signing and publication.
- Installer and CI integration.
- Coordinated production release.

The production main process remains unchanged.
No production account session was opened.
No production signing key was generated.
No commit, push or deployment was performed.


### 10 December — Persistent desktop session preparation

Batch 106B passed the reusable Chromium adapter
acceptance, 256 desktop regressions, ten backend
regressions and dashboard TypeScript validation.

Batch 107 advances AUTHN-320:
- Fixed-origin production session preparation module.
- Scoped service worker and Cache Storage cleanup.
- Session-wide HTTP cache cleanup.
- Preserve cookies and localStorage.
- Reject legacy service worker script requests.
- Leave unrelated origins and account API paths alone.
- Compose worker policy into existing request handling
  rather than replacing another webRequest listener.
- Restricted loopback-only test functions.
- Ten session preparation regressions.
- Runtime packaging allowlist integration.

The real Electron acceptance program used a temporary
persistent partition and seeded a legacy service worker,
Cache Storage contents, cookies and localStorage.

It verified:
- Legacy service worker registration and cache creation.
- Destruction of the previous renderer.
- Removal of worker registrations and Cache Storage.
- No controlling legacy worker in the replacement window.
- Preservation of existing HttpOnly cookies.
- Preservation of both localStorage fixtures.
- Refusal of new legacy worker registration.
- No network delivery of the blocked worker script.
- Successful subsequent rendering of signed real Expo.

Implementation decisions and limitations:
- HTTP cache clearing affects the entire selected session.
- The worker request rule covers the known legacy
  /service-worker.js endpoint, including query parameters.
- This is not a general block on every possible
  service worker script or browser execution context.
- Existing production request policies must be preserved
  when composing the new worker rule.
- The real persistent account partition was not opened.
- Production session preparation and startup activation
  are not yet wired into main.mjs.
- Production authentication and HTTPS remain unverified.

Captured current main-process, runtime and adapter source
for the next integration batch.

No production signing key was generated.
No commit, push or deployment was performed.


### 10 December — Desktop startup integration

Batch 107 passed persistent-session cleanup and
preservation acceptance, 266 desktop regressions
and ten backend endpoint regressions.

Batch 108 created:
- Disabled build-time dashboard trust configuration.
- Desktop startup preparation controller.
- Eleven startup preparation regression tests.

The initial main-process patch failed because
expected whitespace differed from the source.

Batch 108A completed integration using function
boundaries rather than an exact multiline tail.

Implemented:
- Require packaged application and pinned Ed25519 key.
- Require verified backend compatibility.
- Allow only verified non-trial local candidates.
- Preserve hosted startup if preparation fails.
- Prepare the persistent session before local rendering.
- Attach the Chromium adapter before navigation.
- Block the known legacy service worker endpoint.
- Destroy failed local documents before hosted recovery.
- Preserve the replacement window's visibility state.
- Avoid recovery after intentional close or shutdown.
- Avoid stale window callbacks clearing replacement state.
- Preserve existing navigation and renderer restrictions.
- Register startup modules for desktop packaging.

Validation completed:
- Eleven startup preparation regression tests.
- Main-process syntax validation.
- Complete desktop regression suite.
- Backend endpoint regression suite.
- Repeated real persistent-session acceptance.
- Disabled production trust gate verification.

Outstanding limitations:
- Real main-process activation and recovery acceptance
  have not yet been performed.
- Production HTTPS and WebAuthn remain unverified.
- Automatic downloaded trials remain disabled.
- Local activation is startup-only.
- Normal subsequent window recreation remains hosted.
- Failure recovery does not replay the failed navigation.
- The eight-second startup abort signal is not a
  strict wall-clock bound on every filesystem operation.
- Production signing, packaging and coordinated release
  remain outstanding.

No production account session was opened.
No production signing key was generated.
No commit, push or deployment was performed.


### 10 December — Canonical release signing infrastructure

Batch 108A passed:
- Eleven startup preparation regressions.
- 277 desktop regressions.
- Ten backend endpoint regressions.
- Persistent-session Electron acceptance.
- Main-process integration syntax validation.
- Disabled production trust gate verification.

Batch 109 advances AUTHN-320:
- Explicit operator release signing CLI.
- Independently provisioned Ed25519 public key.
- Private/public signing key correspondence validation.
- Restricted POSIX private-key permissions.
- Bounded key file reading.
- Reject symlinked signing key files.
- Keep private signing keys outside the repository.
- Keep signing key files outside public export and
  publication directories.
- Disjoint canonical export and publication roots.
- Explicit source revision and API protocol metadata.
- Public-only publication receipt.
- Public release permissions independent of signing umask.
- Preserve operator-owned publication root permissions.
- Eight signing CLI regression tests.
- Canonical actual Expo export publication and packaging
  using disposable signing keys.

Implementation decisions and limitations:
- The signing command is intentionally restricted to
  POSIX signing hosts; Windows installer builders do not
  need access to the private signing key.
- The publication root and its parent directories must
  be provisioned by the operator with appropriate
  backend read/traverse permissions.
- The signer and its input directories must be trusted.
- The CLI requires an explicit API protocol, which must
  agree with the backend release contract.
- The source revision in the disposable acceptance
  fixture is synthetic because development is uncommitted.
- No production trust key has been provisioned.
- Production dashboard activation remains disabled.
- Downloaded trial activation remains disabled.
- Actual installed-app and main-process recovery
  acceptance remain outstanding.
- CI artifact delivery and mandatory installer resources
  remain outstanding.

Every prepared production application release must
continue to synchronize the production web dashboard,
including releases without API source changes.

No production signing key was generated.
No private key material was printed.
No production publication directory was accessed.
No commit, push or deployment was performed.


### 10 December — Canonical installer resources

Batch 109 passed:
- Twenty signing and publication regressions.
- 285 desktop regressions.
- Ten backend endpoint regressions.
- Canonical signing and packaging of all 36 assets.

Batch 110 advances AUTHN-320:
- Mandatory canonical dashboard build metadata.
- Require public Ed25519 verification key.
- Reject production build key mismatches against
  configured pinned runtime trust.
- Verify complete signed installer resource tree.
- Reject extra files, directories and symlinks.
- Verify source revision and marketing version.
- Mandatory before-pack resource verification.
- Retain existing after-pack ASAR verification.
- Verify installed resource manifest and signature.
- Include canonical dashboard in every target platform.
- Ten installer verification regression tests.
- One canonical dashboard export/signing preview CI job.
- Four platform jobs consume the same signed artifact.
- Preview installers retain canonical dashboard receipts.
- Private signing key stays outside installer artifacts.
- Actual macOS arm64 unpacked application build.

Implementation decisions and limitations:
- Preview CI uses disposable signing keys.
- Preview keys are not production trust anchors.
- Production activation remains disabled.
- Downloaded trial activation remains disabled.
- Installer builds now require explicit canonical
  dashboard preparation and verification metadata.
- Other release entry points must be reviewed and
  migrated to supply the same canonical resources.
- The GitHub Actions workflow was syntax-checked
  locally but has not yet run on GitHub.
- The macOS application package was verified but
  not launched or authenticated.
- Windows and Linux packages require CI acceptance.
- Production signing and deployment remain outstanding.

Every prepared production application release must
synchronize the production web dashboard.

No production signing key was generated.
No real account session was opened.
No commit, push or deployment was performed.


### 10 December — Cold-start window initialization

Batch 111 implemented the shared production
window recovery controller, startup interaction
deferral and thirteen recovery regression tests.

All thirteen unit regressions passed.

The real Electron recovery acceptance timed out
during startup before reaching intentional
debugger detachment.

Batch 111A implemented:
- Explicit neutral about:blank initialization.
- Bounded individual startup stages.
- Stage-specific startup diagnostics.
- Propagation of adapter fatal reasons.
- Hidden neutral initialization document.
- Show local window only after actual navigation.
- Three additional startup recovery regressions.

The corrected real Electron acceptance completed:
- Actual signed Expo dashboard startup.
- Intentional debugger detachment.
- Destruction of the previous local renderer.
- Exactly one fresh hosted replacement.
- Persistent cookie and localStorage preservation.

Complete desktop and backend regression suites passed.

Limitations:
- Neutral initialization addresses a suspected
  cold-start target initialization problem.
- The original failure's exact internal Chromium
  cause was not conclusively established.
- Each asynchronous startup stage has a
  fifteen-second deadline.
- The acceptance uses a shared production
  controller with an isolated window factory.
- Production HTTPS and WebAuthn remain unverified.
- Production trust and automatic downloaded
  update activation remain disabled.

No production account session was opened.
No production signing key was generated.
No commit, push or deployment was performed.


### 10 December — Verified dashboard health assessment

Batch 111A passed:
- Sixteen startup and recovery regressions.
- 311 desktop regressions.
- Ten backend endpoint regressions.
- Neutral-document cold startup.
- Actual signed Expo rendering.
- Unexpected debugger detachment recovery.
- Exactly one fresh hosted replacement.
- Persistent cookies and localStorage preservation.

Batch 112 advances AUTHN-320:
- Main-process verified-script health counters.
- Reset health evidence for new document generations.
- Track blocked resources without retaining request URLs.
- Bind health assessment to the expected bundle digest.
- Require active interception and local document ownership.
- Require settled interception and request correlation.
- Observe actual application mounting in an isolated world.
- Require rendered content and interactive elements.
- Require stable observations across multiple samples.
- Detect document replacement during observation.
- Refuse hosted, destroyed or detached renderers.
- Fixed production origin.
- Restricted loopback-only acceptance entry point.
- Bounded observation and assessment deadlines.
- Twenty independent health regressions.
- Real signed Expo health acceptance.
- Hosted replacement health rejection.

Implementation decisions and limitations:
- The initial health threshold is thirty rendered text
  characters, one interactive element, and at least
  one successfully fulfilled signed script.
- Three stable observations are required by default.
- These checks are conservative startup health
  indicators, not proof of correct application behavior.
- DOM mounting and script delivery do not establish
  successful authentication or API functionality.
- Independent backend compatibility revalidation
  remains mandatory before confirming a trial.
- Trial confirmation must occur while the selected
  renderer and document are still valid.
- Automatic update activation is not yet connected.
- Production signing and activation remain disabled.
- Production HTTPS and WebAuthn remain unverified.

No production account session was opened.
No production signing key was generated.
No commit, push or deployment was performed.


### 10 December — Trial-aware dashboard startup

Batch 112 passed:
- Twenty health regressions.
- 331 desktop regressions.
- Ten backend endpoint regressions.
- Real signed Expo health assessment.
- Three stable document observations.
- Hosted replacement health rejection.

Batch 113 advances AUTHN-320:
- Explicit independent automatic update trust gate.
- Verified trial selection when explicitly enabled.
- Hidden startup until trial validation completes.
- Main-process document health revalidation.
- Independent backend compatibility revalidation.
- Recheck health after asynchronous backend verification.
- Connect trial confirmation to the runtime controller.
- Destroy failed trial renderer before recovery.
- Reject unsuccessful trial in persistent runtime state.
- Attempt reverified previous local release first.
- Hosted fallback when no compatible baseline exists.
- Suppress competing replacement windows during recovery.
- Preserve normal hosted recovery after confirmation.
- Ten trial controller regression tests.
- Integrate the trial-aware controller into main.mjs.

Validation:
- Trial controller and runtime regression suites.
- Repeated real Expo health and recovery acceptance.
- Complete desktop and backend regression suites.
- Both production trust gates remain disabled.

Outstanding:
- End-to-end downloaded trial acceptance using real
  signed downloads, persistent state and Electron.
- Additional commit-boundary race hardening.
- Health and renderer lifecycle cancellation review.
- Real production HTTPS, authentication and WebAuthn.
- Production signing trust and coordinated publication.
- Cross-platform CI acceptance.

The trial controller tests use simulated runtime and
renderer health dependencies. The real Electron probe
still validates rendering and recovery independently,
not the complete downloaded trial lifecycle.

The initial opt-in download startup budget is thirty
seconds. Production activation remains disabled.

No production signing key was generated.
No real account session was opened.
No commit, push or deployment was performed.


### 10 December — End-to-end downloaded update acceptance

Batch 114 implemented:
- Final main-process health revalidation at persistent
  activation state replacement.
- Cancellation revalidation at the commit boundary.
- Synchronous guarded atomic state replacement.
- Regression for health loss at final commit.
- Shared production and loopback health revalidation.

The original acceptance program generation failed
because of an incorrectly escaped source boundary.

Batch 114A replaced source extraction with a directly
authored standalone Electron acceptance program.

Completed acceptance:
- Actual canonical publication and signing.
- Real backend publication route handler.
- Actual HTTP transfer of signed dashboard assets.
- Same-version newer signed revision selection.
- Persistent unconfirmed trial state.
- Actual signed Expo rendering and health assessment.
- Successful persistent activation.
- Confirmed release recovery after runtime restart.
- Correctly signed but unrenderable release rejection.
- Previous verified local release restoration.
- Failed release high-water protection.
- Prevention of repeated unsuccessful trial activation.
- Persistent HttpOnly cookie and localStorage preservation.
- Credential-free update downloads.
- No hosted document fallback during successful rollback.
- Complete desktop and backend regression suites.

Implementation decisions and limitations:
- The healthy update contains the existing Expo export
  with independently signed newer revision metadata.
- Production URL verification is adapted only within
  the isolated loopback acceptance transport.
- Runtime restart persistence is tested using separate
  controllers, not a complete Electron process restart.
- The guarded rename prevents JavaScript event-loop
  interleaving, not every possible external renderer
  failure or filesystem durability failure.
- Production main-process authentication and real HTTPS
  acceptance remain outstanding.
- Both production trust gates remain disabled.

No production signing key was generated.
No real account session was opened.
No commit, push or deployment was performed.


### 10 December — Production download transport hardening

Batch 114A passed:
- 56 focused persistent activation regressions.
- 342 complete desktop regressions.
- Ten backend endpoint regressions.
- Actual download of all 36 signed assets.
- Healthy signed release activation.
- Persistent confirmed release recovery.
- Broken signed release rejection.
- Previous verified local release restoration.
- Failed release high-water protection.
- Cookie and localStorage preservation.
- Credential-free update downloads.

Batch 115 advances production readiness:
- Hold download admission through response completion.
- Release admission only after filesystem work and
  response transmission settle.
- Prevent double release on finish and close.
- Preserve admission during early client disconnect.
- Return Retry-After on download saturation.
- Validate opened publication file identity.
- Use no-follow file opening where supported.
- Four additional backend admission regressions.
- Dedicated proposed Nginx desktop update location.
- Separate desktop distribution rate budget.
- Disable proxy compression for signed assets.
- Strip account cookies and authorization headers.
- Disable proxy cache and temporary response files.
- Preserve existing ordinary account location.
- Repeat real end-to-end update acceptance.

Implementation decisions and limitations:
- Backend distribution concurrency remains four.
- The proposed Nginx update rate is sixteen requests
  per second per IP, with a paced burst of 64.
- Backend response completion measures transmission
  to the immediate peer, which may be Nginx rather
  than the final desktop client.
- Retry-After advertises temporary saturation; bounded
  client retries still require implementation review.
- The repository Nginx configuration has not been
  installed or validated on the production server.
- Existing deployed upstream addresses and TLS
  configuration must be inspected before deployment.
- No production HTTPS or WebAuthn acceptance yet.
- Production signing and both trust gates remain disabled.

Every prepared production application release must
synchronize the production web dashboard, even if
no API source changes accompany the release.

No production server configuration was modified.
No server restart or Nginx reload was performed.
No production signing key was generated.
No real account session was opened.
No commit, push or deployment was performed.


### 10 December — Network resilience and interception scope

Batch 115 passed:
- 342 desktop regressions.
- Fourteen backend update regressions.
- Download admission and early disconnect acceptance.
- Repeated complete Electron update and rollback acceptance.
- Proposed repository-only Nginx distribution channel.

Batch 116 advances AUTHN-320:
- Bounded retry for HTTP 429 and 503 responses.
- Honor bounded Retry-After instructions.
- Maximum three attempts per download request.
- Shared original deadline and cancellation signal.
- Preserve credential-free fixed-origin requests.
- No retry of malformed responses or integrity failures.
- Ten additional transport retry regressions.
- Narrow Chromium interception to documents and
  reserved dashboard asset namespaces.
- Exclude ordinary API traffic from request correlation.
- Refuse unexpected request types for local assets.
- Preserve native network behavior for account mutations.
- Exercise 160 actual concurrent fixture API requests.
- Exercise POST body and HttpOnly cookie preservation.
- Repeat real signed update and renderer recovery tests.

Implementation decisions and limitations:
- Temporary HTTP response retry does not retry arbitrary
  network exceptions.
- Retry-After delays over two seconds cause the current
  download attempt to fail safely.
- Download attempts retain the original request deadline.
- The API isolation probe uses a synthetic loopback
  endpoint, not production account mutations.
- Unexpected resource types in reserved local asset
  namespaces are blocked rather than served unsigned.
- Broader navigation and authentication flows still
  require real production acceptance.
- Production signing and both trust gates remain disabled.
- Production Nginx configuration remains unchanged.

No production signing key was generated.
No real account session was opened.
No commit, push or deployment was performed.


### 10 December — App-container release regression reconciliation

Batch 117 found two application-data regression failures.

Batch 117A independently reproduced both failures
in the committed 1.9.12 baseline and the current
working tree.

The existing API deliberately forbids account-holder
uploads, overwrites and folder creation within
application containers.

Batch 117B:
- Update obsolete tests to require dashboard upload
  and overwrite denial.
- Verify denied replacement leaves original bytes
  and charged storage unchanged.
- Preserve editable-file rename and deletion.
- Preserve denial of noneditable file deletion.
- Reject dashboard access to application upload
  mutation endpoints.
- Use an authorized application-created file for
  subsequent backup and snapshot fixtures.
- Reject dashboard regular folder and library creation.
- Verify application-owned PDF library creation
  using Manage PDF libraries permission.
- Verify automatic library type detection and reset.
- Correct the app-container documentation introduction.
- Preserve existing application file authorization.

Limitations:
- The snapshot fixture now uses a newly created file
  rather than testing legacy dashboard replacement.
- Historical replacement recovery coverage requires
  a separate review; replacement is not being
  re-enabled for account holders.
- The remainder of the public app-container
  documentation requires consistency review.
- Physical device and authenticated production
  acceptance remain outstanding.

Production preflight:
- Production remains 1.9.12 on upstream 18938.
- Root filesystem is 87 percent used.
- Data filesystem has approximately 26 GB available.
- Seven web/API containers are running.
- Automatic backup timer is enabled but inactive.

No production server modifications were performed.
No authorization restrictions were relaxed.
No production signing key was generated.
No commit, push or deployment was performed.


### AUTHN-332 — App-granted Writable reverse permission

Status: Queued
Assigned implementation: Agentic model
Requested: 10 December 2026

Introduce an application-to-account-holder reverse
permission named Writable, exposed alongside Browseable
for individual files, folders and libraries inside
application-owned user containers.

Unlike ordinary delegated permissions, this permission
is granted by the application to the account holder.
Writable affects only account-holder access. It must
not restrict or expand the application's existing
authorized access.

Example:
A Spotify-like application can expose a Browseable
and Writable Music library in its own container,
allowing the account holder to upload local songs
through X-Center ID or Finder without routing every
upload through the application's own interface.

Requirements:
- Individual Writable permission for every file,
  folder and library, regardless of library kind.
- Define explicit root-container creation permissions.
- Expose Writable alongside Browseable in application
  APIs, SDKs and relevant developer interfaces.
- Allow authorized user uploads, file creation,
  content replacement and editing.
- Support folder and library management where the
  application grants the required permissions.
- Define safe inheritance and default permissions
  for newly created child entries.
- Preserve explicit read-only descendants.
- Prevent moving or copying entries from bypassing
  permissions at either source or destination.
- Preserve library type detection and validation.
- Preserve existing quotas, revision checks, encrypted
  storage, protected-folder rules and account isolation.
- Recheck permissions before upload initialization,
  chunk acceptance and final atomic commit.
- Immediately enforce application permission revocation.
- Prevent account holders from changing their own
  Browseable or Writable authorization flags.
- Preserve app access under existing app_data and
  library-management authorization scopes.
- Existing containers must not silently become writable.
- Reconcile legacy Editable semantics and migration
  without expanding existing user permissions.
- Keep service-owned app storage private.
- Keep developer database-record permissions separate.
- Support web, iOS, Android, desktop, Finder/WebDAV
  and macOS File Provider consistently.
- Update SDKs, public documentation, integration skill,
  API descriptors and migration guidance.

Acceptance:
- Browseable read-only application library.
- Browseable and Writable Music library accepting
  user-originated compatible audio uploads.
- Independent writable and read-only files.
- Nested folder permission enforcement.
- Explicit denial of unauthorized root creation.
- Revocation during an unfinished upload.
- Cross-account and cross-application isolation.
- Rejection of user attempts to grant themselves access.
- Application access unaffected by Writable changes.
- Legacy container migration without privilege expansion.
- Consistent permissions in every supported client.

Final user clarification — 10 December 2026:

Supersedes earlier independent-permission proposals.

Preserve all three permission capabilities, with a
strictly cumulative hierarchy:

Writable implies Editable.
Editable implies Browseable.

Canonical access levels:

Private:
- browseable=false
- editable=false
- writable=false

Read-only:
- browseable=true
- editable=false
- writable=false

Manage:
- browseable=true
- editable=true
- writable=false

Read & Write:
- browseable=true
- editable=true
- writable=true

The user approves the existing Editable behavior.
Editable permits renaming and deletion without granting
content replacement, editing, upload or move rights.

Writable grants all Editable capabilities plus:
- Content replacement and overwriting.
- Editing file contents.
- Uploading and creating files.
- Creating folders and libraries where authorized.
- Moving entries between authorized writable locations.
- Other appropriate content-writing operations.

Recommended user-facing names:
- Private
- Read-only
- Manage
- Read & Write

These names are proposed UI terminology.
Keep existing browseable and editable SDK/API fields
compatible. Add writable without breaking old clients.
Prefer a single access-level selector in developer UI,
with explicit descriptions of each level.

The permissions apply only to account-holder access.
Application access remains independently authorized.

Example: Beat Saber player data backup.
Read-only would allow downloading the backup.
Manage allows downloading, renaming and deleting it,
without permitting content replacement.
Read & Write permits modifying its contents too.

Example: Spotify-like application Music library.
Read & Write permits compatible music uploads,
creation, replacement, editing and management.

Inheritance and operation requirements:
- Support permissions on files, folders and libraries.
- Define explicit root-container creation authorization.
- Preserve explicitly restricted descendants.
- Writable parents must not implicitly override an
  explicitly read-only child.
- Moves require writable authorization at the source
  and destination, including applicable parent scopes.
- Moving a folder must not bypass descendant protection.
- Copying requires authorized source reading and
  destination creation.
- Renaming must never overwrite an existing file.
- Manage-level deletion must not bypass protected
  descendant permissions.
- Newly created entries receive safe app-defined
  permissions within the authorized parent scope.
- Account holders cannot modify their own access grants.
- Recheck authorization before every sensitive mutation,
  upload chunk acceptance and final atomic commit.
- Preserve quotas, library type enforcement, encryption,
  revisions, protected scopes and account isolation.
- Review backup restoration and archive import/export.
- Keep service-owned app storage private.

Migration:
- Preserve existing Browseable-only access.
- Preserve existing Browseable + Editable access.
- Default all existing entries to writable=false.
- Do not silently expand any existing authorization.
- Reject or safely normalize invalid permission
  combinations according to documented API semantics.
- Preserve compatibility with older SDKs and clients.

Acceptance:
- Private entries remain inaccessible to account holders.
- Read-only allows reading and downloading only.
- Manage allows rename and delete, but not overwrite.
- Read & Write includes all Manage capabilities.
- Writable implies Editable and Browseable consistently.
- Moves into or out of unauthorized folders fail.
- Read-only children retain their protection.
- Revocation during uploads prevents final commit.
- Legacy migrations preserve existing access.
- Application access remains unaffected.
- Every supported client enforces the same policy.

Apply consistently to web, iOS, Android, Electron,
Finder/WebDAV, macOS File Provider, SDKs and developer
documentation.

This task is queued for the agentic model.
Do not implement it as part of the current 1.9.13
release preparation.


### 10 December — Permanent desktop dashboard signing identity

Batch 119 production maintenance:
- Retained active production revision 73ea607.
- Retained immediate rollback revision 5b73fd5.
- Stopped five superseded web/API containers.
- Preserved all stopped containers and Docker images.
- Restored the existing automatic backup timer.
- Persistent timer triggered a missed backup.
- Public revision and OIDC discovery passed.
- SMTP and IMAP remained active.
- Stopped containers reported exit status 137.
- Root storage remains constrained.
- No Docker pruning or Nginx reload performed.

Batch 120 permanent signing identity:
- Dedicated Ed25519 dashboard distribution key.
- Separate from existing Android release signing.
- Private signing identity remains outside the checkout.
- Repository records only the public SPKI PEM.
- Public key SHA-256 fingerprint:
  aec62495cb8fb36c23cb2136b7b505d7c88627d0bd229f3737912887b4da2f41
- Key correspondence and challenge signatures verified.
- Existing identities must never be silently replaced.
- Production signing should occur on a trusted local
  release workstation, not in installer matrix jobs.
- Distribute only verified signed public artifacts.
- Permanent private key must never be included in
  source control, build artifacts or public storage.
- Encrypted offline backup of the private key is
  required before relying on this identity permanently.
- Key rotation and recovery require explicit planning.
- Production runtime trust remains disabled.
- Production automatic update trials remain disabled.
- Preview builds still use disposable signing keys.
- Canonical production build input integration is next.

AUTHN-332 remains queued for agentic implementation.

No permanent production dashboard was published.
No private key was transferred to GitHub or the server.
No production application deployment was performed.


### AUTHN-333 — GitHub Actions production deployment automation

Status: Queued
Assigned implementation: Agentic model
Requested: 10 December 2026

Introduce a GitHub Actions workflow for deploying
X-Center ID to the existing production appliance.

Automate the deployment infrastructure already used
by the manual release process. Do not replace it
with a new hosting architecture, database system,
container orchestration platform or deployment model.

Requirements:

Deployment orchestration:
- Deploy an exact verified Git source revision.
- Require successful source quality checks.
- Support explicit workflow_dispatch deployment.
- Support an approved release workflow integration.
- Use protected production environments and approval
  gates where available.
- Serialize production deployments with concurrency
  control and an appliance-side deployment lock.
- Never deploy untrusted pull request code.
- Use restricted deployment credentials and verified
  SSH host identity.
- Do not expose unrestricted appliance root access
  to arbitrary GitHub workflow jobs.
- Keep secrets out of logs, artifacts and source.

Preserve existing infrastructure:
- Reuse the current production runtime image and
  dependency mounts when compatible.
- Preserve versioned web/API containers.
- Preserve revision-specific deployment directories.
- Preserve production state and configuration mounts.
- Stage candidate containers on unused loopback ports.
- Preserve existing Nginx issuer and sample-app routing.
- Preserve existing TLS, SMTP and IMAP configuration.
- Do not restart unrelated appliance services.
- Preserve existing storage mount safety requirements.

Backup and rollback:
- Verify available storage, memory and required mounts.
- Verify backup infrastructure is healthy.
- Create consistent online pre-deployment SQLite
  snapshots of every production database.
- Require successful database integrity checks.
- Preserve backup manifests and deployment receipts.
- Preserve previous Nginx configuration.
- Validate the candidate before changing public routing.
- Validate Nginx before reloading it.
- Verify public revision, OIDC discovery and relevant
  authorization boundaries after cutover.
- Automatically restore previous routing on failure.
- Preserve the immediate known-good rollback container.
- Retain older deployment files and stopped containers
  according to the existing retention policy.
- Never automatically restore an old database snapshot
  over newer production writes.
- Define migration compatibility and explicit recovery
  procedures for releases that cannot safely roll back.
- Avoid unrestricted Docker pruning.

Synchronized release requirements:
- Every prepared production app release must update
  the production web dashboard, including releases
  without API source changes.
- Keep web, desktop, iOS and Android marketing versions
  synchronized.
- Integrate canonical signed desktop dashboard assets.
- Verify dashboard version, revision, digest, signature
  and API compatibility before publishing.
- Preserve the permanent desktop signing identity.
- Automatically generate canonical signed dashboard
  release artifacts in GitHub Actions.
- Use the existing permanent Ed25519 signing identity
  from AUTHNJS_DESKTOP_DASHBOARD_SIGNING_KEY.
- Access the secret only through the dedicated
  dashboard-signing environment restricted to the
  trusted testing branch.
- Verify the secret-derived public key matches the
  permanent repository public key before signing.
- Never generate a replacement permanent key inside CI.
- Perform signing in one isolated canonical job.
- Installer matrix jobs and deployment jobs consume
  only signed public artifacts and release receipts.
- Never expose the private key to the production
  appliance, preview jobs or untrusted workflows.
- Keep the private key outside the checkout and remove
  temporary signing material after signing.
- Preserve monotonic release sequences across CI runs,
  reruns and independently published web revisions.
- Do not reset the production publication sequence
  by signing into an empty temporary repository.
- Support automated nightly and approved production
  releases without requiring the user's Mac online.
- Preserve native and desktop artifact source receipts.
- Keep preview builds distinct from public releases.

Operations and observability:
- Provide dry-run and staging validation modes.
- Report deployment stages and health checks.
- Record exact source revision and release version.
- Record container names, ports and backup locations.
- Record previous and new deployment identities.
- Provide actionable failure messages.
- Provide a controlled manual rollback workflow.
- Detect and report failed scheduled backups.
- Preserve existing production operational documentation.

Acceptance:
- Successful isolated staging deployment.
- Deployment with unchanged API source.
- Deployment with compatible API changes.
- Rejection of incompatible database migrations.
- Backup failure blocks production cutover.
- Candidate startup failure leaves production unchanged.
- Nginx validation failure leaves production unchanged.
- Failed public health check restores prior routing.
- Concurrent deployments cannot overlap.
- Untrusted revisions cannot access production credentials.
- No production user writes are lost during rollback.
- SMTP and IMAP remain operational.
- Correct signed dashboard revision is published.
- All existing manual recovery procedures remain usable.

Prefer implementing reusable, tested deployment scripts
that GitHub Actions invokes rather than embedding the
entire production deployment procedure in YAML.

Do not enable unattended production deployments until
the complete staging and rollback workflow is verified.

This task is queued for the agentic model.
Do not implement it during current 1.9.13 preparation.


### 10 December — Automated permanent dashboard signing

The user explicitly selected GitHub Actions Secrets
instead of local-only signing to support full
release and deployment automation.

This supersedes the earlier local-only signing plan.

- Repository: Xarber/xcenter-id.
- Environment: dashboard-signing.
- Initial permitted branch: testing.
- Secret: AUTHNJS_DESKTOP_DASHBOARD_SIGNING_KEY.
- Algorithm: Ed25519.
- Permanent public identity is unchanged.
- Local private key remains retained.
- CI must verify the derived public identity before
  signing any production dashboard.
- Private signing material must never appear in source,
  logs, public artifacts or production server storage.
- Disposable preview signing remains separate.
- Automatic signing must preserve durable release
  sequence allocation and prevent conflicting releases.
- GitHub Secrets is not a retrievable key backup.
- An independent encrypted recovery copy remains
  necessary for permanent signing identity recovery.

AUTHN-333 now requires automated canonical signing,
production deployment and rollback integration.

Production runtime activation remains disabled pending
release acceptance.


### 10 December — Production backup infrastructure repair

Batch 122:
- Permanent dashboard signing secret registered in
  the dashboard-signing GitHub Actions environment.
- Environment restricted to the testing branch.
- Local signing identity retained.
- AUTHN-333 updated for automated canonical signing.
- Secret identity verification inside CI remains pending.

Batch 123:
- Repair obsolete unversioned container discovery.
- Discover active production revision using local
  HTTPS routing with certificate verification.
- Verify matching running versioned container and
  direct loopback revision.
- Support current and historical revision-directory
  layouts.
- Validate runtime image and production state mount.
- Preserve read-only source database access.
- Prevent overlapping backup service executions.
- Stage snapshots in a hidden incomplete directory.
- Verify the full database inventory.
- Require independent SQLite quick_check for each copy.
- Publish only verified snapshots.
- Record source revision, container and verification.
- Preserve the previous installed backup script.
- Execute and verify the repaired systemd service.
- Preserve the existing automatic backup timer.

Limitations:
- Individual SQLite snapshots are transactionally
  consistent, not a simultaneous transaction across
  all separate databases.
- Backup-only locking does not yet serialize releases.
  AUTHN-333 must coordinate deployment and backup locks.
- Incomplete snapshot directories are retained for
  investigation and require controlled cleanup.
- The minimum expected inventory is seven databases.
- Snapshot retention and recovery testing remain
  separate operational tasks.
- Production signing and runtime update activation
  remain separate from this backup repair.

No production application deployment was performed.
No production database was overwritten or restored.
No live web/API container was restarted.
No Docker images or historical backups were deleted.


### 10 December — Permanent CI signing and 1.9.13 preparation

- Production backup service repaired successfully.
- All seven SQLite databases backed up and verified.
- Verified snapshot:
  /srv/xcenter/data/xcenter-id-backups/snapshot-20261210T060424Z
- Automatic backup timer active.
- Production remains revision 73ea607.

Permanent CI signing:
- Separate trusted testing-branch release workflow.
- Export dashboard once without signing secrets.
- Sign in the restricted dashboard-signing environment.
- Verify permanent public identity before signing.
- No dependency installation in the secret-bearing job.
- Share one canonical signed dashboard across installers.
- Preserve disposable preview signing separately.
- Allocate CI sequences from workflow run number and attempt.
- Reject explicit sequence reuse against local signed inventory.

Limitations:
- CI sequence allocation assumes a stable workflow identity.
- Production publication must additionally compare against
  durable signed production history before activation.
- No permanent private signing key is written into the
  repository or included in build artifacts.
- CI signing identity must still pass its first real run.
- Production runtime trust remains disabled pending HTTPS
  and authenticated acceptance.
- AUTHN-333 deployment automation remains queued.

Prepare synchronized marketing version 1.9.13 and
native build number 58.

AUTHN-332 and AUTHN-333 remain agentic implementation tasks.


### 10 December — 1.9.13 production and device QA

Production:
- Version 1.9.13 deployed successfully.
- Source revision 9491f4e.
- Signed dashboard sequence 1001.
- All 37 production HTTPS assets verified.
- Existing rollback container preserved.

Manual QA: 18 passed, 2 failed, 10 untested.

Passed:
- Sharing from Apple Files.
- Persistent music and recording playback.
- Persistent player indicator and position restoration.
- Favorites-only playback queues.
- Native background playback and lock-screen controls.
- Web video system media controls.
- Five-minute paused media-control inactivity behavior.
- Independent library favorites.
- Independent tab navigation.
- Files and Mail route restoration.
- Finder browsing during uploads.
- Tagless MP3 upload and persistence.
- Desktop and hosted dashboard version 1.9.13.

Outstanding iOS sharing failure:
- Photos sharing reports shared app storage unavailable.
- Both LiveContainer main-profile and per-extension
  App ID signing configurations were tested.
- Both failed to resolve Photos sharing.
- Investigate effective signed App Group entitlements
  and compare LiveContainer's actual sharing implementation.
- Do not weaken app-container isolation or reuse a
  sideload manager's private group as a shortcut.

Outstanding Finder correctness failure:
- Concurrent uploads remain unreliable.
- AUTHNJS_REDEVELOPMENT_PLAN.md failed.
- RELEASES.md disappeared during a five-file upload.
- INTEGRATION.md, SUPPORT.md and TESTING.md disappeared
  during another five-file upload.
- Some uploads report success despite missing files.
- Small uploads take approximately five seconds each.
- Browsing during uploads works but remains slow.
- A 118 MB copy reached approximately 93 MB in one
  second, stalled for around 15 seconds, then completed.
- Distinguish provisional entries, actual server commits,
  revision conflicts, lock handling and listing freshness.
- Keep this issue open until concurrent file persistence
  is verified through independent server listings.

UI correction:
- Remove browser-default Now Playing button styling.
- Apply consistent theme-aware border and foreground.
- Preserve hover and keyboard-focus accessibility.
- Visual acceptance remains pending.

Desktop updater:
- Production runtime activation remains disabled.
- Manual updater acceptance remains outstanding.


### 10 December — Confirmed Finder rate-limiting failures

Manual QA updated:
- 19 passed, 2 failed, 9 untested in the original suite.
- Sharing without unnecessary composer UI passed.
- Dependent tests are blocked until their fixes ship.
- Do not require repeated testing of known blocked features.

Five-file Finder transfer evidence:
- 9432 bytes: committed successfully.
- 8061 bytes: HTTP 429 at final commit.
- 8049 bytes: committed successfully.
- 6269 bytes: HTTP 429 before initialization.
- 5033 bytes: HTTP 429 during chunk submission.

Successful upstream transfers took 117–151 ms.
The three missing files were not committed successfully.
The general Nginx request budget is a likely source
of these repeated HTTP 429 failures.

Production mitigation:
- Dedicated ordinary file API rate-limit zone.
- Sustained rate 32 requests/second.
- Burst 96, delay threshold 32.
- Existing general account limits preserved.
- Existing desktop update limits preserved.
- Secure-folder control and authentication routes
  are not included in the expanded file budget.
- Existing API authorization remains unchanged.
- Configuration rollback retained.
- Real Finder acceptance remains pending.

Longer-term:
- Implement bounded, coordinated client request pacing.
- Distinguish upstream rate-limit rejection from
  ambiguous transport failure.
- Never blindly replay non-idempotent mutations.
- Improve failed provisional-write handling.
- Measure Finder reception, queue and upstream stages
  independently.

iOS:
- LiveContainer resolves its effective group dynamically.
- Guest App Groups may be emulated.
- Its share extension also supports bookmark handoff.
- X-Center ID must use an actually authorized shared
  container or a supported alternative handoff.
- Further attachment fallback changes alone cannot
  resolve the reported container access failure.


### AUTHN-334 — Music library shuffle and repeat

- Status: Queued
- Assigned implementation: Agentic model
- Requested: 2026-12-10
- Implementation deferred until agentic handoff.
- Not part of current 1.9.13 activation work.

- Add shuffle, repeat-all, repeat-one and repeat-off modes.
- Support native, web and desktop music library players.
- Preserve the original queue and the current track when
  toggling shuffle.
- Integrate with full-library and favorites-only queues.
- Preserve playback position and queue settings as appropriate.
- Keep next/previous, automatic advancement and system media
  controls consistent.
- Define behavior when files disappear or permissions change.
- Add independent queue-state regression coverage.


### AUTHN-335 — Application libraries and executable metadata

- Status: Queued
- Assigned implementation: Agentic model
- Requested: 2026-12-10
- Implementation deferred until agentic handoff.
- Not part of current 1.9.13 activation work.

- Add a dedicated Apps library kind to the shared library system.
- Support executables, installers and application packages,
  including EXE, MSI, RPM, DEB, APK, AAB, IPA, APP, DMG, PKG
  and AppImage formats where practical.
- Design safe directory-bundle handling for formats such as APP.
- Add platform and architecture detection.
- Extract application name, developer/author, description,
  version, bundle/package identifier and icon where present.
- Provide an attractive fullscreen application preview.
- Preserve original binaries and exact downloaded bytes.
- Inspect packages as untrusted data; never execute them
  merely to obtain metadata.
- Bound archive expansion, recursion, metadata and icon parsing.
- Protect against malformed packages and decompression bombs.
- Integrate per-library favorites, permissions, quotas,
  Finder/File Provider, SDKs and all clients.
- Include App libraries in future app-container Writable
  permission and library archive designs.


### AUTHN-336 — 3D model libraries

- Status: Queued
- Assigned implementation: Agentic model
- Requested: 2026-12-10
- Implementation deferred until agentic handoff.
- Not part of current 1.9.13 activation work.

- Add a dedicated 3D library kind.
- Evaluate GLB, GLTF, OBJ, STL, PLY, FBX, USD and USDZ support.
- Provide interactive fullscreen 3D previews.
- Support orbit, pan, zoom, reset and suitable lighting.
- Preserve materials, textures and animations where supported.
- Display model metadata, dimensions and format information.
- Handle dependent files and texture resources safely.
- Preserve source files without destructive conversion.
- Bound rendering memory, polygon counts and archive expansion.
- Integrate favorites, permissions, quotas and all clients.


### AUTHN-337 — Vector graphics libraries

- Status: Queued
- Assigned implementation: Agentic model
- Requested: 2026-12-10
- Implementation deferred until agentic handoff.
- Not part of current 1.9.13 activation work.

- Add a dedicated Vector library kind.
- Support SVG and evaluate SVGZ, EPS, AI and other formats.
- Preserve actual vector source and original downloads.
- Provide scalable previews without unnecessary rasterization.
- Support zoom, pan and fullscreen inspection.
- Evaluate safe source editing where supported.
- Prevent embedded scripts, remote resource loading and unsafe
  document behavior.
- Integrate favorites, permissions, quotas and all clients.


### AUTHN-338 — Spreadsheet libraries

- Status: Queued
- Assigned implementation: Agentic model
- Requested: 2026-12-10
- Implementation deferred until agentic handoff.
- Not part of current 1.9.13 activation work.

- Add a dedicated Spreadsheets library kind.
- Evaluate XLSX, XLS, ODS, CSV and TSV support.
- Provide workbook previews, worksheet navigation and
  fullscreen grid viewing.
- Support formulas, formatting, charts and editing where feasible.
- Preserve workbook structure and original downloads.
- Define compatibility limitations for complex workbook features.
- Never execute embedded macros or external data connections
  automatically.
- Integrate favorites, permissions, quotas and all clients.


### AUTHN-339 — Presentation libraries

- Status: Queued
- Assigned implementation: Agentic model
- Requested: 2026-12-10
- Implementation deferred until agentic handoff.
- Not part of current 1.9.13 activation work.

- Add a dedicated Presentations library kind.
- Evaluate PPTX, PPT, ODP and Keynote formats.
- Provide slide thumbnails, navigation and fullscreen
  presentation previews.
- Preserve aspect ratio, speaker notes, graphics and fonts
  where supported.
- Evaluate compatible slide editing and export.
- Clearly communicate unsupported format features.
- Never automatically execute embedded macros or active content.
- Integrate favorites, permissions, quotas and all clients.


### AUTHN-340 — Self-hosted signed Expo mobile OTA updates

- Status: In progress
- Implementation: Active current development
- Requested: 2026-12-10
- Promoted from the agentic queue at user's request.

- Implement the official Expo Updates protocol on X-Center ID
  infrastructure instead of relying on Expo's hosted service.
- Use the expo-updates native client rather than inventing a
  separate JavaScript execution mechanism.
- Avoid hosted EAS Update user quotas and subscriptions.
- Keep infrastructure bandwidth, storage and request limits bounded.
- Add independent iOS and Android update manifests and assets.
- Enforce native runtimeVersion compatibility.
- Use Expo-supported update code signing with a separate,
  securely managed mobile signing identity.
- Do not reuse the Android signing key or desktop Ed25519 key.
- Keep an embedded working application bundle.
- Download and verify complete updates before activation.
- Preserve account sessions, local data and unsaved content.
- Include failed-launch recovery, rollback and safe retry policy.
- Provide update status and installed native/runtime versions.
- Integrate automated GitHub publication with AUTHN-333.
- Use immutable assets, durable publication ordering, HTTPS,
  credential-free update requests and scoped rate limits.
- Native code, entitlements, signing changes and native module
  changes must still require a new IPA/APK.
- Check Apple and Google distribution-policy compliance.
- Validate tampering, incompatible runtime, interrupted download,
  restart, rollback and real device behavior before activation.

References:
- https://docs.expo.dev/versions/latest/sdk/updates/
- https://docs.expo.dev/technical-specs/expo-updates-1/
- https://docs.expo.dev/eas-update/runtime-versions/
- https://docs.expo.dev/eas-update/code-signing/


### 10 December — Desktop runtime activation

- Pin the permanent approved Ed25519 public key.
- Enable packaged dashboard selection.
- Enable automatic signed compatible dashboard updates.
- Preserve hosted fallback and last-known-good recovery.
- Verify real production HTTPS compatibility and selection.
- Keep disposable preview builds in hosted mode.
- Include Windows-independent public key verification.
- Include Now Playing button styling correction.
- Add privacy-safe startup diagnostics.

iOS sharing:
- Add automatic dedicated common App Group discovery
  from both actual provisioning profiles.
- Reuse bundle identity and signing-team validation.
- Reject absent, disjoint or ambiguous shared groups.
- Reject generic sideload-manager shared containers.
- Plist alignment occurs only before final signing.
- A provisioning profile must actually authorize access.
- Runtime device acceptance remains outstanding.
- Evaluate LiveContainer-style supported bookmark
  handoff separately if shared-container provisioning
  cannot be made available.

Release acceptance:
- Existing signed production release remains sequence 1001
  until the next canonical publication is verified.
- Runtime activation build must receive a newly signed
  canonical dashboard from its exact source revision.
- Deploy that exact dashboard to production, including
  the Now Playing correction.
- Do not claim real authenticated Electron acceptance
  until the activation build is tested.
- Do not request further blocked manual QA before
  corresponding corrections become available.


### 10 December — Mobile OTA phase 1 continuation

- SDK-compatible expo-updates dependency installed.
- Independent mobile RSA signing identity generated.
- Certificate expires December 2031.
- Private signing key retained outside repository.
- Signed manifest and immutable asset delivery implemented.
- Initial ten protocol regression tests passed.
- Mobile update namespace remains disabled on production.
- Expo public configuration intentionally excludes
  code-signing certificate and metadata properties.
- Validate full build config separately from public config.
- Use Expo public application configuration in OTA manifests.
- Test both real native exports using fixture runtime IDs.
- Never promote fixture manifests to production.
- Actual installed binary fingerprints must be verified
  before matching production OTA publications.
- Preserve embedded fallback and native anti-bricking measures.

Desktop:
- Activation workflow 48503487331 succeeded on every platform.
- Verify and stage its exact canonical signed dashboard.
- Deploy matching hosted dashboard independently of mobile work.
- Mobile source changes are not part of that desktop artifact.

Remaining mobile requirements:
- Harden atomic publication and durability.
- Enforce immutable asset integrity on publication.
- Validate Expo content negotiation and no-update behavior.
- Add signed rollback directives.
- Bind update publication to exact native build receipts.
- Automate signing via a protected GitHub environment.
- Deploy scoped production update routes.
- Build OTA-enabled native artifacts.
- Exercise actual iOS and Android update clients.

AUTHN-334 through AUTHN-339 remain queued.


### 10 December — Desktop activation publication

- Version 1.9.13 remains synchronized.
- Activation revision ab79ec7.
- Permanent CI workflow 48503487331 passed all platforms.
- Windows installer verification correction accepted by CI.
- Both runtime activation gates enabled in new installers.
- Canonical desktop dashboard sequence advanced to 2001.
- Exact signed activation dashboard deployed to production.
- All 37 production HTTPS assets independently verified.
- Now Playing styling correction deployed.
- Existing Finder-specific rate-limit mitigation preserved.
- Previous signed release and rollback container retained.
- Backup service verified against the new active revision.

Outstanding:
- Real authenticated desktop activation acceptance.
- Actual installed client update and recovery acceptance.
- Finder concurrent upload correctness after mitigation.
- iOS share extension signing and handoff correction.
- Native mobile OTA compatibility and publication hardening.

Mobile OTA source remains uncommitted and was not
included in this production deployment.


### 10 December — Native OTA integration recovery

AUTHN-340 remains active current development.

- Mobile publication durability tests: 15/15 passed.
- Desktop update route tests: 14/14 passed.
- Use fingerprint.config.cjs for CommonJS configuration
  in the dashboard's ES module package.
- Include native preparation scripts and the public
  update certificate in the runtime fingerprint.
- Verify reproducible local runtime resolution.
- Verify actual compiled IPA, simulator, APK and AAB
  runtime fingerprints in native CI.
- Record artifact hashes, workflow identity and revision.
- Verify compiled iOS OTA trust configuration.
- Export corresponding unsigned mobile update candidates.
- Preserve embedded fallback and anti-bricking measures.
- Keep publication authorization disabled.

Remaining publication gates:
- Verify compiled Android OTA trust configuration.
- Check device/simulator and APK/AAB runtime consistency.
- Verify signed rollback directives.
- Verify genuine native-client protocol interoperability.
- Configure protected mobile signing and release automation.
- Deploy credential-free mobile HTTPS delivery.
- Prepare synchronized production release and web export.
- Perform actual installed-device OTA acceptance.

No new agentic features implemented.


### 10 December — Mobile rollback and signing setup

AUTHN-340 remains active.

- Signed rollBackToEmbedded directives implemented.
- Rollback uses monotonic signed publication history.
- Rollback is scoped to the selected platform and runtime.
- Multipart directive responses supported.
- Tampered directives rejected.
- Later compatible updates can supersede rollback.
- Existing permanent mobile RSA identity retained.
- Mobile signing secret registered in the
  mobile-update-signing GitHub environment.
- Signing environment restricted to testing.
- Actual CI publication authorization remains pending.
- No production private key storage.
- No mobile OTA publication performed.

Remaining:
- Native artifact and fingerprint verification.
- Compiled Android OTA certificate verification.
- Artifact-bound automated signing workflow.
- Explicit rollback publication command.
- Native protocol and rollback acceptance.
- Production mobile delivery infrastructure.
- Synchronized release deployment.


### 10 December — Artifact-bound mobile signing

AUTHN-340 remains active current development.

- Mobile rollback suite passed 18/18 tests.
- Permanent mobile signing secret registered.
- Native export jobs include public Expo configuration
  in their exact export file inventories.
- Add explicit mobile-update-signing workflow.
- Require successful native-preview workflow_dispatch
  from testing and the exact signing source revision.
- Require all four native build jobs to succeed.
- Verify source workflow attempt and artifact receipts.
- Independently verify compiled runtime fingerprints.
- Verify IPA/simulator and APK/AAB runtime consistency.
- Verify Android release package signature.
- Independently inspect Android APK compiled OTA
  configuration and embedded RSA certificate.
- Verify every exported file against its SHA-256 receipt.
- Use only the protected signing step for private-key access.
- Do not install application npm dependencies in the
  secret-bearing signing job.
- Emit signed candidate artifacts, not live deployment.
- Keep production deployment authorization false.

Older validation exports do not contain the new public
Expo configuration inventory and are not eligible for
this signing workflow.

Remaining:
- Complete native CI validation.
- Exercise independent Android verification against real APK.
- Prepare the next synchronized release.
- Verify actual protected signing workflow execution.
- Implement approved production import and publication.
- Deploy mobile update delivery infrastructure.
- Verify real-device update installation and rollback.
- Implement update-only export workflow for compatible
  future JS changes without requiring full native rebuilds.

The initial signing path intentionally requires matching
native artifacts. A future update-only workflow must
reference approved installed-runtime evidence rather
than rebuilding native applications for every JS update.


### 10 December — Mobile delivery hardening

- Preserve Editable independently from Writable.
- AUTHN-332 incorporates the Beat Saber backup example.
- Verify mobile asset SHA-256 before HTTP delivery.
- Refuse corrupted immutable content.
- Bound verification memory to one MiB per asset request.
- Preserve full response-lifetime request admission.
- Verify HEAD as well as GET integrity.
- Perform read-only production infrastructure preflight.
- Do not enable mobile OTA delivery before native
  compatibility and publication acceptance.

Native OTA signing and production deployment remain
separate operations.

No mobile update or rollback published.


### 10 December — Unified GitHub release architecture

Explicit user clarification:

The intended end state is an integrated GitHub Actions
release system capable of independently building,
signing, verifying, publishing and deploying X-Center ID.

It must support:

- Full desktop installer builds on all supported platforms.
- Full iOS and Android native application builds.
- Production web dashboard deployment.
- Production API deployment.
- Independent signed desktop dashboard OTA updates.
- Independent signed mobile Expo OTA updates.
- GitHub Releases with permanent installer download URLs.
- Stable and nightly distribution metadata.
- AltStore source generation and publication.
- Obtainium-compatible Android distribution.
- Synchronized changelogs, versions and source receipts.

The normal approved release process should not require
manual artifact transfers, SSH deployment commands,
local signing operations or manual Nginx modifications.

Integrate existing work under AUTHN-311, AUTHN-312,
AUTHN-313, AUTHN-314, AUTHN-316 and AUTHN-333.

Do not replace working infrastructure merely to create
a different release architecture.

Release orchestration requirements:

- Explicitly select full release, compatible OTA release,
  API deployment, web deployment or nightly release.
- Automatically determine relevant native compatibility.
- Refuse OTA publication for incompatible native changes.
- Reuse previously verified native runtime evidence
  for compatible mobile JavaScript-only updates.
- Do not require full IPA/APK compilation for every OTA.
- Allow independent desktop dashboard signing without
  unnecessarily rebuilding every desktop installer.
- Distinguish dashboard updates from native desktop
  executable and helper updates.
- Preserve full installer distribution for incompatible
  native changes.
- Keep production web synchronized with every prepared
  application release.
- Bind every release to exact approved source revisions,
  workflow runs, attempts, checksums and signing receipts.
- Use protected signing and deployment environments.
- Keep permanent private signing keys off production.
- Publish complete immutable assets before activation.
- Preserve previous verified releases and safe rollback.
- Publish distribution metadata only after the referenced
  permanent download assets are available and verified.
- Keep nightly releases isolated from automatic production
  deployment unless separately approved.
- Avoid exposing private repository contents.
- Never bypass required authorization and safety gates.

Current update implementation audit:

Desktop:
- Full installer CI is working.
- Permanent signed dashboard CI is working.
- Production signed sequence 2001 is live.
- Automatic compatible dashboard update selection enabled.
- Trial health checks and last-known-good recovery implemented.
- Real authenticated installed-client acceptance pending.
- Independent OTA-only CI orchestration remains pending.
- Automatic production publication remains pending.
- Full native executable automatic updating is not established.

Mobile:
- Expo Updates dependency and native configuration implemented.
- Independent permanent RSA signing identity configured.
- Real native exports and signed HTTP asset delivery tested.
- Durable publication and signed rollback implemented.
- Asset corruption checks implemented.
- Native artifact compatibility verification in progress.
- Protected GitHub signing workflow implemented but not accepted
  through a successful real signing run.
- Production mobile delivery endpoint not yet deployed.
- Compatible update-only workflow not yet implemented.
- Real-device OTA installation and rollback not yet accepted.

Current fix acceptance:
- Latest recorded manual QA: 19 passed, 2 failed, 9 untested.
- Do not repeat already accepted manual tests unnecessarily.
- Now Playing styling correction deployed.
- Windows desktop packaging correction verified.
- Independent favorites, persistent audio, playback queues
  and five-minute inactivity behavior accepted.
- iOS Photos share handoff remains unresolved.
- Finder concurrent upload reliability remains unresolved.
- Finder-specific HTTP rate-limit mitigation deployed,
  but real concurrent persistence acceptance remains pending.
- Persistent navigation is not equivalent to full retention
  of scroll positions and unsaved editor state.
- Receiver-specific AirPlay, PiP and remaining native editor
  verification must not be reported as accepted without evidence.

Permission policy:
- User approves Private, Read-only, Manage and Read & Write.
- Writable implies Editable implies Browseable.
- Preserve existing Editable rename and deletion semantics.
- Writable permits content writes and authorized moves.
- AUTHN-332 remains queued for agentic implementation.

Assignment boundary:
- AUTHN-340 mobile OTA remains active current development.
- All existing deferred agentic features remain deferred.
- This clarification does not authorize implementation
  of the other queued agentic features.


### 10 December — Native AirPlay and sharing recovery

User-confirmed acceptance:
- Five concurrent Finder uploads succeed.
- Keyboard Done button works.
- Fullscreen rename title works.
- Audio-only AirPlay works.
- Video PiP and background playback work.
- Tab navigation and editor retention acceptable.
- Safari media artwork works.

Current source implementation:
- Fullscreen keyboard geometry and editor bottom inset.
- Correct native View instance reference.
- Preserve measurable native editor viewport.
- Downward dismissal gesture on editor action bar.
- Scoped video receiver playback capability.
- Two-hour capability expiration.
- Exact account session and video revision binding.
- Revocation on preview teardown and session termination.
- Protected and hidden folders excluded.
- Support receiver GET, HEAD and byte-range requests.
- Per-grant and global stream concurrency limits.
- No account bearer credentials in playback URL.
- Dedicated Nginx delivery location prepared.
- Video system metadata includes filename and thumbnail.
- Native audio and video local artwork support.

Sharing:
- LiveContainer-inspired dedicated App Group discovery.
- Validate actual accessible container.
- Prefer in-place original Photos file bookmark.
- Use security-scoped bookmark handoff.
- Atomically claim incoming bookmark in containing app.
- Apply existing scoped file validation and private copy.
- Retain existing Expo file-copy fallback.
- Preserve working Files sharing.
- Do not use unrelated SideStore or AltStore containers.

Confirmed local validation:
- Account file regressions: 19/19.
- Dashboard regressions: 39/39.
- Six native Swift files passed syntax parsing.
- Native preparation is byte-for-byte idempotent.
- TypeScript reference type corrected.

OTA:
- Retain compiled-runtime artifact binding.
- Retain managed fingerprint as separate evidence.
- Select exact IPA, simulator, APK and AAB filenames.
- Distinct target runtime identities remain explicit.
- Future update-only compatibility reuse remains gated.
- Dispatch updated native validation matrix.

Remaining acceptance and infrastructure:
- Actual native compilation.
- Actual AirPlay receiver playback and metadata.
- Actual installed Photos sharing.
- Common dedicated App Group signing authorization.
- Production AirPlay API and Nginx deployment.
- Production mobile OTA delivery.
- Protected mobile signing workflow acceptance.
- Compatible mobile update-only workflow.
- Finder larger-batch pacing.

A playback URL is a temporary bearer capability.
Do not log, persist or expose it outside the intended
playback session.

Agentic queue remains unchanged.


### 10 December — Native recovery validated locally

Batch 140C:
- Account file regressions passed 19/19.
- Dashboard regressions passed 39/39.
- Update regressions passed 35/35.
- Native Swift parsing passed.
- Native patch preparation is idempotent.
- TypeScript and web export passed.
- Source revision 91ea195 pushed to testing.
- Native validation run 48521951879 dispatched.
- Production remains on ab79ec7.

Batch 141:
- Correct undefined private-key variable in CI signer.
- Preserve permanent mobile RSA signing identity.
- Bind signing workflow to an explicit native source SHA.
- Allow native artifact reuse only when the exact source
  tree differs exclusively in approved signing,
  deployment configuration or documentation files.
- Require the native source to be an ancestor of the
  signing workflow revision.
- Preserve native source and signing source separately
  in signed candidate provenance.
- Refuse unsigned Android manifest fallback.
- Name signed candidate artifacts by source revision,
  signing run and signing attempt.
- Prepare credential-free mobile update Nginx delivery.
- Perform read-only production infrastructure preflight.

The infrastructure-only reuse rule is not authorization
for arbitrary JavaScript OTA compatibility.

Remaining:
- Complete native validation run.
- Verify protected GitHub signing against actual artifacts.
- Implement public-key-only signed candidate import.
- Deploy AirPlay and mobile delivery infrastructure.
- Publish a synchronized application release.
- Verify real-device OTA and rollback.
- Implement compatible update-only workflow.
- Complete Finder request pacing.

No production mobile update or rollback published.
No new signing identity generated.
No agentic assignment promoted.


### 10 December — Public-key mobile candidate staging

AUTHN-340 remains active.

- Independent signed mobile candidate importer implemented.
- Explicit expected native and signing source revisions.
- Exact workflow run and attempt receipt validation.
- Permanent RSA public-key fingerprint pinned.
- Signed manifest platform, runtime and revision checked.
- Device IPA and APK runtime receipt agreement required.
- Exact asset SHA-256 and Expo MD5 keys verified.
- Unexpected files and symlinks rejected.
- Bounded asset size, total size and filesystem inventory.
- Asset copy memory bounded to one MiB.
- Durable private staging with exact signed bytes.
- Existing staging destinations cannot be overwritten.
- Private signing material is not needed.
- Production update pointers remain untouched.
- macOS test temporary paths canonicalized.
- Filesystem security restrictions preserved.
- Explicit candidate root symlink regression.
- Runtime mismatch regression checks the actual reason.

Workflow receipt provenance is not itself cryptographically
signed. Production import also requires authenticated GitHub
workflow and exact artifact identity verification.

Initial importer covers iOS device and Android APK candidates.
Rollback publication and other distinct native target runtimes
require their own activation validation.

Remaining:
- Complete native validation workflow 48521951879.
- Execute protected signing against actual native artifacts.
- Download exact authenticated signing candidate.
- Verify permanent-key signed candidate.
- Implement monotonic production activation.
- Deploy AirPlay and mobile delivery infrastructure.
- Prepare synchronized native, desktop and web release.
- Verify installed-device updates and rollback.
- Implement compatible update-only workflow.
- Complete Finder request pacing.

No production mobile update or rollback activated.
Agentic queue remains unchanged.


### 10 December — Monotonic mobile publication activation

Batch 142A completed:
- Mobile update protocol tests passed 21/21.
- Independent staging tests passed 9/9.
- Importer revision bf21ba6 pushed.
- Native artifact reuse gate preserved.

Batch 143:
- Implement public-key-only candidate activation library.
- Independently reverify the original candidate before
  attempting production publication.
- Serialize publication with an exclusive activation lock.
- Inspect existing signed historical releases.
- Reject older timestamps even if the current pointer
  is missing or still references an older release.
- Reject conflicting immutable asset contents.
- Install complete assets before finalizing manifests.
- Preserve exact signed release bytes.
- Activate each platform using atomic pointer replacement.
- Permit idempotent retry of the latest identical release.
- Preserve previous manifests and immutable assets.
- Never automatically rewind a mobile publication.
- Keep the private OTA signing key outside production.

Limitations:
- Paired platform activation is not a single filesystem
  transaction. Each runtime pointer is independently atomic.
- Interrupted activation can be retried using the exact
  candidate, after establishing exclusive writer ownership.
- Stale locks fail closed and need verified recovery.
- Authenticated GitHub run and artifact provenance must be
  checked by the production deployment wrapper.
- Use only a trusted, operator-controlled publication tree.
- Actual installed runtime and update compatibility remain
  separate acceptance requirements.
- Production disk quotas, retention and signed rollback
  activation require further integration.

No production activation performed.
No production deployment wrapper enabled.
No private key transferred.
Agentic queue remains unchanged.


### 10 December — Actual release delivery preparation

Batch 143:
- Mobile staging and activation suites passed 35/35.
- Activation infrastructure revision 39a7afe pushed.
- Both iOS native builds passed compiled OTA verification.

Batch 144:
- Add dashboard-only mode to existing desktop release CI.
- Preserve full desktop installer builds as the default.
- Preserve the existing permanent signing identity and
  monotonic sequence allocation across full and OTA builds.
- Implement authenticated GitHub mobile candidate retrieval.
- Verify native and signing workflow source and run identity.
- Require the exact signing artifact name and attempt.
- Verify the GitHub artifact archive SHA-256 digest.
- Extract archives with bounded size and safe paths.
- Independently verify signed manifests and assets.
- Provide explicit public-key-only activation entrypoint.
- Prepare production mobile publication and trust storage.
- Install only the pinned public RSA certificate.
- Keep candidate storage private and root-owned.
- Do not automatically activate a downloaded candidate.
- Dispatch canonical desktop dashboard signing.
- Dispatch mobile signing only after native validation.

Production routing and application containers unchanged.
No mobile update pointer activated.
No native rebuild required by these infrastructure changes.

Agentic queue remains unchanged.


### 10 December — Native and desktop OTA build acceptance

- Native validation run 48521951879 passed all four jobs.
- Compiled device, simulator, APK and AAB runtimes verified.
- Native AirPlay, keyboard, media metadata and bookmark
  sharing changes compiled successfully.
- Independent desktop OTA run 48526392820 succeeded.
- Full desktop installer rebuild intentionally skipped.
- Canonical desktop sequence 3001 independently verified.
- Complete API regression suite: 118 passed, one skipped.
- Exact deployment source staged.
- Existing Nginx configuration captured without modification.
- New mobile signing workflow callable through registered
  desktop release workflow.
- Protected signing environment remains in force.
- No main branch merge performed.
- Artifact retrieval verifies actual successful signing job.
- Installed-device OTA and receiver behavior remain unverified.

Production remains unchanged.
Agentic queue remains unchanged.


### 10 December — Installed acceptance recovery

User-confirmed on the updated native build:
- Video AirPlay receiver playback succeeds.
- Native video system filename succeeds.
- Native audio AirPlay artwork succeeds.
- Audio artwork switching appears correct.
- Protected video external playback restriction passes.
- Web and desktop playback and PiP pass.
- Web and desktop dashboard UI accepted.

Open failures:
- Native video system thumbnail remains absent.
- iOS sharing remains broken for both Photos and Files.
- LiveContainer-hosted Files sharing not retested.
- Native fullscreen editor keyboard consumes almost
  the entire viewport through excessive blank padding.
- User rejects the action-bar dismissal gesture.
- Desktop AirPlay selector does not appear.
- Web AirPlay does not work.
- Desktop sequence 3001 reached high-water state but
  has no active, previous or trial bundle.

Requested corrections:
- Remove the action-bar gesture.
- Apply fullscreen keyboard overlap exactly once.
- Rename Make regular folder to Remove authentication.
- Preserve the distinct Convert to regular folder action.
- Narrow phone web: list -> direct fullscreen preview.
- Wide web and Electron desktop layouts unchanged.
- Preserve music controller and existing preview actions.
- Diagnose desktop trial failure without clearing
  high-water state or reducing health requirements.
- Investigate Safari-compatible receiver authorization.
- Investigate actual macOS AirPlay integration.
- Diagnose native video artwork delivery.
- Diagnose installed share-extension entitlements,
  provider handoff and fallback behavior.

Native signing infrastructure remains separate.
Agentic assignments remain unchanged.


### Standalone sharing acceptance clarification

User-confirmed:
- Files sharing has only ever worked through LiveContainer.
- Standalone Files sharing has never worked.
- Standalone Photos sharing has never worked.
- LiveContainer Photos sharing remains unconfirmed.

Do not classify standalone Files sharing as a regression
of a previously accepted standalone implementation.

Separate investigations:
- Final signed main application and extension App Groups.
- Share-extension copy and persistent payload handoff.
- Native application foreground recovery without a URL.
- Unsupported automatic containing-application launch.
- LiveContainer direct document forwarding compatibility.

Acceptance requires actual standalone device testing.
Swift syntax and unsigned IPA validation are insufficient.


### Sharing device results — confirmed

- LiveContainer Files forwarding: works.
- LiveContainer Photos/image forwarding: silently fails.
  The guest application opens normally without showing
  the incoming file destination picker.
- Standalone Files and Photos: both show an App Group
  shared-storage access error.
- Standalone failure occurs before attachment processing.
- Do not classify either standalone route as working.
- Keep standalone entitlement verification separate
  from LiveContainer document forwarding.
- Do not broaden shared-container access to unrelated
  App Groups to work around missing authorization.

Added anonymous native delivery diagnostics.
Actual final signed application remains necessary
for a conclusive entitlement compatibility audit.


### Standalone signing and LiveContainer diagnosis

Standalone installation uses SideStore:
Keep app extensions (use main profile).

Standalone Files and Photos both reach the share
extension but fail its App Group access check.

Original iOS build uses CODE_SIGNING_ALLOWED=NO
and packages the native product directly.

LiveContainer fork e17c68568dd0941512c1b75e8e2f62c01bfb5e7d:
- ShareExtension/ShareModels.swift only loads URL
  representations.
- Images without a URL representation produce an
  empty payload.
- The launcher accepts an empty payload and opens
  the guest without an incoming attachment.
- Correct media-provider handling in LiveContainer
  separately from X-Center ID.
- Preserve working Files forwarding.
- Do not silently launch an app with an unsupported
  or failed attachment.

Original IPA entitlement audit: missing-embedded-app-group
Final installed signing remains unverified.

### iOS distribution entitlement packaging

The original 1.9.13 build 58 IPA was independently
verified and inspected.

Both application targets declare:
group.com.xarber.authnjs.dashboard

Neither original executable contained embedded App
Group entitlements because the native build disabled
code signing before packaging.

The corrected distribution preparation embeds the
actual generated entitlement requests using ad-hoc
signatures and verifies the main application and share
extension independently.

Future CI builds read the generated Xcode target
entitlement files rather than inventing signing values.

Final developer signing and provisioning are still
required. SideStore main-profile compatibility and
installed App Group access remain unverified.

The old compiled IPA packaging proof is not an
official signed OTA release or a replacement for the
original verified native artifact.

### Standalone sharing entitlement proof — device acceptance

User tested the entitlement-corrected IPA of the original
1.9.13 build 58 using SideStore's unchanged setting:
Keep App Extensions (Use Main Profile).

Confirmed on the actual iPhone:
- Standalone Photos sharing succeeds.
- Standalone Files sharing succeeds.
- Both payloads can be uploaded after manually opening
  X-Center ID.
- Photos sharing does not automatically launch the app.
- Files sharing reports a misleading shared-storage
  handoff error despite delivering a usable file.
- The incoming destination picker reportedly only
  appears on the home screen.

The original App Group packaging defect is resolved
for the tested SideStore configuration.

Remaining sharing work:
- Durable atomic payload metadata handoff.
- Accurate success and failure reporting.
- Best-effort application launch with manual-open fallback.
- Global iOS incoming-share presentation.
- Actual installed-device acceptance of these corrections.
- Separate LiveContainer Photos provider correction.

The newer recovery implementation is not yet compiled.

### Native macOS AirPlay implementation

- Native AVKit helper uses AVPlayerView and AVRoutePickerView.
- Electron main process requests an ephemeral receiver grant.
- No account credentials or arbitrary URLs are passed to
  the helper.
- Receiver capability is transferred through stdin.
- Main-window and main-frame sender checks are mandatory.
- Preview dismissal, account changes and application exit
  terminate native playback.
- Grant revocation is attempted on helper termination.
- Only server-authorized unprotected videos are eligible.
- Native helper compilation passed for arm64 and x86_64.
- Explicit CoreMedia linkage is included in local and CI builds.
- Eight controller regression tests passed.
- Native malformed-input rejection passed.
- Dashboard TypeScript validation passed.
- Desktop release workflow includes the helper.
- Permanent iOS entitlement packaging correction retained.

The first version uses a separate native playback window.

Continuous bidirectional playback-position synchronization
with the Electron video element is not implemented.

Real authenticated Electron grant issuance and AirPlay
receiver playback remain subject to release acceptance.

### Permanent mobile OTA signing — successful protected build

- Permanent RSA signing key and all trusted certificates match.
- No key regeneration or environment-secret replacement needed.
- Reusable signing job was receiving an empty signing secret.
- Registered desktop workflow now executes the protected
  mobile signing job directly.
- Infrastructure revision:
  550ac1e5d05ee4afbd82c9e2f3cd8516ef3dc704
- Native build revision:
  91ea195de5c6b3faaba7b10b05e59c205a07440e
- Original native run: 48521951879, attempt 1.
- Successful protected signing run: 48641352358, attempt 1.
- Signed artifact: 16451454464.
- Artifact SHA256:
  e95112f5438cfaf3a4cb68daa2fe0fa3f5680c51e4006b6dbe9c3c7c3d9616f8
- Independent authenticated artifact import and staging verified.
- Native source compatibility allowlist remains unchanged.
- Recovery worktree advanced to the signing infrastructure
  revision without losing accumulated release changes.
- Permanent iOS App Group entitlement packaging retained.

The signed candidate uses the original native runtime.
Production activation and installed-device OTA acceptance
remain outstanding.

Newer native sharing, keyboard, video artwork and desktop
AirPlay corrections require the combined release build.

### Finder upload transport recovery

The existing two-phase WebDAV receive/commit architecture
is preserved.

- Finder upload initialization, chunk and commit requests
  retry explicit HTTP 429 throttling responses.
- Retry-After values are respected within a bounded budget.
- Each request is limited to four total attempts.
- Identical chunk submissions can recover from transient
  transport errors and HTTP 502/503/504 responses.
- The serialized chunk payload remains unchanged.
- The existing server verifies previously received bytes
  before acknowledging a replay.
- Transfer-specific retry routes require canonical UUIDs.
- Account authorization is checked before every attempt.
- Caller cancellation interrupts backoff.
- Ambiguous initialization and commit failures are not
  automatically replayed.
- Other mutation endpoints do not gain retry privileges.
- Exact offset and final committed-file ID confirmation
  requirements remain unchanged.

All eighteen focused transport regression tests passed.
The original desktop regression suite also passed.

A lost final commit acknowledgement can still leave
an uncertain result, especially for replacements.
Such a result must not be reported as a successful upload.

Real large-batch Finder acceptance remains required.

### Combined recovery release validation

The recovery corrections are consolidated for a full
1.9.13 native and desktop release.

Included:
- Desktop signed dashboard interception lifecycle fix.
- Permanent iOS App Group entitlement packaging.
- Independent verification of the final packaged IPA.
- Atomic incoming-share metadata handoff.
- Global iOS incoming-share presentation.
- Manual-open fallback for restricted extension launches.
- Mobile keyboard inset correction.
- Removal of the problematic editor dismissal gesture.
- Native video artwork preparation.
- Narrow mobile-web library navigation and fullscreen previews.
- Remove authentication wording.
- Browser video AirPlay receiver authorization.
- Native macOS AVKit AirPlay player.
- Finder bounded upload transport recovery.
- Direct protected mobile OTA signing infrastructure.
- Standard CI inclusion of web receiver regression tests.

Local dashboard, API, mobile publication and desktop
regression commands completed successfully.

The marketing version remains 1.9.13.
Native runtime fingerprints, source revisions and signed
release sequences distinguish the new builds.

Production web must be updated using the canonical
dashboard from the corresponding desktop workflow.

Native compilation, packaged artifact verification,
installed-device tests, actual receiver playback and
large-batch Finder acceptance remain separate gates.

No production activation is implied by this commit.
The LiveContainer Photos correction remains separate.

### 11 December — Recovery evidence and music playback work
- The combined recovery revision `d2ea679` passed the [native matrix](https://github.com/Xarber/xcenter-id/actions/runs/48649415752) (iOS device and Simulator, Android APK and AAB) and [desktop matrix](https://github.com/Xarber/xcenter-id/actions/runs/48649422389) (canonical dashboard, both macOS architectures, Windows, Linux). [Protected mobile signing](https://github.com/Xarber/xcenter-id/actions/runs/48658710273) succeeded in a separate signing-only run. These outcomes do not establish installed acceptance.
- The production website revision endpoint returned `b9bb02d35abd6cdf38a6065f29eae5e6d0cab632`. Recovery rollout, installed-device OTA, actual AirPlay playback, standalone share acceptance and large Finder uploads still require evidence. The separate LiveContainer Photos correction remains open.
- **AUTHN-334 — In Progress.** Managed web and desktop account playback supports shuffle and all three repeat modes. Managed native account playback supports repeat. Shared queue tests cover shuffling, restoring order inputs, and repeat boundaries. Next implement native shuffle with position restoration and extend controls to protected and app-container local playback. Check foreground and lock-screen playback on physical targets.
- **AUTHN-332, AUTHN-333, AUTHN-335–339 — Queued.** App-granted Writable, production deployment automation, and the five new library kinds remain separate implementation items. **AUTHN-340** remains in progress pending installed acceptance and production activation.
### Native device acceptance follow-up

Actual device feedback after the combined release build:

- Sharing from Photos and Files both succeeds after manually
  opening the containing application.
- Automatic foreground app launch is still not working.
- Upload here and Cancel must be fixed at the bottom,
  with a dominant Upload button and compact X.
- Note editor still has excessive keyboard/safe-area space.
- Swipe-down dismissal is still present.
- System video artwork is still absent.
- Native library layout requires further correction.

Follow-up source changes:
- Controlled destination selection and fixed bottom actions.
- Removed manual measured keyboard-overlap padding.
- Single outer keyboard height adjustment.
- Disabled native dismissal gestures in note/code previews.
- Replaced old native photo grid with thumbnail file rows
  and right chevrons.
- Retained existing fullscreen photo/video viewer.
- Independent, item-scoped video artwork generation task.
- Bounded generation retry and stale-artwork cleanup.
- Small server thumbnail and artwork cache length verification.

The automatic launch problem remains open.
Do not declare it fixed merely because file transfer works.

Native source syntax and dashboard type checks are not
a substitute for actual installed-device acceptance.

The verified d2ea679 release artifacts remain unchanged.
Production web/API deployment remains outstanding.

### Clarified responsive library and direct sharing requirements

- Native library layout was already correct.
- Restore the existing native Photos grid exactly.
- Preserve the existing fullscreen photo/video viewer.
- Narrow browser AND desktop shell viewports must use
  file list -> fullscreen preview navigation.
- Wide desktop viewports retain their original split layout.
- Keep the approved fixed bottom Upload here button
  and compact X action.
- Replace the system upload completion alert with the
  existing custom application dialog.
- Confirm exact received offsets and committed file identity
  before showing upload success.

Direct iOS Share Extension uploads:
- Do not depend on unsupported automatic app foregrounding.
- Present the same destination-selection flow in the extension.
- Use an independently scoped upload-only credential.
- The backend stores credential hashes and checks the live
  originating native account session.
- Maximum credential lifetime is seven days, renewable
  only through the authenticated native application.
- Never grant access to existing file contents, protected
  folder ancestry, replacement or account mutations.
- Reuse canonical encrypted chunk uploads and quota checks.
- Require explicit server commit acknowledgement.

The restricted backend upload path is prepared and has
a focused HTTP regression covering actual uploaded bytes.

Still required:
- Native credential provisioning and revocation lifecycle.
- Protected App Group credential storage.
- Swift Share Extension destination picker and uploader.
- Additional protected-folder and expiry regressions.
- Real installed-device extension upload acceptance.
- Custom extension-local completion presentation.
- Distinct native build identification for acceptance.

The seven-day credential lifetime is an implementation
default, subject to acceptance and security review.

Keep the previously verified OTA artifacts intact.
Production web/API and desktop/mobile OTA deployment
remain outstanding.

### Direct share upload and OTA diagnostics

Mobile:
- Developer Options expose the active source revision,
  update ID, runtime version, channel and launch source.
- CI stamps the exact revision into the native and
  matching OTA JavaScript exports.
- Native build number advances from 58 to 59.
- Marketing version remains 1.9.13.
- Independent embedded binary revision identification
  still requires a native build stamp.
- Only a restricted upload credential is stored in
  the dedicated App Group, with complete file protection.
- Account switches and sign-out clear the shared credential.
- Direct Share Extension destination selection uses the
  existing encrypted and quota-checked upload protocol.
- The extension does not require foreground app launching.
- Upload here and compact X remain at the bottom.
- Upload progress replaces the entire picker.
- The screen displays an upload symbol, filename,
  acknowledged byte count and progress percentage.
- Exact server commit confirmation is required.
- Completion replaces the entire progress screen with
  a checkmark and Upload complete heading.
- Success dismisses the extension after approximately
  1.5 seconds, without a native alert.

Desktop:
- Three clicks on the settings version reveal diagnostics.
- The embedded, active, downloaded, rollback and trial
  bundle identities are displayed separately.
- Shell revision is embedded during CI packaging.
- The existing OTA store performs read-only inspection.
- No reset, activation or downgrade controls are exposed.
- Diagnostic IPC remains restricted to desktop settings.
- Native clipboard integration copies the diagnostic record.

Remaining:
- Compile generated Swift in the actual native build.
- Confirm protected-folder and expiry negative cases.
- Verify credential lifecycle during account switches.
- Test partial uploads and uncertain commit recovery.
- Verify desktop diagnostic state with real OTA activation.
- Verify correct installed build and active mobile revision.
- Deploy matching production API and canonical dashboard.
- Publish and activate verified mobile and desktop updates.
- Perform real installed-device acceptance.

No production activation or additional builds were
performed during this implementation batch.

### 11 December — Stable synchronization, native shuffle and recovered acceptance work

- Live web and the public desktop OTA manifest both identify 1.9.13 at `b9bb02d35abd6cdf38a6065f29eae5e6d0cab632`. The desktop manifest reports sequence 3001. The [canonical dashboard run](https://github.com/Xarber/xcenter-id/actions/runs/48526392820) succeeded. Merged the deployed commit with the outstanding legacy-retirement commit on `main` at `2149854`. Its source tree exactly matches the deployed revision. Merged `main` back into `testing` at `973223f`. Both pushes succeeded. The newer recovery build remains separately tracked and was not promoted as deployed.
- **AUTHN-334 — Implemented for managed playback.** Native shuffle keeps the authorized queue and restores the current position when replacing the Expo playlist. Turning it off restores the original order. TypeScript and 14 playback tests passed. Physical playback and lock-screen acceptance, and protected/app-container local controls remain open.
- Integrated the detached release worktree’s 30 tracked changes and four new source files in `adfc697`. The worktree remains intact. Its iOS extension includes destination selection, bottom actions, acknowledged progress, completion, and scoped uploads. Generated Swift passes parsing. The local Xcode link points to an unavailable volume, so UIKit typechecking and a physical share test remain pending. The grant expiry regression now checks the renewed expiry. All 69 focused share and OTA checks passed.
- The standalone Antigravity commit is patch-equivalent to an integrated commit. The older library worktree has six local release metadata edits. Keep those edits intact because their version predates the current release. Leave unrelated untracked workspace files untouched.
- **AUTHN-333 — In Progress.** User confirmed that `main` pushes should build, sign, publish and deploy, and `testing` pushes should not start a release. Added a main-only build and signing orchestrator. Added and verified `main` branch rules in both signing environments while retaining their `testing` rules. Next connect protected appliance deployment, stable publication, signed OTA activation, rollback and distribution synchronization. GitHub reports zero self-hosted runners and no repository deployment secret. No release workflow was started for these changes.
- **AUTHN-340 — In Progress.** The current desktop manifest is live; mobile activation and installed acceptance remain pending. Regression evidence covers signatures, runtime compatibility, asset integrity, staging, rollback and downgrade refusal. Installed-device verification is still required.
- The user excluded the separate LiveContainer Photos correction from this assignment. Keep the remaining queue, including AUTHN-332 and AUTHN-335–339, open.

### AUTHN-341 — Synchronize public documentation and SDKs

**Queued.** Reconcile the public developer guides, API reference, all SDK language surfaces and the integration skill against the current X-Center ID contract and the changes in this assignment. Update feature coverage, permissions, requests, responses, errors, examples and platform limits as applicable. Preserve backwards compatibility and distinguish shipped behavior from pending work. Validate with the repository's existing tooling. Check and preserve local SDK changes before synchronization and publish only through its established channel.

### 11 December — Release candidate and SDK checkpoint
- **AUTHN-333 — In Progress.** Main CI now checks one complete installer matrix against the same source revision, workflow run and attempt as the signed mobile and canonical desktop receipts. It generates installer checksums and a candidate receipt. Authenticated post-CI staging accepts the unified production workflow as well as manual testing runs. Synthetic candidate verification and tampered installer rejection passed with Python's standard library. Protected production invocation, stable publication, distribution synchronization and OTA activation remain open.
- **AUTHN-341 — In Progress.** SDK `testing` commit `fa9ec66` adds app-container folder and library methods for JavaScript/TypeScript, Swift, Kotlin and Dart/Flutter. Eleven JavaScript data tests passed and the Swift source parsed. Installed native SDK validation, other feature deltas and SDK release remain open. Hosted reference has language-specific pages for folder creation, update and deletion. All six focused reference checks passed.
- App-container folder PATCH now validates name, conversion, visibility, scope and destination before making writes. Four application-data regressions passed, including preserving visibility after a rejected conversion.
- The appliance backup unit last reported success. Application, state and infrastructure mounts have about 24 GiB free, while the Docker root has about 735 MiB free. Stopped three unused older web/API containers after checking Nginx routing. Kept live `b9bb02d`, rollback `ab79ec7` and separate mail services. No SDK, Xcode or test-tool installation. Local Android device inventory was empty and the existing Xcode target volume is unavailable.
- **AUTHN-332 — In Progress.** Existing app-container file replacement now requires explicit app-granted Writable, above Editable and Browseable. Existing files retain their previous permissions. Account grants are rechecked on chunk/commit, the commit keeps the current metadata and item ID, and a library replacement must match the library kind. The focused API test passed invalid grant, revoked commit, cancellation and successful stable-ID replacement. Folder/root grants, safe move and creation, SDK Writable interfaces, dashboard/Finder/File Provider and installed acceptance remain pending.
- Broader existing tests before the Writable patch passed 48 dashboard, 415 desktop and 119 API tests with one API skip. Focused API coverage was rerun after the Writable patch.
- **AUTHN-332 — In Progress.** Added Replace in the web, desktop and native dashboard for explicitly Writable app-container files. Added note/code editing for Writable entries and Finder replacement with exact source digest and committed ID validation. An invisible folder's files cannot be opened through a Browseable-only account file URL. The focused API and Finder transport checks passed. Native and macOS Finder runtime verification, folder/root permissions, creation, moves and File Provider remain open.
- **AUTHN-341 — In Progress.** SDK `testing` commit `cd48406` exposes the explicit per-file Writable grant in JavaScript/TypeScript, Swift, Kotlin and Dart. Existing SDK data tests and Swift parsing passed. This provider change is not live yet.
- **AUTHN-340 — Verified staging only.** Independently fetched artifact `16461307609` from protected run `48658710273`, verified its GitHub archive hash, bounded unpacking and 38 signed assets for `d2ea679`. Both exact runtime fingerprints returned HTTP 204 on the public signed-manifest endpoint, so neither candidate was observed live. Keep the candidate available as recovery evidence. The newer direct-sharing and Writable provider sources still require compatible builds before activation.
- Latest focused verification: 48 dashboard tests and TypeScript passed, and 10 focused API/Finder tests passed. Local UADS validation could not import `jsonschema`. The current task prohibits installing additional tools, so validate through the existing quality workflow when applicable. Unsigned commits pushed to `testing` in both repositories. No production deployment or new installer build in this checkpoint.
- Next runnable implementation: finish AUTHN-332 folder and root permissions, enforce writable ancestry and source/destination rules through create, upload and move, and wire the flags through SDKs and all clients. Then finish protected release deployment and distribution before promotion. Preserve earlier device, release and library tasks.
- **UADS §0 usage checkpoint (11 December).** Five-hour allowance 9% remaining, reset 18:13:27 CET. Weekly allowance 86% remaining, reset 18 December 13:13:27 CET. Five-hour allowance is below the 10% threshold. Work paused with the exact next implementation step above. Do not start release builds before remaining release preparation is complete.

### AUTHN-342 — CalDAV/CardDAV accounts, app permissions, and friend contacts

**Queued.** Add CalDAV and CardDAV account configuration in X-Center ID Settings, using platform-secure credential storage and validated TLS connections. Support adding, editing, testing, disabling, and removing server accounts. Keep credentials out of logs, SDK client bundles, exports and diagnostic reports.

Add granular app permission types for calendar access and contacts access, with clear read/write scope, collection selection where supported, consent and revocation behavior, and corresponding API, SDK, developer-portal and authorization-screen support. Preserve existing app permission compatibility and require server-side authorization on every operation.

Allow a user to explicitly link an X-Center ID friend to a local or synchronized contact. Use stable X-Center account identifiers as the association key; do not silently match or merge contacts by display name, email or phone. Show ambiguous/duplicate contacts for user selection, request platform contact permission only when needed, and keep the friend-to-contact mapping private and account-scoped. Support unlinking and permission revocation without deleting either the X-Center friend or the user's contact. Do not expose the contact database to apps unless the user separately grants the contacts permission.

Document CalDAV/CardDAV support, provider limitations, data flows, permissions and SDK usage. Add migration-safe API and UI behavior, conflict handling and tests for consent, revocation, duplicate contacts, changed contact details, account switching and credential protection. Verify interoperability against supported CalDAV/CardDAV servers before claiming compatibility.

### 11 December — AUTHN-332 folder and root grants

- **Implemented, pending installed acceptance.** The app can opt a linked account into root creation and grant cumulative Browseable, Editable and Writable on folders and libraries. Existing root and folder grants default to their prior access. The account API checks destination ancestry for uploads and creation, and checks both locations, the item and descendants for moves. Transfer chunks and commit recheck live grants. Account clients cannot edit grants or overwrite another entry by renaming or moving.
- Wired browser and native dashboard controls, Electron's Finder/WebDAV adapter, and File Provider capabilities to the shared API. Finder keeps the existing developer record workflow separate. Backup restore retains current file access for existing files, strips Writable when restoring a deleted file, and rejects restoring nested Writable files to the root. Archive import/export remains deferred.
- The companion SDK source commit `d0f4be4` adds root access and folder grant interfaces for JavaScript/TypeScript, Swift, Kotlin and Dart/Flutter. Updated the provider contract, hosted reference and vendored integration skill. SDK compilation and device tests for the native languages remain pending.
- Local source verification passed dashboard TypeScript, 48 dashboard tests, 418 desktop tests, 119 API tests and the UADS structural validator. The API HEVC runtime test skipped. SDK verification passed 17 non-browser tests and two Chromium smoke tests. The unrelated browser peer media test stalled locally and was stopped.
- Next acceptance requires an isolated issuer with matching provider and SDK revisions, installed iOS and Android clients, a mounted macOS WebDAV volume and a provisioned File Provider domain. Verify a Writable Music upload, denied read-only moves, revocation mid-transfer and observed permissions across those clients. No installer build, production deployment or SDK publication was started.

### 11 December — AUTHN-334 preview playback

- **Implemented, pending installed acceptance.** Local Music previews now use the same shuffle and repeat rules as managed playback. The queue retains original order when shuffle is disabled and derives its entries from the currently authorized listing and favorites filter. Toggling shuffle keeps the selected track and playback position. Automatic and manual navigation share the queue rules, and the web preview rebinds its media lease when the audio element changes.
- Three queue regressions, the dashboard suite and TypeScript passed. Verify protected and linked app Music previews on installed iOS and Android and in Electron. Physical playback and lock-screen acceptance remain open.

### 11 December — AUTHN-335–339 library preview checkpoint

- Added the Apps, 3D model, Vector, Spreadsheet and Presentation library kinds to the provider, clients and desktop mount, and documented the matching SDK scope and type changes. Browser and native viewers preserve original downloads and apply format-specific preview limits.
- Source coverage includes application headers and bounded Apple XML metadata, OBJ/STL geometry with orbit and pan, sanitized SVG/SVGZ, CSV/TSV and XLSX worksheets, and basic PPTX layouts in slide order. Unsupported formats and package icons, richer workbook and slide features, and installed acceptance remain open. See the app-container format documentation for current boundaries.
- Verified 126 API tests, 49 dashboard tests, 418 desktop tests, 11 SDK data tests and dashboard TypeScript. The provider HEVC test skipped. Installed device acceptance and release gates are outstanding.

### 11 December — AUTHN-342 DAV accounts and contact links

- **Implemented, pending interoperability and installed acceptance.** Settings supports public HTTPS CalDAV calendars and CardDAV address books, encrypted issuer credential storage, connection tests, disable and removal. App consent distinguishes calendar and contact read/write; the holder additionally grants access to specific collections. The delegated API rechecks both layers and requires conditional writes.
- Native local links use the system contact picker and device secure storage. Synchronized links store the selected CardDAV UID against the stable account and friendship with encrypted mapping storage. Duplicate names remain separate and duplicate UIDs are refused. Unlinking never modifies a contact.
- API and SDK fixtures passed. Provider source verification passed 130 API tests with one unrelated HEVC skip, dashboard tests and TypeScript. JS SDK data tests passed; the Swift, Kotlin and Dart sources still need their platform checks. Live DAV provider interoperability, installed contact picker acceptance and publication remain outstanding.

### 12 December — AUTHN-317–318 offline Music and lyrics

- Added bounded offline downloads to ordinary account Music on web and native, with account and file digest checks, progress, removal, Wi-Fi controls and expiring leases. Native stores verified media in app-private storage. An already open web session can play encrypted downloads offline. Protected, delegated and incoming-share files are excluded.
- Attached or embedded lyrics support plain text, LRC and TTML, with timed line and word highlighting, tap-to-seek and timing adjustment. Native downloads can retain the current lyrics and artwork. See [Offline Music and synchronized lyrics](OFFLINE_MUSIC.md) for what is available today.
- Verified 133 API tests, 49 dashboard tests, 13 web audio tests and dashboard TypeScript. The API HEVC runtime test skipped. Installed iOS and Android playback, web cold start, generic offline documents and catalog integration remain open. No external lyrics provider has been authorized.
- SDK quality run [48847529432](https://github.com/Xarber/xcenter-id-sdk/actions/runs/48847529432) passed web, Android and Flutter. GitHub canceled Swift because no hosted runner was available. A Swift-only retry is in progress.

### 12 December — AUTHN-311–314 release preparation

- AUTHN-313 ancestry verification used the complete repository history. `testing` contains every commit from `main` at `2149854`. No main-only patches need replaying. Main promotion starts the protected installer workflow and remains subject to the build start gate.
- AUTHN-314 now has scheduled and manual verification and publication code for GitHub nightlies. It reuses the exact completed main installer matrix, checks compiled app identities, Android signing and monotonic native build numbers, and verifies all uploaded prerelease assets before exposing them. It has no production deployment path. Synthetic distribution and release-candidate tests passed. The first complete real run and publication are pending.
- AUTHN-312 now documents the Obtainium GitHub source link, exact universal APK filter and separate prerelease channel selection. Real discovery and update verification depend on the permanent APK and an installed Android device. AUTHN-311 remains pending a compatible device IPA, verified entitlements, permanent asset URL and AltStore Classic installation.
- AUTHN-341 SDK quality [run 48847529432](https://github.com/Xarber/xcenter-id-sdk/actions/runs/48847529432) completed successfully after rerunning only Swift. Web, Android, Swift and Flutter passed at SDK revision `1a811d2`. SDK release and installed application acceptance remain pending.

### 12 December — AUTHN-315, AUTHN-316 and AUTHN-333 release gates

- AUTHN-315 has editable native Icon Composer artwork with separate card and identity layers. A clean Expo iOS prebuild added the package to the application target and selected `XCenterID` in both Xcode configurations. The native CI workflow now checks the compiled app icon and asset catalog for device and simulator packages. Apple rendering and Home Screen appearance checks are pending. Other platform icons keep using the existing asset.
- AUTHN-333 candidate verification can now call an optional read-only appliance preflight through a pinned SSH host key and a restricted GitHub environment. It checks backup readiness and the live issuer. Public HTTPS discovery and anonymous account-file denial passed against live revision `b9bb02d35abd6cdf38a6065f29eae5e6d0cab632`. Host checks, isolated staging, automated cutover and rollback remain open. The deployment connection has not been configured.
- AUTHN-316 still requires exact web assets, API compatibility, and live cutover verification for the next prepared release.

### 12 December — Queue reconciliation for 1.9.14

Provider and SDK promotion reviews are open as drafts. `testing` contains the published provider history and the SDK's published email-recovery work. The failed provider quality run `48911793630` reported Expo SDK version drift. The updated dependency lock passed the replacement run `48912018986`. The signed public desktop bundle at `b9bb02d` passed verification of all 37 listed files in a local copy. A modified HTML file was rejected.

| Task | Source status | Remaining acceptance or implementation |
| --- | --- | --- |
| AUTHN-309 | Ordinary-account library export and import with original bytes, type and favorites. Integration tests cover digest validation, isolation and upload retry. | Installed workflow acceptance. |
| AUTHN-310 | Reviewed the attributable Git range and retested the current library behavior. | Git commits contain a single recorded author. Complete NVIDIA-specific attribution requires the original worktree, patch or commit references. |
| AUTHN-311 | Validated the generator with the real iOS device IPA and independently checked embedded app and extension entitlements | Permanent host, genuine device captures, device signing and installed AltStore acceptance. |
| AUTHN-312 | Obtainium source link, APK asset selection and channel rules documented | Publish the approved APK and test update detection and installation on Android. |
| AUTHN-313 | Main ancestry checked and [provider promotion](https://github.com/Xarber/xcenter-id/pull/1) staged | Promote and verify the exact protected build and deployment. |
| AUTHN-314 | Schedule, manual verification, installer publication staging and monotonic native versions implemented | Configure the protected publication environment and verify the first permanent release. |
| AUTHN-315 | Editable Icon Composer layers compiled for iOS device and Simulator. The device IPA contains the selected icon and asset catalog. | Verify Home Screen modes on installed iOS. |
| AUTHN-316 | Canonical signed web export and a dashboard-only release mode | Perform staging and cutover, including the web-only deployment path. |
| AUTHN-317 | Ordinary files and Music downloads, native offline reopening, per-account limits, stale detection and file export implemented | Chromium verified offline reopening after closing the original tab. Electron uses its separate account session partition. Installed native and Electron cold-start acceptance remain pending. |
| AUTHN-318 | Embedded and imported text, LRC and TTML, timed segments, translations, romanization, backing vocals and timing controls implemented | Optional catalog adapter requires configured display rights and per-search metadata consent. Catalog results are ephemeral. Confirm a licensed provider and installed layout and playback. |
| AUTHN-319, AUTHN-320 | Per-library favorites and verified Electron bundle paths implemented | Installed rollout acceptance. Archive favorite round-trip is covered by the AUTHN-309 integration test. |
| AUTHN-321, AUTHN-323 | Native audio inactivity and scoped iOS extension upload paths are in source | Installed audio suspension, standalone share signing, container resolution and upload acceptance. |
| AUTHN-322 | Independent native, web and Electron tab histories and authorized ordinary folder scroll and photo filter memory | Unsaved ordinary drafts restore after fresh authorization and content verification. Installed navigation acceptance remains pending. |
| AUTHN-324, AUTHN-325 | The exact Linux package contains Finder timing and passed an isolated launch. Both Mac packages and Windows passed packaging. | Verify installed macOS and Windows launches and the native keyboard in portrait and landscape. |
| AUTHN-326, AUTHN-327, AUTHN-329, AUTHN-331 | Prior user acceptance recorded | The 1.9.14 regression matrix still applies. |
| AUTHN-328, AUTHN-330 | Finder concurrency and first-frame artwork source changes exist | Real mounted Finder latency and iOS system video artwork still need evidence. |
| AUTHN-332, AUTHN-334 | Writable ancestry and preview shuffle/repeat source implemented | Installed native and desktop verification. |
| AUTHN-333 | Exact installer receipt, protected signing, stable publication staging and read-only appliance checks implemented | Protected operator-staged cutover and automated routing rollback pass synthetic tests. The host-specific staging and appliance checks remain with the operator. |
| AUTHN-335–339 | Five library kinds and bounded previews implemented, including Apple PNG icons, Android ABI directories, PLY, XLSX formula source and PPTX notes | Also supports embedded GLB geometry, ODS and ODP text previews, slide thumbnails and SVG/CSV/TSV source editing. See the format limits below. Installed rendering remains pending. |
| AUTHN-340 | Native 1.9.14 runtime builds and protected signing passed. The real candidate served verified signed manifests and launch assets on loopback. | Update-only code now requires pinned installed runtimes and dashboard-source-only changes. Run with installed runtime approvals and verify device update and rollback before activation. |
| AUTHN-341 | Updated provider documentation and [SDK beta draft](https://github.com/Xarber/xcenter-id-sdk/pull/1). [SDK quality](https://github.com/Xarber/xcenter-id-sdk/actions/runs/48911887673) passed all four platforms. | Publish with the matching live issuer and verify installed integrations. |
| AUTHN-342 | Settings, encrypted DAV credentials, scoped grants and explicit friend contact links implemented | Provider interoperability and installed contact picker acceptance. |

#### 1.9.14 browser and release verification

- Provider quality [run 48914188995](https://github.com/Xarber/xcenter-id/actions/runs/48914188995) passed dashboard, API and desktop at `ce7ec3f`. Local API verification passed 136 tests, with the HEVC runtime test skipped. The synchronized web export and 65 dashboard tests passed.
- Chromium used a synthetic account to verify download digest rejection, retry, file export without network, removal, protected-folder exclusion, ordinary Files scroll restoration, DAV account management, distinct collection grant controls and explicit duplicate-name contact selection and unlinking.
- A simulated GitHub release verified complete draft asset uploads for nightly and stable and refused an altered asset digest before publication. Appliance planning detected API changes between live `b9bb02d` and the 1.9.14 candidate.

#### Verified 1.9.14 preview artifacts

- [Native run 48914272772](https://github.com/Xarber/xcenter-id/actions/runs/48914272772) passed iOS device, Simulator, Android APK and AAB at `ce7ec3f`. Independently rehashed all four GitHub archives and their installer checksums. The iOS device IPA contains the compiled `XCenterID` icon and matching app and Share Extension group entitlements. The compiled Android APK carries the expected package ID and native build 60. The AltStore generator used the verified IPA with a synthetic feed URL.
- [Protected mobile signing run 48956899717](https://github.com/Xarber/xcenter-id/actions/runs/48956899717) created an artifact for the exact native revision. Verified GitHub artifact `16609386732`, extracted it within limits, and staged 38 unique signed assets with the pinned public certificate. Both signed manifests, both launch hashes, runtime isolation and idempotent activation passed on loopback. Production returned HTTP 204 for both exact runtime fingerprints. Expo's managed fingerprint differs from the compiled fingerprint on both platforms, so compatibility from an export alone remains unproven.
- The first [desktop packaging run 48956942330](https://github.com/Xarber/xcenter-id/actions/runs/48956942330) passed canonical signing and failed all four package jobs because the sparse checkout omitted the shared CI release helper used by a test. Added the scripts directory to both desktop workflows and reproduced the test using those same checkout paths.
- [Desktop retry 48957221021](https://github.com/Xarber/xcenter-id/actions/runs/48957221021) passed macOS Apple Silicon, macOS Intel, Windows x64 and Linux x64 at `27f51e9`. Independently rehashed all four archives, every installer and the 37-file signed canonical dashboard. All four installer receipts reference the same dashboard signature and sequence 10001. The Linux DEB includes Finder timing and source metadata and opened the X-Center ID HTTPS window in an isolated profile.
- These are testing artifacts. Production still serves 1.9.13. Main promotion and a unified production candidate depend on the protected appliance path. Physical iOS, Android and macOS acceptance, third-party DAV interoperability, stable and nightly publication and live OTA activation remain outstanding.


### 12 December — 1.9.15 source handoff

The cloud implementation is on `testing`. The user reserved production deployment for local Codex on their Mac. The cloud branch was left on `testing` for that handoff.

- AUTHN-309 round-trips ordinary account libraries up to 256 files and 32 MiB. Account authorization is checked on import and export. Import rejects unsafe paths, links, duplicate entries and invalid hashes, enforces quota and replays upload completion without duplicating files.
- AUTHN-310 reviewed the source range from `64feb64` through the 1.9.15 implementation. `0bd5405` and `1684986` are the earliest feature and test commits matching the documented Antigravity follow-up. `63f64b6` and `4be23ab` carry the next library, Finder and sharing changes. Git records them under the same author and carries no NVIDIA-specific attribution. The current review exercised type enforcement, ZIP limits, account and Finder mutations, favorites, preview routing and editor writes. The source editor now rejects stale baselines. The contribution-only audit remains open pending attributable history.
- AUTHN-317 Chromium verified a fresh offline browser tab, wrong-passphrase rejection, byte-exact download and relocking. Existing encrypted downloads require re-download when moving to passphrase-backed reopening. The isolated desktop account partition keeps Electron downloads separate from the user's browser profile.
- AUTHN-333 uses the existing versioned server and Nginx. Synthetic tests cover successful cutover, public-check failure with rollback and a refused unapproved run. An operator must stage and approve the appliance candidate.
- AUTHN-335–339 previews are bounded. GLB renders local static triangle geometry. Materials, animation, external-resource GLTF, FBX and USD variants remain outside the preview. Advanced installer metadata, DMG inspection, unpackaged APP directories, EPS, AI, XLS, PPT and Keynote remain outside the supported previews. ODS shows cached values and formula text. ODP shows slide text and notes. PPTX supports basic text, images and slide thumbnails. Full slide and workbook editing, styling, charts and visual fidelity remain open format work.
- AUTHN-340 update-only signing can use each installed compiled runtime despite differences from the managed fingerprint. It needs operator-pinned source and runtime identifiers, verified successful native artifacts, and an exact candidate commit with only dashboard source and reviewed workflow changes. No update-only release was signed or activated for 1.9.15. Its new build number requires fresh native binaries.

The packaged Linux smoke test identified an additional Electron cold-start dependency on backend compatibility. The desktop startup now verifies the packaged bundle and opens the restricted downloads route when Electron confirms the system is offline. The offline window cannot call the issuer API. The mobile build source stays pinned to `8a454ff` because the follow-up changes desktop code and documentation only.

### 12 December — Local 1.9.15 handoff and appliance preflight

- Fast-forwarded provider `testing` to `8f41506` and SDK `testing` to `d8f4a22`. Reviewed the cloud handoff above. The provider's `main` remains `2149854`.
- GitHub reports success for [quality 48964513769](https://github.com/Xarber/xcenter-id/actions/runs/48964513769) and the [desktop matrix 48964508083](https://github.com/Xarber/xcenter-id/actions/runs/48964508083) at `8f41506`, plus the [native matrix 48963070811](https://github.com/Xarber/xcenter-id/actions/runs/48963070811) at `8a454ff`. The desktop retry closed the earlier Windows CI fixture failure. The native run lists all four installer archives and both native exports. The latest desktop run did not sign mobile exports.
- Ran 420 local desktop tests and the release candidate verifier test successfully. Local API and dashboard checks stopped on missing checkout dependencies (`saxes`, `expo-contacts`, `expo-network`); the matching GitHub source-quality run passed. Kept the installed SDKs and tools unchanged. The production cutover fixture passed all three cases on Linux over Tailscale after local macOS could not run it without `flock`.
- The real appliance passed read-only mount, backup, live issuer and anonymous file checks through Tailscale. It serves `b9bb02d` and retains rollback `ab79ec7`. The latest verified backup was `2026-12-12T03:21:04Z`. The data mount has 24 GiB free; the Docker root has about 733 MiB free. Candidate planning requires web and API staging together.
- AUTHN-333: Cutover now waits for an explicitly requested appliance preflight to pass, in addition to candidate verification and the protected approval. Still required: verify and stage the exact release artifacts, check Linux runtime dependencies and candidate health on isolated data, promote under the build gate, and verify production, distribution and OTA activation. GitHub API calls became intermittent during artifact inspection. No production routing or update activation was changed.
- Independently downloaded canonical desktop artifact `16613265754`, matched its GitHub archive SHA-256, and verified the signed 1.9.15 dashboard, exact public revision, API compatibility and sequence `13001`. The Mac retains that export, the GitHub receipt and a matching API source archive under `~/.local/share/xcenter-id/release-staging/verified-1915.3miGer`. Next stage the API with isolated database copies, including the new locked runtime dependency, and exercise the candidate before main promotion. This download is from the testing preview. The protected main release must produce its own exact candidate.

### 12 December — Isolated 1.9.15 appliance acceptance

- AUTHN-316/333: Staged the verified `8f41506` signed dashboard and matching API on the appliance data mount under `isolated-1915.KLRupR`. Installed the exact locked runtime dependencies inside the existing Linux image. Started the candidate with networking disabled against separate copies of the verified 12 December SQLite backup. The candidate served its exact revision, issuer discovery with S256, anonymous file and admin denial, and the sign-in, Settings and offline download page routes. Removed the temporary test container. Production routing and live database mounts were outside this test.
- Ran 30 targeted API tests successfully in the same Linux image with temporary fixture storage on the appliance data mount. Coverage includes app record and file permissions, ordinary files, archive round trips, DAV and vector libraries. The initial full-suite attempt in the slim runtime was incomplete. OpenSSL and a repository test-only package were absent, and a 256 MiB temporary mount tripped the app storage free-space guard. All three storage failures passed after moving fixtures to the data mount. GitHub source-quality evidence remains the full-suite reference.
- Main promotion, live cutover, distribution and OTA activation remain open. The staged candidate used the testing preview; its production pipeline receipts and installed-platform acceptance are still pending.

### 12 December — 1.10.0 library and distribution preview

- AUTHN-336–339 were extended with GLB base color and bounded first-clip node animation, SVG XML and local clipping, SpreadsheetML 2003 previews, a CSV/TSV cell grid, basic PPTX shape colors, and editable text slide decks. Existing conditional saves still enforce authorization and reject stale edits. Full texture/PBR and skeletal playback, independent vector formats, binary XLS/PPT, and rich package editing remain open.
- Added an opt-in browser-local summary in Version history, direct mobile and desktop Update diagnostics in Settings, and a web build revision. The DMG background has a minimal drag guide and white tiles behind both Finder icons.
- The API suite passed 142 tests with the unrelated HEVC test skipped. All 420 desktop tests, 46 dashboard source tests, TypeScript, and 14 OpenSSL-backed OTA staging tests passed locally. The verification Docker target adds OpenSSL separately from the production image. Its appliance execution, supported-browser model acceptance, mounted DMG Finder layout, and installed native UI remain unverified.
- Preview release 1.10.0 uses mobile build 62. Push this batch to testing and dispatch native and desktop preview workflows. Keep production and stable publication as separate release gates.
- Pushed `aa52cec` to `testing` and the authorized preview ref `native-preview/1.10.0-build62`. GitHub verified [native run 48976223239](https://github.com/Xarber/xcenter-id/actions/runs/48976223239) and [desktop run 48976223258](https://github.com/Xarber/xcenter-id/actions/runs/48976223258) in progress at the same revision. Artifact and installed acceptance remain pending.
- Superseded the original 1.10.0 previews after correcting the changelog range in `02fece6`. GitHub confirmed the original native run was canceled. The original desktop run had already failed on both macOS jobs because the preview workflow omitted the packaged AirPlay helper. Added the same compilation step used by the desktop release workflow. The replacement [native run 48976886789](https://github.com/Xarber/xcenter-id/actions/runs/48976886789) and [desktop run 48976886787](https://github.com/Xarber/xcenter-id/actions/runs/48976886787) were verified in progress at `0215334`. No compatible installed preview baseline was available for a device OTA trial.

### 12 December — OTA capability in every distributable build

The native preview matrix already verifies the compiled OTA identity for iOS device and Simulator, Android APK and AAB. Replaced the desktop preview workflow that disabled OTA with a manual `testing` dispatch through the existing protected signer. Desktop packaging now requires enabled OTA trust and a pinned verification key, including for preview installers. Production trust remains restricted to the existing protected signing path. This corrects the earlier disposable-preview policy. Existing installers that shipped with updates disabled need a one-time reinstall. Both mobile runtime compatibility and desktop release ordering still govern whether a particular signed update can install.
- Mobile signing now publishes a manifest for every distinct compiled platform/runtime pair, including Simulator and AAB when they differ from the IPA and APK. The signer reuses a platform export only when the independently checked managed source fingerprints match. The staging verifier rejects a missing variant. Use manual native preview dispatch on `testing` for protected signing provenance.

### 12 December — Installed 1.10.0 feedback and appliance sync

- User verified the installed mobile binary and embedded update at `315cf29`, build 62, with OTA enabled and runtime `575907f8c897d02ade15ac7f16cf0c671fb7ad25`. Desktop verified the packaged revision `315cf29`, sequence 14001, and chose it over the cached 1.9.13 bundle. Signed-update delivery and rollback remain separate.
- AUTHN-330 remains open. The user confirmed the first video frame is still absent in system media controls. Reproduce on the installed iOS target and trace the native artwork registration on actual ownership changes.
- AUTHN-342 changes direction. X-Center must host CalDAV and CardDAV collections. External clients should use the existing Internet Account setup from Settings and one revocable app credential for DAV and mail when feasible. Evaluate native iOS Notes support and the applicable account configuration, including entitlement and interoperability limits. Preserve existing imported connection data while migrating any UI or data model.
- AUTHN-323: the installed Share Extension reports that a signed-in app must be opened even after sign-out and sign-in. Production reported `b9bb02d`, which predates the deployed client. The signed canonical dashboard and matching provider source for `315cf29` were collected. Stage and verify them on the appliance, then retest provisioning and transfer on the user's device before attributing the issue to App Group signing.
- Keep web, appliance API and signed client payloads aligned. The 1.10.0 desktop and native runs completed successfully at `315cf29`. Follow-up UI edits remove the lyrics panel's empty-state collapse, bracket the transport controls with Shuffle and Repeat, and extend the DMG white tiles downward. Installed verification remains open.
- Remaining implementation: provide changelog summarization on web, native and desktop. Remove the offline passphrase flow and tie offline access to the actual session refresh expiry, including account change/revocation cleanup and migration of prior downloads. Evaluate ActivityKit upload progress using Velunivo's existing integration and keep its entitlement behavior explicit. User directed appliance deployment before stopping at 10% remaining.
- Usage checkpoint at 8% five-hour remaining, resetting at 18:13:45 CET. Attempted the authorized appliance deployment before stopping. The official 1.10.0 dashboard signature, checksum and API compatibility were verified locally. Deployment inputs remain at `~/.local/share/xcenter-id/release-staging/315cf29.e2TqaT`. Both address paths experienced SSH disconnects. Streaming and resumable upload attempts failed before a remote checksum could be verified. The last public revision check remained `b9bb02d`. Resume by transferring `appliance-input.tar.gz` to the versioned appliance staging directory, verifying its hash, reusing the matching locked dependencies, starting against copied database snapshots, and proceeding through checked backup and cutover when the candidate passes. Treat partial remote input as incomplete.
- Deployment retry after the user reported restored connectivity: the appliance answered Tailscale pings. SSH on `100.94.102.3:22` and its Tailscale IPv6 address timed out. The LAN address reached TCP 22 but did not complete the SSH banner exchange. Public HTTPS returned revision `b9bb02d35abd6cdf38a6065f29eae5e6d0cab632`. No cutover was performed. The next action is to check SSH service responsiveness on the appliance, verify the staged archive checksum, and resume isolated staging and cutover. The five-hour limit reported 0% remaining before this deployment retry, with the reset still at 18:13:45 CET.
- Appliance sync completed after the retry. SSH stabilized with an explicit Curve25519 key exchange and connection reuse. The transferred archive SHA-256 matched, locked dependencies matched the isolated 1.9.15 stage, and the 1.10.0 candidate passed revision, issuer discovery with S256 and anonymous account file denial against copied SQLite snapshots. Earlier cutover attempts stopped before candidate startup because the script could not execute from the data mount or `/run`. The operator used root-owned copies under `/usr/local/libexec` and the existing cutover procedure then succeeded. Verified a fresh SQLite backup at 14:57:42 UTC before routing, a successful Nginx reload, public revision `315cf29146ebf0fed52cf5ff5990780dd1cabd4a` and unauthenticated Share Extension destination denial with its route-specific response. `b9bb02d` is the sole running rollback. `ab79ec7` was stopped after checking the enabled Nginx configuration. AUTHN-323 awaits signed-in device provisioning and upload. OTA publication and the remaining implementation items above are pending. Paused after deployment per the usage threshold.

### AUTHN-343 — Multi-file sharing, video play and offline Files follow-up

- AUTHN-323 single-item direct upload was confirmed working on the user's installed 315cf29 build. Batch sharing and library destination icons are implemented in source. Photos and Files selections accept up to 20 files. Repeat device verification after installing a build containing the changed activation rules and Swift extension. Use multi-photo, mixed photo/video and multi-document examples, plus retry after a partial upload.
- Native library lists route long press and accessibility actions to the existing file menus, including library rows inside app containers. Native video queues Play during source preparation, acts on the actual player state and restarts completed clips. Installed video play, pause and artwork in system media controls remain separate acceptance checks.
- Files now uses per-item Keep downloaded and Remove local download actions. Ordinary folder lists are recorded on online visits, regardless of downloaded content, and displayed offline. Protected names and content remain excluded. An unvisited folder has no cached listing. The authenticated API supplies session expiry for the offline UI and download lease. Previous browser passphrases are accepted only for migration of existing data. Verify cold launch and online/offline transitions on each installed platform, session expiry, account switch, and legacy vault migration.
- Version history and Changes since offer a local authored-notes summary across the full unseen range on native, desktop and web. The optional browser model remains available when supported. Platform runtime acceptance is pending.
- Usage correction: the user reported roughly 80% of the five-hour window available and asked development to continue. The previous tool reading no longer governs this run.
- Version 1.10.1 build 63 is prepared on testing at `015038beefd9e42fc72c32379742203c40ca0e9a`. TypeScript, 70 dashboard tests, 20 focused API tests, changelog generation and Swift syntax parsing of the regenerated Share Extension passed. The two missing declared dashboard packages were restored at their lockfile revisions and verified against their integrity digests.
- The [native preview](https://github.com/Xarber/xcenter-id/actions/runs/48996832294) started at the exact candidate SHA. The desktop preview wrapper [failed at startup](https://github.com/Xarber/xcenter-id/actions/runs/48996842443) before creating jobs. Its token permission ceiling now allows the reusable workflow’s declared `actions: read`. Direct dispatch of the existing [desktop build workflow](https://github.com/Xarber/xcenter-id/actions/runs/48997449076) was submitted for the same candidate. Wrapper verification, native and desktop artifact acceptance and production deployment remain pending.

### AUTHN-344 — Progressive video playback and production pairing

- The user requires a matching production deployment whenever desktop or native builds are created, including previews. Stage the signed dashboard and API from the same revision, validate the appliance candidate, and record the public revision.
- Video Play should immediately show Pause and a buffering indicator while preparing or waiting for more data. Let the player start from the bytes available as soon as it can decode them. Pause cancels queued playback. The controls apply to native, web, and desktop.
- Both 1.10.1 and 1.10.2 were deployed with the signed dashboard export and same-revision API. 1.10.1 desktop and native previews finished successfully and the appliance served `015038b` before advancing to 1.10.2. The 1.10.2 [desktop build](https://github.com/Xarber/xcenter-id/actions/runs/49000085294) and [native build](https://github.com/Xarber/xcenter-id/actions/runs/49000085533) target live revision `2624f24e69af854b977655b11ae453e1ef54025a`, with 1.10.1 retained as the issuer rollback. Production checks passed for the exact revision, issuer discovery, anonymous file denial and changelog loading. The backup guard now accepts the exact root-owned stage layout. The sample app route still references its existing process.
- TypeScript and 70 dashboard tests passed for the progressive player changes. Native Play can start once a source is assigned, even when the player is still loading. Browser Play queues if source assignment is pending, then the media element starts once it can decode a playable range. Both show a cancellable buffering state. Installed playback under a throttled connection and the system thumbnail remain to be verified.

### AUTHN-345 — Share extension uploads, hosted Internet Accounts, offline dashboard and update summary

- Corrected the iOS direct upload encoding and allowed old extension builds to send conservative JSON escaping. Destination lookup inspects bounded file signatures, labels the selection and filters incompatible libraries. Byte-for-byte IPA upload to Files and an empty library plus photo/mixed destination filtering passed in the API fixture. Installed iOS multi-photo, mixed and 20 MB IPA acceptance remains open.
- Added hosted CalDAV/CardDAV with the revocable mail app password, Settings setup, encrypted objects and a discovery/read/write/revocation test with two isolated accounts. Calendar or Contacts in a real Apple Internet Account, time-filtered queries, incremental sync, Notes and hosted collection access through the delegated app API remain open. Existing external-provider imports and their app grants remain available.
- Added local first-frame artwork normalization for iOS Now Playing. Swift template syntax passed. Verify the artwork and Play on a physical iPhone, including slow video starts and background controls.
- Reopened the normal dashboard using account-scoped cached reads and file lists. Native, web and desktop cold start, expiry and reconnection still need installed verification. Protected folders are excluded. Electron signed offline dashboard navigation and blocked API regressions passed.
- Added a responsive What’s New summary with skipped-release coverage, and a release-notes fallback for the web and desktop Summarize action. Verify both layouts and the action in a real browser and installed apps.
- The 70 dashboard source tests, TypeScript, two focused API integration tests and 20 Electron request-handler tests passed locally. Prepare 1.11.0 / build 65, stage the exact signed candidate and API on the appliance and pair native and desktop previews with verified production. SSH to 100.94.102.3 closed remotely during the initial preflight. Retry before dispatch.
- Pushed unsigned implementation `ad4d51c` and 1.11.0 / build 65 candidate `8985936f009db9229cf8d4c96aca6d48d081635d` to `testing`. The [source-quality run](https://github.com/Xarber/xcenter-id/actions/runs/49012659770) passed. Local suites passed 143 API tests with one skip and all 420 desktop tests. The reachable appliance passed the latest backup receipt check. Same-revision [desktop preview](https://github.com/Xarber/xcenter-id/actions/runs/49012853014) and [native preview](https://github.com/Xarber/xcenter-id/actions/runs/49012852875) were submitted. Signed dashboard creation passed. Production acceptance is tracked separately below.
- Compared provider worktrees. `main` is already an ancestor of `testing` with no outstanding main-only changes. Antigravity's nominally separate commit `f629455` has equivalent changes in `testing` according to `git cherry`. The Opencode worktree retains uncommitted historical version edits. The detached release-acceptance worktree retains its modified candidate copy. Both are preserved and excluded from the current revision.
- Production cutover succeeded for `8985936` after switching the archive transfer to the appliance's verified Tailscale IPv6 SSH path. The independently verified signed dashboard contained 37 assets. The isolated candidate passed issuer, Files, and hosted DAV checks against a copied SQLite backup. The cutover verified a fresh backup and the same exact public revision. Public issuer discovery advertised S256, anonymous Files returned 401, the changelog returned 200, and both DAV discovery URLs redirected to endpoints that returned 401 without credentials. Retained `2624f24` as the sole issuer rollback and stopped `015038b`. The older sample-app process still serves an active proxy route on port 18944.
- The desktop preview passed macOS Apple Silicon, macOS Intel, Windows and Linux. Both Android jobs failed to resolve the unchanged Gradle Foojay plugin marker during build setup. The plugin endpoint subsequently returned HTTP 200 from the local network. GitHub rejected the failed-job rerun while both iOS jobs were active. Once the native run finishes, retry just the failed jobs at `8985936` and distinguish packaging from device acceptance. No native OTA was activated by this preview.

### AUTHN-346 — 14 December · Offline navigation and libraries · In Progress

User confirmed multi-file sharing and Notes keyboard. Finder still awaits device acceptance. Prioritize secure-folder exclusion, reset and cached dashboard reads with refresh feedback, avatar caching, durable queued uploads, hosted contacts and calendar sidebar, favorite metadata and SDK/skill docs. Continue with single-file and richer library viewers, rendered thumbnails, native video system artwork, translation coverage, desktop/mobile OTA delivery and rollback. Pair every preview build with production. Verify expiry, sign-out, account switching and protected folder transitions before release.

**AUTHN-346 · Partially Completed · UADS §0 checkpoint.** Five-hour window 6% remaining, reset 2026-12-14 14:13:54 UTC (15:13:54 Rome). Weekly 45% remaining, reset 2026-12-19 09:17:50 UTC. No reset performed. API and integration guidance 3967157, dashboard eadf082, SDK 23dc1d1. Updated the installed skill too. See [verification evidence](reports/AUTHN-346.md).

Next run, rerun dashboard and desktop tests including offline-file-index, pending-uploads and preview paths. Recheck snapshot expiry and account changes, secure folder reset online and offline, stale cached descendants and moves, failed and expired transfer recovery and offline cold starts. Complete remaining read-only section and local viewer coverage, missing renditions including PDF and app containers, catalog translation audit, installed Now Playing artwork, Finder and signed OTA activation/rollback checks. Review provider and SDK docs with the remaining changes. Resolve jsonschema validation in existing tooling. Keep the §8 build gate closed until ready. Pair any native/desktop previews with a matching staged and verified signed production dashboard/API deployment and rollback.

### AUTHN-347 — Import `.library` archives through Finder/WebDAV · Queued

Uploading a valid `.library` archive through the Finder-mounted WebDAV volume must import it as a real library, matching the existing website upload/import flow. Apply the same archive safety checks and import semantics across both entry points; do not leave the archive as an ordinary file after successful import. Set the created library's name from the uploaded filename with the `.library` suffix removed, not from the name embedded in archive metadata (for example, `Note Librarx.library` becomes `Note Librarx`, even if the archive metadata says `Note Library`). Preserve the normal quota, ownership, path validation, ZIP-bomb protections, and error handling. First inspect the existing website import and WebDAV upload paths, then implement the shared import behavior and document it for Finder users and API maintainers.

**AUTHN-347 · Implemented, Finder acceptance pending.** Shared importer now derives names from uploads, ignores legacy names and omits the library name on export. Finder stages empty writes locally and the authenticated API scopes completion retries to the mount. The first test fixture lacked the mutation authorization callback. After correcting it, both archive tests passed, with 145 API tests passing overall and the HEVC runtime test skipped. All 420 desktop tests including the preliminary write sequence and 73 dashboard tests passed. Verify a renamed archive copy on a mounted Mac against the paired candidate, including refresh, item bytes and favorites.

**AUTHN-346 · In Progress, December 14 follow-up.** Added local previews, cache reconciliation, upload recovery, app library and PDF thumbnails and iOS artwork refresh. AUTHN-347 is on testing at `3939033`. See [evidence](reports/AUTHN-346.md). Continue the offline section and translation audit, recovery UI, protected folder reset and installed device checks. Include the updated photo runtime in the paired deployment.

**AUTHN-346 · Partially Completed · UADS §0 checkpoint, 14 December.** Weekly 34% remaining, reset 19 December 2026 09:17:50 UTC, below the 35% threshold with no reset credits. Five-hour 34% remaining, reset 14 December 2026 19:23:56 UTC. No reset performed. Testing commits a0f0431 and SDK 2e72cbb plus this checkpoint. No build or deployment.

Next run, verify the native reset timeout and cached ordinary Files fallback during connection loss, including account change, reconnect and expiry. Check cached permission, username and mailbox refresh races and continue the outstanding read-only coverage and translation audit. Finish pending upload recovery UI and remaining viewer coverage. Check the installed iOS artwork, Finder import and signed OTA activation and rollback. Rebuild the Poppler runtime with the staged API and pair all app builds with the same revision in production after the §8 gate.

### AUTHN-348 — Documentation, mail/domain portability, viewers, offline, ADP and OTA audit · Queued

- Retain and review the complete historical queue in `TASKS_ARCHIVE.md`; replace `ACTIVE_TASKS.md` with a concise, audited list of work that is not fully implemented. Keep the archive updated as entries change.
- Add SDK “Added on” dates and a “Last updated” section.
- Improve change summaries to one line of the most relevant features using a lightweight LLM. Explore on-device Apple Foundation Models/local models for native summaries.
- Make the SDK the primary documentation page and incorporate the current `/docs` content there, including the integration skill’s purpose, requirements and agent behavior.
- Remove external calendar and contacts import while retaining Internet Accounts. Add dedicated first-party Calendar and Contacts pages in id.xcenter.it.
- Complete and verify full viewers for every library kind; complete offline behavior.
- Continue Advanced Data Protection: ordinary accounts receive server-managed encryption by default; opt-in protected data is encrypted to app-held local keys that X-Center never stores. Audit all user data coverage and recovery implications.
- Audit OTA channels, eligibility and update status.
- Make identity, mail and peer service domains configurable without changing the current domains. Replace hardcoded `id.xcenter.it` references with configured issuer/service endpoints, including peer leases (`lease.host`). Route legacy mail domains through configuration for later migration. Update SDK and docs; do not change domains now.

### AUTHN-349 — Desktop window placement · Queued

Center the desktop window on the active display at launch. Reduce its default height slightly to better match the screenshot proportions while respecting the display work area and saved window bounds.

### AUTHN-350 — Tracked items and notifications · Implemented

- Allow apps and X-Center ID to create tracked items in account app containers. Discover authorized items in the main dashboard. Support manual updates and updates by authorized apps.
- Provide permissions for an app to manage its own items. For each specified other app, provide separate read and write permissions. Writing requires read access and explicit additional consent. Show each target app in authorization and enforce both permissions on the server for every request. Also provide separate global Read all tracked items and Write all tracked items permissions, each with explicit consent. Global writes require global read access. The server resolves the owning app and routes updates to its container so clients can use one API without implementing app-specific lookups. Preserve ownership and audit the requesting app on each write.
- Track location, battery, name, icon and full update history. Support sharing with other users and custom typed data fields with icons selected from an icon set.
- Use native Apple maps where supported. Evaluate a free map provider for other platforms if Google Maps requires a paid key.
- Add web/PWA notifications and supported native notifications across the app. Consider friend requests and authentication requests. For each item, allow low battery and found/data updated notifications with one, three, one hour, three hours, one day or indefinite delivery options.
- Evaluate native background refresh and local notifications without paid developer services. Respect platform scheduling limits and user consent.

Implementation 109600b, SDK testing 834b08f and 1825de8. See [Tracked items](TRACKED_ITEMS.md). Includes optional friend request and linked-app change alerts. Personal location sharing remains separate.

Verification on macOS, 2026-12-16. API 148 passed, unrelated HEVC test skipped. Dashboard 78 passed, TypeScript passed. SDK 22 passed including Chrome with existing dependencies. Swift syntax parsed only. Synthetic HTTP tests exercise target and global grants, trust changes, history, sharing, quota accounting, stale revisions, unlink and notification polling. Web Push transport was mocked. Local UADS validation blocked by missing Python jsonschema. No new tooling installed.

Next verify real consent, map rendering and notification delivery on browser, installed PWA, iOS and Android using a matched production deployment and builds. Native background scheduling is best effort for the last configured account. No release or deployment in this batch.

### AUTHN-351 — Future location sharing · Queued

Explore consensual location sharing with profile data, the originating device, last update time, timed hiding and labeled bookmarked locations. Keep interfaces extensible for this future feature.

### 16 December — AUTHN-348 and 349 implementation checkpoint

Provider testing b429428, e8f63e0, bf0d040 and SDK testing 6ce588e. Desktop 420 passed, dashboard 79 passed, API 148 passed and HEVC skipped. Dashboard TypeScript and Swift syntax passed. Both sample domain patches passed git apply --check before commit. No live migration, native build or deployment. Hosted DAV transport regression initially failed on missing headers and passed after defaulting to empty headers. Installed acceptance, full historical audit, ADP, offline coverage, translation, viewers and release verification remain open in ACTIVE_TASKS.md.

### 16 December checkpoint — UADS §0

Five-hour window 9% remaining, reset 17 December 00:05:55 UTC. Weekly 86% remaining. Paused new work. AUTHN-346 commit 8b63277 bounds reset even if cancellation is ignored. All three focused tests passed. Next run dashboard TypeScript and full tests, then verify the cached ordinary Files fallback in NativeFileStack during timeout, reconnect and account change. Continue all open batches above. No builds or deployment.

### 16 December checkpoint — UADS §0

Five-hour window 9% remaining, reset 17 December 00:05:55 UTC. Weekly 86% remaining. Paused new work. AUTHN-346 commit 8b63277 bounds reset even if cancellation is ignored. All three focused tests passed. Next run dashboard TypeScript and full tests, then verify the cached ordinary Files fallback in NativeFileStack during timeout, reconnect and account change. Continue all open batches above. No builds or deployment.

### 17 December 2026 checkpoint — UADS §0

Paused at 9% five-hour remaining, reset 10:09:11 UTC. Weekly 71% remaining, reset 23 December 19:05:56 UTC. No reset credits. Unsigned testing through 4f054a1. No builds, promotion or deployment. Next inspect source CI on testing, then exercise Files cache after reset timeout, reconnect and account change. Check late writes racing mailbox deletion and sealed snapshot recovery on device. Continue every outstanding group above.

AUTHN-346 e0d358e, e1595d1, abeb0c0 and 4f054a1 add reconnect guards and encrypted native JSON writes with offline mail views. Dashboard TypeScript and 89 tests passed. 0e9e2c3 adds offline delimited sheets and Markdown slides. 26ac640 advances recovery and scoped readers in the ADP pilot only. 990d6fc isolated domain migration passed. 72fd7ca fixes tracked history and alert changes. 9fb63de translates tracking and OTA controls. 260cbfb updates mail authentication dependencies. 9210470 fixes Expo dependency alignment in CI. See archive for limitations.

[Source quality](https://github.com/Xarber/xcenter-id/actions/runs/49983422471) passed at 9210470 after two Expo patch mismatches in earlier runs. API suite 149 passed, one HEVC skip. Desktop 420 passed. Six protection tests passed. API production dependency audit clean on testing. GitHub still flags four moderate default-branch advisories. Local Python schema validation unavailable without jsonschema. No SDK or testing tool installed.

Production revision 8985936f009db9229cf8d4c96aca6d48d081635d. Desktop signed manifest b9bb02d (1.9.13 sequence 3001) older than installed 1.11.0. iOS runtime 575907f8c897d02ade15ac7f16cf0c671fb7ad25 returned 204. No activation evidence. Expo patch updates require matching binary and paired deployment after §8 gate. No live domain changes.

Partial archive review only. 004–005 need rollout evidence, 071 repository public but support closure unknown, 100 Spark reconnect needs physical check, 155–168 have implementation records including verification of 159/160/166/167. 221/230 Apple File Provider still needs signing, entitlements and installation evidence. WebDAV is separate. ADP production migration, key enrollment, rotation and complete encryption inventory remain open.

### 17 December 2026 checkpoint — UADS §0

Paused at 9% five-hour remaining, reset 10:09:11 UTC. Weekly 71% remaining, reset 23 December 19:05:56 UTC. No reset credits. Unsigned testing through 4f054a1. No builds, promotion or deployment. Next inspect source CI on testing, then exercise Files cache after reset timeout, reconnect and account change. Check late writes racing mailbox deletion and sealed snapshot recovery on device. Continue every outstanding group above.

AUTHN-346 e0d358e, e1595d1, abeb0c0 and 4f054a1 add reconnect guards and encrypted native JSON writes with offline mail views. Dashboard TypeScript and 89 tests passed. 0e9e2c3 adds offline delimited sheets and Markdown slides. 26ac640 advances recovery and scoped readers in the ADP pilot only. 990d6fc isolated domain migration passed. 72fd7ca fixes tracked history and alert changes. 9fb63de translates tracking and OTA controls. 260cbfb updates mail authentication dependencies. 9210470 fixes Expo dependency alignment in CI. See archive for limitations.

### 17 December 2026 continuation

Resumed FIFO work on offline, viewers, protection and updates. Installed Chrome with a temporary profile passed synthetic IndexedDB offline and trusted-key persistence exercises. Dashboard TypeScript and 96 tests passed before the vault additions. The API suite passed 154 with one HEVC skip before staging-tool coverage. Both metadata tests passed including separate snapshot migration with key verification and repeat-run checks. See [offline and viewer evidence](reports/AUTHN-346.md) and [vault limitations](ADVANCED_DATA_PROTECTION.md). The appliance backup timer was active and public revision was 8985936f009db9229cf8d4c96aca6d48d081635d. GitHub production-release assembles candidates. Actual automatic staging, promotion, OTA activation and rollback still need verification and the protected cutover route. No production migration, deployment or application build in this batch.

## Next implementation batch

- **AUTHN-346 / 317 / 343–345 · In Progress.** [Current evidence](reports/AUTHN-346.md). 0e3cc23, bcbce5a, 300c1d9 and 04b7cbb add message invalidation, ordinary folder indexing, saved renditions and read-only sections. Next test slow reconnect and interrupted uploads. Never cache secure contents. Finish offline read coverage, refresh indicators, queued upload recovery, avatar caching, translation audit and offline viewer support. User confirmed multi-file sharing and Notes keyboard.
- **AUTHN-348 / 335–339 · In Progress.** c4a08fb covers a static EPS and DXF subset. Audit all viewer types against the original format requirements, including rendered thumbnails, legacy Office editing, vectors, 3D materials and animation. Verify playback, video artwork and landscape on devices. Reconcile earlier IDs individually against source and later reports, especially 004–005, 071, 100, 155–168, 221 and 230. Keep sandbox disabled.
- **AUTHN-178 / 348 · In Progress.** 017e5bc and 7e239fa cover pairing, recovery and resumable copies in isolation. 2f7ef94 and 15d3b72 cover server metadata and a staging tool. Finish the [encryption inventory and production work](ADVANCED_DATA_PROTECTION.md), including rotation, native key storage and enrollment. Preserve existing ciphertext.
- **AUTHN-348 / 340 · In Progress.** Check mobile and desktop publication, runtime compatibility, promotion, downgrade prevention and real rollback. 395 update tests passed. GitHub has signing environments but lacks production-cutover configuration. Live probes recorded in the archive. Activation and rollback still unverified. Validate [domain migration](SERVICE_DOMAINS.md) on isolated fixtures only. Finish local model fallback coverage.


### 17 December 2026 16:18 UTC · UADS §0 checkpoint

Five-hour remaining 9%, scheduled reset 20:54:44 UTC (21:54:44 Rome). Weekly bypass applies. Unsigned testing through b5a1073 preserves queued uploads after interrupted confirmation. Dashboard TypeScript, 98 dashboard tests, Chrome synthetic replay and 155 API tests passed. One HEVC fixture skipped. CI 50098444611 passed, recheck 50098808597 on resumption. Public desktop manifest signature verified against the repository key at 1.9.13 sequence 3001 b9bb02d. iOS runtime 575907f8c897d02ade15ac7f16cf0c671fb7ad25 returned 204. Neither establishes installed update activation. No builds, deployment or promotion.

Next resume AUTHN-346 by exercising the actual dashboard cold start with a synthetic cached session and offline transport, checking each sidebar route and reconnect, including profile avatar and read-only state. Reconcile retained orphan chunks after a failed queue write. Continue the viewer, encryption and OTA items above before newer acceptance work. Preserve production and the build start gate.

### 17 December 2026 21:19 UTC · Older backlog

- AUTHN-346/317/343–345. 0a752a2, 5033bed, 4b8b482, 1c9e3af and 129129a cover cached routes, avatar, tracked item reads, upload cleanup, saved thumbnails, additional media types and native reconnect denial. Chrome passed isolated storage, navigation and simulated replay. Full React route and physical acceptance remain open. Check older unjournaled chunks and recovery across token replacement without deleting uploads.
- AUTHN-348/335–339. 13d6f88 and 9087467 add GLB lighting, vertex colors, rotation playback and text document editors. Binary Office, texture and skinning support remain open. Dashboard type checking and 109 tests passed. API suite passed 156 with one skip before the latest feed and copy changes.
- AUTHN-178/348. 664c004 and 9009ab6 add bounded pilot rotation and HTTP copy transport. Seven vault tests passed including 112,000 bytes restored after rotation. No production enrollment or live data migration.
- AUTHN-340/348. 7efa47f isolates the stable feed. 361 targeted tests passed. Local macOS Electron accepted a signed update and rolled back a broken update with the existing December 10 export. Public revision 8985936f009db9229cf8d4c96aca6d48d081635d. The reported iOS runtime still returned 204. CI 50159913195 passed. No build, promotion, release or production change.

### 17 December 2026 21:21 UTC · UADS §0 checkpoint

Five-hour window at 9% remaining. Reset 18 December 01:55:35 UTC (02:55:35 Rome). Weekly limit ignored by request. Unsigned testing through eeb5c62 passed GitHub source quality 50160307913. Final API run passed 157 with one HEVC skip. No Android device was attached. Xcode-beta points to an unavailable volume and Command Line Tools lacks simctl and devicectl. No SDK installation or Xcode changes. No builds, deployment or promotion.

Next resume AUTHN-346 in pending-uploads.ts. Exercise a short source read before journal publication, verify exact decoded length, interrupted writes, and retry without duplicates. Then exercise mounted dashboard cold starts, offline sidebar routes and reconnect before remaining viewers, production protection and OTA work. Keep the existing deployment paired with its binaries until the build gate is met.

### 18 December 2026 · Deployment request checkpoint

User requested push, production deployment and all builds. `testing` HEAD 784d3bcbbd150fe4108e2286a9f0a6a6cbbf894c matches origin. No new code changes to push. Five-hour usage 7% remaining, below UADS §0 pause threshold. Production deployment/build also blocked by release gate: `docs/RELEASES.md` says production activation and installer publication are pending protected production deployment environment and scoped appliance route. `production-preflight.yml` requires a successful candidate from `main`; current revision is on `testing`. No deployment, promotion or builds started.

Next action after five-hour reset: reconcile active queue and production cutover prerequisites. Complete authorized independent development, then prepare a release candidate through the established main workflow only after the stable promotion criteria and production route are available. Pair native/desktop builds with the same revision's production web/API deployment and verify live revision before publishing.

### 17 December 2026 22:16 UTC · AUTHN-352 testing deployment and builds

The user explicitly authorized a direct appliance deployment from `testing` for this batch and requested normal testing builds. Source revision `e5f302bd8e9c0c56fcd5ae9ee56d12e369f23be7`, version 1.11.0, was already pushed and clean in tracked files. GitHub run 50169222231 verified the signed canonical dashboard export for that exact revision. API files and the signed web export were staged under the versioned appliance release directory. A copied, verified SQLite snapshot was used for initial candidate smoke checks; the candidate then started against the existing live state only after an online backup completed successfully. Appliance cutover completed: public `revision.txt` equals the requested revision, OIDC discovery is 200, anonymous `/account/files` is 401, Nginx validation passed, and the new container has zero restarts. The prior issuer revision 8985936f009db9229cf8d4c96aca6d48d081635d remains on port 18952 for rollback. The unrouted obsolete container on 18950 was removed; the 18944 instance remains because Nginx routes the sample hosts there. Mail and unrelated services were not changed.

Started normal `testing` preview builds against the deployed source revision: native run 50170856377 and desktop run 50170856730. Both were in progress when recorded. **Next action:** inspect both workflow results and available artifacts; keep AUTHN-352 open until build completion and package validation are recorded. The earlier request checkpoint stating that deployment was blocked is superseded by this explicit user authorization and verified cutover.

### 18 December 2026 · AUTHN-353 — Offline experience, tracked items, contacts and changelog summary · Queued

**Original request:** Queue this for the next run; do not begin implementation now.

**Offline file experience**
- Use the same X-Center preview components in offline and online modes; do not fall back to QuickTime or another platform preview when an equivalent in-app preview is available.
- Put **Keep downloaded** in multi-selection actions and allow several selected items to download together. Also include it in the three-dot menu inside preview viewers, including fullscreen photo previews.
- Show the minimal download arrow-and-line glyph whenever an item has a local copy, including while online. In the file row, show a circular progress ring around that glyph during download and fill the glyph when complete. Keep progress in the file list instead of a separate section.
- Preserve the current navigation route when connectivity returns instead of resetting to Home. Cache app icons and related display metadata so the offline dashboard remains visually close to the connected dashboard.

**Tracked items and device updates**
- Give tracked items a dedicated page and align its layout, icon/text centering, spacing and visual language with the rest of X-Center ID.
- Replace coordinate entry for current location with an interactive map and a confirmed **Mark as here** action that requests and uses the device's current location. Keep other status fields manually editable or app-updatable.
- Investigate whether a registered item/device integration can safely advertise a plugin or connection mechanism for nearby devices, with explicit consent and platform permissions, so an already-authorized connection can refresh location and metadata without unnecessary re-pairing. Review Bluetooth credential sharing security and OS restrictions before choosing an approach; do not share raw credentials or promise automatic connection unless supported safely.

**Friend contact linking**
- Explain what **Synced contact** means in the friends list.
- Align its action next to **Remove friend**, not centered in the row.
- Repair the address-book picker so selecting the connected address book actually links the chosen contact.
- Support one address book per account; avoid presenting multiple address books as choices.

**Changelog summary presentation**
- Do not show “On-device summaries are unavailable in this browser” when a usable summary is already displayed.
- Show **Full changelog** with each change's title and explanatory sentence, then **Summary changelog** with one concise natural-language sentence capturing the most relevant changes.
- Match the user's example structure: enumerate Internet Accounts, offline dashboard and update-summary changes in the full section, followed by a sentence such as “You can now share one password for services, browse your data offline, and catch up on updates with summaries.”

**Dependencies and acceptance:** coordinate offline work with AUTHN-346, tracked-item UI/device work with AUTHN-350, friend/contact linking with AUTHN-342/348, and summary presentation with the release-summary provider. Verify the offline and online preview parity, bulk downloads/progress/finished state, route preservation after reconnect, app artwork cache, confirmed location permission and map behavior, friend/contact selection with exactly one address book, and truthful full/summary changelog presentation. Bluetooth behavior remains subject to a security and platform feasibility review. No implementation or verification was started while recording this queue entry.

### 18 December 2026 · AUTHN-346 / 352 / 353 · Partially completed

UADS §0 five-hour checkpoint at 8% remaining, resets 18 December 10:53:47 UTC (11:53:47 Rome). Weekly 71% remaining, resets 25 December 00:49:54 UTC. No reset used. The previous override was deployment/build only.

Unsigned testing commits a9cf48f, 9ca4438, ae81869 and 1381253 cover upload block integrity, reconnect navigation, local media controls, download actions and progress, app icon caching, hosted contact choices, sentence summaries and the Items page with location capture. Dashboard TypeScript, Chrome isolated offline exercise, 110 dashboard and 420 desktop tests passed. Follow-up summary and hosted contact cases passed. Swift syntax passed. No device build or deployment for these changes. Desktop windowing accepted by user. New preview formats await user testing.

Next resume AUTHN-346/353 with actual dashboard reconnect and offline photo carousel parity. Check the native preview download action across navigation and repeated taps, folder and account changes, and saved media with no network. Exercise the new /items page, native permission bridges and map, actual friend linking, model summaries and remaining translation work. Bluetooth connector feasibility only. Continue the existing older viewer, ADP and OTA backlog. Synchronize version, build number, changelog, SDK and skill before paired deployment/build.

AUTHN-352 previous e5f302b native run 50170856377 and desktop run 50170856730 succeeded. Downloaded all eight installer artifact groups and checked source receipts and SHA-256 for nine packages. No physical installation or OTA activation implied.

### 18 December 2026 · AUTHN-346 / 353 · Partially completed

UADS §0 five-hour checkpoint at 9% remaining, resets 18 December 15:54:23 UTC (16:54:23 Rome). Weekly 56% remaining, resets 25 December 00:49:54 UTC. No reset used.

Unsigned testing commit fe20803 restores regular folder selection on web and desktop and reuses the gallery for downloaded photos and videos across platforms. Dashboard TypeScript, 113 tests and isolated Chrome offline checks passed. See reports/AUTHN-346.md. Local server stopped. No deployment or builds.

Next start the dashboard Expo web development server on localhost port 8137 and run `node apps/dashboard/scripts/check-dashboard-reconnect.mjs` from the repository root. Verify the open folder and photo survive network recovery. Check native download state across navigation and repeated taps, then resume the preceding queue including viewer coverage, Items, contacts, summaries, translations, ADP, OTA and paired release preparation.

### 19 December 2026 · AUTHN-346 / 353 / 348 / 178 / 340 · In Progress

- 124091e passed the Chrome synthetic cold start, all 14 regular sidebar routes online and offline, settings, bulk downloads, offline photo navigation and reconnect. Dashboard typecheck and 115 tests passed. No native acceptance implied. See reports/AUTHN-346.md.
- dd3c702 adds GLB joint animation and approximate embedded texture colors. All 12 focused viewer tests passed. API suite at this step passed 159 with a skipped HEVC fixture. Legacy binary editing, high-detail rendering and real-device tests remain.
- 7b7f126 and 3910b61 cover signed staged rotation and confirmed lost-device writer recovery. All 12 focused vault tests passed including concurrent mutation, permission loss, expiry, retry and lost acknowledgment. GitHub source quality passed for 3910b61 (50466399514). No production enrollment or migration.
- ba3c803 adds read-only OTA verification. 361 update tests and the isolated domain change check passed. **Live feed comparison failed.** Public web e5f302b, signed desktop b9bb02d (37 assets verified), both installed e5f302b mobile runtimes returned 204. No new builds, OTA activation, production change or promotion. See RELEASES.md.

UADS §§21–24, 31, 42–43, 51. The isolated pilot checks the old envelope response, expiry, explicit replacement, dual signatures and revocation without changing production. Physical keystores, native enrollment and migration remain outstanding. GLB operates within the existing triangle limit.

The canonical signed export e5f302bd8e9c0c56fcd5ae9ee56d12e369f23be7 (1.11.0 sequence 38002, desktop 50170856730 attempt 2) passed scripts/verify-production-dashboard.mjs. 51 of 56 web files matched initially. Four other files matched on identity encoding retry, the JS also matched with curl compression, metadata.json returned 404. The desktop feed was signed b9bb02d35abd6cdf38a6065f29eae5e6d0cab632 (1.9.13 sequence 3001). The desired digest manifest route returned 404. First appliance read showed read-only update mounts. Two subsequent SSH reads timed out, so staged inventory is unknown. GitHub lists dashboard-signing and mobile-update-signing only. Production appliance and cutover environments need restricted operator setup.

Native 50170856377 iOS d282caf83cff1ce38640b69454cb134af427dd49 and Android 03aabb09077cd385e8c0704147f273ee60ab3fbf and the older reported iOS runtime returned HTTP 204. Local runtime resolution at 3910b61 produced iOS 38e2636ff1cb211856f8f6d7e8539609edb803af and Android b2df09a64ac0b33ebfc43769b093b0663af96feb. Native source changed. Do not send this checkout as an OTA to those prior builds. Preserve the signed preview and deployment pair until the next eligible release.

### 19 December 2026 · AUTHN-348 / 353 · Partially completed

UADS §0 five-hour checkpoint at 9% remaining, reset 19 December 11:20:17 UTC (12:20:17 Rome). Weekly 26% remaining, reset 23 December 19:05:55 UTC. Weekly threshold waived by user for this assignment. No reset used.

Unsigned testing b0482a2 updates the web model cache when the full notes change and bounds long skipped-version input. Dashboard typecheck and four focused summary tests passed. Actual local model generation remains unverified. No new builds or deployment.

Next run the isolated dashboard exercise for the /items page and single-address-book contact linking with synthetic fixtures. Cover the unavailable-model and skipped-release summary paths in the mounted dashboard and real model availability where supported. Continue the open viewer, translation, offline, native protection, queue audit and device work above. Recheck the appliance feed inventory after the SSH timeouts. Do not mix the old native runtime with new native modules. Synchronize version, changelog, SDK and skill before paired builds and deployment.

### 19 December 2026 · AUTHN-353 / 346 · Contributor checkpoint · Partially completed

Contributed by CapyGamesXD with Claude Code, on branch `claude/items-contacts-summary-checks`. No builds, deployment or promotion.

- New `apps/dashboard/scripts/check-items-contacts.mjs` covers /items in isolated Chrome. 23 steps passed: Mark as here confirmation, a single foreground location request, the opt-in OpenStreetMap preview, save, denied location, clear, history, and an offline read-only view that excludes friends' items and makes no requests. It also covers single-address-book contact linking: only the first book is read, duplicates are disabled, and link, unlink and the empty-book message work.
- New `apps/dashboard/scripts/check-release-summary.mjs` covers skipped-release summaries (1.10.0 → 1.11.0). 15 steps passed with no model, an unavailable model, a failing model and a working model, plus the What's new dialog. None showed a misleading model message next to a usable summary. `--native` reports this Chrome's own model: in headless Chrome 158, `Summarizer.availability()` never resolved, so the release-notes sentence stayed visible and the button stayed on "Summarizing…". Actual local model generation remains unverified.
- 20 tracked-item location, sharing and alert strings now come from the locale catalog in all six languages, with a placeholder-preserving test.
- Contact linking names the address book in use and says when others are ignored (web and native).
- Dashboard typecheck passed, 117 tests passed, and `check-dashboard-reconnect.mjs` still passes.

Next: native acceptance for map and location bridges and native contact-link text, and a real CardDAV server. The "Synced contact" wording from the request no longer exists in source; confirm whether the current "Link to X-Center contact" copy satisfies it.

### 19 December 2026 · AUTHN-353 · Changelog presentation · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/changelog-friends-polish` (stacked on `claude/items-contacts-summary-checks`). No builds, deployment or promotion.

- What's new (web and native) now shows **Full changelog** (title and sentence per change), then **Summary changelog** (one sentence), in that order at every width. When skipped releases have more than the three highlights, the list is titled **Highlights** and says how many changes are in the full changelog. The dialog button reads **Read all changes**. The new `announcementCoverage` in `release-info.ts` has a unit test.
- Web summaries stop waiting after 10 seconds when `Summarizer.availability()` never answers, and keep the release-notes sentence. This was seen in headless Chrome 158.
- `check-release-summary.mjs` now passes 18 steps, including the silent-model case and the dialog headings. Dashboard typecheck passed, 118 tests passed, and `check-items-contacts.mjs` and `check-dashboard-reconnect.mjs` pass. Desktop and 375 px web screenshots were reviewed for skipped (1.10.0) and single (1.10.2) upgrades.
- Friend contact linking needed no change: "Synced contact" became "Link to X-Center contact", with an explanation, in 9ca4438, and the action already sits beside **Remove friend** on web and native.

Not verified: native What's new layout on devices, and real browser model output.

### 19 December 2026 · AUTHN-353 / 346 · Capy PR review

Merged #2 (`aa0a5b5`) and #3 (`76852db`) into `testing`. The review fix in `841a65d` counts omitted fixes as well as features. The upgrade from 1.10.2 to 1.11.0 shows three highlights and points to two more changes in the full notes.

Dashboard type checking and 119 tests passed. Isolated Chrome checks passed for tracked items and contacts (23), release summaries (18, with simulated model responses), and offline reconnect. GitHub runs [50490039220](https://github.com/Xarber/xcenter-id/actions/runs/50490039220) and [50491727344](https://github.com/Xarber/xcenter-id/actions/runs/50491727344) passed API, dashboard and desktop checks. Device layout, live CardDAV and actual on-device model output still need verification. No application builds or production deployment were started for this review.

### 19 December 2026 · AUTHN-353 / 346 · Tracked items page and translation audit (contributor)

Branch `claude/items-page-and-queue`. Tracked items split into card sections with icon tiles and battery badges. Untranslated-text scanner and `docs/reports/TRANSLATION_AUDIT.md` added (2245 → 2188 strings). Friends, contact linking and the items/friends titles translated into six languages. Typecheck, 119 tests, UADS validation and three Chrome exercises passed. Native layout on devices not verified.

### 19 December 2026 · AUTHN-346 · App shell translations (contributor)

Branch `claude/translate-app-shell`. Sign-in, errors, page titles, navigation, Settings and the language and theme pickers translated on web and phone (six languages); sign-in header overlap fixed at phone width. Untranslated strings 2188 → 2035. Typecheck, 119 tests, UADS validation and three Chrome exercises passed. Phone app on devices not verified.

### 19 December 2026 · Integration review of PRs #5–18

All 14 ready PRs merged into testing at `2fff235`. Resolved overlapping queue and viewer changes, corrected the locale import, aligned share destinations with supported formats and limited media cleanup to generated directory names.

[Source quality](https://github.com/Xarber/xcenter-id/actions/runs/50543618860) passed on the merged revision. Dashboard type checking and 145 tests passed. API passed 194 tests with the runtime HEVC decoder test skipped. Chrome checks covered offline spreadsheet previews, CSV edit replay, photo paging, bulk downloads and navigation after reconnect.

Next, reconcile any independent offline and vault work before promotion. Native share sheets, device previews and HEVC decoding still need runtime evidence. The ADP inventory does not establish production encryption coverage. Draft release PR #1 remains separate.

### 19 December 2026 · 1.11.0 production promotion

PR #1 merged at 6861a0c. After workflow startup failure, e24b069 granted the reusable desktop workflow read access to Actions metadata. [Release build 50545400351](https://github.com/Xarber/xcenter-id/actions/runs/50545400351) passed source quality and dashboard signing. Verified signed sequence 100002001, staged matching API and deployed e24b069 with e5f302b as rollback. Public revision, OpenID issuer and unauthenticated file rejection passed. The backup service now accepts the fixed stage directory alongside randomized staging names with the same ownership and write protection. Fresh verified backups passed before and after cutover.

Pending verification of all eight installer jobs, mobile signing, candidate collection and device tests. Publication and OTA activation remain separate.

### 19 December 2026 · Dashboard follow-up after 1.11.0

All entries below are **Queued** in request order for web, desktop and native. Verify narrow and wide layouts and native interactions before closing.

- **AUTHN-354 · Internet Accounts.** Right-align the CalDAV and CardDAV server copy buttons consistently with each other and the mail settings.
- **AUTHN-355 · Calendar.** Keep an actual calendar visible throughout the Calendar page. Build a full calendar mini-app around the hosted CalDAV data, including date navigation and creating, viewing, editing and deleting events. Verify changes in a connected client.
- **AUTHN-356 · Contacts.** Make Contacts a full mini-app for the single hosted address book with search, details, create, edit and delete. Verify CardDAV synchronization.
- **AUTHN-357 · Tracked items and alerts.** Redesign cross-app access as grouped permission controls with clear app identities and read/write scope. Move account notifications to a proper preferences section in main Settings. Always display known locations inline on an interactive map, with a small Open in Maps action. Remove the OpenStreetMap reveal button. Replace Update with Mark as here, requesting confirmation before using current location. Keep battery app/plugin-managed and mark stale readings in yellow. Show history as compact timestamped reading rows instead of duplicate item cards. Preserve sharing and item-specific alerts.
- **AUTHN-358 · Friend links.** Align and vertically center Link to X-Center contact beside the other friend actions. Add Link to friend to the contact editor in AUTHN-356. Reuse the same relationship from both directions and test linking, unlinking and duplicate prevention.

### 19 December 2026 · Viewer batch

- **AUTHN-359 · In Progress.** Add mouse orbit, wheel and pinch zoom and touch pan to models and vector previews, a package card with description above icon-led fields, rendered PowerPoint layouts with swipe carousel, uniform picker and floating navigation, icons for all library types and bounded fullscreen audio sizing. Check web, desktop and native with samples. Complete this active batch alongside AUTHN-354 through 358 per user request.

### 19 December 2026 · User-requested checkpoint · 48f35e6

AUTHN-354 through 359 are **Implemented**, pending verification. This supersedes the queued statuses above. Stopped at user request with reported usage at 10%, window and reset time unavailable. User reported a newly failed run. **Next action** identify its workflow, revision and failing step before retrying. No build, promotion or deployment requested at this checkpoint.

- 354–358. Aligned DAV and friend actions, month grid and event editing, contacts CRUD and friend linking, item maps, Mark as here, grouped permissions, reading history and notification settings. Chrome exercised item and friend flows and synthetic create forms. Hosted DAV tests covered writes, stale tags, ownership and field preservation. Still check a connected calendar/address book client, reverse friend links, narrow layouts and native interactions.
- 359. Shared gesture surfaces, package cards, slide layouts and carousel, kind icons and audio sizing. Chrome exercised sample GLB orbit, wheel and simulated pinch, SVG zoom, IPA and PPTX navigation including drag. Check native and desktop gestures, fullscreen music, complex decks and offline layouts. Legacy presentation fidelity remains limited.
- TypeScript clean, dashboard 145 passed, API 196 passed with HEVC decoder test skipped. Chrome offline worksheet check passed. UADS validator blocked by missing Python jsonschema. No device or production validation. Preserve unrelated work in the other checkout.

### 20 December 2026 · Failed run after 1.11.0 · Diagnosis only

Answers the 48f35e6 **Next action**. The failed run is [X-Center ID production release 50545400351](https://github.com/Xarber/xcenter-id/actions/runs/50545400351), started by the push of e24b069 to main on 19 December. Every job passed except **native / ios (device)**. That job failed at step 12, *Build native preview and preserve entitlement requests*, after about 48 minutes. Its annotation reports that the hosted runner lost communication with the server, along with a macOS arm64 capacity notice. This is a GitHub runner failure, not a source error. The sign-mobile, candidate and mobile-signing jobs were skipped as a result. The earlier run at 6861a0c was the workflow startup failure that e24b069 fixed. **Next action:** the owner re-runs only the failed jobs of 50545400351. Nothing was retried or changed here.

### 20 December 2026 · AUTHN-354–358 · Calendar, Contacts and friend links verified · Contributor checkpoint

Exercised the 48f35e6 batch in Chrome with synthetic data, at desktop width and at 375 px, in English and German.

- **354 · Verified in Chrome.** CalDAV and CardDAV copy buttons share one right edge at both widths, with no overflow. Nit: each row's label sits slightly above its URL.
- **355 / 356 · Verified in Chrome.** Month grid, day selection, event dots, editing (only changed fields are sent, with the current tag), all-day guidance, delete confirmation, empty-title refusal and new events at 09:00 local. Fixed: every string in the mini-apps was hard-coded English (33 `dir*` keys added in six languages, with a test), errors and confirmations used the same unstyled text, and the selected day was not exposed to screen readers on web (`aria-pressed` added).
- **358 · Fixed, then verified.** Duplicate prevention was missing. The contact editor linked one contact to several friends, never showed the existing link, offered no unlink, and its "Friend linked." confirmation appeared as an error. Now the API refuses a contact already linked to another friend in the same address book (409, naming the friendship), with store and route tests. The editor shows *Linked to friend @name* with **Unlink**, marks friends linked elsewhere, refuses to move a friend's link silently, and names the friend when the server refuses. Linking from Friends and from Contacts uses the same relationship. Native request errors now keep the response body for this.
- **357.** check-items-contacts passed unchanged.
- New `apps/dashboard/scripts/check-directory-apps.mjs`: 20 steps, run at 1280 px in English and at 375 px in German.
- Dashboard TypeScript clean, 146 tests passed. API 197 passed, 2 skipped (needs local ports). UADS validator passed (16 declarations). Chrome checks passed: directory apps, items/contacts, release summary, reconnect, offline viewers.
- Still open: a connected CalDAV/CardDAV client, native Calendar and Contacts interactions, and a real address book with linked friends. No build or deployment.


### 20 December 2026 · AUTHN-346 · Translation batch 6 · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/translate-developer-admin` (stacked on `claude/offline-sync-polish`). No builds, deployment or promotion.

- **Screens:** the web developer portal (`DeveloperPortal.web.tsx`), the developer documentation page (`DeveloperDocumentation.web.tsx`), web account administration (`AdminUsers.web.tsx`) and the phone developer portal (`DeveloperPortal.tsx`).
- 253 new keys in all six languages: 134 `dp*`, 67 `dd*` and 52 `au*`. The phone portal reuses 23 of the `dp*` keys from the web portal; the admin and documentation pages reuse 6 more. 7 existing keys are reused (`nfRefreshRequests`, `fiActionFailed`, `lvDescription`, `permissions`, `cancel`, `shDeleteAccount` and `caBackups`).
- Documentation paragraphs with inline links, `<code>` or `<strong>` are translated as whole sentences with `{name}` slots, filled by a small helper in the page. Code samples, API paths, HTTP methods, field and header names, scope identifiers and SDK names stay in English.
- The translation test covers 248 of the new keys. The other 5 legitimately match English: "Callback {number}" and "Web" in every language, "Website" and "Name: {name}" in German, and "Native" in French.
- Left in English on purpose: the code blocks, the "Stay signed in" and "Browseable" labels (the consent screen and storage settings they name are not translated), IMAP folder names, app status identifiers, storage unit names, and thrown error messages.
- Audit: 1414 → 1133 strings, 89 → 86 screens. The two portals and the admin page now report 0; the documentation page reports 6 (the items above).
- Dashboard typecheck passed. 143 tests pass, with both the default and the `de_DE` locale.

Not verified: native developer portal on devices (typechecked only); translations not reviewed by native speakers.

Phone file menu follow-up (same branch):
- **Long-press menu actions.** Select, Rename, Keep downloaded / Remove local download, Share, Move and Delete were left in English in batch 5, because the code compared their labels. Each action now has a stable `id` for the code, and its label is translated. Accessibility actions use the id as their name and the translated label as their label.
- **Photo viewer buttons.** "Delete photo" and "Favorite / Unfavorite" take their red colour and strike-through from flags, not from the English text, so they're translated too.
- **Row download button.** It used to render with an undefined icon. It now shows a cloud download icon, or a cloud check once the file is kept.
- No new keys were needed.
- Checks:
  - `tsc` is clean.
  - 143 tests pass, with both the default and the `de_DE` locale.
  - Chrome rendered `/docs` in English and Italian without errors, keeping all 7 inline code elements.

### 20 December 2026 · Failed run review · Contributor checkpoint

Answers the 48f35e6 next action. Read-only review; nothing was retried, built or deployed.

- **Workflow:** "X-Center ID production release", run 50545400351, on `main` at e24b069 (19 December, 22:03 UTC). The earlier startup failure (run 50545339131 on 6861a0c) is the one e24b069 fixed.
- **Failing job:** "native / ios (device)" (job 155962612740), step 12, "Build native preview and preserve entitlement requests". Steps 1–11 passed, including the OTA candidate export, prebuild and `pod install`. Step 12 started at 22:07:14 and never finished; steps 13–16 never ran.
- **Cause:** a runner failure, not a code or signing failure. The job's only error annotation is "The hosted runner lost communication with the server. Anything in your workflow that terminates the runner process, starves it for CPU/Memory, or blocks its network access can cause this error." The other annotation warns of macOS arm64 capacity constraints. Job logs were no longer available (404).
- **Knock-on:** `mobile-signing`, `sign-mobile` and `candidate` were skipped because they need the iOS device job. Every other job succeeded.
- **Next action (owner):** decide whether to re-run the failed jobs of 50545400351. If the iOS build loses the runner again, look at the build's memory use on the hosted macOS runner before assuming a code fault.

### 20 December 2026 · AUTHN-354 · Hosted DAV with real clients · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code on `claude/translate-developer-admin`. Answers PR #20's "Not covered: a connected CalDAV/CardDAV client … and a real address book". Loopback only, synthetic data; no production access.

- **Clients:** python-caldav 3.7 and vdirsyncer 0.21 (the sync engine behind khal and khard), pointed at hosted DAV. Rerun with `services/api/scripts/check-dav-clients/check.py` (31 checks).
- **Address book:** a synthetic one shaped like real exports, not anyone's contacts. 301 cards (about 2.9 MB) covering Apple grouped `item1.EMAIL` with `X-ABLabel`, a contact group, vCard 2.1, 3.0 and 4.0, 30 KB photos, year-less birthdays, escaped addresses and folded notes. Plus 150 events: all-day, TZID with VTIMEZONE, floating, weekly with a moved instance, yearly, alarms and attendees.

Bugs found and fixed:
1. **Filtered queries refused (403).** Any `calendar-query` or `addressbook-query` filter returned `supported-filter`. That covers date-range sync, which Apple Calendar, Thunderbird and DAVx⁵ use for their initial and windowed syncs, and lookup by UID. python-caldav couldn't edit an event it had just created. New `dav-query.mjs` evaluates RFC 4791 and RFC 6352 filters: comp, prop and param filters, `text-match` with the standard collations and match types, `is-not-defined`, and time ranges. Where an exact answer needs recurrence expansion or time zone data (recurring, floating, TZID or all-day events), it includes the event rather than risk dropping it. Unknown filter elements and collations still get `supported-filter`. `expand` is not applied; clients expand locally.
2. **Grouped emails hidden on the dashboard.** All 60 Apple-style contacts showed no email.
3. **Grouped emails duplicated by dashboard edits.** Editing one added a second `EMAIL` instead of replacing it. It's now replaced in place, and removing it also removes its label.
4. **Dashboard edits didn't fold lines.** A 30 KB photo became one 40,000-character line. Edits now fold at 75 octets, as the vCard and iCalendar RFCs ask.
5. **Contact groups treated as people.** Apple's and vCard 4's group cards were listed as contacts and offered for friend linking. Both now skip them.

Results:
- vdirsyncer: two-way sync in both directions, dashboard edits, creates and deletes reaching the client, and stale dashboard edits refused (412).
- API: 200 passed, 1 skipped (HEVC). Dashboard: 146 passed. UADS validator passed.

For the owner (not changed, as it's authentication):
- Every DAV request runs a synchronous `scryptSync` (33 ms here) for each of the owner's app passwords.
- A 451-item first sync therefore spends about 20 s blocking the API's event loop, which also stalls other users' requests.
- Suggested fix: a short-lived in-memory cache of verified (credential id, HMAC of password) pairs, still gated by `credentials.valid()` so revocation is immediate, or async `scrypt`.

Still not covered:
- **On devices:** iOS and Android keyboards, VoiceOver and TalkBack, and the system date pickers in `DirectoryPage.tsx` need a device or simulator.
- **Apple and Google clients:** Apple Calendar and Contacts, iOS account setup, and Google/DAVx⁵ weren't tested. Their discovery uses `.well-known`, which works. Pointing a client at the bare host does a `PROPFIND /`, which reaches the dashboard and gets 404.
- **No efficient sync:** there is no `getctag` or `sync-collection`, so clients list every ETag on each poll. Correct, but slower for big books.
- **Recurring events in the month grid:** the dashboard shows them only on their first date.

## 21 December 2026 · Testing integration

[Review, tests and remaining verification](reports/testing-2026-12-21.md). PRs #19 and #20 merged in 2eb9fad and 06663d7. The failed production run was diagnosed as a lost iOS runner. No release retry, build, OTA or deployment in this batch.

- **354–358 · Verified in Chrome.** Directory operations, copy alignment, friend linking and tracked item flows passed with synthetic fixtures. 8728e5f and 1f0c642 add asynchronous DAV authentication, revocation checks, root discovery and collection tags. Next verify these with installed clients, including device keyboards, VoiceOver and TalkBack. Calendar recurrence expansion and incremental DAV sync remain open.
- **346 / 353 · In Progress.** 41e51c7 prevents stale drafts overwriting each other, binds replay to account and folder, and acknowledges identical retries. Chrome passed offline viewer and reconnect exercises. Next check installed native replay and audit remaining untranslated surfaces.
- **335–339 / 348 / 359 · In Progress.** 2556a80 and c5d92ef add DOCX/ODT text to live and saved previews. Verify device gestures and fullscreen playback, then finish the remaining format and editing gaps.
- **178 · In Progress.** 8b27ac5 verifies restored snapshot bytes before marking migration progress. The profile writer now requires an encryption key. Production ADP remains gated on trusted-device key custody, enrollment, recovery and migration tests. No production data was migrated.

### 21 December 2026 · AUTHN-360 · In Progress

Resolve the four reported dependency alerts before further queue work. Both lockfiles still select affected semver releases and the desktop builder also selects two affected minimatch versions. Verify clean installs, dependency resolution, existing tests and the release packager imports. Keep testing separate from release promotion.

**AUTHN-360 · Verified on testing lockfiles.** Reanimated resolves semver 7.8.6. Desktop overrides target only the affected semver and minimatch ranges and select 7.8.6 and 11.0.10. Alerts 64, 65 and 67 were open on main. Alert 68 was auto-dismissed but its affected desktop dependency remained and is also patched here. No alerts were manually dismissed. All three npm audits returned zero findings. Node 24 clean installs without scripts, dependency resolution, dashboard typecheck, 149 dashboard tests and 421 desktop tests passed, including packaging matcher compatibility. Recheck Dependabot after the normal default-branch promotion.

### 21 December 2026 · AUTHN-340 / 346 / 353

d79ced1 preserves native Music checksums and loads saved recordings, artwork and lyrics without requiring the account API. See reports/AUTHN-346.md for Chrome and source checks. Native lock screen and device codecs remain open.

The live check on 21 December read production e24b069. All 37 assets of the signed 1.9.13 desktop feed at b9bb02d verified, but the revision differs. Both device runtime receipts from 50170856377 got HTTP 204. Neither mobile update is available. The failed production run 50545400351 was correctly rejected by the new producer checks. Do not use the historical retry-only suggestion. Its original workflow enforces one attempt across the whole matrix. The new implementation verifies partial retries for subsequent runs. Synthetic release collection, signing-revision and distribution checks passed. macOS lacks flock for the Linux cutover exercise. No deployment, publication or build started.

## Older working notes consolidated on 21 December 2026

These entries preserve earlier checkpoints. The active queue carries the current decisions and outstanding work.

## December 18 checkpoint

**AUTHN-352 · Verified preview artifacts.** All eight jobs succeeded on e5f302b. Four mobile and five desktop packages matched their SHA-256 receipts and source revision. See the [archive](TASKS_ARCHIVE.md) for workflow IDs. Device installation and OTA acceptance are separate.

## Next implementation batch

- **AUTHN-346 / 317 / 343–345 · In Progress.** [Current evidence](reports/AUTHN-346.md). 0e3cc23, bcbce5a, 300c1d9 and 04b7cbb add message invalidation, ordinary folder indexing, saved renditions and read-only sections. Repeat the mounted Chrome exercise on installed clients. Never cache secure contents. Finish offline read coverage, refresh indicators, queued upload recovery, avatar caching, translation audit and offline viewer support. User confirmed multi-file sharing and Notes keyboard.
- **AUTHN-348 / 335–339 · In Progress.** c4a08fb covers a static EPS and DXF subset. Audit all viewer types against the original format requirements, including rendered thumbnails, legacy Office editing, vectors, 3D materials and animation. Verify playback, video artwork and landscape on devices. Reconcile earlier IDs individually against source and later reports, especially 004–005, 071, 100, 155–168, 221 and 230. Keep sandbox disabled.
- **AUTHN-178 / 348 · In Progress.** 017e5bc and 7e239fa cover pairing, recovery and resumable copies in isolation. 2f7ef94 and 15d3b72 cover server metadata and a staging tool. Finish the [encryption inventory and production work](ADVANCED_DATA_PROTECTION.md), including native key storage, trusted enrollment, recovery UI, migration and broker integration. Preserve existing ciphertext.
- **AUTHN-348 / 340 · In Progress.** Check mobile and desktop publication, runtime compatibility, promotion, downgrade prevention and real rollback. Local Electron rollback passed with an earlier export. Recheck the current production cutover configuration before promotion. Live probes recorded in the archive. Activation and rollback still unverified. Validate [domain migration](SERVICE_DOMAINS.md) on isolated fixtures only. Finish local model fallback coverage.

## Implementation awaiting acceptance

- **AUTHN-342 / 348.** bf0d040, SDK 6ce588e. [Hosted DAV](DAV.md), integrated SDK reference, dates, lease host and legacy mail routing. Verify real friend links, grants and Internet Accounts. e8f63e0 adds one-line summaries. Test installed Apple and browser models and fallback.
- **AUTHN-347.** 3939033. Verify renamed archive import on mounted Finder including bytes and favorites.
- **AUTHN-349 · Verified by user.** b429428. User confirmed desktop placement and height. Additional display configurations have no separate evidence.
- **AUTHN-350.** 109600b. [Tracked items](TRACKED_ITEMS.md). Verify real consent, sharing, maps, push and scheduled alerts on installed clients.
- **AUTHN-311–316 / 328 / 330 / 332–334 / 341.** Verify Finder writes, playback, reverse grants, SDK integrations, release gates, distribution sources, icon and installed updates. Pair all builds with exact production source. No promotion until ready.
- **AUTHN-351 · Deferred by request.** Future consensual location sharing with optional source device, profile, timestamp, timed hiding and bookmarks.
- **AUTHN-353 · In Progress.** Bring offline file previews and controls in line with the online experience, including bulk and viewer-menu downloads, persistent download icons and inline circular progress, cached app artwork, and preserving the current route on reconnect. Redesign tracked items as a dedicated X-Center ID page with consistent centered iconography and an interactive map plus confirmed **Mark as here** location capture; assess a safe, consent-based Bluetooth/device integration for automatic item updates. Repair friend/contact linking, explain “Synced contact,” align its action, make the address-book picker work, and support only one address book. Correct changelog-summary availability messaging and display the full changelog entries plus a separate concise generated summary. See the [full request and acceptance details](TASKS_ARCHIVE.md). **Next action** — check the new map and location bridges in native builds, compare offline photo and other previews with their online viewers, finish action parity and test real contact linking. See [December evidence](reports/AUTHN-346.md). Dependencies: AUTHN-346, AUTHN-350, AUTHN-342/348.

### 19 December 2026 · AUTHN-353 / 346 · Tracked items page and translation audit · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/items-page-and-queue`, based on `testing` after #2 and #3. No builds, deployment or promotion.

- **Tracked items layout.** The page (web and native share `TrackedItems.tsx`) now uses separate cards like the other account pages: **Your items** (with Add item), **Shared with you**, **Account notifications** and **Access across apps**.
  - The duplicate inner "Tracked items" heading is gone.
  - Each item row has a centred, tinted icon tile and a battery badge that turns red at 20% or below.
  - The editor is titled **New item** or **Edit item**.
  - The compact home shortcut uses the same icon tile.
  - `check-items-contacts.mjs` adds three layout steps (26 in total) and passes.
- **Translation audit.** New `apps/dashboard/scripts/audit-untranslated.mjs` lists user-facing English that bypasses the locale catalog. Results and a suggested order are in `docs/reports/TRANSLATION_AUDIT.md`: 2245 strings in 103 of 125 screens before this change, 2188 in 99 after.
- **Translated in all six languages:** the web Friends page, contact linking (web and native), the on-device contact link, and the Tracked items and Friends page titles. The sidebar "Tracked items" entry was always English because its page id didn't match the catalog key; it now translates. All new keys are covered by `account-locale.test.mjs`. Italian was reviewed by screenshot on /friends and /items.
- Dashboard typecheck passed, 119 tests passed, `validate-uads.py` passed, and `check-items-contacts`, `check-release-summary` and `check-dashboard-reconnect` pass. Desktop and 375 px web screenshots were reviewed.

Not verified: the native tracked-items layout on devices, and native translations on devices. Translations were written without review by native speakers.

### 19 December 2026 · AUTHN-346 · App shell translations · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/translate-app-shell` (stacked on `claude/items-page-and-queue`). No builds, deployment or promotion.

- **Translated into all six languages (web):** the sign-in screen and its email and passkey steps, connection and sign-in errors, page titles and summaries, the top bar, sidebar and tab bar, the account-locked, Finder and device sign-in screens, the Settings page, and the language and theme pickers. Page titles are now getters, so they follow a language change made after load.
- **Translated (phone app, `App.tsx`):** the shell's dialogs, errors, the theme and language pickers (which now show "Light" or "Dark" rather than the raw setting value), account deletion, and the Internet Accounts and Support entries.
- **Fix:** at phone width the sign-in header's documentation link touched the logo, in English as well. It now keeps a gap and wraps with hyphenation.
- Not translated yet: passkey management, the introduction slides and developer tools in the same files. Counts are in `docs/reports/TRANSLATION_AUDIT.md` (2188 → 2035).
- Dashboard typecheck passed, 119 tests passed (the translation test now covers about 145 more keys), `validate-uads.py` passed, and `check-items-contacts`, `check-release-summary` and `check-dashboard-reconnect` pass. Italian was reviewed by screenshot on sign-in, Settings, /friends and /items; German on sign-in and Settings at 375 px.

Not verified: the phone app on devices. Translations were written without review by native speakers.

### 19 December 2026 · AUTHN-353 / 346 · Offline viewers match online viewers · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/offline-viewers` (stacked on `claude/translate-app-shell`). No builds, deployment or promotion.

- **Same viewer offline.** Offline library folders, and library files opened from ordinary folders, now use the online `LibraryViewer` on web, iOS and Android instead of the reduced offline preview. A shared module (`offline-viewer-reads.ts`) answers the viewer's reads from the verified encrypted download: text, worksheet and slide pages, vector rasters, archive listings, app details and thumbnails. Audio and PDFs open from the saved copy. CSV/TSV worksheets and Markdown decks use a port of the account API's parser, so offline tables match online ones.
- **Edits sync once online.** Notes, code, CSV/TSV and Markdown decks can be edited offline. Saves go to an encrypted queue in the offline store (`pending-edits.ts`) and are sent on reconnect with the checksum the edit started from. If the file changed or was removed meanwhile, the offline text is uploaded beside it as "name (offline copy)" instead of overwriting.
- Rename, move, share, delete and favorites stay unavailable offline. Files that weren't downloaded show "Download this file while connected to open this view offline."
- Dashboard typecheck passed and 131 tests passed (12 new). New `check-offline-viewers.mjs` downloads a spreadsheet library in Chrome, requires identical worksheet and CSV tables offline with no account requests, edits the CSV offline and requires exactly one sync with the original checksum. `check-dashboard-reconnect`, `check-items-contacts` and `check-release-summary` still pass.

Not verified: the native viewer offline on devices (typechecked only), offline music in the native library viewer, and the conflict-copy path against the real API.

Review fixes (same branch):
- Offline text edits now follow the server's folder rule. Only Notes, Code, Vector, Spreadsheet and Presentation libraries queue them. Before, editing a `.txt` from an ordinary folder offline always ended up as an "(offline copy)" file.
- Edits that can never apply no longer retry forever. A 422 (text no longer suits the file) becomes a copy, and a copy whose folder was removed goes to the top level.
- Offline list thumbnails come from the saved JPEG, so opening a library offline no longer decrypts every downloaded file into memory.
- On web, a library without a verified offline source falls back to the plain list, as native already did.
- A copy of `.env` is now named `.env (offline copy)`.
- Dashboard: 133 tests pass. `check-offline-viewers` and `check-dashboard-reconnect` pass.
- Known limits, not fixed:
  - A viewer left open across a reconnect keeps its checksum, so its next save may report a change and keep a copy.
  - SVG previews refresh only after sync.
  - Offline copies are not refreshed after a successful sync.

### 19 December 2026 · UI polish of newer features · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/ui-polish` (stacked on `claude/offline-viewers`). No builds, deployment or promotion.

- **Friends on phones.** Friend rows wrap their actions below the name instead of squeezing the username into one letter per line at 375 px.
- **Viewer toolbar.** "Keep downloaded" uses a drive icon so it no longer looks the same as "Download" (viewer toolbar and selection bar).
- **Worksheets.** The row-number column only takes the width it needs.
- **Tracked items.** Rows show when the item was last updated ("1 hour ago", "yesterday") next to the app name, in the account's language.
- Dashboard typecheck passed, 131 tests passed, `check-items-contacts` and `check-offline-viewers` pass. Checked by screenshot at 1400 px and 375 px.

Not verified: native screens on devices (tracked items change is shared, typechecked only).

### 19 December 2026 · AUTHN-346 · Translation batch 3 · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/translate-viewers-passkeys` (stacked on `claude/ui-polish`). No builds, deployment or promotion.

- **Passkey management (web and phone):** the passkey list, rename and remove (with the password manager messages), Add passkey, and the email sign-in code and send-email options with their sign-in address picker. The passkey cleanup page (`/passkey-cleanup`) is translated too.
- **Introduction slides (web and phone):** slide titles and text (now getters in `introduction.ts`, so they follow a language change), "Step 1 of 4", Skip and Open app.
- **File viewers:** `LibraryViewer.web.tsx` and `LibraryViewer.tsx`, covering the toolbar, player controls, empty and loading states, notes and recordings, archive, vector and app package views, and error messages. Library type names from `libraryLabel` are translated as well, so file lists and upload buttons that show them change too. Inside a sentence, German keeps the noun's capital letter.
- 197 new keys in all six languages. The translation test covers 189 of them. The other 8 legitimately match English in one language (for example "Passkeys" in German and "Volume" in Italian).
- Audit: 2035 → 1822 strings, 98 → 96 screens. Details are in `docs/reports/TRANSLATION_AUDIT.md`.
- Dashboard typecheck passed and 132 tests passed. `check-items-contacts` and `check-offline-viewers` pass in Chrome against a local Expo web server.

Not verified: translated screens were not reviewed by screenshot, and the phone app was not run on devices (typechecked only). Translations were not reviewed by native speakers.

### 19 December 2026 · AUTHN-346 · Translation batch 4 · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/translate-files-page` (stacked on `claude/translate-viewers-passkeys`). No builds, deployment or promotion.

- **Web Files page (`AccountSections.web.tsx`):** "Your private files", the folder path, Select, Select All and the selection bar, upload and library buttons, New folder, folder and file actions and their labels, the long-press menu, rename, share and move dialogs, the photo viewer and its action panel, empty states, and status and error messages. The storage summary (Data usage) and its category names are translated on web.
- **Inside the file browser:** the destination picker (web and phone), spreadsheet and presentation previews (`LibraryDocument.web.tsx` and `LibraryDocument.tsx`), saved offline photos, download marks, partial results from bulk actions, offline download errors, and the Cancel and Confirm buttons of the shared confirm dialog.
- **Same file, other sections:** Signed-in devices and Authorized apps. The administration section is left in English.
- 150 new keys in all six languages. The translation test covers 143 of them. The other 7 legitimately match English in one language (for example "Video" in Italian and German, "Slide" in Portuguese).
- Audit: 1822 → 1642 strings, 96 → 90 screens. Details are in `docs/reports/TRANSLATION_AUDIT.md`.
- Dashboard typecheck passed and 133 tests passed. `check-items-contacts` and `check-offline-viewers` pass in Chrome against a local Expo web server.

Not verified: translated screens were not reviewed by screenshot, and the phone components (destination picker, document preview) were typechecked only. Translations were not reviewed by native speakers.

### 19 December 2026 · AUTHN-346 · Offline edits after reconnecting · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/offline-sync-polish` (stacked on `claude/translate-files-page`). No builds, deployment or promotion. This fixes the three known limits listed in the offline viewers checkpoint above.

- **A viewer left open across a reconnect.** `flushEdits` now reports which edits the server applied, and open viewers (web and phone) hear about it through `offline-edit-events.ts`. If the server now holds exactly the text on screen, the viewer takes the new checksum. Its next save goes through instead of being reported as a change, and an unsaved draft is kept. A file that changed some other way keeps the old checksum, so the next save still asks the user to open the current version.
- **Kept downloads stay current.** Kept files are downloaded again on the next sync when:
  - an offline edit has synced;
  - a folder listing shows a newer version of the file (after an online save, or a change made on another device).

  Before, the next offline visit showed the old text, and editing it produced an "(offline copy)". The logic is in `offline-copy-refresh.ts` and is shared by web and phone. Download lists on both platforms reload after a refresh. Without that, the phone would refuse to open a refreshed copy offline, because its stored checksum would no longer match. A download that fails is retried on the next two syncs and then given up until the file changes again, so a copy that no longer fits in offline storage isn't downloaded every minute. On phones, the refresh waits while the user's own download is running. Only file downloads are compared, because music can be stored as a transcoded copy.
- **SVG previews.** After an offline edit, an SVG shows "This preview updates after your offline edit syncs." instead of the old drawing. The saved preview is a raster image made before the edit, and offline viewing still never renders saved markup.
- **Translations.** "This action needs an internet connection.", "Open this page while connected…" and "Download this file while connected…" are now in all six account catalogs, along with the new SVG message.
- **Checks:**
  - The dashboard type check passed. 140 tests pass, with both the default and the `de_DE` locale.
  - `check-offline-viewers` now applies each edit on its mock server. It then requires that the still-open viewer saves again with the synced checksum, that the kept copy is downloaded again, and that the next offline visit shows the synced text. With either fix disabled, the check fails at that step.
  - `check-dashboard-reconnect` passes.

Not verified: the phone viewers and native kept-copy refresh on devices (type-checked and unit-tested only).

Still not handled:
- Two tabs editing the same file offline.
- Safari without `navigator.locks`.
- On phones, pending edits are tied to the sign-in token.

### 19 December 2026 · AUTHN-346 · Translation batch 5 · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/offline-sync-polish`. No builds, deployment or promotion.

- **Phone screens (`NativeSections.tsx`):** Files and libraries (toolbar, selection bar, secure folder PIN and passphrase dialogs, folder menu, move, rename and share sheets, upload rows and the photo viewer), plus the other sections in the same file: profile and username change, devices, apps and permissions, data usage, friends, administration (username and support requests) and Mail.
- 195 new `nf*` keys in all six languages, and 114 existing keys reused (mostly `fi*`, `lv*`, `fr*`, `ca*`, `dv*` and `cancel`). The translation test covers 192 of the new keys. The other 3 legitimately match English in one language ("Passkey" in Italian and German, "Filter" and "Administrator" in German).
- Left in English on purpose: the file action names in the long-press menu (Select, Rename, Share, Move, Delete) and the photo viewer's "Delete photo" and "Unfavorite" button labels, because the code compares them with `===` or uses them as icon keys. Also left: the "PIN" choice, "Re:"/"Fwd:" prefixes and the quoted "wrote:" line, and thrown error messages.
- Audit: 1642 → 1414 strings, 90 → 89 screens. `NativeSections.tsx` now reports 0.
- Dashboard typecheck passed. 141 tests pass, with both the default and the `de_DE` locale.

Not verified: native screens on devices (typechecked only). Translations were not reviewed by native speakers.

### 19 December 2026 · AUTHN-348 / 336–339 · Legacy Office and Keynote previews · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/legacy-office-viewers` (based on `testing`). No builds, deployment or promotion.

- **Excel 97–2003 (`.xls`).** New `services/api/legacy-office.mjs` reads the Compound File container and BIFF8 worksheets: shared strings (including UTF-16 runs split across CONTINUE records), numbers, RK and MULRK values, cached formula results, booleans and errors. Hidden sheets are skipped and the 200 × 40 limit matches XLSX. Encrypted and Excel 5.0 files are refused.
- **PowerPoint 97–2003 (`.ppt`, `.pps`).** Slide text in slide order, from both the outline list and text drawn in slide shapes, plus the slide aspect ratio.
- **Keynote (`.key`).** Shown as a one-slide preview of the image Keynote saves inside each document. Keynote's slide data format is undocumented, so other slides are not shown.
- Container chains are bounded and checked for loops. `.ppt` and `.pps` are now accepted by presentation libraries.
- API suite: 166 passed, 1 skipped (the usual HEVC fixture). Dashboard typecheck and 119 tests passed. New `legacy-office.test.mjs` uses a LibreOffice-made `.xls` fixture plus generated `.ppt`, `.xls` and Keynote packages.

Not verified: files saved by Microsoft Office itself (fixtures came from LibreOffice and a generator), and the previews in the installed apps.

Review fixes (same branch):
- Negative decimal numbers stored as RK or MULRK (for example -1.5) no longer stop a whole `.xls` from previewing.
- Compound files must use the standard 64-byte mini sectors and 4096-byte cutoff. Sector chains stop at the stream's declared size and refuse revisited sectors, so a crafted file can no longer expand into gigabytes.
- Workbook records are read lazily with a record budget. A 6 MB stream of empty records now takes 65 MB of memory instead of 367 MB.
- Short cell records are skipped instead of failing the sheet.
- PowerPoint slide text is de-duplicated with a set and stops at 100 paragraphs. Before, de-duplication grew quadratically with the number of text atoms.
- The dashboard file picker for presentation libraries now offers `.key`.
- API suite passes, with 6 legacy Office tests.
- Not addressed: presentations saved with PowerPoint's "fast save" may list a slide twice.

### 19 December 2026 · Advanced Data Protection · Data inventory (step 1) · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/adp-inventory`. Documentation only: no code, keys, data, builds or deployment changed.

- `docs/reports/ADP_DATA_INVENTORY.md` lists every table the API stores across 9 SQLite files, which columns are encrypted and with which key, and what each means for ADP.
- Main gaps found:
  - Secure folders use the same files key as other files, so the PIN or passkey only gates access.
  - Email addresses are stored in plaintext.
  - Imported lyrics and hosted DAV objects keep unkeyed SHA-256 hashes of their content.
  - Server keys are plain config values with no key ids or rotation.
  - Profiles are written in plaintext when `profileKey` is missing.
- Spot-checked against the code: secure folder keys, lyrics digests and DAV ETags.

Not reviewed: production config file locations, whether the mail and identity `storageKey` values match, how many legacy plaintext rows exist, logs and the temporary-file mount.

### 19 December 2026 · AUTHN-335 · Real app package details · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/app-package-metadata`. No builds, deployment or promotion.

- **iOS and macOS.** Most real IPAs use a binary `Info.plist` and Apple-optimized (CgBI) PNG icons, which the Apps preview could not read. `app-metadata.mjs` adds bounded readers for binary and XML property lists, CgBI PNGs, `CFBundleIcons` and macOS ICNS icons.
- **Android.** APK and AAB previews showed only the CPU architectures. They now read the manifest and resource table (binary XML for APKs, aapt2 protocol buffers for app bundles) for the app name, package name and version, and show the launcher icon, including adaptive icons.
- Checked on two real open-source APKs from F-Droid (Binary Eye and Bubble): correct name, package, version and icon. These APKs are not committed.
- API suite: 169 pass, 1 skipped (HEVC). 8 new tests cover binary plists, plist cycles, CgBI colour conversion, IPA and macOS icons, APK and AAB resource resolution, adaptive icon layers, and randomised malformed input.

Not verified: a real IPA or AAB (synthetic fixtures only; the AAB field numbers follow aapt2's `Resources.proto`), and the dashboard viewer with these fields on devices.

Review fixes (same branch):
- Binary plists decode each shared object once and have a 2 MB decoded budget. A 115 KB plist that referenced one 64 KB string 49,000 times used to take about 3 GB of memory.
- XML plists strip comments, processing instructions and the doctype in one linear pass. Unclosed markers used to take up to 11 s on a 256 KB `Info.plist`.
- `resources.arsc` type chunks must hold their own offset table, and the table has a total entry budget. Thousands of tiny chunks used to take seconds to minutes.
- Short `#rgb`/`#argb` colours in app bundles are read.
- API suite: 170 pass, 1 skipped (HEVC). A new test replays the three crafted inputs with a 1-second limit. The two F-Droid APKs still show the right name, version and icon.

### 19 December 2026 · AUTHN-335 · Installer metadata · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/installer-metadata` (stacked on `claude/app-package-metadata`). No builds, deployment or promotion.

Before, the Apps library showed only the platform, format and architecture for installers that are not ZIP archives. It now shows name, version, developer, description and icon where the format stores them (`services/api/installer-metadata.mjs`):
- **Windows programs (`.exe`).**
  - Name, version, company and description come from the version resource. Files with no version strings fall back to the numeric version.
  - The largest icon is shown. Both PNG icons and classic bitmap icons (1/4/8/24/32-bit, with the transparency mask) are supported.
- **Debian packages (`.deb`).**
  - Package, version, maintainer (name only), summary and architecture come from the control file.
  - The control archive can be compressed with gzip, zstd or xz, or not compressed. Node has no xz decoder, so a small LZMA2 decoder was added (`xz-decode.mjs`). Its output is capped at 4 MB.
- **RPM packages (`.rpm`).** Name, version-release, vendor or packager, summary and architecture come from the package header.
- **macOS installer packages (`.pkg`).**
  - Product archives use the Distribution file: title, identifier, version and host architectures. When packages only declare a placeholder version of 0, the version is taken from the app bundle the package installs.
  - Component packages use PackageInfo.
- **Large files.** Files over the 32 MB preview limit are read from their first 8 MB. A `.pkg` keeps its Distribution file at the end, so the transfer store can now return just a byte range (`readRange`), decrypting only the 512 KB chunks that hold it.

Checked against real files:
- **Windows (`.exe`):** a launcher from Python's packaging tools, and 7-Zip, NuGet, Squirrel, rcedit and signtool from the npm package `electron-winstaller`. Two of these carry icons (8-bit palette and 32-bit alpha), and both rendered correctly.
- **Debian (`.deb`):** Ubuntu's `hello` (zstd), and test packages built with `dpkg-deb` using xz, gzip and no compression.
- **RPM:** Fedora 43's `hello`.
- **macOS (`.pkg`):** the Node.js 22.12 and Python 3.13.1 installers. Only the start of each file and its Distribution file were downloaded, as byte ranges, which exercises the large-file path.
- **xz:** output matches Python's `lzma` byte for byte, including raw (uncompressed) chunks and unusual LZMA settings. 3000 corrupted streams all fail with an ordinary error within 60 ms.

Tests:
- The new tests build synthetic EXE, RPM, DEB and xar files in code, so no third-party binaries are added to the repository. The fixtures are two small xz files and a demo `.deb`.
- They also check that a self-referencing resource directory ends quickly, and that byte-range reads work across chunk boundaries.
- An independent review found three crafted inputs that blocked the server for seconds to minutes. All three are fixed, and the attacks are now in the tests with a time limit:
  - RPM headers that repeat one tag 65,536 times over a store with no string terminator;
  - unclosed tags that made the `.pkg` regexes rescan the document;
  - xz streams made of thousands of one-byte chunks.

  The fixes:
  - each RPM tag is read once, from at most 4 KB;
  - `.pkg` tags are found with `indexOf`, and each block is capped;
  - xz streams are limited to 4096 chunks.

  Icon decoding is capped at 16 attempts per file, and a file replaced during the read only loses its details. All the attacks now finish within 140 ms in total.
- API suite: 179 pass, 1 skipped.

Not covered:
- MSI (the Property table needs the compound file reader from #7).
- AppImage (needs a squashfs reader).
- Signatures are not checked. Windows programs whose resources sit beyond the first 8 MB of a file over 32 MB show only the format.

### 19 December 2026 · AUTHN-178 · Leftover decrypted media cleanup · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/media-temp-cleanup`. No builds, deployment or promotion.

- The ADP inventory (PR #9) found that HEIC, video and audio processing writes decrypted originals to `mkdtemp` directories that are removed only in `finally`, so a crash can leave plaintext in tmp. The repository does not define a private tmp mount for the service.
- New `temp-sweep.mjs` runs at account server startup and every hour. It removes `xid-media-`, `xid-heic-` and `xid-audio-metadata-` directories older than 15 minutes. It only touches real directories owned by the server's user and never follows links. The longest media job times out after 2 minutes.
- API suite: 162 pass, 1 skipped (HEVC), including a new sweep test (age, prefixes, links, plain files, other owners).

Not verified: the production tmp mount. A private or tmpfs mount for the service would still be the stronger fix.

### 19 December 2026 · AUTHN-338 · XLSX number formats · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/xlsx-number-formats`. No builds, deployment or promotion.

- XLSX previews ignored number formats, so dates showed as serial numbers (46375), percentages as fractions (0.255) and floating-point noise was visible (0.30000000000000004).
- New `number-format.mjs` applies each cell's format from `xl/styles.xml`. It covers dates and times, elapsed times, percentages, decimals, thousands separators, scientific notation, currency, literal text, and negative and zero sections. It honours `date1904`. Formats it cannot show faithfully (conditions, fractions) keep the plain value.
- API suite: 166 pass, 1 skipped (HEVC). New tests cover formatter edge cases, 3000 random format codes, and a LibreOffice-made fixture (`fixtures/number-formats.xlsx`) whose preview matches LibreOffice's own display.

Not verified: workbooks saved by Microsoft Excel. Legacy `.xls` (PR #7) and ODS number formats are not applied yet.

Review fixes (same branch):
- Fixed decimals round from 15 significant digits, half away from zero, so `1.005` with `0.00` shows `1.01` the way spreadsheets show it. Numbers of 1e21 and above show all their digits instead of exponent form.
- Exponent formats with more than one integer placeholder now behave like spreadsheets. With 12345, `##0.0E+0` shows `12.3E+3` (engineering style) and `00.00E+00` shows `12.35E+03`. When rounding carries into another digit, the exponent moves up.
- An empty section hides the value: `0;;` shows nothing for negatives and zero, and `;;;` hides everything. The XLSX preview keeps that empty text instead of falling back to the raw number.
- A trailing scaling comma after the decimal point (`0.0,`) divides by 1000.
- Text around `General` is kept, so `General" kg"` shows `5 kg`.
- Serial 60, the fictional 29 February 1900, keeps its raw value instead of showing the same date as serial 61.
- East Asian built-in IDs are handled. Those that are dates in every locale (27–31, 36, 50, 51, 54, 57, 58) show as ISO dates, and 32 and 33 show as times. 34, 35, 52, 53, 55 and 56 mean a date in some locales and a time in others, so they keep the raw value.
- API suite: 167 pass, 1 skipped.

### 19 December 2026 · AUTHN-336 · glTF models · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/gltf-models`. No builds, deployment or promotion.

- AUTHN-336 asked to evaluate glTF. Self-contained `.gltf` files (base64 buffers and images) now preview in 3D libraries. `gltf-library.mjs` repacks them into an in-memory GLB, so they use the same bounded GLB reader, textures, colours and animation. Files that point at separate `.bin` files are refused with a clear message and are never fetched. Separate textures are skipped.
- The dashboard's 3D library upload picker listed only `.stl,.obj,.ply`. It now also offers `.glb` and `.gltf`.
- API suite: 163 pass, 1 skipped (HEVC). New tests show a `.gltf` with two embedded buffers and a data-URI texture renders identical triangles, colours and animation to the same GLB, and cover external buffers, bad sizes, wrong versions, invalid JSON and non-image data URIs. Dashboard typecheck passed and 119 tests passed.

- Checked against the official Khronos glTF sample assets (not committed): the embedded Box, BoxTextured and Duck preview with textures (Duck: 4212 faces), and the separate-file BoxTextured gets the refusal message.

Not verified: other exporters' output (such as Blender), and the phone and desktop viewers with a `.gltf`.

### 19 December 2026 · AUTHN-335–339 · Share sheet reaches the newer libraries · Contributor checkpoint

Contributed by CapyGamesXD with Claude Code, on branch `claude/share-sheet-library-kinds`. No builds, deployment or promotion.

- On iOS and Android, files shared into X-Center ID from another app were classified by a short extension list that predates the Apps, 3D model, Vector, Spreadsheet and Presentation libraries. A shared `.xlsx`, `.pptx`, `.stl`, `.apk` or `.svg` could only be saved into ordinary folders, not its matching library.
- `sharedFileKinds()` in `file-destinations.ts` mirrors the server's detection and lists every library a file can go into (for example `.csv` → Spreadsheets or Notes, `.svg` → Vector or Code, `.xlsx` → Spreadsheets or ZIP). The destination picker accepts a typed library when it matches any of them. Generic libraries keep their one-kind rule, secure and hidden folders stay excluded from incoming shares, and the server still checks the bytes on upload.
- Dashboard typecheck passed and 121 tests passed (2 new tests for the destination rules).

Not verified: the share sheet on iOS and Android devices.

### 21 December 2026 · AUTHN-178, 340, 346 and 360

f43e537 encrypts remaining connected app names and Internet Account labels, requires a correctly configured account key and extends the staging tool to legacy profiles. Synthetic multi-owner migration, rerun and integrity checks passed. No live profile database was changed. 80b1249 supports conditional retry receipts in future workflows. Source quality passed on [run 50889907404](https://github.com/Xarber/xcenter-id/actions/runs/50889907404) before f43e537.

Consolidation copied every missing dated section of the 501-line working list to this ledger and checked each block against the result. The previous request for a re-run of only the failed stage is superseded by the producer constraints above. The previous recommendation to switch to asynchronous password verification and support discovery at the root was implemented in 8728e5f and 1f0c642. The disabled developer sandbox remains disabled.

### 21 December 2026 · AUTHN-178 / 342 / 354–356 / 358

7f0f712 adds a bound isolated manager, device enrollment and temporary scoped browser reads. Recovery and activation survived interrupted acknowledgments. 3926a8d adds transactional incremental DAV changes. 18b7478 adds bounded calendar projection and series warnings, and offline read-only directory details. Evidence is in [the integration report](reports/testing-2026-12-21.md). All three changes are development work. OAuth and production account custody are unchanged. Calendar and Contacts OS clients and native browsers remain to be tested.

### 21 December 2026 · AUTHN-338–339 and 346

The dashboard now saves edits to a separate OpenDocument spreadsheet or slide deck, using bounded previews and the existing file upload or local queue. Sources retain unsupported document features. Reopened two-sheet and two-slide examples with the API reader and tested an offline workbook edit and upload with synthetic Chrome data. [Behavior and limits](features/library-previews-and-sharing.md) and [test report](reports/testing-2026-12-21.md). Mobile, external Office interoperability and real uploads still require verification.

### 21 December 2026 · User-requested 24-hour checkpoint

Paused at the user's request until 22 December 2026, 21:09:44 UTC. Office edits on testing at 05be91a and caaff2f. [Test evidence and the remaining binary speaker notes discrepancy](reports/testing-2026-12-21.md). The latest dependency checks passed on testing. GitHub still reports the default branch alerts. All other active tasks retain their previous states. No build, deployment, release or change of production encryption policy.

### 21 December 2026 · AUTHN-342 / 354–356 / 358 · Next run

Review the existing Calendar and Contacts mini-apps against the built-in Mail client and complete any missing workflows on all platforms. Queued for 22 December. No implementation requested during this checkpoint.

### 22 December 2026 · Tracked items

**AUTHN-357 follow-up · Queued 22 December 2026.** Add a discoverable Remove action for tracked items with confirmation. Compact the item list and detail views on web, desktop and mobile. Keep primary actions visible and group secondary actions in one menu to reduce scattered buttons and clutter.

### 22 December 2026 · Tracked item layout refinement

**AUTHN-357 follow-up · Queued 22 December 2026.** Redesign tracked items on web, desktop and mobile around Apple Find My’s map and selection pattern.

- Show one large interactive map shared by all items. Support actual item photos as well as icons on pins. Consider a small badge identifying the app that added each item. Keep items without a known location selectable in the list.
- Selecting a pin or an item in the compact list opens the same detail panel with all its information. Give Sharing its own section alongside the other item sections.
- Keep notifications collapsed to a single switch when off. When enabled, reveal a picker for the existing frequency and duration options instead of a row of buttons.
- Keep primary actions visible and group secondary actions in one menu. Include a discoverable Remove action with confirmation.

### 23 December 2026 · AUTHN-357 implementation checkpoint

The user requested implementation and verification before starting a synchronized production deployment and mobile and desktop builds. The earlier 24-hour pause expired. No open pull requests were found at startup. The user prioritized the latest tracked item changes alongside Calendar and Contacts.

- In progress on testing at `486f3bc`. Confirmed owner-only removal clears one item and dependent state, with a stale revision guard. The dashboard now groups sharing and reveals a frequency picker when alerts are enabled. The API accepts a bounded photo on dashboard saves, strips metadata, accounts for encrypted storage and excludes it from app tokens. See [Tracked items](TRACKED_ITEMS.md).
- Local checks passed on 23 December. `node --test services/api/tracked-items.test.mjs` passed two tests covering permissions, removal, photo handling and alerts. In apps/dashboard, `npm run typecheck` and `node --test src/offline-dashboard-data.test.mjs` passed, including seven cache tests. No browser, desktop or physical device verification of the new controls yet.
- UADS §0 triggered at 07:46 UTC with 34% weekly remaining, below the 35% minimum, zero reset credits and a scheduled reset on 28 December 2026 at 19:35:08 UTC. Five-hour balance and reset unavailable. The two temporary release binaries from the prior OTA audit were removed after checksum verification. About 709 MB remained free, so check disk space before larger operations.
- Resume by checking usage and upstream, connecting photo selection and the shared map to the list and details, grouping secondary actions, and exercising the dashboard. Complete Calendar and Contacts review and verification before release. No build, deployment or promotion started.

### 23 December 2026 · AUTHN-357, AUTHN-342 / 354–356 / 358 and AUTHN-360

The user resumed the batch after the weekly checkpoint and asked to stop after starting deployment and builds. 48bec74 and 47a92ef completed the shared map and photo interactions following 486f3bc. 85a3ede extended both directory clients and preserved protected DAV properties. 3e9da35 patched the mail and Koa dependency paths. 364b605 aligned the shared changelog, version 1.12.0 and native build 66. [Testing evidence and UI captures](reports/testing-2026-12-23.md) distinguish browser tests, low-disk reruns, Linux rehearsal and pending installed checks. Validate the matching main run and production cutover before recording a release or activation.

### 23 December 2026 · AUTHN-340 / 348 / 352 / 357 / 360 production follow-up

The user asked whether production had switched. The installer workflow failed before activation when GitHub could not assign three macOS runners. Both public and loopback revisions still read `e24b069`. Retried the missing jobs on the same run. The separate [signed dashboard](https://github.com/Xarber/xcenter-id/actions/runs/51297923759) and [candidate preflight](https://github.com/Xarber/xcenter-id/actions/runs/51298417127) succeeded on main at `04d22ec`. After snapshot and rollback rehearsal, the operator activated the corresponding web and API, verified the external revision and retired the older idle rollback. The new previous service is `e24b069`. A clean install revealed HTTP 429 responses during offline caching. Scoped asset pacing in `ad36230` resolved them. See the [production report](reports/testing-2026-12-23.md#production-switch). The site switch is verified independently of the pending installer jobs and OTA channel checks.

### 23 December 2026 · AUTHN-340 / 352 installer recovery

Run 51287292345 attempt 3 completed all eight platform builds. Signing failed because the original Android jobs appeared as successful copies under attempts 2 and 3. The corrected verifier resolved Android and dashboard to 1 and both iOS targets to 3 against the real jobs history. All four downloaded binary receipts passed independent verification. Local verification stopped at unavailable Android apksigner. The protected runner retains the certificate check. Thirteen local release tests passed. Rebuild the same application source with the corrected verifier and pair with the signed production export.

### 23 December 2026 · Returning web clients and item permissions

- AUTHN-361 · High priority. Reproduced a 1.11.0 offline shell continuing to serve stale content despite a verified 1.12.0 origin. Keep drafts and existing offline data intact and verify refresh while another tab stays open. Prioritized as a live regression.
- AUTHN-362 · Remove Access across apps from Items. Use the existing Permissions page to manage read and write separately and preserve existing grants. Check both platforms, the provider contract, SDK examples, docs and integration skill.

- AUTHN-363 · 23 December 2026. Support extended contact and calendar event attributes, custom labels and contact photos. Preserve existing client fields and check Apple-compatible round trips.

#### 23 December · Testing follow-up

- AUTHN-361 · 1f90d72 covers stale installed tabs. Two-tab Chrome exercise passed. Check the installed update action and Safari at the next deployment.
- AUTHN-362 · a1f30d7 and SDK 6f84257. Read and update grants now use the same permission groups as other app data. Existing authorizations and the legacy endpoint remain valid. Checked with two synthetic linked apps.
- AUTHN-363 · Follow-up request. Show one phone and one email plus a count of the rest. Selecting a person must open a full-page card with a separate Edit action. Preserve list search and swipe-back navigation. Implemented the contact and event changes on testing with API d268983, dashboard 20f99c7 and 6efcbb7, SDK 4ca272b and guide 2feaffd. See [verification](reports/testing-2026-12-23.md#authn-363--contact-cards-and-event-details). Native and external DAV client acceptance remains open.
- Release boundary. The user has a separate build monitor for the [existing main candidate](https://github.com/Xarber/xcenter-id/actions/runs/51364722367/attempts/2) at 1e34172. These three follow-ups postdate that candidate. Retain the paired web, API and binary deployment requirement for the next release.
## 25 December 2026 · Functional queue, appliance recovery and scale testing

AUTHN-365 records the inactive iPhone calendar report and pull-to-refresh attempt. AUTHN-366 adds synthetic multi-user performance testing, optimization, guardrails and capacity planning after the functional queue. The [queue review](reports/queue-2026-12-25.md) records the low-space recovery, current release retry state, deployment comparison, protected pilot, metadata rehearsal, DAV discovery, localization and offline model checks (`326caad` through `6fe1f14`). The phone trace produced no matching DAV refresh and was removed. Production remained on `04d22ec` at this checkpoint. The user authorized recovery of storage space and waived weekly usage limits for this run. Preserve recoverability. Do not touch personal Mac data.

### AUTHN-366 · 26 December 2026 · API capacity

The [capacity report](reports/capacity-2026-12-26.md) records synthetic measurements, comparison revisions and limitations. `a3b9331` and `9b9364e` add repeatable fixtures. `f786b6b`, `a4f3598`, `73179e4`, `5a84e58`, `a6e844c`, `c97da4b`, `92f03fb`, `8706e3a` and `0901e85` address mail, DAV, files, sessions, administrator search and expired state. Counts remain distinct from simultaneous production users. Deployment needs the [trusted proxy setting](operations/XCENTER_ID_PRODUCTION.md#account-request-sources). The current main release predates these changes.

### 26 December 2026 · AUTHN-178, 348, 364–366

[Retry readiness](reports/queue-2026-12-25.md#26-december--retry-readiness) covers recoverable space, staged OIDC verification, gallery capacity, the signed 1.13.0 web export, candidate isolation, screenshot checks and DAV safeguards. Main remains distinct from subsequent work on testing. A successful simulator build, signed receipts and operator verification are prerequisites to replacing the current release.

### 26 December 2026 · AUTHN-340, 364–366 · Signing prerequisite

The simulator recovered, then the job history request failed twice before signing. [Recovery report](reports/queue-2026-12-25.md#26-december--installer-and-runtime-evidence) records the corrected pagination, staged Mac checks, root DAV capability regression and capacity measurements. Prepare a new candidate on the established release path. Do not mix receipts from different revisions.

### 26 December 2026 · AUTHN-178, 348, 364–366 · Isolated rehearsal

- Confirmed trusted-device pairing and revision history across Swift, Java and browser implementations in `28fcb2d` and `00d6da9`. Device prompts, OS custody, interrupted recovery and independent review remain separate requirements. Encrypted calendar and contact resource names (`5327f61`) and account address lookup (`24f1c0c`) passed a repeat conversion using an isolated copy with all sources unchanged. Live data was not converted.
- The private proxy upload and log changes `120eed7` and backup reservations and verification `69a50c5` are in use. The appliance’s scheduled backup ran and a checksummed snapshot was restored. The application revision remained `04d22ec`. No Mac cleanup.
- `aa26707` adds authenticated calendar and contact display preferences with atomic WebDAV status handling. `7d4ffab` reduces interference from large directories. Thirty-four focused tests passed. Real iPhone activation remains unconfirmed.
- `e7fa0b2`, `8af7a10`, `3ffbe8a` and `d104df8` address PIN work, collection scans, measurement and repeated quota calculations. See [measurements](reports/capacity-2026-12-26.md). Seventeen app-store checks and the smaller growing-write suite passed. Verified isolation, quota and reader-order parity, then reopened the same seven copied stores using the live software. See [operator evidence](reports/queue-2026-12-25.md).

## 2026-12-26 · AUTHN-178 / 348 and 366 · Recovery and larger app directories

- `8800d11` and `8b7d4ea` cover signed refusal, enrollment, recovery and browser lock behavior on an isolated trusted origin. Twenty focused checks, Chromium restart, three-profile exercises and the Swift / Java exchange passed. Hardware key custody, independent review and field recovery remain release gates for the opt-in vault.
- `a1c8d5a`, `4a97c7a` and `b52f3a3` remove the public directory page dependency from permissions and sharing. Fifty-three focused checks, nine additional budgets and eleven isolated Linux smoke workloads passed. [Performance report](reports/capacity-2026-12-26.md).

### 26 December 2026 · AUTHN-346 · Dashboard localization follow-up

`25a2a50`, `053313d` and `7d0530b` cover backup details, composed labels, permission switch semantics, contrast and known failures across the dashboard. The source audit completed for 137 screens. Chrome exercised six languages, widths from 320 to 1,180 px, light and dark settings, restore cancellation, grant changes and a rejected synthetic request. Type checking and 191 tests passed. See the [limits and results](reports/TRANSLATION_AUDIT.md). Native presentation remains an installed-device check.

### 26 December 2026 · AUTHN-366 · Container and permission load

`c767871` and `48a142c` reduced repeated access checks, icon work and repeated account preference queries. 27 full budgets, 14,400 requests with zero errors, and all 11 constrained Linux smoke suites passed. See the [capacity report](reports/capacity-2026-12-26.md) for before and after results and scope.

### 26 December 2026 · Calendar and release notes

- **AUTHN-365 · In Progress.** `1843e68` adds legacy sync depth compatibility after a reproduced 400 in the loopback client. All 38 targeted DAV cases and two-way Calendar and Contacts requests from ephemeral macOS Foundation sessions passed. The iPhone still needs its own post-deployment check. See [the queue report](reports/queue-2026-12-25.md).
- **AUTHN-317 / 353 / 364 · In Progress.** One feature per skipped version is considered before adding more highlights. Recent changelog titles, fixes and fallback summaries follow the account language. The earlier build remains an unreleased candidate pending its successor.

### 26 December 2026 · Build 68 and follow-through

AUTHN-364 and 365 remain in progress. [PR 22](https://github.com/Xarber/xcenter-id/pull/22) integrated localized release notes `3ab298b` and `b5a6905` at `f58f83c`. Linux tests, verified signed web staging, offline dashboard checks and rollback rehearsal passed. AUTHN-366 passed isolated budgets on the release revision. See the [integration notes](reports/queue-2026-12-25.md#26-december--1140-integration-and-deployment-rehearsal). The follow-up request prioritizes all open work, especially AUTHN-178/348 (trusted protection), 317/343–346/353 (offline parity) and 340/348/352 (OTA validation). Work on the next changes on testing while retaining the signed release boundary.

## 26 December 2026 · AUTHN-178 / 317 / 340 / 343–346 / 348 / 353 / 364

Continue ADP, offline coverage and OTAs to closure. Saved custom mailbox views, encrypted local search and Support history in `ca4f6f3`. Native setup and lost-writer recovery in `95fcf3f`. Java, Swift and browser fixture checks passed. Verified local signed desktop acceptance and interrupted update recovery in a disposable profile. [Evidence and remaining gates](reports/queue-2026-12-25.md#26-december--recovery-saved-mail-and-ota-checks).

### 26 December 2026 · AUTHN-340, 352, 364–365

1.14.0 / 68 at `f58f83c` replaced 1.12.0 after installer and backup verification. [Receipts and live acceptance](reports/queue-2026-12-25.md#1140-production-and-activation) include the 1.11.0 installed Mac upgrade and signed production feeds for iOS device, Simulator, Android APK and App Bundle. The 1.13.0 attempt was superseded. Mobile hardware activation and iPhone Calendar remain unverified.

### 26 December 2026 · Calendar confirmation, downloaded files and announcements

The user confirmed the iPhone account for Calendar and Reminders after the switch (AUTHN-365). A dedicated reminders entry was superseded by checkboxes grouped separately in the existing Calendar day view (AUTHN-367). `e12206d` verified all four OTA runtimes. `f9c02d2` and `c49707e` address the unreachable issuer and large local downloads on testing. [Results and remaining hardware checks](reports/AUTHN-346.md#streaming-local-copies).

### 26 December 2026 · AUTHN-367 on testing

The day view now has an Events section and a Reminders section with checkboxes. Undated reminders expand separately. See [the report](reports/queue-2026-12-25.md#reminders-in-calendar--authn-367--26-december) for service, SDK, browser, offline and macOS transport evidence. The first Apple client account confirmation was for discovery only. Device writes through this version are still pending.

### AUTHN-178 / 348 and 367 · 26 December 2026

[Native protected-storage hosts](reports/queue-2026-12-25.md#device-approval-screens--authn-178-and-348--26-december) passed source checks and simulated transfers, including cancellation and lost replies. The Calendar day view with reminder checkboxes passed the testing branch checks. Device and live service evidence are tracked separately.

### AUTHN-346 • 26 December 2026 • Saved download renewal

`ef64b5d`, `56f9f2d` renew verified copies across a session change, preserve complete downloads and retire revoked copies. [Regression evidence](reports/AUTHN-346.md#access-renewal--26-december-2026). Installed-client checks remain open.

### 2026-12-26 · AUTHN-343–346, 363 and 367 · Implemented on testing

`735866a` and `e18da6c` extend the Reminders retry path to contact and event editing and remove the 1 MiB ordinary listing cutoff. [Coverage and remaining device checks](reports/AUTHN-346.md#calendar-contacts-and-reminders--26-december-2026). Production has the earlier 1.14.0 revision. Verify each physical account after deploying matching clients.

### 26 December · AUTHN-178 / 348 · App registry

`0d06a89` adds per-field authenticated encryption in fresh keyed registries. [All 19 values](reports/queue-2026-12-25.md#registry-copy-and-readback--authn-178-and-348--26-december) matched on private backup copies. Production data has not been converted.

### 26 December · AUTHN-346 · Mail draft sync

`676144d` and `be66fa8` support encrypted local drafts, duplicate-safe sync and disconnected readback on the first-party clients. [API, shared queue and browser results](reports/queue-2026-12-25.md#disconnected-draft-acceptance--authn-346--26-december). No offline delivery.

### 26 December · AUTHN-367 · Day order

Updated the request to put checkable Reminders above Events in the same day. Chrome verified the order and separate editors at 1280 px in English and 375 px in German. Seven viewport and language combinations passed the checkbox and horizontal fit check. Dashboard type checking and 233 tests passed. Native device validation is separate.

### 26 December · AUTHN-318–325, 328 and 347 · Mounted WebDAV acceptance

Verified named archive import, favorite and byte preservation, sealed-folder lifecycle and macOS mounts. `a2122be` addresses missing concurrent MP3s. `b5fd473` distinguishes the five newest kinds and checks AppKit icons. [Reproduction and results](reports/queue-2026-12-25.md#mounted-finder-acceptance--authn-318325--328--347--26-december).

### 26 December · AUTHN-368 · 1.15.0 / 69

Prepare a paired web, desktop, native and OTA update for day-view reminders, disconnected edits and Finder reliability. Builds follow source checks. Mobile installation and the separate protection review remain independent gates. [Release evidence](reports/queue-2026-12-25.md#1150-release-preparation).

### 26 December · AUTHN-368 · Superseded build 69

[Build 69](https://github.com/Xarber/xcenter-id/actions/runs/51932716220) failed before the iPhone installer. [Cause and recovery](reports/queue-2026-12-25.md#installer-recovery--authn-368--26-december) record the isolated rehearsal, rejected candidate, clean-checkout fix `f77232f` and replacement build 70 preparation. Keep the 1.14.0 deployment until the full replacement is verified.

### 26 December · AUTHN-368 and AUTHN-369 · Build 70 handoff

The user requested saving work and starting builds before pausing. [PR 24](https://github.com/Xarber/xcenter-id/pull/24) merged at `3f95552` and triggered [build 70](https://github.com/Xarber/xcenter-id/actions/runs/51934296527). The day view places Reminders above Events. The [handoff](reports/queue-2026-12-25.md#build-70-handoff-and-webkit-storage) records the remaining release and WebKit work. No live switch from 1.14.0.

### 26 December · AUTHN-370 and AUTHN-371 · App authorization transitions

Queued in request order at normal priority for the next implementation run. No implementation or runtime verification yet.

- **AUTHN-370.** The user sees Home briefly before app authorization. Check the initial route and session restoration with a delayed response. Prefer a skeleton matching the consent screen from the first frame, with a dimmed loading indicator as fallback. Cover linking, returning sign-in and additional permissions.
- **AUTHN-371.** Cancel currently leaves the user on a canceled screen. Return automatically to the initiating app and deliver cancellation exactly once. Preserve the request state and use only a validated callback or the original session’s completion channel. If automatic return fails, offer “Authorization canceled” with “Return to app” when safe. Verify the app leaves its waiting state without issuing credentials or changing existing grants. Cover browser and native flows, including requests without a callback.

### 26 December · AUTHN-370 and AUTHN-371 · Testing results

X-Center ID `2547e3e` and SDK `a3ad905` implement the consent loading state and automatic return on cancellation. [Scope and verification](reports/authorization-return-2026-12-26.md). The user confirmed that School Manager returns correctly. No School Manager changes. These commits are separate from build 70. Its first Simulator job could not acquire a hosted runner, so only the failed part of [the release workflow](https://github.com/Xarber/xcenter-id/actions/runs/51934296527/attempts/2) was retried. The public revision remained `f58f83c`.

### 27 December · AUTHN-372 · Further optimization for large traffic

Continue AUTHN-366 on testing. Exercise large active accounts in addition to the existing global index cases, measure latency under concurrent work across accounts and optimize the bottlenecks. Use temporary, local-only fixtures and existing tools. Keep SDKs, simulators and local application builds off the internal disk. This batch covers service performance. The previous release candidate is tracked independently as AUTHN-368.

### 27 December · AUTHN-368 · Build 70 in production

[Build 70](https://github.com/Xarber/xcenter-id/actions/runs/51934296527/attempts/2) and the [installer preflight](https://github.com/Xarber/xcenter-id/actions/runs/52038959729/attempts/2) passed after the preflight download timeout. Verified the nine installer artifacts, signed export from attempt 1, matching producer attempts, matrix digest `d86df94dc812905db5e85000305d71e9f3fd5d7a07aac37eebb1fa6627bb927b` and four signed runtime targets. Rehearsed against seven hash-checked online database backups with network disabled. The initial local probe lacked the forwarded hostname and correctly received a DAV 404. With the actual proxy headers the candidate passed quota, issuer, worker, revision and protected route checks. The old server then opened those same copies. Both SQLite integrity and foreign-key checks passed and the backup was unchanged.

Switched to `3f95552ff0b3407e93fbe62159bd3be071effc01` on 27 December around 02:22 UTC using a second fresh backup and the guarded cutover. Public revision, OIDC issuer and S256 support, calendar and contacts discovery (308) and unauthenticated DAV and Files (401) passed. Published and verified desktop manifest `457a7a8f31dae6dbe2e9df7e05b533834fe95b5637fb8753beb242f216c1138e`, sequence 100009001, 56 assets and four mobile feeds including their assets. Kept `f58f83c` available for rollback, stopped `04d22ec` after confirming no proxy referenced it and preserved the separate sample service. This does not establish physical-device installation, a new public installer release or independent review of protected storage.

### 27 December · AUTHN-373 · Testing handoff

The user requested testing builds with matching deployment when weekly usage reaches 70% remaining, then an immediate pause. SDK downloads and any local builds must stay entirely on the external SSD. Remote builds remain preferred. No promotion or new publication channel requested.

## 27 December · AUTHN-372 · concurrent reads and writes

[Capacity report](reports/capacity-2026-12-27.md). Measured active accounts and cold bursts in `a4d59d4` and `75df188`. Files `ac2c8a1`, `77e7fe8`, `add07e8`, mail `1fca06e`, update delivery `909a054` and `9e72c3e`, dashboard `712ed44`, service writes `48ae908`. All 33 budgeted scenarios passed on synthetic fixtures. Separate WebKit download work AUTHN-369 in `7d6aaac` leaves a real key-store check open.

## 27 December · AUTHN-373 · build 71 handoff

The 1.15.1 candidate includes the consent loading and cancellation fixes and high-traffic work. [Readiness](reports/capacity-2026-12-27.md#build-71-readiness). Use the same testing SHA for desktop and native previews and the signed web and API candidate. Keep 1.15.0 rollback. Inspect installer results only on the next authorized run.

## 27 December · AUTHN-373 · production web and API

Testing revision `da9553114bb3b6ce3688f6ebd8ceeb66f713c5a8`, 1.15.1 build 71. [Desktop preview 52047158583](https://github.com/Xarber/xcenter-id/actions/runs/52047158583) supplied the signature-verified web export, sequence 39001, digest `be3507fd289d4f88d2de73483de27bd2b66def3bf60ab64fa307f5e57af32ad0`. [Native preview 52047337035](https://github.com/Xarber/xcenter-id/actions/runs/52047337035) was accepted for the same SHA. Both branch and SHA were checked against GitHub. Installer and device results remain pending. No installer publication or stable feed update requested.

The appliance preflight passed. The candidate API and the previous API opened the same seven isolated database copies. SQLite integrity, foreign keys, storage totals, sharing and folder membership passed. The guarded switch took another backup and switched from `3f95552` to `da95531`. Public revision and issuer, DAV discovery and protected endpoints passed. The public home page matched the signed HTML, gzip was enabled and conditional revalidation returned HTTP 304. The signed export passed all five synthetic Chrome authorization checks. No early startup error markers or restarts were observed. Stopped the older `f58f83c` production rollback after verifying routing. The separate sample service was left alone.

Pause after this handoff. No further installer monitoring until the user asks. Keep the existing 1.15.0 fallback and review free space before future releases.

## 27 December · AUTHN-373 follow-up and AUTHN-374 · directory performance and design

At resumption, GitHub listed successful iOS device and Simulator, APK, AAB, macOS arm64 and x64, Windows and Linux jobs with artifacts on the above two runs. Public revision was still `da95531`. No physical-device install is inferred.

AUTHN-374 continues capacity optimization and adds a design review of high-traffic views. Use synthetic data, compare resource demand, preserve offline use and account isolation, and verify responsive layouts and interaction. Keep local build work on the external SSD only. Pair testing builds with a matching staged web and API deployment. Stop at the user's revised 35% weekly remaining threshold.

### 27 December · AUTHN-374 · Traffic and interface refinement

Continued from AUTHN-373. Contact photos `d4b1e8a`, directory and calendar `c3e9d6d`, navigation `9ffcd8f`, thumbnail work `fdc29d8`, offline storage `d3081c6`, web libraries `ffbbc9b`, performance limits `6f9a6b5` and native loading `1e33f12`. [Measurements, review and platform limits](reports/traffic-2026-12-27.md). Implementation and independent testing are complete for the testing build. Next verify the signed export, deploy its matching API with rollback and start the mobile and desktop testing matrix. Device checks require the resulting artifacts. No stable promotion or OTA publication.

### 27 December · AUTHN-374 · Production cutover and testing build dispatch

1.15.2 build 72 at `9934995` is live on the web and API. Verified the signed export (sequence 40001), the fresh seven-database backup, restore copies with both API versions, route protection, issuer, public revision, cache revalidation and the served JavaScript, CSS, HTML and service worker. Previous `da95531` is running as rollback. Stopped the retired `3f95552` rollback after confirming no routes pointed to it. Testing branch only. [Measurements and verification gaps](reports/traffic-2026-12-27.md).

[Desktop 52097000088](https://github.com/Xarber/xcenter-id/actions/runs/52097000088) produced the signed dashboard. Linux and Windows passed. Both macOS jobs were queued. [Native 52097036198](https://github.com/Xarber/xcenter-id/actions/runs/52097036198) started Android APK and AAB with both iOS jobs queued. Check final job and artifact results next time, then perform device checks. No stable release or OTA was published.

### 27 December · Earlier user testing and summary coverage · AUTHN-348 / 353

The user confirmed basic offline use, library viewers, tracked items, authentication, mail and the display of changelog summaries. These checks predate the report. No platform or exact version was given, so they do not establish build 72 acceptance or the more specific device checks.

The user reported significant omissions when skipping updates. At deployed revision `9934995`, `releaseHighlight` chooses the same prewritten sentence for every multi-release range ending in 1.15.2. The browser may use a cached result or its local model, and supported iPhones may use Foundation Models. Android uses the fallback. The interface does not reliably distinguish these outcomes. Reopened summary coverage under AUTHN-348 / 353. Compare ranges with different older features and test model absence, failure and cache reuse on resumption. No change to the development pause.

### Local AI changelog summaries

27 December 2026 · AUTHN-348 / 353 · Queued by user. Supersedes the plan to derive a non-AI fallback. Applies to both What’s New and manual Summarize on web, desktop, iOS and Android.

- Generate natural, concise prose locally from the complete user-facing changelog after the last version the user acknowledged through the current version. Include features and fixes from every intervening release. Allow enough space for longer gaps. Keep the underlying authored release notes available separately.
- Remove prewritten summaries, templates and title concatenation. Never send notes to a remote model. While generating, show progress without blocking the app. If local generation is unavailable or fails, explain that and offer the full notes and retry. Never present an old preset as a model result.
- Prefer system models where available. Use a lightweight local option elsewhere, process long ranges in bounded batches and release model resources when finished. Slower generation is acceptable. Avoid large model downloads and persistent memory pressure.
- Verify automatic and manual summaries on each platform using single and multiple skipped versions with distinct early, middle and recent changes. Check coverage, natural wording, missing-model behavior and peak memory. Invalidate old preset caches and only reuse locally generated output matching the exact release range, notes and language.

### 28 December · AUTHN-375 · Resume queue, capacity, UI and installer verification

Continue all unblocked work, optimize under load and refine interactions across platforms. User requested a checkpoint when 60% weekly remains after reset. Work on testing. Prioritize a verified installer regression, then matched cold and indexed dashboard traffic, local summaries, offline and accessible interface checks. Preserve separate requirements for physical devices, external services and independent review.

Build 72 at `9934995` produced APK, AAB, iOS Simulator, Windows and Linux artifacts. The Intel Mac and iPhone jobs were cancelled with no available job logs. Apple Silicon failed a metadata PUT with status 503 after four body writes. The Finder regression fixture reproduced an early acknowledgment by delaying all four closes. The fix waits to reply until the corresponding receiver and reservation are released outside the serialized queue. All 45 focused checks and 436 desktop checks passed on macOS arm64 with Node 24.14.0. The previously failing test also passed ten consecutive standalone runs. These are local protocol checks. The corrected Mac installer still needs a new build.

### 28 December · AUTHN-369 / 346 / 375 · Temporary WebKit storage

The mounted dashboard passed the same isolated flow in Chrome and macOS WebKit with both a temporary and a disposable persistent store. It saved and reopened three photos offline, switched slides, kept the route on reconnect, visited all sidebar sections twice and replayed contact, event, reminder and mail draft edits after reload. The first unattended runs timed out in a throttled detached view. Foreground scheduling restored the active page conditions. WebKit held a named data store open even after the view was released. The final harness verifies removal from a fresh process. Only this test's named stores were removed. Chrome also passed forced Blob failure, low storage, key rejection, expiry, account isolation and protected-content purge. These checks do not prove iOS quota or private storage retention after closing the browser.

### 28 December · AUTHN-375 · Simulator first launch and signing

Installed the checksum-matched build 72 archive in a dedicated iOS 18.6 Simulator set on the external development volume. On first launch the app showed a session restoration error. The simulator security service reported -34018, the archived executable had no simulated entitlements and the launch storyboard referenced a missing SplashScreen asset. A trial ad-hoc signature on a separate copy passed host signature inspection but macOS rejected the launch with -424 for restricted entitlements. That approach was discarded. No device signing or provisioning was changed.

The workflow now leaves Xcode in charge of simulator identity at link time. A new packaging check rejected build 72 and read both arm64 and x86_64 sections in an isolated synthetic object. Xcode settings reported base entitlement injection enabled. Expo SDK 58's matched splash plugin 58.0.16 generated a 156 pt launch view over the sign-in background with all three logo scales. The transparent logo is a raster export of CardBack, CardFace and IdentityMark from the existing icon in that order. Ruby parsed the workflow and the iOS shell steps passed syntax checks. The production dashboard dependency audit reported zero advisories. Reinstall the next paired preview on a fresh Simulator, check first launch and Keychain restoration, then exercise the share extension. These are pending runtime checks.

28 December 2026 · AUTHN-348 / 353 · In Progress. Replaced the old summary generator and browser cache with sequential on-device requests covering all skipped versions. Tested the real Apple model, controlled browser states and short viewports. [Evidence, measured scope, model constraints and further checks](reports/local-ai-2026-12-28.md).

28 December 2026 · AUTHN-340 / 346 / 348 / 352 / 375 · [Installed Mac acceptance](reports/installed-2026-12-28.md). The preview 71 shell selected the confirmed signed 1.15.2 dashboard offline, rejected three unsuitable caches and restored the synthetic account, album, saved message and account sections after quitting. Physical iOS and Android update and rollback remain separate.

28 December 2026 · AUTHN-178 / 348 · Implemented on testing. [App data staging](reports/ADP_DATA_INVENTORY.md#28-december--app-selected-identifiers-and-snapshot-filters) verified 78 real records on a private copy and incremental snapshots and recipients in a separate fixture. Keep production on the original format pending compatible rollback and authorization. The device-only pilot remains gated.

### AUTHN-375 · 28 December 2026 · Load comparisons and Mail

49cab29, 8ca49c3 and 64f44aa address file indexing during bursts, mailbox reads and repeat app queries. [Results and limits](reports/traffic-2026-12-28.md) include first access, repeated loads, disk costs and the original budget misses. The reader and inbox share compact, localized commands. Chrome passed eight language and viewport combinations. Temporary macOS WebKit and Chrome passed the extended offline, selection and navigation exercise. Physical devices, signed delivery and independent protection review remain separate.

### AUTHN-375 · 28 December 2026 · Simultaneous reads and writes

36e3a3d avoids summing prior item history during ordinary list and quota reads. 795f1d5 narrows the write path and groups eligible private changes after checking the exact source grant again. On the synthetic 32-writer run, user p95 fell from 259.19 to 64.74 ms. [Scope and limits](reports/traffic-2026-12-28.md). Added both parallel upload isolation and 50,000-reading history to the existing source checks. The default local Python lacks jsonschema. Run the existing pinned validator on the quality runner.

### AUTHN-375 · Testing preview 73 preparation

1.16.0, native build 73, developer history through 9a5925d. Six release-note translations, 251 dashboard tests, type checking, zero untranslated strings in 150 scanned screens, dependency audit and changelog consistency passed on the SSD copy. The offline Expo check reports matching versions. Confirm on the clean quality runner. No mobile or desktop installer has been produced for these changes yet. Independent fixes and local checks are ready. Remaining installed-client, signed-export and simulator verification requires the paired preview. Physical device access, Apple service entitlements, a compatible local model and independent ADP review remain separate dependencies. Keep production ADP unchanged.


### AUTHN-375 · 28 December 2026 · Deployment and installed tests

**AUTHN-375 · In Progress · 28 December.** Resume all unblocked tasks and continue interface and capacity work. Build 72 has five installer artifacts (iOS Simulator, APK, AAB, Windows and Linux). iOS device and Intel Mac jobs were cancelled. [Apple Silicon](https://github.com/Xarber/xcenter-id/actions/runs/52097000088/job/161089279542) failed the Finder upload test with 503 on a metadata write. Fixed the upload ordering in `ce7b9f6`. Build 72 exposed a simulator keychain entitlement error and missing launch artwork. Verify `801993d` with the next paired build. [WebKit](TESTING.md), [installed Mac](reports/installed-2026-12-28.md) and [local summaries](reports/local-ai-2026-12-28.md) checked. [128-reader comparison and Mail controls](reports/traffic-2026-12-28.md) implemented and tested with synthetic state. Tracked history reads (36e3a3d) and the 32-writer and public read matrices passed in isolation. Track hardware and independent review requirements separately. Checkpoint at 60% weekly remaining after reset.

[1.16.0 verification](reports/preview-73-2026-12-28.md) supersedes the earlier build 72 status. Production and the two installer runs share `0e33a87`. The current Mail menus and account switcher passed on the signed export. `c59baa3` updates the web screenshot collection for the next preview.

### AUTHN-376 · 28 December 2026 · Keyboard and text scaling

An isolated iOS 18.6 Simulator reproduced the keyboard problem at 24.3 points on build 73. The largest text preset exposed clipped actions. The fix and a reusable check are in `2339633`. Recheck a development session, then the next paired preview.

AUTHN-375 finished the production switch and all eight preview targets. The Apple Silicon job passed after a capacity retry. AUTHN-376 passed keyboard checks on the iOS 18.6 development simulator.

**AUTHN-377 · Implemented on testing · 28 December.** An isolated development login printed a synthetic session in a duplicate React key warning. Replaced credential keys with an in-memory generation and distinct component names in `57efe13`. Two regressions passed and no duplicate warning reappeared. Check packaged app account switching and real share credentials.

**AUTHN-378 · Implemented on testing · 28 December.** Native galleries could stay blank until scrolling after a push. `d06fe47` reserves square cells and uses scroll-local measurements. [Simulator online, offline and reconnect evidence](reports/preview-73-2026-12-28.md#development-simulator-follow-up--outside-preview-73). Check a large saved library, rapid scrolling, rotation and a real Android device in the next paired preview. These changes and AUTHN-376 came after the 73 cut.

### Usage checkpoint · 28 December 2026, 03:31 UTC

Paused at the requested weekly stop of 60% remaining (40% used, resets 4 January 2027 at 00:05:22 UTC). No separate five-hour meter or reset was exposed. [Build 73 and follow-up evidence](reports/preview-73-2026-12-28.md) through `75038a1`. Production and all eight verified preview artifacts remain at `0e33a87`. No new promotion or OTA. The development simulator and local fixture servers are stopped. The synthetic origin was removed from the SSD checkout. Dashboard types, 254 tests and the translation and dependency audits passed again with the regular sources. The final local manifest validator could not import Python jsonschema on either available runtime. The GitHub quality job passed for build 73 only.

Next run the configured quality workflow for the newer testing head or use an existing Python environment with jsonschema. Recheck AUTHN-376–378 on the next packaged iOS and Android clients, paired with the same production revision. Keep physical-device, entitlement, independent ADP review and signed OTA activation checks open as listed above. Do not repeat the successful build 73 jobs.

### AUTHN-379 · Same-developer single sign-on

Queued 28 December 2026. Normal priority. Depends on registered client identity, trusted developer ownership and a valid device or browser session. Queue only. No implementation or tests yet.

- Clarified 28 December. Let a verified developer create, name and manage multiple independent sign-in groups in the developer portal. The developer explicitly assigns registered apps they own. Common ownership alone never enables sign-in sharing. Official X-Center apps share automatically within their designated group. Other groups are opt-in. Ungrouped apps remain independent.
- Verify with two groups owned by the same developer on one device. Signing into Beat Saber Account Sync in group X should offer that account to A, B and C only. Signing into X-Center VRLink in group Y should offer that account to D, E and F (such as X-Center Maps) only. Neither group may suggest, reuse or overwrite the other group’s remembered account, even when both have active sessions.
- Check both clients’ current registration, verified owner and server-issued group ID on every reuse. Never infer membership from a group name, app prefix or client-supplied claim. Prevent indirect sharing through overlapping memberships. Removing or moving an app, deleting a group, transferring ownership or revoking access must prevent reuse of the old group session. A moved app must never carry an identity from one group into another.
- Prefer the existing X-Center ID session in the system authentication browser, as described in [RFC 8252](https://www.rfc-editor.org/rfc/rfc8252.html#section-4). Browser cookies alone do not prove group membership. The issuer must check the originating and requesting apps and isolate remembered identities by developer group. Keep the chooser inside trusted X-Center UI. No shared bearer or refresh token, readable account file or cross-developer account discovery. Evaluate a trusted device handoff where the browser cannot reuse a session. Fall back to normal sign-in when identity or eligibility cannot be established.
- Show the existing avatar and account row with “Are you @user?”, **Use this account** and **Switch account**. Preserve first-link approval and fresh consent for additional permissions. Reuse an existing valid grant without relinking. Keep required security checks and issue a new client-bound session through the existing one-time authorization exchange with PKCE. Each app keeps its own storage, grants and sign-out controls.
- Verify first link, repeat entry, switching, cancellation, expired sessions, account sign-out, revoked grants, opt-out, app ownership changes and rejection of unrelated or impersonating apps across web, desktop and native. Document SDK and portal behavior when implemented.
- Show the group name and other participating apps in hosted linking and supported native authorization. Explain that choosing a remembered identity still requires linking the requesting app before it can sign in. Avoid revealing private registrations or implying the user has linked every listed app.
- In account Settings let each user disable or re-enable shared sign-in per group. Enforce the choice on the server, invalidate stale suggestions and keep unrelated groups and existing app grants working. Verify that disabling group X leaves group Y available.
- Update the SDK, public API and SDK guides, and the integration skill in the provider and SDK repositories and installed copies. Document eligibility, user controls, isolated sessions and fallback behavior. Keep the chooser and consent in trusted X-Center UI.

### AUTHN-380 · Installer naming and paired release

Queued 28 December 2026. Depends on the shared sign-in batch and the release checks. Replace the old product name in new user-visible package names and release surfaces. Use `xcenter-id` for the IPA. Keep existing bundle identifiers, keychain access, callbacks, installations and immutable release history compatible. Check new artifact and release references, including distribution tooling. Use the existing external SSD for the local unsigned iOS build, then verify the archive and the final copy under iCloud Drive Downloads/IPAs. Never commit local user paths or build output. Push and verify the testing revision, pair mobile and desktop builds with the matching staged web and API deployment, retain the previous version and verify production. No unrelated backlog work requested for this batch.

**Usage checkpoint · 28 December 2026, 19:36 UTC.** At intake 18% weekly usage remained, with zero reset credits and a reset at 4 January 2027, 00:05:22 UTC. UADS §0 specifies a 55% floor in this window. Five-hour usage and reset unavailable. Queue changes only. On resumption, first trace issuer session selection and registered client ownership for AUTHN-379. Implementation, functional testing and the paired release remain pending.

### AUTHN-381 · Custom domain readiness

28 December 2026. Verify that the identity hostname can be customized for any controlled domain and leave current live addresses alone. [Configuration planner](SERVICE_DOMAINS.md) in `67ac40b` passed isolated migration tests and provider/SDK patch checks. Actual traffic and issuer migration are outside this batch.

### AUTHN-379 and 380 · Preview 74 preparation

The owner approved the final icon treatment before pushing. Membership remains a portal decision for the owner. See [the review](reports/preview-74-2026-12-28.md) for the group trust model, API and SDK checks, release naming and outstanding on-device validation.

### AUTHN-382 · First-open suggestions · 28 December 2026

The user asked for a group account in the signed-out Account Overview before any sign-in tap. A web app on a supported registered origin can display the issuer’s suggestion. A signed native sibling can retrieve an expiring reference from a protected sharing group. No group can borrow another client’s tokens. See [integration and boundaries](SIGN_IN_GROUPS.md).

### AUTHN-383 · In-place return · 28 December 2026

An unlinked suggestion says **Link app**. An already linked app offers **Use this account** and applies the verified product session without a popup, browser, sheet or redirect. Account switching remains explicit. Failed or changed grants require a separate user action. The user approved the visual treatment and received the revised action screenshots before push.

Implemented in provider `be403a8` and SDK `669888c`. [Verification](reports/preview-74-2026-12-28.md#returning-to-a-linked-app) includes actual issuer, Node, Chrome and platform checks. Deployment and verification of two installed, signed sibling apps are distinct gates. The developer retains control of live group membership.

### AUTHN-384 · Resume queue, capacity and interface work · 29 December 2026

The paired dashboard and API for AUTHN-382/383 deployed on 28 December at d7e2db7. The public revision was rechecked at intake. The current assignment resumes prior open work, measured performance improvements and interface refinements. Weekly threshold waived by the user for this assignment. A separate five-hour meter was unavailable. Preserve the SSD-only native toolchain constraint, per-account consent and outstanding device evidence. Start with AUTHN-178/348 stored metadata, then older offline and client acceptance issues, translations, summaries, interface and load tests. Record results here and in the active queue.

**AUTHN-384 · 29 December progress.** User specified a stop at 50% weekly remaining. The development SSD is available. Pending username changes and administration search work landed at `72eb4b2`. [Offline group settings and evidence](reports/queue-2026-12-29.md) cover consent safety, small screens and slow responses. Prioritize a reproduced offline calendar race and obscured primary sign-in action before further simulator checks. No change to production data or developer-selected memberships.

**29 December · AUTHN-346, 354, 376, 379 and 384.** Shared sign-in display without credential caching in c02ceba, Calendar local change loading order in b7f83a9. Build 74 passed the default keyboard probe and failed at maximum text. The development iOS simulator passed all six languages at standard and maximum sizes. Recheck packaged iOS and Android. [Scope and evidence](reports/queue-2026-12-29.md).

29 December 2026 · AUTHN-335 / 346 / 384. Refined the native Files toolbar, protected selections and on-demand sharing. Tested a 403-photo album with 200 simulated recipients and two offline photos on an iOS 18.6 simulator. [Evidence](reports/queue-2026-12-29.md#files-and-sharing--authn-335-346-and-384).

29 December 2026 · AUTHN-335 / 346 / 384. `bb65cab` indexes saved-copy listings and `1dfab93` fixes container preferences. Verified simulator paging and cache limits in [the active report](reports/queue-2026-12-29.md). Follow up on offline reminder availability in temporary WebKit storage.

29 December 2026 · AUTHN-343 / 346 / 350 / 354 / 384. `a04b23e` limits thumbnail reads, `70bf7ff` restores reminders during a busy first visit and `eff28f3` groups Settings. Dedicated account notification reads, saved preferences and offline switch feedback passed the [simulator and browser checks](reports/queue-2026-12-29.md). Physical delivery remains unverified.

29 December 2026 · AUTHN-342 / 354 / 363 / 367 / 384. Keyboard and date picker corrections for Calendar, Reminders and Contacts. [Results with four simulator captures](reports/queue-2026-12-29.md#calendar-and-contacts-on-ios). Testing only.

29 December 2026 · AUTHN-178 / 384. Calendar and Contacts corrections in f83f6a9. Administrator page search tested against the previous implementation and 100,000 synthetic accounts. [Results and limits](reports/queue-2026-12-29.md#large-administrator-searches).

29 December 2026 · AUTHN-342 / 354 / 363 / 384 · The hosted book checks all choices for duplicate UIDs. The editor can resolve links without fetching a second contact list. The [directory and picker checks](reports/queue-2026-12-29.md#private-friend-links) passed in Chrome and the API suites. The initial isolated simulator retry stopped during launch under load.

29 December 2026 · AUTHN-342 / 346 / 354 / 363 / 384 · Links from 1949cc9 exercised both ways with synthetic iOS data. Friends now pages active controls, searches every page, distinguishes missing data from empty lists and offers retry. 280 dashboard tests, type checking, localization, Chrome and simulator checks recorded in [the report](reports/queue-2026-12-29.md#friends-under-partial-load). Physical contacts and external sync remain open.

29 December 2026 · AUTHN-178 / 348 / 384 · Added offline staging of existing imported lyrics lookups, preserving payloads and public metadata. [37 related checks passed](reports/queue-2026-12-29.md#historical-audio-lookups). No production data was changed.

29 December 2026 · AUTHN-178 / 342 / 348 / 384 · Old content-derived calendar and contact ETags can now be protected in an offline staging copy without invalidating pending edits. [Fifty-six tests](reports/queue-2026-12-29.md#legacy-dav-revisions) passed. This follows `1e61817` for older audio matches.

29 December · AUTHN-342 / 354 / 363 / 384. Reused the current public photo presence hint for repeated Friends reads. [Synthetic timings and authorization checks](reports/queue-2026-12-29.md#friends-on-larger-accounts) are recorded separately from live verification.

29 December · AUTHN-317 / 343–346 / 353 / 384. Native offline account switching now checks both session deadlines, uses an embedded photo where available and reports errors inside the drawer. The [simulator report](reports/queue-2026-12-29.md#saved-accounts-offline) records tested account boundaries and what still needs installed-device coverage.

29 December · AUTHN-340 / 348 / 352 / 384. Five Apple Silicon packaged launch cases revealed that two preview workflows ranked newer exports below the installer. Added joint ordering for future signed testing dashboards, with production ordering unchanged. [Evidence, live mismatch and next checks](reports/queue-2026-12-29.md#installed-mac-updates-and-ordering).

29 December · AUTHN-342 / 350 / 363 / 375 / 384. Indexed the selected friend lookup in the four single-recipient paths. [Test results](reports/queue-2026-12-29.md#choosing-one-recipient) include 100-friend timing, locked, unrelated and stale relationships.

29 December · AUTHN-350 / 353 / 375 / 384. Indexed incoming tracked shares, retained current relationship authorization and measured a 100,000-row background population. [Measurements and checks](reports/queue-2026-12-29.md#incoming-tracked-items).

29 December 2026, 04:10 UTC · AUTHN-348 / 353 / 384 · Paused at 50% weekly remaining per user, reset 4 January 2027 at 23:38:38 UTC. Five-hour meter unavailable. Testing commits through `1058fee` include indexed incoming shares (`d68e8ff`) and smaller local AI prompts. [Results and next action](reports/queue-2026-12-29.md#weekly-checkpoint). Reconcile the local dashboard typecheck first. Production remains separate.

## AUTHN-385 · 29 December 2026 · Pair build 75 with the web and API

User requested the regular builds and production deployment, plus a local unsigned iOS device archive in iCloud Downloads/IPAs, then a stop. Use the connected development SSD for the local build. Refresh the outdated installed Expo component from its tracked source, check the locked install and matching metadata, verify signed web resources, rehearse restore with the candidate and prior API, confirm the served revision and keep one rollback. No platform promotion or new distribution channel.

29 December 2026 · AUTHN-385 · Verified build and deployment for `27fd60e` (1.18.0 / 75). The live web and API, prior rollback, isolated recovery and signed web files passed verification. GitHub mobile and desktop jobs passed after two hosted Mac allocation failures. macOS confirmed the upload of the separately checked local iOS archive. [Verification, artifact checksums and distinct iOS runtimes](reports/preview-75-2026-12-29.md). No stable installer publication or OTA activation. Pause further development at the user's request.

## AUTHN-386 · 30 December 2026 · Verify OTA, offline behavior and protection status

The user asked which of the three areas is finished and requested simulator testing. Use existing build 75 packages and SSD-backed test devices, plus isolated service and pilot fixtures where a release package cannot exercise the scenario directly. Do not activate production updates or migrate data for this investigation.

**Simulator investigation verified · 30 December 2026.** [Evidence](reports/simulator-75-2026-12-30.md). Recorded the original Android failure and corrected the native directory, private file creation and drop layout in `5acbeaf`. Repaired web test fixtures in `e0a710f`, and added repeatable protection tests for explicitly selected simulators in `d275143`. Both platforms passed saved content, queued replay, account boundaries and expiry on test clients. Reconnect still closes the note to its folder. Build 75 OTA parity failed. The historical build 70 download control passed. The protected pilot refused emulator software keys. A new Android build, real update delivery and physical protection checks remain separate gates. The live revision did not change.

## AUTHN-387 · 30 December 2026 · OTA, offline and ADP implementation and release

Finish all three, prioritizing OTA. Test with the available simulators, then build and deploy. The user approved reviewed promotion to main for this batch. The previous restriction on release in AUTHN-386 applied only to its investigation. Keep the hardware, independent review and recoverability gates for production protection, and record any unmet checks explicitly.

## AUTHN-388 · 30 December 2026 · Mandatory server-side storage protection

Basic encryption must always be enabled for every data kind, independently of client or ADP support. The user approved a rehearsed, verified migration of X-Center ID state and backups only with a brief service pause, and enabling filesystem encryption capability on the shared disk. Keep other applications unchanged.

**Clarification before any live change** — application-managed encryption required. No system-based directory encryption. The existing permission to pause only the affected services and verify conversion copies still applies.

**AUTHN-389 · In Progress · 30 December 2026 · Protect service database exports.** The owner could open a service record as readable JSON. Preserve server application access and metadata browsing, restrict dashboard service downloads to authenticated encrypted exports and document recovery with a separate key. Cover native, desktop and web, including query variations and binary downloads. User-owned app records keep their existing behavior. This is part of 388 and does not depend on opt-in ADP.

**AUTHN-387 / 389 · Implementation checkpoint.** Desktop controls in 17fce7b passed 344 focused checks including signed preview, pinned download, trial rejection and rollback. Mobile runtime and foreground checks are in 795ce12 and 95211d1. Service management now uses age downloads with separate per-client recovery identities. Eight API and streaming tests covered metadata, owner/admin separation, personal containers, unchanged backend access, wrong credentials, corruption, truncation and operator recovery. Dashboard type checking passed. Live activation and platform checks are still required.

**AUTHN-388 / 389 · Implemented on testing, cutover pending.** The mandatory keyed SQLite adapter, copy-only migration, verified backups and recovery, and authenticated portal downloads in e12a02c passed [focused and integration checks](reports/required-encryption-2026-12-30.md). A read-only seven-store appliance rehearsal passed twice. Finish protecting historic copies, stage both versions with the keyed driver, coordinate all five processes, verify live state and backup, then record evidence. Shared disk settings remain unchanged.

**AUTHN-387 · Offline continuity on testing.** [Browser results and native safeguards](reports/continuity-2026-12-30.md). Repaired a stale copy after a second edit and preserved ordinary reader context across access changes. Check signed-in native builds on isolated devices, including reconnect, protected folders and account changes. Keep OTA and protection deployment checks open.

- 30 December 2026 · AUTHN-388 / 389. Encrypted the active state and backups and installed the sealed service-export boundary. [Storage checks](reports/required-encryption-2026-12-30.md). AUTHN-387 adds native entry at 6d3f596. Optional device protection is still a distinct acceptance item.

**AUTHN-387 · 30 December 2026.** [iOS continuity](reports/continuity-2026-12-30.md#mid-save-outage-and-reconnect-on-ios) includes the interrupted save and a second offline edit. Separate installed release and update checks remain on the active ledger.

**AUTHN-387 / 390 / 391 · 30 December 2026.** [Android cold start, edit replay and mobile sign-in](reports/continuity-2026-12-30.md#android-cold-start-and-edit-replay) exercised the approved layouts and a cross-device QR approval on isolated clients. Release evidence is tracked in the active queue.

**AUTHN-387 · 30 December 2026.** [Cross-platform protected recovery](reports/continuity-2026-12-30.md#native-to-native-recovery) passed with native simulator and emulator processes in both directions. The original build failed Apple executable validation. The new validation passed on the hosted Mac, PR 26 merged and the replacement started at `33c2451`. Retain the compatible encrypted fallback during release verification.

**AUTHN-387 / 390 / 391 · 30 December 2026 · Build 76 and production switch verified.** [Production receipt](reports/production-76-2026-12-30.md). The web, API and signed feeds now match `33c2451`. All nine installers validated. Both mobile installs applied their actual signed OTA and selected the bundled update in separate simulated failure tests. The native QR flow stayed inside the app. A Mac 1.18.0 installation applied 1.19.0 and relaunched offline. The previous encrypted pair remains available for rollback. Public installer publication was disabled. Physical devices, production ADP enrollment and independent review remain open.

**AUTHN-392 · Implemented · 30 December 2026 · Opened mail and compact mobile inbox.** A security notice displayed a lone zero and a raw sender string. Explicit badge flags, a sender card and a compact inbox now accompany safe formatted mail, a text option, offline reading and the original MIME download. [Verification](reports/mail-reader-2026-12-30.md) used isolated mail, iOS Simulator, an Android emulator and web browsers. Layout captures were shown to the user. Awaiting layout approval before pushing and publishing these changes. The live 1.19.0 build predates this work. API e4249aa and dashboard 8f1dc24 remain local. The 1.20.0 / 77 candidate matches both build 76 mobile runtimes in local source checks. After approval, repeat signed validation from the reviewed release commit.

**AUTHN-389 · Verified with fixtures · 30 December 2026.** [Service downloads](reports/required-encryption-2026-12-30.md#end-to-end-developer-downloads--30-december-2026) passed with the signed 1.19.0 dashboard in two browser widths and the corresponding native components on iOS Simulator and an Android emulator. All eight exports recovered with the correct app key and rejected a different one. No real app data was used.

**AUTHN-392 · 30 December 2026 · Implemented locally, release pending.** Preserve the compact mobile inbox and restore the original X-Center ID email card shown in the user's reference. [Reader and offline checks](reports/mail-reader-2026-12-30.md#original-security-notices-and-saved-mail) cover the verified card in `72173f9`, offline message retention, single draft replay and replacement, and Android tab clearance. Local 1.20.0 / 77 release notes are in `26a7b73`. Shared the updated captures. Wait for the user's card review before pushing the Mail changes. Then integrate on testing, review the promotion to main, validate the signed release, deploy the matching API and dashboard, and check installed updates. Production remains on 1.19.0 / 76.

**AUTHN-392 · 30 December · Approved and promoted, build superseded before release.** The user approved the Mail design, production delivery and a parallel local unsigned iOS build. [PR 27](https://github.com/Xarber/xcenter-id/pull/27) passed the required checks and merged as `7b32d3d`. Stopped [the first build](https://github.com/Xarber/xcenter-id/actions/runs/52844234685) and its local compile when GitHub reported three high dependency alerts. `46f2a92` updates the three affected packages. See [release checks](reports/mail-reader-2026-12-30.md#dependency-review-before-delivery). Keep 1.19.0 live until the corrected commit has matching artifacts, storage recovery and a verified staged API. Save the verified local unsigned IPA in the requested iCloud folder.

### AUTHN-392 · 30 December 2026 22:25 UTC · Implemented, release paused

The user approved the mobile mail reader and requested a parallel local unsigned iOS build, push and production delivery. [PR 27](https://github.com/Xarber/xcenter-id/pull/27) was superseded before distribution after dependency alerts. [PR 28](https://github.com/Xarber/xcenter-id/pull/28) includes the fixes. [Production build 52845386168](https://github.com/Xarber/xcenter-id/actions/runs/52845386168) for main `b13fae303856f0f7b66d05478aad9e707d59a296` (1.20.0, build 77) concluded success, 15 jobs passed and two skipped. The parallel local arm64 device IPA with share extension and matching OTA runtime passed validation and iCloud reported uploaded. SHA-256 `010160d43a01db18b954432d10ede105a54b9bdcb72dca96558c1dd83c71ec1f`. Requires external signing. No physical installation claimed.

Paused at the requested weekly 30% remaining, reset 2027-01-06 02:31:43 UTC. Five-hour meter unavailable. Production was last verified at 1.19.0 `33c24514256ea137412ad719829d419b8dea3d16`. No 77 cutover or feed publication performed here. Next, confirm the live and main revisions and validate the existing run's signed candidate and installers with production preflight and distribution dry run. The SSD release77-fixed workspace contains the operator-receipt-77.json handoff and check77.sh. Verify the isolated dependency update, encrypted backup, restored upgrade and rollback trials before switching web/API. Then verify public revision and QR handshake, activate and verify desktop and mobile feeds and record results. Do not duplicate the successful builds.

### AUTHN-392 · 30 December 2026 22:42 UTC · Production deployment verified

Following approval to resume this deployment only, [build 77](https://github.com/Xarber/xcenter-id/actions/runs/52845386168) replaced 1.19.0 on the web, API and signed desktop and mobile update feeds. Production revision `b13fae303856f0f7b66d05478aad9e707d59a296` includes the approved mailbox. The prior 1.19.0 pair remains available for rollback. Verification covered all nine packages, a restored backup, public endpoints, update payloads and an isolated macOS launch. Public installer publication was disabled. Physical mobile installation was not tested. See the [release checks](reports/mail-reader-2026-12-30.md#production-delivery).
