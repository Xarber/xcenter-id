import {aliasRoute,mailboxHost} from './service-domains.mjs';
import {MailboxBusy} from './mail-preview-batches.mjs';
import {mailboxPage,mailboxFolders,validMailboxName,draftMessage} from './mailbox-views.mjs';
import {readJson} from './server.mjs';
import {createHash} from 'node:crypto';
import { simpleParser } from 'mailparser';
import { convert } from 'html-to-text';
import {mailPresentation} from './mail-reader.mjs';

const inbox = '/account/inbox';
const itemPath = /^\/account\/inbox\/([0-9a-f-]{36})(?:\/(view|attachments\/([0-9]{1,4})))?$/;
const privateHeaders = { 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' };
const messageId=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function attachmentMetadata({filename,size,content},index){
  return {index,name:(filename??'Attachment').slice(0,180),size,sha256:createHash('sha256').update(content).digest('hex')};
}

async function selection(req) {
  try {
    const {ids,folder}=await readJson(req,4096);
    if(folder!==undefined&&folder!=='Trash')return null;
    return Array.isArray(ids)&&ids.length>0&&ids.length<=100&&
      ids.every(id=>typeof id==='string'&&messageId.test(id))?{ids:[...new Set(ids)],folder}:null;
  } catch { return null; }
}

function json(res, value, status = 200) {
  res.writeHead(status, { ...privateHeaders, 'Content-Type':'application/json' }).end(JSON.stringify(value));
}

function download(res, filename, content) {
  res.writeHead(200, {
    ...privateHeaders,
    'Content-Type':'application/octet-stream',
    'Content-Disposition':'attachment; filename="'+filename+'"',
  }).end(content);
}

export async function handleMailAliases(req,res,path,accounts,mail) {
  if (!mail || !path.startsWith('/account/mail/aliases')) return false;
  const session = accounts.current(req);
  if (!session) { json(res,{error:'Sign in to manage your private addresses.'},401); return true; }
  if (req.method==='GET' && path==='/account/mail/aliases') {
    json(res,{aliases:mail.aliases(session.owner).map(alias=>({...alias,clientLabel:accounts.linkedAppLabel?.(session.owner,alias.client)})),premium:accounts.premiumEligible?.(session.owner)??false});
    return true;
  }
  if(req.method==='POST'&&path==='/account/mail/aliases'){
    if(!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent'){json(res,{error:'Invalid origin.'},403);return true;}
    let text='';try{for await(const chunk of req.iterator({destroyOnReturn:false})){text+=chunk.toString();if(text.length>1024){req.resume();json(res,{error:'Request too large.'},413);return true;}}
      const input=JSON.parse(text);if(input?.name&&!accounts.isAdministrator(req)){json(res,{error:'Only administrators can name an address.'},403);return true;}
      const address=mail.createPrivateAddress(session.owner,input?.name);json(res,address?{address}:{error:'Private address unavailable.'},address?201:422);
    }catch(error){json(res,{error:error.status?error.message:'Could not create this address.'},error.status??422);}return true;
  }
  const address=aliasRoute.exec(path)?.[1];
  if(address&&req.method==='PUT'){
    if(!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent'){json(res,{error:'Invalid origin.'},403);return true;}
    let text='';try{for await(const chunk of req.iterator({destroyOnReturn:false})){text+=chunk.toString();if(text.length>256){req.resume();json(res,{error:'Request too large.'},413);return true;}}
      const input=JSON.parse(text);if(typeof input.active!=='boolean'||!mail.setAlias(session.owner,address,input.active))json(res,{error:'Address unavailable.'},422);else json(res,{ok:true});
    }catch{json(res,{error:'Could not change this address.'},422);}return true;
  }
  if (!address || req.method!=='DELETE') json(res,{error:'Method not allowed.'},405);
  else if (!accounts.allowsMutation(req) || req.headers['x-authnjs-request']!=='account-consent') {
    json(res,{error:'Invalid origin.'},403);
  } else {
    const removed=new URL(req.url,'http://localhost').searchParams.get('permanent')==='true'?mail.deleteAlias(session.owner,address):mail.revokeAlias(session.owner,address);
    json(res,removed?{ok:true}:{error:'Address unavailable.'},removed?200:404);
  }
  return true;
}

export async function handleInbox(req, res, path, accounts, mail) {
  const match = itemPath.exec(path);
  // An older server must reject queued writes instead of ignoring their
  // operation IDs and creating duplicates through the ordinary draft route.
  const replay=path===inbox+'/draft-sync';
  const draft=replay||path===inbox+'/drafts';
  if (!mail || (path !== inbox && !match && !draft && path!==inbox+'/folders')) return false;
  const session = accounts.current(req);
  if (!session) { json(res, {error:'Sign in to access your inbox.'},401); return true; }
  try {
    const owner=session.owner;
    const params=new URL(req.url,'http://localhost').searchParams;
    const mutation=()=>accounts.current(req)?.owner===owner&&accounts.allowsMutation(req)&&req.headers['x-authnjs-request']==='account-consent';
    if(path===inbox+'/folders'||draft||req.method==='PATCH'){
      if(replay&&req.method!=='POST')return json(res,{error:'Use POST to save a draft.'},405),true;
      if(!mutation())return json(res,{error:'Invalid origin.'},403),true;
      let input;
      try{input=await readJson(req,draft?512*1024:16384);}catch{return json(res,{error:'Invalid mailbox request.'},422),true;}
      if(!mutation())return json(res,{error:'Sign in again.'},403),true;
      if(req.method==='POST'&&path===inbox+'/folders'){
        const folders=mailboxFolders(mail,owner);
        const {name,next,action}=input;
        const custom=mail.imapFolders(owner);
        const ok=validMailboxName(name)&&(action==='create'?!folders.some(folder=>folder.toLowerCase()===name.toLowerCase())&&mail.imapCreate(owner,name):
          action==='rename'?custom.includes(name)&&validMailboxName(next)&&!folders.some(folder=>folder.toLowerCase()===next.toLowerCase())&&mail.imapFolderChange(owner,name,next):
          action==='delete'&&custom.includes(name)&&mail.imapFolderChange(owner,name,undefined));
        return json(res,ok?{ok:true}:{error:'Choose an available folder name. Delete only empty folders.'},ok?200:409),true;
      }
      if(req.method==='POST'&&draft){
        if(replay){
          if(input.owner!==owner)return json(res,{error:'Account changed.'},403),true;
          if(typeof input.operation!=='string'||!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(input.operation)||
            !Number.isSafeInteger(input.issued)||typeof input.to!=='string'||typeof input.subject!=='string'||
            typeof input.text!=='string'||typeof input.formatted!=='boolean'||input.action!==(input.id?'update':'create')||
            (input.from!==undefined&&typeof input.from!=='string'))return json(res,{error:'Invalid draft.'},422),true;
        }
        const from=input.from||accounts.username(owner)+('@'+mailboxHost);
        if(typeof from!=='string'||!accounts.mailboxSender(owner,from)||input.id!==undefined&&(typeof input.id!=='string'||!messageId.test(input.id)))return json(res,{error:'Invalid sender or draft.'},422),true;
        const raw=await draftMessage(input,from);
        if(!mutation()||!accounts.mailboxSender(owner,from))return json(res,{error:'Sign in again.'},403),true;
        if(replay&&!raw)return json(res,{error:'Invalid draft.'},422),true;
        const id=raw&&mail.saveDraft(owner,raw,input.id,replay?input:undefined);
        if(replay)return json(res,id?{owner,operation:input.operation,id}:{error:'Draft unavailable or mailbox full.'},id?201:412),true;
        return json(res,id?{id}:{error:'Draft unavailable or mailbox full.'},id?201:409),true;
      }
      if(req.method==='PATCH'&&(path===inbox||match&&!match[2])){
        const ids=match?[match[1]]:input.ids;
        const flag=input.action==='read'?'\\Seen':input.action==='flagged'?'\\Flagged':null;
        const folder=input.action==='move'&&input.folder;
        if(!Array.isArray(ids)||!ids.length||ids.length>100||ids.some(id=>typeof id!=='string'||!messageId.test(id))||
          !(flag&&typeof input.enabled==='boolean'||folder&&mailboxFolders(mail,owner).includes(folder)))return json(res,{error:'Choose valid messages and an action.'},422),true;
        return json(res,{updated:mail.updateMessages(owner,[...new Set(ids)],{folder,flag,enabled:input.enabled})}),true;
      }
      return json(res,{error:'Method not allowed.'},405),true;
    }
    if(req.method==='GET'&&path===inbox&&params.has('folder')){
      let result;
      try{result=await mailboxPage(mail,owner,params,res);}
      catch(error){
        if(!(error instanceof MailboxBusy))throw error;
        if(res.destroyed||res.writableEnded)return true;
        res.setHeader('Retry-After','2');
        return json(res,{error:'Mailbox busy. Try again shortly.'},429),true;
      }
      if(res.destroyed||res.writableEnded)return true;
      if(accounts.current(req)?.owner!==owner)return json(res,{error:'Sign in again.'},403),true;
      return json(res,result??{error:'Invalid mailbox filters.'},result?200:422),true;
    }
    if (req.method === 'DELETE' && path === inbox) {
      const canDelete=()=>accounts.allowsMutation(req)&&req.headers['x-authnjs-request']==='account-consent';
      if (!canDelete()) json(res,{error:'Invalid origin.'},403);
      else {
        const selected=await selection(req);
        if (!selected) json(res,{error:'Select up to 100 messages.'},422);
        else if (accounts.current(req)?.owner!==session.owner || !canDelete()) json(res,{error:'Sign in again to continue.'},403);
        else json(res,{deleted:mail.removeMany(session.owner,selected.ids,selected.folder)});
      }
    } else if (req.method === 'DELETE' && match && !match[2]) {
      if (!accounts.allowsMutation(req) || req.headers['x-authnjs-request'] !== 'account-consent') {
        json(res,{error:'Invalid origin.'},403);
      } else {
        mail.remove(session.owner,match[1]);
        json(res,{ok:true});
      }
    } else if (req.method !== 'GET') {
      json(res,{error:'Method not allowed.'},405);
    } else if (!match) {
      const cursors = new URL(req.url,'http://localhost').searchParams.getAll('cursor');
      const cursor = cursors.length ? /^(\d{1,15}):([0-9a-f-]{36})$/.exec(cursors[0]) : null;
      if (cursors.length > 1 || (cursors.length && !cursor)) {
        json(res,{error:'Invalid inbox page.'},400);
      } else {
        const revision=mail.mailboxRevision?.(owner);
        const page=mail.page(owner,cursor ? {received:Number(cursor[1]),id:cursor[2]} : null);
        for(const item of page.messages){
          try{
            const raw=mail.retrieve(session.owner,item.id);
            if(!raw)continue;
            const parsed=await simpleParser(raw.subarray(0,32*1024),{skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true});
            item.subject=parsed.subject?.slice(0,160);
            item.from=parsed.from?.text.slice(0,160);
            item.preview=(parsed.text??(parsed.html?convert(parsed.html,{selectors:[{selector:'img',format:'skip'}]}):'')).replace(/\s+/g,' ').trim().slice(0,180);
          }catch{/* The original remains accessible in the message reader. */}
        }
        if(accounts.current(req)?.owner!==owner)return json(res,{error:'Sign in again.'},403),true;
        if(mail.messageState&&revision!==mail.mailboxRevision?.(owner)){
          page.messages=page.messages.filter(item=>mail.messageState(owner,item.id));
        }
        json(res,page);
      }
    } else {
      const message = mail.retrieve(session.owner,match[1]);
      if (!message) json(res,{error:'Email not found.'},404);
      else if (!match[2]) download(res,'message.eml',message);
      else {
        const parsed = await simpleParser(message,{
          skipImageLinks:true, skipTextToHtml:true, skipHtmlToText:true,
        });
        // The account or the message can disappear while the MIME parser yields.
        // Recheck before exposing headers, an attachment, or its metadata.
        if(accounts.current(req)?.owner!==owner)return json(res,{error:'Sign in again.'},403),true;
        const state=mail.messageState?.(owner,match[1]);
        if(mail.messageState&&!state)return json(res,{error:'Email not found.'},404),true;
        if (match[2] === 'view') {
          json(res,{
            ...state,
            sha256:createHash('sha256').update(message).digest('hex'),
            address:parsed.from?.value?.[0]?.address??'',
            toAddress:parsed.to?.value?.[0]?.address??'',
            hasHtml:!!parsed.html,
            formatted:parsed.headers.get('x-xcenter-formatted')==='1',
            to:(parsed.to?.text??'').slice(0,500),
            ...mailPresentation(parsed,mail.trust?.(session.owner,match[1]),accounts),
            from:(parsed.from?.text ?? '').slice(0,500),
            subject:(parsed.subject ?? '').slice(0,500),
            text:(parsed.text ?? (parsed.html ? convert(parsed.html, {
              wordwrap:false, selectors:[{selector:'img',format:'skip'},{selector:'a',options:{ignoreHref:true}}],
            }) : '')).slice(0,150000),
            attachments:parsed.attachments.map(attachmentMetadata),
          });
        } else {
          const index = Number(match[3]);
          const attachment = parsed.attachments[index];
          if (!attachment) json(res,{error:'Attachment not found.'},404);
          else if(new URL(req.url,'http://localhost').searchParams.get('metadata')==='1'){
            json(res,attachmentMetadata(attachment,index));
          }else download(res,'attachment-'+(index+1),attachment.content);
        }
      }
    }
  } catch {
    if (!res.headersSent) json(res,{error:'This email could not be processed.'},500);
    else res.end();
  }
  return true;
}
