// SPDX-License-Identifier: AGPL-3.0-only
import nodemailer from 'nodemailer';
import {setImmediate as yieldToIO} from 'node:timers/promises';
import {MailboxBusy,previewBatchSize} from './mail-preview-batches.mjs';
import {createRenderQueue} from './render-capacity.mjs';
import {composeContent} from './mail-compose.mjs';

export const standardMailFolders=['INBOX','Archive','Sent','Drafts','Junk','Trash'];
export const mailboxFolders=(store,owner)=>[...standardMailFolders,...store.imapFolders(owner)];
const filterNames=new Set(['all','unread','read','flagged','attachments']);
const sorts=new Set(['newest','oldest','subject','sender','size']);
export const validMailboxName=name=>typeof name==='string'&&name.length<=120&&/^[a-z0-9 &+_.-]+(?:\/[a-z0-9 &+_.-]+)*$/i.test(name);
export async function describeMessage(store,owner,row,full=false){
  const item=describePreview(row,await store.preview(owner,row.id),full);
  return item&&withTrust(store,owner,item);
}

function withTrust(store,owner,item,badges){
  if(item.badges){
    const trust=badges?badges.get(item.id):store.trust(owner,item.id);
    item.badges={verified:!!trust?.verified,admin:!!trust?.admin};
  }
  return item;
}

function describePreview(row,preview,full){
  if(!preview)return null;
  const {text,...fields}=preview;
  const result={id:row.id,received:row.received,size:row.size,folder:row.folder,flags:row.flags,...fields};
  if(text!==undefined){
    result.badges={};
    if(full)result.text=text;
  }
  return result;
}

// Limit the number of expanded mailbox indexes in memory independently
// of the workers parsing MIME. Waiting requests hold only their filters.
const reservePage=createRenderQueue({slots:16,limit:128,perOwner:40,waitMs:5000});
export async function mailboxPage(store,owner,params,response={}){
  const folder=params.get('folder')??'INBOX',filter=params.get('filter')??'all',sort=params.get('sort')??'newest';
  const search=(params.get('q')??'').trim().toLowerCase(),offset=Number(params.get('offset')??0);
  if(!filterNames.has(filter)||!sorts.has(sort)||search.length>200||!Number.isInteger(offset)||offset<0||offset>1000)return null;
  const release=await reservePage({owner},response);
  if(!release)throw new MailboxBusy();
  try{
    for(let tries=0;tries<2;tries++){
      if(response.destroyed||response.writableEnded)throw new MailboxBusy();
      const version=store.mailboxRevision(owner);
      const page=await project(store,owner,{folder,filter,sort,search,offset},response);
      // Delivery, replacement or removal can commit while parsing or
      // yielding. Retry once without holding a SQLite transaction open.
      if(version===store.mailboxRevision(owner))return page;
    }
    throw new MailboxBusy();
  }finally{release();}
}

async function project(store,owner,{folder,filter,sort,search,offset},response){
  const index=store.mailboxIndex(owner,standardMailFolders);
  if(folder!=='*'&&!index.some(group=>group.name===folder))return null;
  const summary=[],candidates=[];
  for(const {name,rows} of index){
    const selected=folder==='*'?name!=='Trash'&&name!=='Junk':name===folder;
    let unread=0;
    for(const row of rows){
      const seen=row.flags.includes('\\Seen');
      if(!seen)unread++;
      if(!selected||row.flags.includes('\\Deleted')||
        (filter==='unread'&&seen)||(filter==='read'&&!seen)||
        (filter==='flagged'&&!row.flags.includes('\\Flagged')))continue;
      row.folder=name;
      candidates.push(row);
    }
    summary.push({name,total:rows.length,unread});
  }
  // Only parse all candidate content when a filter or sort requires it. The mailbox is bounded to 1000 messages / 64 MiB.
  const byDate=(a,b)=>b.received-a.received||a.id.localeCompare(b.id);
  candidates.sort(sort==='oldest'?(a,b)=>-byDate(a,b):sort==='size'?(a,b)=>b.size-a.size||byDate(a,b):byDate);
  const needsContent=!!search||filter==='attachments'||sort==='subject'||sort==='sender';
  let items=[];
  const visible=needsContent?candidates:candidates.slice(offset,offset+50);
  for(let i=0;i<visible.length;i+=previewBatchSize){
    if(i)await yieldToIO();
    if(response.destroyed||response.writableEnded)throw new MailboxBusy();
    const rows=visible.slice(i,i+previewBatchSize);
    const previews=await store.previewBatch(owner,rows);
    for(const [n,row] of rows.entries()){
      const item=describePreview(row,previews[n],!!search);
      if(!item)continue;
      if(filter==='attachments'&&!item.hasAttachments)continue;
      if(search&&![item.from,item.to,item.subject,item.text].join(' ').toLowerCase().includes(search))continue;
      delete item.text;
      items.push(item);
    }
  }
  if(sort==='subject'||sort==='sender')items.sort((a,b)=>(sort==='subject'?a.subject.localeCompare(b.subject):a.from.localeCompare(b.from))||byDate(a,b));
  const total=needsContent?items.length:candidates.length;
  if(needsContent)items=items.slice(offset,offset+50);
  // Only a visible message needs the fresh trust lookup.
  const badges=store.pageTrust(owner,items.filter(item=>item.badges).map(item=>item.id));
  for(const item of items)withTrust(store,owner,item,badges);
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
