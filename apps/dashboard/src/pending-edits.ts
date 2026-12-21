// SPDX-License-Identifier: AGPL-3.0-only
// Text edits saved while offline. They live in the same encrypted offline
// store as queued uploads and are sent with the checksum the edit started
// from, so a newer server version is never overwritten. When the file has
// changed, the offline text is kept as a separate copy beside it.
import type {Store} from './pending-uploads';

export type PendingEdit={file:string;name:string;folder:string|null;baseSha256:string;text:string;queued:number};
type Request=(path:string,data?:object,method?:string)=>Promise<any>;
const index='pending-edits-v1';
const maximumEdits=32;
const maximumText=2*1024*1024;

let tail=Promise.resolve();
function serialize<T>(owner:string,action:()=>Promise<T>){
  const run=()=>typeof navigator!=='undefined'&&navigator.locks?
    navigator.locks.request(index+owner,action):action();
  const result=tail.then(run);
  tail=result.then(()=>{},()=>{});
  return result;
}

function valid(row:unknown):row is PendingEdit{
  const edit=row as PendingEdit;
  return !!edit&&typeof edit.file==='string'&&/^[a-f0-9-]{36}$/.test(edit.file)&&typeof edit.name==='string'&&
    (edit.folder===null||typeof edit.folder==='string')&&/^[a-f0-9]{64}$/.test(edit.baseSha256)&&
    typeof edit.text==='string'&&Number.isSafeInteger(edit.queued);
}

async function read(store:Store){
  const rows=await store.get(index);
  if(rows==null)return [];
  // A locked or unreadable store must never look like an empty queue.
  if(!Array.isArray(rows)||!rows.every(valid))throw new Error('Unreadable offline edits.');
  return rows as PendingEdit[];
}

async function save(store:Store,rows:PendingEdit[]){
  await store.put(index,rows);
  if(JSON.stringify(await store.get(index))!==JSON.stringify(rows))throw new Error('Could not save this edit on the device.');
}

export function pendingEdits(owner:string,store:Store){
  return serialize(owner,()=>read(store));
}

// A later offline save of the same file replaces the text but keeps the
// checksum of the version the first offline edit started from.
export function queueEdit(owner:string,store:Store,edit:Omit<PendingEdit,'queued'>,now=Date.now(),expected?:{previous?:string}){
  return serialize(owner,async()=>{
    if(new TextEncoder().encode(edit.text).length>maximumText)throw new Error('This file is too large to edit offline.');
    const rows=await read(store);
    const existing=rows.find(row=>row.file===edit.file);
    if(expected&&existing?.text!==expected.previous)throw new Error('Another window changed the offline draft. Reopen the file before saving.');
    const next={...edit,baseSha256:existing?.baseSha256??edit.baseSha256,queued:now};
    if(!valid(next))throw new Error('Could not save this edit on the device.');
    if(!existing&&rows.length>=maximumEdits)throw new Error('Reconnect to sync earlier offline edits first.');
    await save(store,[...rows.filter(row=>row.file!==edit.file),next]);
    return next;
  });
}

export function conflictName(name:string){
  const match=/^(.+?)((?:\.slides)?\.[^.]+)?$/.exec(name);
  // A name that is only an extension (".env") keeps it at the front.
  if(!match||!match[1]||match[1].startsWith('.')&&!match[2])return name+' (offline copy)';
  return match[1]+' (offline copy)'+(match[2]??'');
}

const base64=(text:string)=>{
  const bytes=new TextEncoder().encode(text);
  let binary='';
  for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return btoa(binary);
};

export function flushEdits(owner:string,store:Store,request:Request){
  return serialize(owner,async()=>{
    let completed=0,copies=0,failed=0;
    // Files whose server version now holds the offline text.
    const applied:string[]=[];
    for(const edit of await read(store)){
      try{
        try{await request('files/'+edit.file,{text:edit.text,baseSha256:edit.baseSha256,queuedOwner:owner,queuedFolder:edit.folder},'PATCH');applied.push(edit.file);}
        catch(error){
          // 409: the file changed since the edit started. 404: it was removed.
          // Replaying identical bytes is acknowledged without a second write.
          // 422: the text no longer suits the file (for example a malformed CSV),
          // so it can never be applied; keep it as a copy instead of retrying forever.
          const status=(error as {status?:number})?.status;
          if(status!==409&&status!==404&&status!==422)throw error;
          // An emptied file has no bytes to keep, and the API rejects empty files.
          if(edit.text){
            const copy=(folder:string|null)=>request('files',{name:conflictName(edit.name),folder,queuedOwner:owner,content:base64(edit.text)},'POST');
            // When the folder went away with the file, keep the copy at the top level.
            try{await copy(edit.folder);}
            catch(copyError){
              if(edit.folder===null||(copyError as {status?:number})?.status!==404)throw copyError;
              await copy(null);
            }
            copies++;
          }
        }
        await save(store,(await read(store)).filter(row=>!(row.file===edit.file&&row.queued===edit.queued&&row.text===edit.text&&row.baseSha256===edit.baseSha256&&row.folder===edit.folder)));
        completed++;
      }catch{failed++;}
    }
    return {completed,copies,failed,applied};
  });
}

export function rekeyPendingEdits(owner:string,source:Store,target:Store,publish:()=>Promise<void>){
  return serialize(owner,async()=>{
    const rows=await read(source);
    if(!rows.length)return publish();
    const previous=await read(target);
    if(previous.length&&JSON.stringify(previous)!==JSON.stringify(rows))throw Error('Different offline edits exist.');
    await save(target,rows);
    await publish();
    await source.remove(index).catch(()=>{});
  });
}
