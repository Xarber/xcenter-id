// SPDX-License-Identifier: AGPL-3.0-only
import {mailTrustFlag} from './mail-reader.ts';
import type {MailboxResult,MailFolder,MailSummary} from './mail-message.ts';

// One sealed entry. Names of custom folders and search terms never become storage keys.
export const mailIndexKey='mail-index-v1';
export type MailIndex={folders:MailFolder[];messages:MailSummary[]};
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const mailbox=(name:unknown):name is string=>typeof name==='string'&&name.length<=120&&
  /^[a-z0-9 &+_.-]+(?:\/[a-z0-9 &+_.-]+)*$/i.test(name);
const allowed=new Set(['folder','offset','sort','filter','q']);
const sorts=new Set(['newest','oldest','size','subject','sender']);
const filters=new Set(['all','unread','read','flagged','attachments']);

export function mailQuery(path:string){
  if(!path.startsWith('inbox?')||path.length>2700)return;
  const query=new URLSearchParams(path.slice(6));
  for(const name of query.keys())if(!allowed.has(name)||query.getAll(name).length!==1)return;
  const folder=query.get('folder')??'INBOX', q=(query.get('q')??'').trim().toLowerCase();
  const offset=query.get('offset')??'0',sort=query.get('sort')??'newest',filter=query.get('filter')??'all';
  if((folder!=='*'&&!mailbox(folder))||q.length>200||!sorts.has(sort)||!filters.has(filter)||
    !/^(?:0|[1-9]\d{0,3})$/.test(offset)||Number(offset)>1000||Number(offset)%50)return;
  return {folder,q,offset:Number(offset),filter,sort};
}

function summary(row:MailSummary):MailSummary|null{
  if(!row||!uuid.test(row.id)||!mailbox(row.folder)||!Array.isArray(row.flags)||
    !Number.isSafeInteger(row.received)||!Number.isSafeInteger(row.size))return null;
  const short=(value:unknown,max:number)=>typeof value==='string'?value.slice(0,max):'';
  return {id:row.id,folder:row.folder,received:row.received,size:row.size,
    flags:row.flags.filter(f=>['\\Seen','\\Flagged','\\Answered','\\Draft','\\Deleted'].includes(f)).slice(0,5),
    subject:short(row.subject,512),from:short(row.from,512),to:short(row.to,512),preview:short(row.preview,512),
    hasAttachments:row.hasAttachments===true,
    ...(row.badges?{badges:{verified:mailTrustFlag(row.badges.verified),admin:mailTrustFlag(row.badges.admin)}}:{})};
}

// Most recently visited pages win. A complete unfiltered page replaces that
// folder. Never retain a row from a removed folder or keep an earlier copy
// after a message is moved.
export function mergeMailbox(index:MailIndex|null,path:string,page:MailboxResult):MailIndex|null{
  const query=mailQuery(path);
  if(!query||query.q||!Array.isArray(page?.folders)||!Array.isArray(page.messages))return index;
  const folders=page.folders.filter(f=>mailbox(f?.name)&&Number.isSafeInteger(f.total)&&Number.isSafeInteger(f.unread))
    .slice(0,1000).map(({name,total,unread})=>({name,total,unread}));
  const known=new Set(folders.filter(f=>f.total>0).map(f=>f.name));
  const complete=query.offset===0&&query.filter==='all'&&page.total===page.messages.length;
  const replaces=(name:string)=>complete&&(query.folder==='*'?!['Trash','Junk'].includes(name):name===query.folder);
  const seen=new Set<string>(),messages:MailSummary[]=[];
  const encoder=new TextEncoder();
  let budget=960*1024-encoder.encode(JSON.stringify(folders)).byteLength;
  function add(row:MailSummary){
    const value=summary(row);
    if(!value||seen.has(value.id)||!known.has(value.folder))return;
    seen.add(value.id);
    if(value.flags.includes('\\Deleted'))return;
    const cost=encoder.encode(JSON.stringify(value)).byteLength+1;
    if(cost<=budget&&messages.length<1000){messages.push(value);budget-=cost;}
  }
  for(const row of page.messages)add(row);
  for(const row of index?.messages??[]){
    if(messages.length>=1000||budget<=0)break;
    if(!replaces(row.folder))add(row);
  }
  return {folders,messages};
}

