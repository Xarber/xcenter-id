import {createHash} from 'node:crypto';
import {simpleParser} from 'mailparser';
import {convert} from 'html-to-text';
import nodemailer from 'nodemailer';
import {composeContent} from './mail-compose.mjs';

export const standardMailFolders=['INBOX','Archive','Sent','Drafts','Junk','Trash'];
export const mailboxFolders=(store,owner)=>[...standardMailFolders,...store.imapFolders(owner)];
const filterNames=new Set(['all','unread','read','flagged','attachments']);
const sorts=new Set(['newest','oldest','subject','sender','size']);
export const validMailboxName=name=>typeof name==='string'&&name.length<=120&&/^[a-z0-9 &+_.-]+(?:\/[a-z0-9 &+_.-]+)*$/i.test(name);
const parser={skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true};
export async function describeMessage(store,owner,row,full=false){
  const raw=store.retrieve(owner,row.id);
  if(!raw)return null;
  const parsed=await simpleParser(raw,parser).catch(()=>null);
  if(!parsed)return {id:row.id,received:row.received,size:row.size,folder:row.folder,flags:row.flags,from:'',to:'',subject:'',preview:'',hasAttachments:false,sha256:createHash('sha256').update(raw).digest('hex')};
  const text=parsed.text??(parsed.html?convert(parsed.html,{wordwrap:false,selectors:[{selector:'img',format:'skip'},{selector:'a',options:{ignoreHref:true}}]}):'');
  const trust=store.trust(owner,row.id);
  const result={id:row.id,received:row.received,size:row.size,folder:row.folder,flags:row.flags,
    from:(parsed.from?.text??'').slice(0,500),to:(parsed.to?.text??'').slice(0,500),
    address:parsed.from?.value?.[0]?.address??'',subject:(parsed.subject??'').slice(0,500),
    preview:text.replace(/\s+/g,' ').trim().slice(0,180),hasAttachments:parsed.attachments.length>0,
    badges:{verified:!!trust?.verified,admin:!!trust?.admin},sha256:createHash('sha256').update(raw).digest('hex')};
  if(full)return {...result,text:text.slice(0,150000)};
  return result;
}

export async function mailboxPage(store,owner,params){
  const folders=mailboxFolders(store,owner),folder=params.get('folder')??'INBOX',filter=params.get('filter')??'all',sort=params.get('sort')??'newest';
  const search=(params.get('q')??'').trim().toLowerCase(),offset=Number(params.get('offset')??0);
  if(!folders.includes(folder)&&folder!=='*'||!filterNames.has(filter)||!sorts.has(sort)||search.length>200||!Number.isInteger(offset)||offset<0||offset>1000)return null;
  const index=folders.map(name=>({name,rows:store.imapList(owner,name)}));
  const summary=index.map(({name,rows})=>({name,total:rows.length,unread:rows.filter(row=>!row.flags.includes('\\Seen')).length}));
  const candidates=index.filter(group=>folder==='*'?group.name!=='Trash'&&group.name!=='Junk':group.name===folder)
    .flatMap(({name,rows})=>rows.map(row=>({...row,folder:name})))
    .filter(row=>!row.flags.includes('\\Deleted')&&(filter==='unread'?!row.flags.includes('\\Seen'):filter==='read'?row.flags.includes('\\Seen'):filter==='flagged'?row.flags.includes('\\Flagged'):true));
  // Only parse all candidate content when a filter or sort requires it. The mailbox is bounded to 1000 messages / 64 MiB.
  const byDate=(a,b)=>b.received-a.received||a.id.localeCompare(b.id);
  candidates.sort(sort==='oldest'?(a,b)=>-byDate(a,b):sort==='size'?(a,b)=>b.size-a.size||byDate(a,b):byDate);
  const needsContent=!!search||filter==='attachments'||sort==='subject'||sort==='sender';
  let items=[];
  const visible=needsContent?candidates:candidates.slice(offset,offset+50);
  for(const row of visible){
    const item=await describeMessage(store,owner,row,!!search);
    if(!item)continue;
    if(filter==='attachments'&&!item.hasAttachments)continue;
    if(search&&![item.from,item.to,item.subject,item.text].join(' ').toLowerCase().includes(search))continue;
    delete item.text;
    items.push(item);
  }
  if(sort==='subject'||sort==='sender')items.sort((a,b)=>(sort==='subject'?a.subject.localeCompare(b.subject):a.from.localeCompare(b.from))||byDate(a,b));
  const total=needsContent?items.length:candidates.length;
  if(needsContent)items=items.slice(offset,offset+50);
  return {messages:items,total,nextOffset:offset+50<total?offset+50:null,folders:summary};
}

export async function draftMessage(input,from){
  const subject=typeof input.subject==='string'?input.subject.trim():'',text=typeof input.text==='string'?input.text:'',to=typeof input.to==='string'?input.to.trim():'';
  if(subject.length>120||text.length>30000||to.length>254||/[\r\n\0]/.test(subject+to))return null;
  if(to&&!/^[^\s@<>",;]+@[^\s@<>",;]+$/.test(to))return null;
  const content=composeContent(text,input);if(!content)return null;
  const composer=nodemailer.createTransport({streamTransport:true,buffer:true,disableFileAccess:true,disableUrlAccess:true});
  const built=await composer.sendMail({from,to:to||undefined,subject,...content,headers:input.formatted===true?{'X-XCenter-Formatted':'1'}:undefined});
  return built.message.length<=512*1024?built.message:null;
}
