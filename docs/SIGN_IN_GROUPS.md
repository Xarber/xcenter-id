# Shared sign-in

A sign-in group remembers an eligible account across selected apps. Account Overview can show the choice before a sign-in tap. For example, a user who approved VRLink can choose that account in Maps, while a game plugin and a score tracker use another group. Membership is explicit even for X-Center apps. Apps from the same developer can stay independent.

## Set up the group

1. Verify the developer profile. Register, activate and upload a recognizable icon for each participating app. Each needs its own client ID and approved callback. Local unverified hosting is excluded.
2. Open **Developer Apps → Sign-in groups → New group**. Name the group, turn on its members and save. An app can belong to one group. Remove it from the old group before moving it. Each developer may have up to 30 groups of up to 30 apps, with unique names up to 60 characters.
3. Start the regular SDK sign-in for each app. Keep the system browser session available. Use ASWebAuthenticationSession on iOS, Custom Tabs on Android, and the provider redirect or supported popup on web. Request `openid profile offline_access` for normal long-lived sessions. The hosted Stay signed in switch still controls refresh eligibility.

## Account Overview before sign-in

Render the official Account Overview on the first screen where the user can sign in. Restore this app’s own session first. If it has none, keep the ordinary sign-in button available while the component looks for a recent account choice. On eligible devices it offers **Are you @user?** and **Switch account** before opening any browser.

| Action | Result |
| --- | --- |
| **Link app** | The suggested account has no link to this client. Open X-Center ID for the first consent, group disclosure, permissions and registered return. Start sync only after validating the result. |
| **Use this account** | A link already exists. Exchange the tap in the background. Store this app’s own verified session, refresh the profile in the current card and enable permitted operations. Keep the current screen open throughout. |
| **Switch account** | Open the trusted account chooser. Preserve the existing account until a different account succeeds. |
| **Review access** | The tap expired, the installation has no private proof, access changed, or additional consent is needed. A separate tap opens the normal sign-in flow. Never automatically open a browser after a failed resume. |

The browser fallback can also suggest the account at sign-in. Private app icons appear only to eligible accounts. Tap, focus or hover to see a member’s name. The user must still link each app individually. An app-only QR approval does not remember the initiating computer.

In **Settings → Shared sign-in**, turn off a group to forget suggestions without disconnecting the apps. Re-enabling requires a new approval before the next suggestion. In **Apps**, revoke individual links. In **Devices**, end browser sessions. A membership change or deleting a group invalidates remembered choices.

## Integrating the card

### Websites, PWAs and Node.js

Use the HTML component with `client-id` and a same-origin `start-path`. Allow `frame-src https://id.xcenter.it` in the site’s Content Security Policy. The issuer draws the private suggestion in a restricted frame. The parent must be an HTTPS sibling site whose exact origin is present in the client’s registered callbacks. A different site, missing browser session, or blocked cookies leaves the ordinary sign-in entry point available. Never proxy cookies or create an iframe for credential entry.

Bind both verbs at the start path. GET calls `oauth.begin({accountChoice})` with the one-time `xid_choice` or `switch`, then follows the usual first-link flow. POST validates the exact origin, JSON content type and `X-XCenter-Action: use-account` header, calls `await oauth.useAccount(selection)`, stores the verified result in the product session and responds with `{profile}` and a fresh HttpOnly session cookie. Keep the receipt and session credentials out of URLs and logs. Listen for `xcenter-account-applied` to refresh product state and start authorized sync. An application using its own sign-in adapter can assign `card.useAccount = async selection => profile` after implementing that same exchange. Never synthesize a profile from a suggestion.

### Expo and React Native

Use the managed Account Overview with the normal client ID and sign-in configuration. For the native hint store, add this plugin entry to the Expo app’s `plugins` array in every participating binary. Replace the sample names with your own. Either platform can be omitted.

```json
["@authnjs/expo/app.plugin.cjs", {
  "appleGroup": "com.example.studio.sharedlogin",
  "androidPackages": ["com.example.studio.maps", "com.example.studio.vr"]
}]
```

Rebuild and sign each app with the approved entitlements or signer. Expo Go and JavaScript-only updates cannot add this native capability. The handler `onAuthorized` must consume the code, verify and store the product session, then return the full overview profile or update the controlled profile. Use `onAccountApplied` to resume sync in place. Custom adapters implement `onUseAccount`. For an unsigned app with backend pickup, implement `backend.useAccount(selection, signal)` on its protected backend and return the validated profile. If sharing is unavailable, the ordinary secure sign-in entry point remains. Set `sharedSignIn={false}` to disable discovery in this component.

