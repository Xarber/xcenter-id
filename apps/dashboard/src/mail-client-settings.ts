import {identityOrigin,mailboxHost} from './service-domains.ts';
export function mailClientSettings(username?:string) {
  return [
    ['Server',mailboxHost],
    ['Username',username ? username+'@'+mailboxHost : 'Your primary X-Center ID mailbox address'],
    ['Password','The app password generated for this client'],
    ['Connection security','SSL/TLS for incoming and outgoing'],
    ['Incoming (IMAP)','993'],
    ['Outgoing (SMTP)','465 · Authentication required'],
  ];
}


export const hostedDavClientSettings = [
  ['CalDAV server',identityOrigin+'/dav/calendar/'],
  ['CardDAV server',identityOrigin+'/dav/contacts/'],
] as const;
