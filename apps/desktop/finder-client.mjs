import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {containerId,recordId,stageId,recordFilename,collectionName,recordsBase,recordPath} from './finder-entries.mjs';

const problem=(status,message,body)=>Object.assign(new Error(message),{status,body});

export async function openFinderClient(request,{showApproval,notifyReveal,onApproved,onCredentialsRemoved,allowReveal=true}){
  const control=(action,body={},signal)=>request('/account/files/finder',{method:'POST',body:{action,...body},signal}).then(r=>r.json());
  const {token}=await control('start');
  let closed=false;
  const pending=new Map();
  const createdFolders=new Set();
  const pendingCollections=new Set();
  const pendingRecords=new Map();
  const staging=new Map();
  const appBase=client=>'/account/app-files/'+client;
  const appPath=id=>{
    const [,client,file,folder]=containerId(id);
    return appBase(client)+(folder?'/folders/'+folder:file?'/'+file:'');
  };
  const appFolderId=(client,id)=>'app:'+client+':folder:'+id;
  const forbidden=()=>problem(403,'This app container does not allow the operation.');
  let pingTask,pingUntil=0;
  async function confirmMount(){
    if(closed)throw problem(401,'Finder disconnected.');
    if(pingUntil>Date.now())return;
    if(!pingTask)pingTask=manage('ping',{},AbortSignal.timeout(8000))
      .then(()=>{pingUntil=Date.now()+800;}).finally(()=>{pingTask=null;});
    await pingTask;
  }
  let containerCache,containerUntil=0,containerTask;
  const appJson=async(path,options={})=>{
    await confirmMount();
    return call(path,options).then(r=>r.json());
  };
  async function containers(signal,listing){
    if(closed)throw problem(401,'Finder disconnected.');
    if(!listing&&containerCache&&containerUntil>Date.now())return containerCache;
    if(!listing){
      if(!containerTask)containerTask=json('',{signal:AbortSignal.timeout(15000)}).then(result=>containers(undefined,result)).finally(()=>{containerTask=null;});
      return containerTask;
    }
    const apps=listing.appContainers??(await request('/account/files',{signal}).then(r=>r.json())).appContainers;
    const entries=(apps??[]).filter(app=>app.showInFiles&&/^[A-Za-z0-9_-]{1,100}$/.test(app.client))
      .map(app=>({id:'app:'+app.client,name:String(app.name??'App storage').replace(/[\/\\:\x00-\x1f]/g,'_').replace(/^\.+/,'_')||'App storage',appContainer:true,icon:app.icon,size:app.visibleBytes??0,readable:app.canBrowse,manageable:app.canManage===true,canUpload:app.rootWritable===true,canCreate:app.rootWritable===true}));
    containerCache=entries;containerUntil=Date.now()+800;return entries;
  }
  async function appListing(id,signal,retry=true){
    const [,client,,folderId]=containerId(id);
    const app=(await containers(signal)).find(app=>app.id==='app:'+client);
    if(!app)throw problem(404,'App folder unavailable.');
    const files=[],folders=[];
    let canUpload=false,canCreate=false;
    if(app.manageable&&!folderId){
      let collections;
      try{({collections}=await appJson(recordsBase(client),{signal}));}
      catch(error){
        if(!retry||![403,404].includes(error.status))throw error;
        containerUntil=0;
        return appListing(id,signal,false);
      }
      const seen=new Set();
      for(const collection of collections){
        if(!collectionName.test(collection.collection))continue;
        const key='collection:'+client+':'+collection.collection;
        seen.add(key);pendingCollections.delete(key);
        folders.push({id:key,name:collection.collection,size:collection.bytes});
      }
      for(const key of pendingCollections){
        const match=recordId(key);
        if(match[2]===client&&!seen.has(key))folders.push({id:key,name:match[3],size:0});
      }
    }
    if(app.readable){
      let cursor=null;
      do{
        const query=new URLSearchParams();
        if(folderId)query.set('folder',folderId);
        if(cursor)query.set('cursor',cursor);
        const page=await appJson(appBase(client)+(query.size?'?'+query:''),{signal});
        if(!cursor){
          canUpload=page.canUpload===true;
          canCreate=page.canCreate===true;
          folders.push(...(page.folders??[]).map(item=>({...item,id:appFolderId(client,item.id),
            editable:item.browseable&&item.editable,canUpload:canUpload&&item.writable,
            canCreate:canUpload&&item.writable&&!item.kind})));
        }
        files.push(...page.files.filter(file=>file.browseable||app.manageable).map(file=>({...file,
          editable:file.browseable&&file.editable,id:app.id+':'+file.id,revision:file.sha256})));
        if(page.nextCursor&&page.nextCursor===cursor)throw problem(503,'Invalid file cursor.');
        cursor=page.nextCursor;
      }while(cursor);
    }
    return {folders,files,app,canUpload,canCreate};
  }
  async function requireManage(client,signal,fresh=true){
    if(fresh)containerUntil=0;
    const app=(await containers(signal)).find(entry=>entry.id==='app:'+client);
    if(!app?.manageable)throw forbidden();
    return app;
  }
  async function collectionListing(id,signal){
    const match=recordId(id);
    if(!match||match[1]!=='collection'||match[4])throw problem(404,'Collection unavailable.');
    await requireManage(match[2],signal,false);
    const files=[];
    let cursor=null;
    do{
      let result;
      try{result=await appJson(recordPath(id)+'?finder=1'+(cursor?'&cursor='+encodeURIComponent(cursor):''),{signal});}
      catch(error){if([403,404].includes(error.status))containerUntil=0;throw error;}
      for(const row of result.records){
        if(!recordFilename.test(row.id+'.json')||!Number.isSafeInteger(row.contentBytes)||row.contentBytes<0||!Number.isSafeInteger(row.revision))throw problem(503,'Record metadata unavailable.');
        files.push({id:'record:'+match[2]+':'+match[3]+':'+row.id,name:row.id+'.json',size:row.contentBytes,revision:String(row.revision),sha256:row.sha256,editable:true});
      }
      if(result.nextCursor&&result.nextCursor===cursor)throw problem(503,'Invalid collection cursor.');
      cursor=result.nextCursor;
    }while(cursor);
    const real=new Set(files.map(file=>file.id));
    for(const [key,entry] of pendingRecords){
      if(entry.expires<=Date.now()||real.has(key)){pendingRecords.delete(key);continue;}
      if(entry.folder===id)files.push(entry);
    }
    for(const [key,entry] of staging){
      if(entry.expires<=Date.now()){staging.delete(key);continue;}
      if(entry.folder===id)files.push({...entry,bytes:undefined});
    }
    return {folders:[],files};
  }
  async function readRecordBytes(size,stream){
    if(!Number.isSafeInteger(size)||size<0||size>512*1024)throw problem(422,'Record files must be smaller than 512 KB.');
    let length=0;const chunks=[];
    for await(const chunk of stream){
      length+=chunk.length;if(length>size)throw problem(400,'Record size changed.');
      chunks.push(chunk);
    }
    if(length!==size)throw problem(400,'Record upload was interrupted.');
    return Buffer.concat(chunks);
  }
  async function saveRecord(id,entry,bytes,signal){
    let data;
    try{data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes),(_key,value)=>{if(typeof value==='number'&&!Number.isFinite(value))throw new Error('Invalid number');return value;});}
    catch{throw problem(422,'Enter valid JSON.');}
    const revision=entry?Number(entry.revision):0;
    if(!Number.isSafeInteger(revision)||revision<0)throw problem(409,'Record metadata unavailable.');
    await appJson(recordPath(id),{method:'PUT',body:{revision,data},signal});
    pendingRecords.delete(id);
  }
  async function putRecord(folder,name,entry,size,stream,signal){
    const match=recordId(folder), filename=recordFilename.exec(name);
    if(!match||match[1]!=='collection')throw forbidden();
    await requireManage(match[2],signal);
    const bytes=await readRecordBytes(size,stream);
    if(!filename){
      if(entry&&!stageId(entry.id)||!name||/[\/\\:\x00-\x1f]/.test(name)||name.length>200)throw forbidden();
      if(staging.size>=32&&!entry)throw problem(507,'Too many temporary record files.');
      const id=entry?.id??'stage:'+match[2]+':'+match[3]+':'+randomUUID();
      staging.set(id,{id,name,folder,size:bytes.length,revision:randomUUID(),editable:true,bytes,expires:Date.now()+600000});
      return;
    }
    const id='record:'+match[2]+':'+match[3]+':'+filename[1];
    if(entry&&entry.id!==id)throw forbidden();
    // macOS opens a new file with a zero-byte PUT before writing its contents.
    // Never persist invalid JSON or truncate a committed record on this probe.
    if(!size&&(!entry||entry.pending)){
      if(pendingRecords.size>=100&&!entry)throw problem(507,'Too many new records.');
      pendingRecords.set(id,{id,name,folder,size:0,revision:'0',editable:true,pending:true,expires:Date.now()+600000});
      return;
    }
    await saveRecord(id,entry,bytes,signal);
    pendingCollections.delete(folder);
    return {id};
  }

  async function call(path,options={}){
    if(closed)throw problem(401,'Finder disconnected.');
    const response=await request(path,{...options,mount:token});
    if(!response.ok){
      const body=await response.json().catch(()=>undefined);
      throw problem(response.status,body?.error??'Account file operation failed.',body);
    }
    return response;
  }
  const manage=(action,body={},signal)=>call('/account/files/finder',{method:'POST',body:{action,...body},signal}).then(r=>r.json());
  const json=(path,options)=>call('/account/files'+path,options).then(r=>r.json());
  async function cancelOpen(folder){
    const key=JSON.stringify([folder,'open',undefined]),entry=pending.get(key);
    if(!entry)return;
    entry.cancelled=true;
    if(entry.ticket)await manage('cancel',{ticket:entry.ticket}).catch(()=>{});
    entry.dismiss?.();
    pending.delete(key);
  }
  async function waitForApproval(folder,operation,destination,signal){
    const key=JSON.stringify([folder,operation,destination]);
    if(operation==='delete'||operation==='rename')await cancelOpen(folder);
    let entry=pending.get(key);
    if(!entry){
      entry={promise:null};
      pending.set(key,entry);
      entry.promise=(async()=>{
        if(operation==='open')await delay(500,undefined,{ref:false});
        if(entry.cancelled)throw problem(423,'Folder opening canceled.');
        const {ticket,method}=await manage('request',{folder,operation,...(destination===undefined?{}:{destination})});
        entry.ticket=ticket;
        if(entry.cancelled){await manage('cancel',{ticket}).catch(()=>{});throw problem(423,'Folder opening canceled.');}
        const dismiss=await showApproval({ticket,method,operation});
        entry.dismiss=typeof dismiss==='function'?dismiss:undefined;
        try{
          const expires=Date.now()+180000;
          while(!closed&&!entry.cancelled&&Date.now()<expires){
            const result=await manage('status',{ticket});
            if(result.approved){onApproved?.();return ticket;}
            await delay(1000,undefined,{ref:false});
          }
          throw problem(423,'Folder approval expired.');
        }finally{if(typeof dismiss==='function')dismiss();}
      })();
      entry.promise.catch(()=>{if(pending.get(key)===entry)pending.delete(key);});
    }
    // Finder can end an RPC while the user is in the browser. Keep the approval
    // alive so a retry can retrieve it without asking the user a second time.
    const ticket=await Promise.race([entry.promise,delay(22000,undefined,{signal,ref:false}).then(()=>{throw problem(423,'Waiting for folder approval.');})]);
    if(pending.get(key)===entry)pending.delete(key);
    if(signal?.aborted)throw problem(423,'Retry the operation in Finder.');
    return ticket;
  }
  async function list(id,signal,prompt=false){
    if(containerId(id))return appListing(id,signal);
    if(recordId(id))return collectionListing(id,signal);
    const path=id?'?folder='+encodeURIComponent(id):'';
    try{const listing=await json(path,{signal});if(!id)listing.folders.push(...await containers(signal,listing));return listing;}
    catch(error){
      if(error.status!==423||!error.body?.folder)throw error;
      // A locked directory remains enumerable as an empty directory. An
      // interactive listing starts the existing authorization flow in parallel.
      if(prompt)void waitForApproval(error.body.folder,'open',undefined).catch(()=>{});
      return {folders:[],files:[],locked:true};
    }
  }
  function entryPath(entry){return (entry.directory?'/folders/':'/')+entry.id;}
  async function mutate(entry,operation,folder,name,target,signal,recursive=false){
    const confirmation=entry.secure?await waitForApproval(entry.id,operation,
      operation==='rename'?JSON.stringify([folder??null,name]):undefined,signal):undefined;
    const options={method:operation==='delete'?'DELETE':'PATCH',signal,revision:entry.revision,confirmation,
      ...(operation==='rename'?{body:{folder:folder??null,name,...(target?{replace:target.id,revision:target.revision}:{})}}:{})};
    const result=await json(entryPath(entry)+(recursive?'?recursive=1':''),options);
    if(result.credentialCleanup)void Promise.resolve(onCredentialsRemoved?.(result.credentialCleanup)).catch(()=>{});
  }
  async function reveal(folder,name,signal){
    if(!allowReveal||name.length<8||name.length>160)return false;
    const found=await manage('reveal',{phrase:name,parent:folder??null},signal);
    if(!found.folder)return false;
    void Promise.resolve(notifyReveal?.()).catch(()=>{});
    return true;
  }
  return {
    list,
    async download(id,signal,entry){
      if(stageId(id)){
        const stage=staging.get(id);
        if(!stage)throw problem(404,'Temporary file unavailable.');
        await requireManage(stageId(id)[1],signal);
        return new Response(stage.bytes);
      }
      if(recordId(id)){
        if(entry?.pending&&pendingRecords.has(id)){
          await requireManage(recordId(id)[2],signal);return new Response(Buffer.alloc(0));
        }
        const result=await appJson(recordPath(id)+'?edit=1',{signal});
        const bytes=Buffer.from(JSON.stringify(result.data));
        if(entry&&(String(result.revision)!==entry.revision||bytes.length!==entry.size))throw problem(409,'Record changed. Refresh Finder.');
        return new Response(bytes);
      }
      if(containerId(id)){
        if(!containerId(id)[2])throw problem(404,'App file unavailable.');
        const current=await appJson(appPath(id)+'?metadata=1',{signal});
        if(!current.browseable)await requireManage(containerId(id)[1],signal);
        return call(appPath(id),{signal});
      }
      return call('/account/files/'+id,{signal});
    },
    write:{
      cancelOpen,
      async mkdir(folder,name,signal,{binary=false}={}){
        if(containerId(folder)){
          const [,client,,parent]=containerId(folder);
          const listing=await appListing(folder,signal);
          const explicitFolder=/\.(folder|library)$/i.test(name);
          if(listing.canCreate&&(binary||parent||!listing.app.manageable||explicitFolder||!collectionName.test(name))){
            const result=await appJson(appBase(client)+'/folders',{method:'POST',body:{name,folder:parent??null},signal});
            return {...result,id:appFolderId(client,result.id)};
          }
          if(parent||binary||explicitFolder)throw forbidden();
          await requireManage(client,signal);
          if(!collectionName.test(name))throw problem(422,'Use letters, digits, hyphens or underscores for collection names.');
          if(pendingCollections.size>=100)throw problem(507,'Save records in the existing new collections first.');
          const id='collection:'+client+':'+name;
          pendingCollections.add(id);
          return {id};
        }
        if(recordId(folder))throw forbidden();
        if(await reveal(folder,name,signal))return {revealed:true};
        // Creating "<Name>.library" requests a library; ".folder" strips to a regular folder.
        const library=name.toLowerCase().endsWith('.library');
        const folderExt=!library&&name.toLowerCase().endsWith('.folder');
        const suffix=library?'.library':folderExt?'.folder':'';
        const folderName=suffix?name.slice(0,-suffix.length).trim():name;
        if(suffix&&!folderName)throw problem(422,'Choose a name before '+suffix+'.');
        const result=await json('/folders',{method:'POST',body:{name:folderName,folder:folder??null,...(library?{kind:'library'}:{})},signal});
        createdFolders.add(result.id);
        return result;
      },
      async put(folder,name,entry,size,stream,signal){
        if(recordId(folder))
          return putRecord(folder,name,entry,size,stream,signal);

        const appFolder=containerId(folder);
        const appEntry=appFolder&&entry?containerId(entry.id):null;
        if(appFolder&&(entry
          ?!appEntry?.[2]||appEntry[1]!==appFolder[1]||!entry.writable||entry.name!==name
          :!(await appListing(folder,signal)).canUpload))throw forbidden();

        const replace=appEntry?.[2]??entry?.id;
        const submit=appFolder?(path,options)=>appJson(appBase(appFolder[1])+path,options):json;

        if(!Number.isSafeInteger(size)||size<0)
          throw problem(400,'Invalid file size.');

        let transfer;
        const started=performance.now();

        let initializeMs=0;
        let submitMs=0;
        let commitMs=0;
        let requestCount=0;
        let batchSize=1;
        let position=0;
        let sent=false;

        try{
          const initializeStarted=performance.now();

          transfer=await submit('/uploads',{
            method:'POST',
            body:appEntry?{size,replace,revision:entry.revision}:{
              name,
              size,
              folder:appFolder?(appFolder[3]??null):(folder??null),
              ...(entry?{
                replace,
                revision:entry.revision
              }:{})
            },
            signal
          });

          initializeMs=Math.round(
            performance.now()-initializeStarted
          );

          if(
            !transfer||
            typeof transfer.id!=='string'||
            !Number.isSafeInteger(transfer.chunkSize)||
            transfer.chunkSize<1||
            transfer.chunkSize>1024*1024
          ){
            throw problem(502,'Invalid upload configuration.');
          }

          const chunkSize=transfer.chunkSize;

          // Old servers omit maxBatchChunks.
          // Keep the encoded request under the proxy limit.
          batchSize=
            Number.isSafeInteger(transfer.maxBatchChunks)&&
            transfer.maxBatchChunks>1
              ?Math.max(1,Math.min(
                4,
                transfer.maxBatchChunks,
                Math.floor((2*1024*1024)/chunkSize)
              ))
              :1;

          const buffer=Buffer.alloc(chunkSize);
          let buffered=0;
          let total=0;

          let queued=[];
          let queuedBytes=0;

          async function flush(){
            if(!queued.length)return;

            signal?.throwIfAborted();

            const submitting=queued;
            const expected=position+queuedBytes;

            const uploadStarted=performance.now();

            requestCount++;

            const result=await submit(
              '/uploads/'+transfer.id,
              {
                method:'PUT',
                body:submitting.length===1
                  ?submitting[0]
                  :{chunks:submitting},
                signal
              }
            );

            submitMs+=performance.now()-uploadStarted;

            if(result?.received!==expected)
              throw problem(
                502,
                'The server did not confirm the upload offset.'
              );

            position=expected;
            queued=[];
            queuedBytes=0;
          }

          async function append(bytes){
            if(!bytes.length)return;

            queued.push({
              position:position+queuedBytes,
              content:bytes.toString('base64')
            });

            queuedBytes+=bytes.length;

            if(queued.length>=batchSize)
              await flush();
          }

          for await(const input of stream){
            signal?.throwIfAborted();

            const data=Buffer.isBuffer(input)
              ?input:Buffer.from(input);

            total+=data.length;

            if(total>size)
              throw problem(400,'File size changed.');

            let offset=0;

            while(offset<data.length){
              const count=Math.min(
                chunkSize-buffered,
                data.length-offset
              );

              data.copy(
                buffer,buffered,offset,offset+count
              );

              buffered+=count;
              offset+=count;

              if(buffered===chunkSize){
                await append(buffer);
                buffered=0;
              }
            }
          }

          if(total!==size)
            throw problem(400,'File upload was interrupted.');

          if(buffered)
            await append(buffer.subarray(0,buffered));

          await flush();

          if(position!==size)
            throw problem(400,'File upload was interrupted.');

          signal?.throwIfAborted();

          const commitStarted=performance.now();

          const committed=await submit(
            '/uploads/'+transfer.id,
            {
              method:'POST',
              body:entry
                ?{replace,revision:entry.revision}
                :{},
              signal
            }
          );

          commitMs=Math.round(
            performance.now()-commitStarted
          );

          const expectedId=replace??transfer.id;

          if(!committed||committed.id!==expectedId)
            throw problem(
              502,
              'The server did not confirm the upload.'
            );

          sent=true;

          return appFolder?{...committed,id:'app:'+appFolder[1]+':'+committed.id}:committed;
        }catch(error){
          if(transfer?.id){
            await submit(
              '/uploads/'+transfer.id,
              {
                method:'DELETE',
                signal:AbortSignal.timeout(3000)
              }
            ).catch(()=>{});
          }

          throw error;
        }finally{
          // Anonymous performance information only.
          // Never log paths, credentials, names or content.
          console.info(
            'Finder upstream transfer',
            'result='+(sent?'committed':'failed'),
            'size='+size,
            'confirmed='+position,
            'batch='+batchSize,
            'requests='+requestCount,
            'initializeMs='+initializeMs,
            'submitMs='+Math.round(submitMs),
            'commitMs='+commitMs,
            'elapsedMs='+Math.round(
              performance.now()-started
            )
          );
        }
      },
      async remove(entry,signal){
        if(stageId(entry.id)){
          await requireManage(stageId(entry.id)[1],signal);staging.delete(entry.id);return;
        }
        if(recordId(entry.id)){
          if(entry.pending){await requireManage(recordId(entry.id)[2],signal);pendingRecords.delete(entry.id);return;}
          const match=recordId(entry.id);
          if(match[1]==='collection'){
            if((await collectionListing(entry.id,signal)).files.length)throw problem(409,'Delete the records individually before removing their collection.');
            pendingCollections.delete(entry.id);return;
          }
          await appJson(recordPath(entry.id),{method:'DELETE',body:{revision:Number(entry.revision)},signal});return;
        }
        if(containerId(entry.id)){
          if(!entry.editable||!(containerId(entry.id)[2]||containerId(entry.id)[3]))throw forbidden();
          await appJson(appPath(entry.id),{method:'DELETE',signal});return;
        }
        await mutate(entry,'delete',null,undefined,null,signal,entry.directory);
        createdFolders.delete(entry.id);
      },
      async move(entry,folder,name,target,signal){
        if(stageId(entry.id)){
          const stage=staging.get(entry.id),destination=recordId(folder),filename=recordFilename.exec(name);
          if(!stage||stage.folder!==folder||!destination||!filename||target&&recordId(target.id)?.[1]!=='record')throw forbidden();
          await requireManage(destination[2],signal);
          const id='record:'+destination[2]+':'+destination[3]+':'+filename[1];
          if(target&&target.id!==id)throw forbidden();
          await saveRecord(id,target,stage.bytes,signal);staging.delete(entry.id);pendingCollections.delete(folder);return;
        }
        if(recordId(entry.id)||recordId(folder)||recordId(target?.id)||stageId(target?.id))throw forbidden();
        if(containerId(entry.id)||containerId(folder)||containerId(target?.id)){
          const source=containerId(entry.id),destination=containerId(folder);
          if(!source||!(source[2]||source[3])||!entry.editable||target||source[1]!==destination?.[1]||destination[2])throw forbidden();
          const listing=await appListing(folder,signal);
          const alreadyThere=(entry.directory?listing.folders:listing.files).some(item=>item.id===entry.id);
          if(!alreadyThere&&!entry.writable)throw forbidden();
          await appJson(appPath(entry.id),{
            method:source[3]||!alreadyThere?'PATCH':'PUT',body:{name,...(!alreadyThere?{folder:destination[3]??null}:{})},signal
          });return;
        }
        if(entry.directory&&!entry.secure&&!target&&createdFolders.has(entry.id)&&await reveal(folder,name,signal)){
          // The server atomically rejects nonempty or revision-changed folders.
          await mutate(entry,'delete',null,undefined,null,signal,false);
          createdFolders.delete(entry.id);
          return {revealed:true};
        }
        await mutate(entry,'rename',folder,name,target,signal);
        createdFolders.delete(entry.id);
      },
    },
    async ping(){return manage('ping',{},AbortSignal.timeout(5000));},
    async close(){
      if(closed)return;
      closed=true;
      pending.clear();pendingRecords.clear();pendingCollections.clear();staging.clear();
      await request('/account/files/finder',{method:'POST',body:{action:'close'},mount:token,signal:AbortSignal.timeout(2000)}).catch(()=>{});
    },
  };
}