### SwiftUI, Android and Flutter

Pass `selectAccount` to Account Overview alongside the existing `signIn`. Forward the complete selection to the platform adapter. Persist the returned session privately and update the controlled profile on success. A cancellation leaves the old state intact.

| Platform | Adapter from the selection handler |
| --- | --- |
| SwiftUI | `try await browser.signIn(using: client, scopes: scopes, selection: item)` |
| Android Compose | `browser.signIn(client, scopes, selection)` |
| Flutter on iOS, macOS or Android | `await oauth.signIn(scopes: scopes, selection: item)` |

For Apple platforms, configure Keychain Sharing in the signed targets. Keep the private group `$(AppIdentifierPrefix)$(PRODUCT_BUNDLE_IDENTIFIER)` first and append a dedicated group such as `$(AppIdentifierPrefix)com.example.studio.sharedlogin`. Set `XCenterIDPrivateAccessGroup` and `XCenterIDHintAccessGroup` in Info.plist to those respective expanded values. Each portal group needs its own sharing group. A first link still uses ASWebAuthenticationSession on iOS.

For Android, all members must share a signing identity. In each manifest declare the other packages in `<queries>`, and inside `<application>` add the provider and complete package allowlist. Include your own package. Each app checks the other’s identity. Use Custom Tabs for interactive sign-in.

```xml
<meta-data android:name="it.xcenter.id.HINT_PEERS"
    android:value="com.example.studio.maps,com.example.studio.vr" />
<provider android:name="it.xcenter.id.hints.AccountHintProvider"
    android:authorities="${applicationId}.xcenter.account"
    android:exported="true" android:grantUriPermissions="false" />
```

### Data boundaries and failure handling

Only an opaque, expiring suggestion reference crosses the approved native boundary. It can reveal a username within the group. Treat it as private. Keep each client’s installation proof, access and refresh tokens, cookies, PKCE verifier and product session isolated. Never use a shared directory or copy a sibling’s credentials. Native hints require a successful group sign-in with a compatible build. A fresh public-client installation must first prove its own callback. A server client authenticates at the token endpoint. No new permission is required.

The server checks the current browser session, both apps, the group and the original grants again at exchange. Expiry, disabled sharing or revocation fails closed. Request new or sensitive permissions through explicit review. Never retry a receipt or enable sync from a name, group label or unverified hint. Map accounts by verified issuer and subject.

## Client contract

