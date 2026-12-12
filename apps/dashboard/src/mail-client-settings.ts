export function mailClientSettings(username?:string) {
  return [
    ['Server','mail.xcenter.it'],
    ['Username',username ? username+'@mail.xcenter.it' : 'Your primary X-Center ID mailbox address'],
    ['Password','The app password generated for this client'],
    ['Connection security','SSL/TLS for incoming and outgoing'],
    ['Incoming (IMAP)','993'],
    ['Outgoing (SMTP)','465 · Authentication required'],
  ];
}


export const hostedDavClientSettings = [
  ['CalDAV server','https://id.xcenter.it/dav/calendar/'],
  ['CardDAV server','https://id.xcenter.it/dav/contacts/'],
] as const;