export function forgetMailRows(index:MailIndex|null,deleted:string[]){
  if(!index)return null;
  const ids=new Set(deleted.map(path=>path.split('/')[1]).filter(id=>uuid.test(id)));
  const removed=index.messages.filter(row=>ids.has(row.id));
  if(!removed.length)return index;
  const folders=index.folders.map(f=>{
    const rows=removed.filter(row=>row.folder===f.name);
    return {name:f.name,total:Math.max(0,f.total-rows.length),
      unread:Math.max(0,f.unread-rows.filter(row=>!row.flags.includes('\\Seen')).length)};
  });
  return {folders,messages:index.messages.filter(row=>!ids.has(row.id))};
}

export function offlineMailbox(index:MailIndex|null,path:string):MailboxResult|null{
  const query=mailQuery(path);
  if(!query||!index)return null;
  const {folder,sort,filter,q,offset}=query;
  if(folder!=='*'&&!index.folders.some(f=>f.name===folder))return null;
  const messages=index.messages.filter(row=>{
    if(folder==='*'?['Trash','Junk'].includes(row.folder):row.folder!==folder)return false;
    if(filter==='read'&&!row.flags.includes('\\Seen')||filter==='unread'&&row.flags.includes('\\Seen')||
      filter==='flagged'&&!row.flags.includes('\\Flagged')||filter==='attachments'&&!row.hasAttachments)return false;
    return !q||[row.subject,row.from,row.to,row.preview].some(field=>field.toLowerCase().includes(q));
  });
  const byTime=(a:MailSummary,b:MailSummary)=>b.received-a.received||b.id.localeCompare(a.id);
  messages.sort((a,b)=>{
    if(sort==='oldest')return -byTime(a,b);
    if(sort==='size')return b.size-a.size||byTime(a,b);
    if(sort==='subject'||sort==='sender'){
      const key=sort==='subject'?'subject':'from';
      return a[key].localeCompare(b[key])||byTime(a,b);
    }
    return byTime(a,b);
  });
  return {messages:messages.slice(offset,offset+50),folders:index.folders,total:messages.length,
    nextOffset:offset+50<messages.length?offset+50:null};
}
export type EditIndex=(current:MailIndex|null)=>MailIndex|null;

// Only the original built-in, non-search paths could have a legacy entry.
// Never construct a database key from a private folder name or search.
export function legacyMailboxPath(path:string){
  const query=mailQuery(path);
  return !!query&&!query.q&&/^(?:INBOX|Sent|Archive|Drafts|Trash|Junk)$/.test(query.folder)&&
    query.offset<=100&&!path.includes('%')&&path.length<=320;
}
// Only patch a saved list if the server confirmed the whole operation. A
// partial update doesn't identify which rows succeeded, so refresh instead.
export function mailChange(path:string,payload:unknown,updated:number):EditIndex|undefined{
  const {action,ids,enabled,folder}=(payload??{}) as Record<string,unknown>;
  const target=path==='inbox'?ids:path.startsWith('inbox/')?[path.slice(6)]:undefined;
  if(!Array.isArray(target)||!target.length||target.length>100||!target.every(id=>typeof id==='string'&&uuid.test(id)))return;
  const affected=new Set(target);
  if(updated!==affected.size)return;
  const flag=action==='read'?'\\Seen':action==='flagged'?'\\Flagged':null;
  const move=action==='move'&&mailbox(folder)?folder:null;
  if(!move&&(!flag||typeof enabled!=='boolean'))return;
  return index=>{
    if(!index)return null;
    const folders=index.folders.map(f=>({...f}));
    if(move&&!folders.some(row=>row.name===move))folders.push({name:move,total:0,unread:0});
    const byName=new Map(folders.map(f=>[f.name,f]));
    const messages=index.messages.map(row=>{
      if(!affected.has(row.id))return row;
      const before=byName.get(row.folder);
      if(!before)return row;
      const unseen=!row.flags.includes('\\Seen');
      if(move){
        if(move===row.folder)return row;
        const after=byName.get(move)!;
        after.total++;
        before.total=Math.max(0,before.total-1);
        if(unseen){before.unread=Math.max(0,before.unread-1);after.unread++;}
        return {...row,folder:move};
      }
      if(!flag||row.flags.includes(flag)===enabled)return row;
      if(flag==='\\Seen')before.unread=Math.min(before.total,Math.max(0,before.unread+(enabled?-1:1)));
      return {...row,flags:enabled?[...row.flags,flag]:row.flags.filter(f=>f!==flag)};
    });
    return {folders,messages};
  };
}
