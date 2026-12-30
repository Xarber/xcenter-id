// SPDX-License-Identifier: AGPL-3.0-only
import {setImmediate as yieldToIO} from 'node:timers/promises';
import {createRenderQueue} from './render-capacity.mjs';

const batchBytes=1024*1024;
export class FileListBusy extends Error {}

// Coalesce rebuilds, never listings. Each reader still checks its own
// session, folder chain and live membership before it can return a name.
export function fileListRepairs({index,transaction,inline,describe,mayPersist,
  reserve=createRenderQueue({slots:4,limit:64,perOwner:12,waitMs:5000})}){
  const pending=new Map();

  async function repair(owner,folder,canContinue,response){
    const release=await reserve({owner},response);
    if(!release)throw new FileListBusy();
    try{
      const transient=new Map();
      const rows=index.missing(owner,folder);
      for(let i=0;i<rows.length;){
        if(i)await yieldToIO();
        if(response.destroyed||response.writableEnded||!await canContinue())break;
        // A stream can yield between chunks. Never read one inside an
        // immediate transaction. Keep each write group small even when
        // the folder contains thousands of tiny files.
        const deferred=[];
        let bytes=0;
        if(rows[i].size<=batchBytes&&mayPersist()){
          transaction(()=>{
            const stop=Math.min(i+32,rows.length);
            while(i<stop&&bytes+rows[i].size<=batchBytes){
              const {id,size}=rows[i++];
              bytes+=size;
              if(!inline(owner,id,size,folder,transient))deferred.push(id);
            }
          });
        }else deferred.push(rows[i++].id);
        for(const id of deferred)await describe(owner,id,folder,transient);
      }
      return transient;
    }finally{release();}
  }

  return async function prepare(owner,folder,canContinue,response){
    const key=JSON.stringify([owner,folder]);
    let task=pending.get(key);
    if(!task){
      if(!index.needsWork(owner,folder))return;
      task={promise:repair(owner,folder,canContinue,response),readers:0};
      pending.set(key,task);
    }
    if(task.readers>=64)throw new FileListBusy();
    task.readers++;
    try{
      return await task.promise;
    }finally{
      if(--task.readers===0&&pending.get(key)===task)pending.delete(key);
    }
  };
}
