// SPDX-License-Identifier: AGPL-3.0-only
// Build-time trust anchors. scripts/domain-patch.py updates these together
// with the dashboard defaults and platform-specific origins.
export const identityDomain='id.xcenter.it';
export const mailboxHost='mail.xcenter.it';
export const maskedHost='hme.xcenter.it';
export const identityOrigin='https://'+identityDomain;
