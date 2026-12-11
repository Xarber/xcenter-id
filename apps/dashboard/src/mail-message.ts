export type MailMessage = {badges?:{verified:boolean;admin:boolean};
  from: string;
  subject: string;
  text: string;
  attachments: { index: number; name: string; size: number }[];
};

export type PrivateAddress = {address:string;client:string;clientLabel?:string;active:boolean;premium:boolean};

export type MailFolder={name:string;total:number;unread:number};
export type MailSummary={id:string;folder:string;flags:string[];received:number;size:number;subject:string;from:string;to:string;preview:string;hasAttachments:boolean;badges?:{verified:boolean;admin:boolean}};
export type MailboxResult={messages:MailSummary[];total:number;nextOffset:number|null;folders:MailFolder[]};
export type MailChange={action:'move';folder:string}|{action:'read'|'flagged';enabled:boolean};
export type MailDetail=MailSummary&MailMessage&{address?:string;toAddress?:string;formatted?:boolean;hasHtml?:boolean};
export const mailboxLabel=(name:string)=>name==='INBOX'?'Inbox':name==='*'?'All mail':name;
