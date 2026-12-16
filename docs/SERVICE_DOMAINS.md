# Planning a domain change

Keep the deployed endpoints unchanged until DNS, TLS, passkeys, signed origins, OAuth callbacks, app links, OTA signing and mail routing are staged together. Copy config/service-domains.json outside the repository and edit the copy. From the repository root run `python3 scripts/domain-patch.py /path/to/target.json > /tmp/provider.patch`. Repeat with `--sdk ../xcenter-id-sdk` and a different output file. Review both patches. This prepares source changes only. Check escaped patterns, generated guides, platform entitlements and test fixtures before applying. Do not edit historical records or reuse old authentication sessions across issuers.

For existing mailbox recipients set the protected mail configuration field `legacyInboundDomains` to an object mapping old hosts to active inbound hosts. Keep masked domains separate. Route old MX records to the server first. Existing aliases and account restrictions still apply. This does not change public DNS or authorize outbound senders. Use lease.host and lease.port for stock PeerJS clients.

SDK dates represent the first appearance and last content change in the provider reference, based on Git history. Run `node apps/dashboard/scripts/sdk-dates.mjs` with full history on Node 24 after editing the reference.
