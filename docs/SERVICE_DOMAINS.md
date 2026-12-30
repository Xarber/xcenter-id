# Planning a domain change

Keep the deployed endpoints unchanged until DNS, TLS, passkeys, signed origins, OAuth callbacks, app links, OTA signing and mail routing are staged together. Copy config/service-domains.json outside the repository and edit the copy. From the repository root run `python3 scripts/domain-patch.py /path/to/target.json > /tmp/provider.patch`. Repeat with `--sdk ../xcenter-id-sdk` and a different output file. Review both patches. This prepares source changes only. Check escaped patterns, generated guides, platform entitlements and test fixtures before applying. Do not edit historical records or reuse old authentication sessions across issuers.

For existing mailbox recipients set the protected mail configuration field `legacyInboundDomains` to an object mapping old hosts to active inbound hosts. Keep masked domains separate. Route old MX records to the server first. Existing aliases and account restrictions still apply. This does not change public DNS or authorize outbound senders. Use lease.host and lease.port for stock PeerJS clients.

SDK dates represent the first appearance and last content change in the provider reference, based on Git history. Run `node apps/dashboard/scripts/sdk-dates.mjs` with full history on Node 24 after editing the reference.

Dashboard and API trust anchors live in their respective service-domains modules. These are build-time constants to prevent runtime redirection of stored credentials. The migration script updates both from the same plan. Run `python3 scripts/test-domain-patch.py` on Node 24 to check a disposable identity, Expo OTA, mail, masked aliases, verification sender and DAV configuration. The test does not contact the fixture domains. Preserve separate checks for administrative senders at the apex, registrar records and the old domains that will accept forwarded mail.

## Preview a different login domain

From the repository root, choose any DNS hostname you control. The plan directory must be new.

```sh
python3 scripts/domain-patch.py --identity accounts.example.org \
  --sdk ../xcenter-id-sdk --plan /tmp/xid-domain-plan
```

The command creates checked provider and SDK patches, the resulting service domain JSON and an example issuer and dashboard environment file. It leaves both checkouts and all live services untouched. Add `--mail mail.example.org --masked relay.example.org --mail-root example.org` to change those roles too. Omitting them keeps existing mail domains. The mail root defines support and verification senders and the root mailbox allowlist. It does not delegate MX records. The masked domain needs a distinct name. Moving an already combined identity and mailbox host to different destinations needs manual review. Keep plans private and out of Git.

Before a real move, review the patches, including deployment checks and the enabled Nginx site path. Configure DNS, proxy routes, TLS, the protected origin values, client callback registrations, associated domains and distribution links. Rebuild and release the clients and update the SDK consumers. Test staging with a new issuer and retain the original one for transition and rollback. This is a build-time trust change, never an arbitrary redirect by an app or a login form.

The server derives the [WebAuthn relying party ID](https://www.w3.org/TR/webauthn-3/#sctn-rp-id) from the login hostname. Keep an authenticated route on the original domain to approve enrollment for the new relying party before retiring it. Credentials, cookies and browser-local data do not automatically move. Preserve account and client mappings, validate the [OIDC issuer](https://openid.net/specs/openid-connect-discovery-1_0.html#ProviderConfigurationValidation) exactly, and provide a verified account migration path in relying apps. Never copy refresh tokens or treat matching email as proof. Verify SDK sign-in, group opt-outs, passkeys, mail, DAV, PeerJS and signed updates before cutover.
