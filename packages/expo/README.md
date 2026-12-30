# @authnjs/expo

Shared React Native and Expo Web account entry UI. Install the private package tarball or a local checkout with `npm install /path/to/AuthNJS/packages/expo`. No registry publication has occurred. For Expo SDK 58 native browser sign-in, install `expo-auth-session`, `expo-crypto` and `expo-web-browser` with `npx expo install`.

```tsx
import { AccountEntry } from '@authnjs/expo';

<AccountEntry
  onSignIn={openSystemBrowserSignIn}
  onCreateAccount={openSystemBrowserEnrollment}
  pending={isOpeningBrowser}
  error={userFacingError}
/>
```

Handlers belong to the host application's approved OIDC adapter. Use a system authentication browser with Authorization Code and PKCE. On the web, redirect through the site's backend-for-frontend. Maintain state and nonce, validate the returned identity, and keep backend credentials out of this package and app bundles. The component handles consistent labels, theme, loading, error and press feedback. It does not create or store sessions.

## Native browser authorization

The first-party dashboard uses two optional presentation props. `renderWelcome` receives the controlled username, change and submit handlers, busy and checking indicators and any error for the first step. `embedded` places the later steps inside an existing card. Existing callers keep the standalone layout. These props convey no authentication privileges. The dashboard's QR exchange must never be reused to sign users into a third-party app.

```ts
import { authorizeNative } from '@authnjs/expo/authorize-native';

const transaction = await authorizeNative({ issuer, clientId, redirectUri });
if (transaction) await completeSignInWithYourBackend(transaction);
```

Configure the exact HTTPS app-link callback in the issuer and both native association files. Use a public client reserved for native user sign-in. The helper checks discovery, creates fresh state and nonce, uses PKCE S256, then returns the one-time authorization code and verifier. The app's backend exchanges the code against its configured issuer and validates the ID token issuer, audience, signature, expiry and nonce before issuing its own session. Bind completion to the app's own sign-in transaction. Discard the code, verifier and nonce after use and keep them out of logs. Browser cancellation returns null. Privileged record sharing remains with the approved confidential backend.

## First-party entry screen

The X-Center ID dashboard supplies `message(key, fallback)` and `describeError(text)` to localize the form, including server attempt counts. Optional `icon`, `appearance`, `compact` and `onOtherDevice` props let the host use its own symbols and layout. The direct entry form exposes its current primary button through `submitButtonRef` so the dashboard can keep it above the keyboard at accessibility text sizes. A complete pasted code and a typed six-digit code use the same guarded submission. The keyboard Go action submits the text from the native event.

The username and code callbacks belong to the issuer's dashboard. Integrating apps should use the managed account overview and the registered browser sign-in below. They must never collect an X-Center ID verification code.

## Registered native app sign-in

Import `RegisteredAppSignIn` from `@authnjs/expo/registered-signin` with the activated native client ID, verified HTTPS callback and an `onAuthorized` handler. The reusable UI includes the transparent X-Center ID mark. It opens the system authentication session with PKCE and returns the code, nonce and verifier to the handler. Exchange the code using the registered public client ID and verify the token issuer, audience, nonce and signature through a maintained OIDC adapter. Keep resulting credentials in secure platform storage. Never place a website client's secret in a mobile bundle.

Configure Android App Links or iOS Associated Domains for the callback host and path. The Expo HTTPS authentication callback on iOS requires iOS 17.4 or later. AccountEntry can also display username and email-code inputs when supplied with an authorized adapter. The first-party account manager's email endpoints issue account-management sessions and are for that manager only.

## Persistent sessions and the account overview

Use the secure system sign-in browser with Authorization Code and PKCE. Request `offline_access` for the **Stay signed in** option. Access tokens still last 10 minutes. If the user accepts, exchange and rotate the refresh token using the same registered client, with a 14-day idle expiry. Refresh only when active and close to access-token expiry. Serialize refresh and replace both tokens atomically in protected storage.

```tsx
import { AccountOverview } from '@authnjs/expo/account-overview';

<AccountOverview
  profile={{
    name: user.name,
    username: user.preferred_username,
    photo: authorizedPhoto,
    verified: user.xcenter_verified,
    administrator: user.xcenter_admin,
  }}
  syncOptions={[
    {
      id: 'ride-insights',
      label: 'Ride insights',
      description: 'Sync ride summaries across your devices.',
      enabled: syncInsights,
      onChange: setSyncInsights,
    },
  ]}
  onOpenSettings={openAppSettings}
/>
```

Pass the photo as a React Native image source after obtaining it with the authorized user token. `settings` can render host-owned controls within the details sheet. `onManageAccount` can open a supported native destination with a browser fallback. The default opens the component’s account details sheet. The overview does not own credentials, issuer grants or sync preferences.

**Prefer one `AccountOverview` at the top of Settings** and pass `profile={null}` while signed out. Supply `signIn` with the registered public app parameters and `onAuthorized` code exchange callback for the system browser, or supply `onSignIn` for the app's existing sign-in implementation. Update the controlled profile after the host validates and stores the session. The component then displays the profile and opens a details sheet from **Manage account & data**. Its **Open dashboard**, **Manage app** and **Sign out** controls are built in. Provide `clientId` for the Manage app destination if it is not already in `signIn`, and `onSignOut` to clear the host session. Pass optional `syncOptions` and `settings` for host-managed data controls.


`signIn` uses `ASWebAuthenticationSession` on iOS and the system Custom Tab on Android. The matching registered HTTPS callback closes the browser session. The registered HTTPS iOS flow needs iOS 17.4 or newer. For an iOS backend handoff without an app callback, pass `iosBackendSignIn={{ begin }}`. Return `{url, complete}` from `begin(signal)`, with an HTTPS browser URL and a proof-bound pickup function. After `complete(signal)` validates and saves the product session, the SDK dismisses the iOS sheet. Cancel polling when the signal aborts.

For web, pass `webSignIn={{ startPath: '/sign-in/xcenter' }}` for a same-origin HTTPS backend start route. On successful code exchange, the backend restores the product session and redirects back to Settings. A custom `onSignIn` still takes precedence and should use the same platform authentication and automatic completion behavior.

## Shared sign-in

Use the [normal browser flow](../../docs/SIGN_IN_GROUPS.md) for each participating client. Each client keeps its own session. The provider owns account selection and group settings.