The [reviewed SDK revision](https://github.com/Xarber/xcenter-id-sdk/tree/669888c54ee74cbba67f7b135c4815ef557dd95f) includes Account Overview suggestions and the in-place return flow. Use the [installation guide](https://id.xcenter.it/docs/sdk/install) for your language. The shell examples pin the source before packing the client and the matching adapter, using the filenames returned by npm. Apps already using the normal system browser can participate without reading the label.


The optional `xcenter_sign_in_group` string in validated UserInfo describes the requesting app’s group. It exposes neither other members nor the user’s preference. A client may display it as plain text with `getSignInGroup(identity)`. Missing, invalid and legacy values yield no label. Changing a label is not an account change. With the verified result for this app:

| Client | Read the optional label |
| --- | --- |
| JavaScript, TypeScript, Expo or web | Import `getSignInGroup` from `@xcenter-id/client` and call `getSignInGroup(result.identity)` |
| Node.js | Import it from `@xcenter-id/server` and pass the subject-checked UserInfo |
| Swift | `import XCenterID` then `getSignInGroup(result.identity)` |
| Android or Kotlin server | `import it.xcenter.id.getSignInGroup` then `getSignInGroup(result.profile)` |
| Flutter or Dart server | Import the main library and use `getSignInGroup(result.identity)` |

Test with two accounts, two separate same-owner groups, an ungrouped app and a different developer. Verify opt-out, cancellation, re-linking after revocation, expired sessions, private registrations and membership changes. Use separate private token stores. No application may make authorization decisions from this claim. [Examples for each language](https://id.xcenter.it/docs/sdk/sign-in-groups).

## Provider implementation and trust boundaries

Only the provider reads its browser account cookies. It records a reference to the hashed browser session, group revision and exact source grant after successful code issuance. It checks the current registration, developer ownership and verification, private access, session, grant and required email when resolving a suggestion. The group label is encrypted with the registry key. The provider sends a time-limited selection to the receiving app after a user action on web or a valid hint lookup on native. Sign-out, account deletion, grant deletion and opt-out remove their associated choices. Reassignment, changed access and loss of verification invalidate old revisions. A membership change can therefore clear suggestions for the whole group.

The account manager uses GET and POST at `/account/sign-in-groups` for its own linked groups and `/account/developer/sign-in-groups` for the developer’s eligible apps. They require a provider account session, never an app access token. The settings mutation takes `{id,enabled}`. Creator mutations use `{action:"save",name,apps}`, including the existing `id,version` for edits, or `{action:"delete",id,version}`. Concurrent edits must reload. Validate origin and the account action header for writes. Bind the chosen account and consent review to the interaction, group state, session and client. A changed review requires a fresh decision. The dashboard can display first-party device review using its separate native session. The hosted browser works independently of the optional native hint store.

The primary risks are session confusion on a shared device, stale consent after a group change, cross-developer impersonation, and disclosure of a private app. Keep the chooser and icons on the issuer, recheck permissions before code issuance and use the issuer’s normal eligibility and additional authentication checks. A person controlling an unlocked browser may still see saved accounts. Sign out of untrusted devices. Code and regression coverage live in `services/api/sign-in-groups.mjs`, `shared-sign-in.mjs`, `oidc.mjs`, `sign-in-groups.test.mjs` and `registry-labels.test.mjs`.

## Issuer protocol for Account Overview

Use the SDK whenever possible. These internal fields support the component. They do not grant any OAuth scope.

- **First link.** A configured native adapter includes `xid_preview=1` on its standard PKCE request. A successful authorization and token exchange can return `xcenter_account_hint` and `xcenter_device_binding`. The two values have different purposes and storage boundaries. Only the former belongs in the platform’s sharing group. New or switched choices use `xid_choice`. It never authorizes a request by itself.
- **Discovery.** GET `/account/sign-in-preview?client_id=…&origin=…` serves an issuer-owned frame to the exact registered same-site HTTPS parent, with a nonce policy and an explicit ancestor. Missing or ineligible contexts return 204. A parent learns availability and receives an opaque selection on a trusted tap. Native POST sends JSON `{client_id,reference}` without browser credentials and receives an empty object or `{username,group,choice,linked,receipt?}`. A receipt exists only for a link. Never log any of these values.
- **Resume.** POST `/account/sign-in-apply` with the one-use `choice` and `receipt`, current `client_id`, exact `redirect_uri`, `response_type=code`, `scope`, fresh `state` and `nonce`, `code_challenge` and `code_challenge_method=S256`. Public native clients also supply their own private `binding`. The issuer returns JSON `{code,state,iss}`. Validate and redeem the code at the ordinary token endpoint. No navigation occurs. A 409 `interaction_required` needs a fresh explicit action, never an automatic redirect.
- **Expiry.** Preview references expire at the earlier of browser session expiry and 14 days. The stored hashes are bound to the exact source grant and group version. An in-memory choice lasts at most two minutes and a resume code 45 seconds. All outstanding taps fail closed on process replacement. Run both exchange stages on the same issuer process. Sign-out, unlink, changed choice and opt-out are rechecked before redemption.
- **Threat model.** An app ID is public. A copied ID, group label, username or sibling reference cannot prove ownership of a different app. A registered web app can display the card within its own site. Protect its origin and server POST against cross-site writes. An approved native sibling can learn the suggested username, so disclose the group at consent and protect device storage. A compromised authorized product or an unlocked device remains a risk. No app can silently add scopes or grant itself administrative permissions.

The implementation is in `overview-frame.mjs`, `overview-sign-in.mjs` and `overview-redemption.mjs`. See [the return-flow checks](reports/preview-74-2026-12-28.md#returning-to-a-linked-app).

### Offline settings

The dashboard can display the last group list seen by the current account while a fresh response is pending or the connection is unavailable. Switches stay disabled until a successful live read. The account manager never treats a saved setting as authorization for a sign-in. Developer drafts and group membership changes require connectivity.

The account response includes `owner`. The current dashboard echoes that account on a change and the API rejects a mismatch before updating a preference, including a change of active account from another browser tab. Older clients without this field retain their existing contract. The provider still verifies the active session, allowed origin, request purpose and current group membership.

The expiring dashboard cache accepts only the owner, group IDs and display names, enabled flags, developer display names and the members’ names and public icon paths. A separately managed, versioned public artwork cache shares pending requests. No hint, account choice, device proof, developer membership editor or grant is available through the saved settings. While offline, the display can lag a developer’s membership or access changes. Reconnection rechecks the list.
