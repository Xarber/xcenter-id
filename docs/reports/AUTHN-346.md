# AUTHN-346 development checkpoint

Development branch testing, based on 017b78f. SDK testing commit 23dc1d1. No release, installed update or production change.

- UADS §§21, 23, 42, 43. Focused API checks covered delegated list and metadata favorites, delegated mutation denial, ordinary text preview, owner mismatch, protected destination and DAV isolation. Combined dashboard, desktop and selected API tests passed 513 cases. This was before the final cache and UI edits. The subsequent API run passed 144 cases with one HEVC runtime test skipped. Counts overlap.
- SDK tests passed all 21 cases including headless Chrome using temporary links to existing OpenID and browser dependencies. The links were removed. The first run failed dependency resolution. No test tools were installed.
- Dashboard TypeScript passed after the update diagnostics changes. Rerun tests including the new protected tree cleanup case on resumption. UADS validation could not import Python jsonschema with either available interpreter tried. Use the existing CI validation environment.
- UADS §§22, 31, 32, 51. Installed offline startup, protected folder reset and transitions, reconnect and upload replay, AV artwork, Finder and installed OTA activation and rollback remain unverified. No full translation audit, end-to-end offline viewer acceptance or release gate pass yet.
