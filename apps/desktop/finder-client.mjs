import {setTimeout as delay} from 'node:timers/promises';

const problem=(status,message,body)=>Object.assign(new Error(message),{status,body});

export async function openFinderClient(request,{showApproval,notifyReveal,onApproved}){
  const control=(action,body={},signal)=>request('/account/files/finder',{method:'POST',body:{action,...body},signal}).then(r=>r.json());
  const {token}=await control('start');
  let closed=false;
  const pending=new Map();
  const createdFolders=new Set();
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
    const path=id?'?folder='+encodeURIComponent(id):'';
    try{return await json(path,{signal});}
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
    download:(id,signal)=>call('/account/files/'+id,{signal}),
    write:{
      async mkdir(folder,name,signal){
        if(await reveal(folder,name,signal))throw problem(409,'Hidden folder revealed. Refresh Finder.');
        const result=await json('/folders',{method:'POST',body:{name,folder:folder??null},signal});
        createdFolders.add(result.id);
      },
      async put(folder,name,entry,size,stream,signal){
        let transfer;
        try{
          transfer=await json('/uploads',{method:'POST',body:{name,size,folder:folder??null,...(entry?{replace:entry.id,revision:entry.revision}:{})},signal});
          let position=0,buffer=Buffer.alloc(0);
          async function append(bytes){
            await json('/uploads/'+transfer.id,{method:'PUT',body:{position,content:bytes.toString('base64')},signal});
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
          await json('/uploads/'+transfer.id,{method:'POST',body:entry?{replace:entry.id,revision:entry.revision}:{},signal});
        }catch(error){
          if(transfer)await json('/uploads/'+transfer.id,{method:'DELETE',signal:AbortSignal.timeout(3000)}).catch(()=>{});
          throw error;
        }
      },
      async remove(entry,signal){
        await mutate(entry,'delete',null,undefined,null,signal,entry.directory);
        createdFolders.delete(entry.id);
      },
      async move(entry,folder,name,target,signal){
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
