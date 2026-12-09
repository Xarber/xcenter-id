import {
  mkdirSync,
  lstatSync,
  openSync,
  writeSync,
  closeSync,
  renameSync,
  constants
} from 'node:fs';
import {join} from 'node:path';
import {homedir} from 'node:os';

const limit=512*1024;

const allowedMethods=new Set([
  'OPTIONS','PROPFIND','HEAD','GET',
  'LOCK','UNLOCK','PUT','COPY','MOVE',
  'DELETE','MKCOL','PROPPATCH'
]);

const allowedStages=new Set([
  'arrival','authenticated','queue-enter',
  'queue-acquired','lookup-complete',
  'finished','disconnected'
]);

export function createFinderTimingLog(
  directory=join(
    homedir(),'Library','Logs','X-Center ID'
  )
){
  let enabled=true;

  const file=join(directory,'finder-timing.log');
  const previous=join(directory,'finder-timing.previous.log');

  return event=>{
    if(!enabled)return;

    try{
      // Construct a strict allowlist rather than
      // serializing arbitrary request objects.
      if(
        !allowedMethods.has(event.method)||
        !allowedStages.has(event.stage)||
        typeof event.id!=='string'||
        !/^[0-9a-f]{12}-[0-9]+$/.test(event.id)
      )return;

      const record={
        time:new Date().toISOString(),
        id:event.id,
        method:event.method,
        stage:event.stage
      };

      for(const field of [
        'elapsedMs',
        'queueMs',
        'lookupMs',
        'listingMs',
        'listingCalls',
        'receiveMs',
        'upstreamMs',
        'bytes',
        'received',
        'status'
      ]){
        if(
          Number.isFinite(event[field])&&
          event[field]>=0
        ){
          record[field]=Math.round(event[field]);
        }
      }

      if(['length','chunked','none'].includes(event.framing))
        record.framing=event.framing;

      const line=JSON.stringify(record)+'\n';

      mkdirSync(directory,{
        recursive:true,
        mode:0o700
      });

      try{
        const info=lstatSync(file);

        if(!info.isFile()||info.isSymbolicLink())
          throw new Error('Invalid diagnostic file');

        if(
          typeof process.getuid==='function'&&
          info.uid!==process.getuid()
        ){
          throw new Error('Unexpected diagnostic file owner');
        }

        if(info.size+Buffer.byteLength(line)>limit)
          renameSync(file,previous);

      }catch(error){
        if(error.code!=='ENOENT')throw error;
      }

      const fd=openSync(
        file,
        constants.O_WRONLY|
        constants.O_APPEND|
        constants.O_CREAT|
        (constants.O_NOFOLLOW??0),
        0o600
      );

      try{
        writeSync(fd,line);
      }finally{
        closeSync(fd);
      }
    }catch{
      // Diagnostics must never prevent an upload or
      // cause a Finder request to fail.
      enabled=false;
      console.info('Finder timing diagnostics unavailable');
    }
  };
}
