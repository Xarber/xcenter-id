import {setTimeout as delay} from 'node:timers/promises';

const problem=(status,message,body)=>Object.assign(new Error(message),{status,body});

export async function openFinderClient(request,{showApproval,notifyReveal,onApproved}){
  const control=(action,body={},signal)=>request('/account/files/finder',{method:'POST',body:{action,...body},signal}).then(r=>r.json());
  const {token}=await control('start');
  let closed=false;
  const pending=new Map();
  const createdFolders=new Set();
  const containerId=id=>/^app:([A-Za-z0-9_-]{1,100})(?::([a-f0-9-]{36}))?$/.exec(id??'');
  const appPath=id=>'/account/app-files/'+containerId(id)[1]+(containerId(id)[2]?'/'+containerId(id)[2]:'');
  const forbidden=()=>problem(403,'App containers can only change existing editable files.');
  const appJson=async(path,options={})=>{
    await manage('ping',{},options.signal);
    return call(path,options).then(r=>r.json());
  };
  async function containers(signal){
    if(closed)throw problem(401,'Finder disconnected.');
    const result=await request('/account/files',{signal}).then(r=>r.json());
    return (result.appContainers??[]).filter(app=>app.showInFiles&&/^[A-Za-z0-9_-]{1,100}$/.test(app.client))
      .map(app=>({id:'app:'+app.client,name:String(app.name??'App storage').replace(/[\/\\:\x00-\x1f]/g,'_').replace(/^\.+/,'_')||'App storage',appContainer:true,icon:app.icon,size:app.visibleBytes??0,readable:app.canBrowse}));
  }
  async function appListing(id,signal){
    const app=(await containers(signal)).find(app=>app.id===id);
    if(!app)throw problem(404,'App folder unavailable.');
    const files=[];
    if(app.readable){
      let cursor=null;
      do{
        const page=await appJson(appPath(id)+(cursor?'?cursor='+encodeURIComponent(cursor):''),{signal});
        files.push(...page.files.filter(file=>file.browseable).map(file=>({...file,id:id+':'+file.id,revision:file.sha256})));
        if(page.nextCursor&&page.nextCursor===cursor)throw problem(503,'Invalid file cursor.');
        cursor=page.nextCursor;
      }while(cursor);
    }
    return {folders:[],files,app};
  }
  async function call(path,options={}){
    if(closed)throw problem(401,'Finder disconnected.');
    return request(path,{...options,mount:token});
  }
  const manage=(action,body={},signal)=>call('/account/files/finder',{method:'POST',body:{action,...body},signal}).then(r=>r.json());
  const json=(path,options)=>call('/account/files'+path,options).then(r=>r.json());
  async function waitForApproval(folder,operation,destination,signal){
    const key=JSON.stringify([folder,operation,destination]);
    let entry=pending.get(key);
    if(!entry){
      entry={promise:null};
      pending.set(key,entry);
      entry.promise=(async()=>{
        const {ticket,method}=await manage('request',{folder,operation,...(destination===undefined?{}:{destination})});
        const dismiss=await showApproval({ticket,method,operation});
        try{
          const expires=Date.now()+180000;
          while(!closed&&Date.now()<expires){
            const result=await manage('status',{ticket});
            if(result.approved){onApproved?.();return ticket;}
            await delay(1000,undefined,{ref:false});
          }
          throw problem(423,'Folder approval expired.');
        }finally{if(typeof dismiss==='function')dismiss();}
      })();
      entry.promise.catch(()=>pending.delete(key));
    }
    // Finder can end an RPC while the user is in the browser. Keep the approval
    // alive so a retry can retrieve it without asking the user a second time.
    const ticket=await Promise.race([entry.promise,delay(22000,undefined,{signal,ref:false}).then(()=>{throw problem(423,'Waiting for folder approval.');})]);
    pending.delete(key);
    if(signal?.aborted)throw problem(423,'Retry the operation in Finder.');
    return ticket;
  }
  async function list(id,signal,prompt=false){
    if(containerId(id))return appListing(id,signal);
    const path=id?'?folder='+encodeURIComponent(id):'';
    try{const listing=await json(path,{signal});if(!id)listing.folders.push(...await containers(signal));return listing;}
    catch(error){
      if(error.status!==423||!prompt||!error.body?.folder)throw error;
      await waitForApproval(error.body.folder,'open',undefined,signal);
      return json(path,{signal});
    }
  }
  function entryPath(entry){return (entry.directory?'/folders/':'/')+entry.id;}
  async function mutate(entry,operation,folder,name,target,signal,recursive=false){
    const confirmation=entry.secure?await waitForApproval(entry.id,operation,
      operation==='rename'?JSON.stringify([folder??null,name]):undefined,signal):undefined;
    const options={method:operation==='delete'?'DELETE':'PATCH',signal,revision:entry.revision,confirmation,
      ...(operation==='rename'?{body:{folder:folder??null,name,...(target?{replace:target.id,revision:target.revision}:{})}}:{})};
    await json(entryPath(entry)+(recursive?'?recursive=1':''),options);
  }
  async function reveal(folder,name,signal){
    if(name.length<8||name.length>160)return false;
    const found=await manage('reveal',{phrase:name,parent:folder??null},signal);
    if(!found.folder)return false;
    void Promise.resolve(notifyReveal?.()).catch(()=>{});
    return true;
  }
  return {
    list,
    async download(id,signal){
      if(containerId(id)){
        const current=await appJson(appPath(id)+'?metadata=1',{signal});
        if(!current.browseable)throw forbidden();
        return call(appPath(id),{signal});
      }
      return call('/account/files/'+id,{signal});
    },
    write:{
      async mkdir(folder,name,signal){
        if(containerId(folder))throw forbidden();
        if(await reveal(folder,name,signal))throw problem(409,'Hidden folder revealed. Refresh Finder.');
        const result=await json('/folders',{method:'POST',body:{name,folder:folder??null},signal});
        createdFolders.add(result.id);
      },
      async put(folder,name,entry,size,stream,signal){
        let transfer;
        const app=containerId(folder);
        if(app&&(!entry?.editable||containerId(entry.id)?.[1]!==app[1]))throw forbidden();
        const base=app?appPath(folder):'/account/files';
        const upload=app?(path,options)=>appJson(base+path,options):json;
        const replace=app?containerId(entry.id)[2]:entry?.id;
        try{
          transfer=await upload('/uploads',{method:'POST',body:app?{replace,size}:{name,size,folder:folder??null,...(entry?{replace,revision:entry.revision}:{})},signal});
          let position=0,buffer=Buffer.alloc(0);
          async function append(bytes){
            await upload('/uploads/'+transfer.id,{method:'PUT',body:{position,content:bytes.toString('base64')},signal});
            position+=bytes.length;
          }
          for await(const data of stream){
            buffer=Buffer.concat([buffer,data]);
            if(position+buffer.length>size)throw problem(400,'File size changed.');
            while(buffer.length>=transfer.chunkSize){
              await append(buffer.subarray(0,transfer.chunkSize));
              buffer=buffer.subarray(transfer.chunkSize);
            }
          }
          if(buffer.length)await append(buffer);
          if(position!==size)throw problem(400,'File upload was interrupted.');
          await upload('/uploads/'+transfer.id,{method:'POST',body:app?{}:entry?{replace,revision:entry.revision}:{},signal});
        }catch(error){
          if(transfer)await upload('/uploads/'+transfer.id,{method:'DELETE',signal:AbortSignal.timeout(3000)}).catch(()=>{});
          throw error;
        }
      },
      async remove(entry,signal){
        if(containerId(entry.id)){
          if(entry.directory||!entry.editable)throw forbidden();
          await appJson(appPath(entry.id),{method:'DELETE',signal});return;
        }
        await mutate(entry,'delete',null,undefined,null,signal,entry.directory);
        createdFolders.delete(entry.id);
      },
      async move(entry,folder,name,target,signal){
        if(containerId(entry.id)||containerId(folder)||containerId(target?.id)){
          if(entry.directory||!entry.editable||target||!containerId(entry.id)||containerId(entry.id)[1]!==containerId(folder)?.[1])throw forbidden();
          await appJson(appPath(entry.id),{method:'PUT',body:{name},signal});return;
        }
        if(entry.directory&&!target&&await reveal(folder,name,signal)){
          if(createdFolders.has(entry.id)){
            await mutate(entry,'delete',null,undefined,null,signal);
            createdFolders.delete(entry.id);
          }
          throw problem(409,'Hidden folder revealed. Refresh Finder.');
        }
        await mutate(entry,'rename',folder,name,target,signal);
      },
    },
    async ping(){return manage('ping',{},AbortSignal.timeout(5000));},
    async close(){
      if(closed)return;
      closed=true;
      pending.clear();
      await request('/account/files/finder',{method:'POST',body:{action:'close'},mount:token,signal:AbortSignal.timeout(2000)}).catch(()=>{});
    },
  };
}
