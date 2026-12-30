# Navigation and preferences

Home, Devices, Apps, Files and Mail are the five main tabs. The sidebar includes Calendar, Contacts and the other detailed pages. Administration appears only for administrators. Native uses a drawer and system tabs. The web and desktop dashboard use a floating tab bar and a sidebar that becomes a drawer at 900 px. Navigation resets temporary Developer Options access. Native foreground refresh and ordinary web navigation pick up current administrator permissions without requiring a new login.

On a signed-in web section the sidebar loads saved account choices on demand. Each opening requests current browser slots. Closing aborts that read and discards the choices. Escape closes the account list before the drawer and returns focus to the account button. Sign-in, adding an account and browser approvals can request the choices up front. The API still checks the session on every switch. These cards are never part of offline data.

The web tab bar and account menu use an opaque surface unless the browser explicitly supports both transparency and standard contrast. Reduced motion disables their animations. During refresh an indicator in the toolbar announces progress without moving the page heading.

Settings includes persistent language, system/light/dark theme, introduction, support and developer documentation. The shared preference schema lives in `src/preferences.ts`; web uses browser storage and native uses AsyncStorage. Browser settings failure falls back to system preferences. Language selection uses the existing six-language catalog, whose remaining untranslated copy stays documented as outstanding localization rather than claiming full translation.

Profile is read-only until Edit is selected. Connected form groups use a dedicated page or disclosure. Native username, email and public-profile controls are grouped behind their own actions. App registration/settings have separate controls from the app list. Admin actions retain icons and now show visible names, with consequences explained in the user page. Search fields remain available as primary search tools.

Connected apps use their configured image or a default app icon. Historical example clients are excluded from normal app lists. The sample directory requires an account session and its entry is inside the hidden three-tap version menu. External sample origins are disabled by default; the explicit `AUTHNJS_PUBLIC_SAMPLE_APPS=true` option is for isolated development environments and must not be enabled on production. Existing sample code/data is preserved.

Developer documentation is public at `/docs` and explains actual package distribution, registration, callback ownership, token validation and hosted data. The SDK is not published to a public npm registry. See INTEGRATION.md and HOSTED_DATA.md.

The native drawer uses Expo-compatible Gesture Handler and Reanimated around the entire tab host. It opens from the left with an edge swipe or the menu button. Swipe it closed, tap outside, pick a destination, or use Android Back. The drawer background fills the screen while the account switcher and sign-out stay above the bottom system inset. Web drawer motion respects Reduced Motion. Native device execution, screen-reader review and full dynamic-text validation require separate runtime evidence.

On native, Devices opens a separate **Device sign-in** page with an on-demand QR scanner and six visible code slots. The slots use one input per platform so a full code can be pasted or entered with a screen reader. Entering or scanning a code opens review only after an explicit action. The issuer still shows the requesting app and requires confirmation before approving the sign-in. The web device page preserves its standard form and server-side confirmation.

## Native tab ownership and web account shell (1.2.0)

The native bottom bar derives its selected tab from the current displayed route. Home owns sidebar-only pages, except Permissions belongs to Apps. Selecting a primary tab still opens that primary page. A permission target is part of the parent navigation state, not state in the Apps section that unmounts. The selected app therefore survives direct navigation to Permissions, and All linked apps clears the target.

The ordinary authenticated web dashboard now uses validated same-origin history navigation. Account identity is rechecked before loading the next page's content; the existing shell remains visible, with a section-shaped loading skeleton instead of a blocking account-opening screen. File-folder and mailbox-message history remain owned by their respective pages. Full document navigation remains for sign-in, account changes, sensitive continuations and downloads. Navigating out of Files invokes its secure-folder leave request, including on component unmount. On account identity change the shell reloads, rather than reusing another account's state. Loading placeholders are decorative and labeled for assistive technology, with static rendering when Reduced Motion is enabled.

### Additional-account sign-in and system-browser approvals

The additional-account form has a cancel action that aborts conditional WebAuthn and returns to the validated prior account page or authorization continuation. It does not sign out the active account. The desktop browser approval now provides a separate chooser for existing saved accounts and adding another account; named sign-in requests restrict selection to the matching username. Each choice returns to explicit approval, not automatic authorization. Browser session switching and approval remain separate, with origin and proof checks. The native-session browser page also exposes other saved accounts and the add-account flow.
