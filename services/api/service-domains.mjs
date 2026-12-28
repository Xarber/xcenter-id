// SPDX-License-Identifier: AGPL-3.0-only
// Build-time trust anchors. scripts/domain-patch.py updates these together
// with the dashboard defaults and platform-specific origins.
export const mailRoot='xcenter.it';
export const identityDomain='id.xcenter.it';
export const mailboxHost='mail.xcenter.it';
export const maskedHost='hme.xcenter.it';
const pattern=host=>host.replaceAll('.','\\.');
export const primaryAddress=new RegExp('^([a-z0-9._-]{3,24})@'+pattern(mailboxHost)+'$');
export const mailboxSuffix=new RegExp('@'+pattern(mailboxHost)+'$');
const hosts=pattern(maskedHost)+'|'+pattern(mailboxHost);
export const aliasAddress=new RegExp('^([a-z0-9.-]{1,63})@('+hosts+')$');
export const aliasRoute=new RegExp('^/account/mail/aliases/([a-z0-9._-]+@(?:'+hosts+'))$');
export const verificationSender=new RegExp('^[a-z0-9-]+@(?:(?:management\\.)?'+pattern(mailRoot)+'|'+pattern(mailboxHost)+')$');
