// SPDX-License-Identifier: AGPL-3.0-only
import {accountMessage} from './account-locale.ts';
import {mailPerson,type MailDocument,type MailSender} from './mail-reader.ts';

export type MailMessage = {badges?:{verified:boolean;admin:boolean};
  sender?: MailSender;
  formattedBody?: MailDocument;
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

// A draft may have no recipient. Its author's trust badges never describe
// the recipient in the list, even when both addresses belong to the service.
export function mailListPerson(item:Pick<MailSummary,'folder'|'to'|'from'|'badges'>,locale?:string){
  const outgoing=item.folder==='Sent'||item.folder==='Drafts';
  const person=mailPerson(outgoing?{from:item.to}:item);
  if(!person.name)person.name=outgoing?accountMessage('uiNoRecipientLabel','No recipient',locale)
    :accountMessage('nfUnknownSender','Unknown sender',locale);
  return person;
}

export function mailboxLabel(name:string){
  switch(name){
    case 'INBOX':return accountMessage('mailInbox','Inbox');
    case 'Sent':return accountMessage('mailSent','Sent');
    case 'Drafts':return accountMessage('mailDrafts','Drafts');
    case 'Junk':return accountMessage('mailJunk','Junk');
    case 'Trash':return accountMessage('mailTrash','Trash');
    case 'Archive':return accountMessage('nfArchive','Archive');
    case '*':return accountMessage('nfAllMail','All mail');
    default:return name;
  }
}

// Match only the currently visible messages, even after a refresh, a new
// search or a page change. Mixed selections must retain both operations.
export function mailSelection(messages:MailSummary[],selected:readonly string[],folder:string){
  const wanted=new Set(selected);
  const items=messages.filter(item=>wanted.has(item.id));
  const ids=items.map(item=>item.id);
  const choices=(flag:string)=>{
    const count=items.filter(item=>item.flags.includes(flag)).length;
    return {enable:count<items.length,disable:count>0};
  };
  return {
    ids,all:items.length>0&&items.length===messages.length,
    read:choices('\\Seen'),flag:choices('\\Flagged'),
    archive:folder==='Archive'?'INBOX':'Archive',
    deletePermanently:folder==='Trash',
  };
}

export function moveDestinations(folders:MailFolder[],folder:string){
  return folders.filter(item=>item.name!==folder&&item.name!=='Drafts'&&item.name!=='Sent'&&item.name!=='*');
}

type MailCommandId='read'|'unread'|'readState'|'flag'|'unflag'|'flagState'|'inbox'|'archive'|'move'|'trash';
type MailChoice={id:MailCommandId;label:string;change:MailChange|'delete'};
export type MailCommand={id:MailCommandId;label:string;choices:MailChoice[]};

export function mailCommands(selection:ReturnType<typeof mailSelection>,folders:MailFolder[],folder:string,single=false){
  if(!selection.ids.length)return [];
  const commands:MailCommand[]=[];
  function append(id:MailCommandId,label:string,choices:MailChoice[],pick=false){
    if(!choices.length)return;
    const display=choices.length===1&&!pick?choices[0]:{id,label};
    commands.push({id:display.id,label:display.label,choices});
  }
  const read:MailChoice[]=[],flags:MailChoice[]=[];
  if(selection.read.enable)read.push({id:'read',label:accountMessage('nfMarkRead','Mark read'),change:{action:'read',enabled:true}});
  if(selection.read.disable)read.push({id:'unread',label:accountMessage('nfMarkUnread','Mark unread'),change:{action:'read',enabled:false}});
  if(selection.flag.enable)flags.push({id:'flag',label:accountMessage('nfFlag','Flag'),change:{action:'flagged',enabled:true}});
  if(selection.flag.disable)flags.push({id:'unflag',label:accountMessage('nfUnflag','Unflag'),change:{action:'flagged',enabled:false}});
  append('readState',accountMessage('mailReadState','Read status'),read);
  append('flagState',accountMessage('mailFlagState','Flag status'),flags);
  const inbox=selection.archive==='INBOX'||single&&['Trash','Junk'].includes(folder);
  append('archive','',[{id:inbox?'inbox':'archive',label:inbox?accountMessage('nfMoveToInbox','Move to Inbox'):accountMessage('nfArchive','Archive'),
    change:{action:'move',folder:inbox?'INBOX':'Archive'}}]);
  append('move',single?accountMessage('uiMoveEmailTo','Move email to'):accountMessage('uiMoveSelectedMessagesTo','Move selected messages to'),
    moveDestinations(folders,folder).map(item=>({id:'move',label:mailboxLabel(item.name),change:{action:'move',folder:item.name}})),true);
  append('trash','',[{id:'trash',label:selection.deletePermanently?accountMessage('nfDeletePermanently','Delete permanently'):accountMessage('nfMoveToTrash','Move to Trash'),
    change:selection.deletePermanently?'delete':{action:'move',folder:'Trash'}}]);
  return commands;
}
