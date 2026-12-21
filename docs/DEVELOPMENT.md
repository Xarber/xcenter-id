# Development entry points

Start from INDEX.md and ACTIVE_TASKS.md. The maintained API is services/api and the Expo SDK58 dashboard is apps/dashboard. Keep historical root Node data out of fixtures and exports. Run `npm test --prefix services/api`, `npm run typecheck --prefix apps/dashboard` and `npm test --prefix apps/dashboard`. The UADS validator needs the jsonschema dependency declared in CI. The build gate and private native-preview workflow are documented in RELEASES.md. Hosted data and navigation architecture are described in HOSTED_DATA.md and NAVIGATION.md.

## Identity service encryption

Set `AUTHNJS_OIDC_CONFIG` to an access-restricted file outside the checkout. The account web and Internet Account services require the same 32-byte `profileKey` encoded as 64 hexadecimal characters. For a **new disposable environment only**, use `node services/api/generate-identity-config.mjs <https-origin> <new-private-file>`. Preserve the original protected configuration when upgrading. Generating a replacement key would make existing encrypted data unreadable. See [the encryption inventory](reports/ADP_DATA_INVENTORY.md) for staging legacy data without rewriting the active database.
