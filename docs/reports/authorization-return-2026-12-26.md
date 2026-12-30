# Authorization loading and cancellation

26 December 2026 · AUTHN-370 and AUTHN-371 · X-Center ID `2547e3e` and [SDK source `a3ad905`](https://github.com/Xarber/xcenter-id-sdk/commit/a3ad90561778407d34b53a9d9c03a0723e6a11b0) on testing. These changes follow the 1.15.0 build 70 source revision.

## Behavior and risk review

- A recognized authorization entry renders a labeled loading indicator before the dashboard bundle runs. The consent skeleton stays visible during live session recovery and navigation. Sign-in success returns to the validated continuation without a Home detour. The ordinary dashboard still supports offline restoration.
- A user denial returns through the issuer’s registered callback with the original state. A browser normally follows the 303 immediately. A recovery link exists in the redirect body for clients that display it. The two built-in sample apps and consent preview consume their pending attempts and redirect home. Embedded callbacks and OS sheets still depend on the receiving app.
- A forged destination or stale denial could interrupt another sign-in. The server requires the interaction cookie and same-origin POST before sign-in, discards pending QR approval, and ignores submitted return URLs. The receiving clients reject conflicting callback parameters, mismatched state and invalid origins. Cancellation issues no authorization code and leaves existing grants unchanged. QR completion returns on the initiating device.

## Verification

- Node 24 on macOS, 237 dashboard tests and 322 API tests passed. One unrelated HEVC decoder test was skipped. The issuer tests used disposable production-mode and sandbox-mode configurations for first link, repeat sign-in, extra scopes, signed-out cancellation, QR denial and replay. Built-in callback fixtures also checked wrong state, conflicting data and policy errors.
- The SDK’s 23 Node tests passed in an isolated source copy with the existing openid-client 6.9.0. Strict TypeScript passed for the dashboard and the two Expo sign-in implementations. The structural validators passed for both repositories using an existing Python environment.
- [Browser regression](../TESTING.md#authorization-transitions) ran in installed Chrome against a prepared web export with isolated routes. All five scenarios passed at phone and desktop widths. The entry script and session response were held independently. The observer saw no Home layout. The signed-out Cancel form returned to the fixture app. Existing sessions, dashboard continuation, completed profile setup and a simulated passkey response each returned to consent. Reviewed both loading layouts. Phone-width runs used reduced motion.
- This is scoped evidence for UI, authorization and regression checks. Physical iOS and Android sheets, hardware passkeys and deployed callbacks were not exercised in this run. The user confirmed the School Manager path works. School Manager was unchanged. No live account or permissions were modified.
