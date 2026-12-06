# Account volumes and navigation 1.2.0 / desktop 1.3.0

## Implementation and evidence

- UADS §10, §18, §21, §22, §23, §42–43, §51: mobile route and linked-app target state, desktop multi-account mount, record trust boundary, native menu bar/startup settings, and web history/loading surfaces.
- Local 73 API tests, 26 dashboard tests, seven desktop tests, dashboard TypeScript, changelog generation check, structural UADS validator (16 declarations) and Git diff validation passed.
- Existing macOS helper compilation passed. The real macOS synthetic mount smoke demonstrated two separate account-name volumes on the same Mac, different authenticated file contents, owner-only collection visibility, JSON read/write/create/delete and atomic temporary-file replacement, account switch without remount, sign-out of only the removed session, and custom icon flags on the local service folder, account folders and app aliases. Existing secure/hidden-folder and app-container smoke tests also passed. The initial zero-length PUT probe failed; the corrected adapter keeps a bounded ephemeral empty record placeholder and only commits valid JSON.
- Browser: the exported web candidate was tested at 1280×800 and 390×844 with an isolated account. The delayed identity request showed a section-shaped skeleton while preserving the DOM shell and selected navigation; browser Back/Forward and direct app permissions kept the same document; leaving a synthetic protected folder sent a lock/leave request. The entire existing capture script passed (onboarding, account switcher, file removal dialogs, app configuration, developer options, changelog and PWA behavior). Capture source is recorded in the onboarding screenshot manifest; later desktop/API record-size refinement does not change the captured web UI.
- Apple's WebDAV implementation does not expose folder custom icons over the mounted resource fork. Native aliases with actual icons work in the local read-only X-Center ID group. A fully signed real File Provider or FSKit domain is not implemented by the ad hoc preview. Do not label the local Favorites folder as a registered CloudStorage service.
- Desktop login-item toggle uses the OS-supported API; actual OS startup behavior and installed app lifecycle are still pending. Native physical-device UI and Windows/Linux runtime checks remain pending. The user reported the prior drawer worked well; this is user acceptance, not an automated test.
- The dashboard skeletons were visually reviewed from the current browser capture at both widths. Native screenshot refresh is limited by the unavailable suitable simulator/device capture.

## Release

Current source commits include 54f2f4c (mobile route), 5280087 (desktop and provider), 2443694 (web navigation). Previous preview runs 47590938189 and 47589363470 both succeeded on all four respective platform jobs. New build and production verification will be recorded separately in the active queue.
