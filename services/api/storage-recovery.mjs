// SPDX-License-Identifier: AGPL-3.0-only
// Key escrow and historic archive conversion. No HTTP entry point.
// Only encrypted bytes can be emitted to stdout. Archive validation never
// streams unauthenticated output to an extractor.
import {createHash,timingSafeEqual} from 'node:crypto';
import {readFileSync,writeFileSync,createReadStream,createWriteStream,chmodSync,lstatSync,linkSync,unlinkSync} from 'node:fs';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {configuredProfileKey} from './account-metadata.mjs';
import {storageKey} from './secure-database.mjs';
import {exportIdentity,encryptedStream} from './sealed-stream.mjs';
import {Decrypter} from 'age-encryption';

// Only the key escrow and the input to an explicit legacy conversion
// use the identity configuration. A data volume containing a copy of that
// configuration must not suffice to open a live backup.
async function identity(escrow=false){
  if(!escrow){
    const key=storageKey();
    try{return await exportIdentity(key,'archive','state');}finally{key.fill(0);}
  }
  const profile=configuredProfileKey(JSON.parse(readFileSync(process.env.AUTHNJS_OIDC_CONFIG,'utf8')));
  try{return await exportIdentity(profile,'archive','state');}finally{profile.fill(0);}
}
const check=value=>{if(!value)throw Error('Invalid recovery operation.');};

async function sealFile(identity,path,output,previous){
  const input=path==='-'?null:lstatSync(path);
  check((!input||input.isFile()&&input.nlink===1)&&!lstatSync(output,{throwIfNoEntry:false}));
  check(!previous||input);
  const source=previous?await openFile(previous,path):input?createReadStream(path):process.stdin;
  const hash=createHash('sha256');
  async function* verified(){
    for await(const part of source){hash.update(part);yield part;}
  }
  const encrypted=await encryptedStream(identity,verified());
  await pipeline(Readable.fromWeb(encrypted),createWriteStream(output,{flags:'wx',mode:0o600}));
  if(input){
    const after=lstatSync(path);
    check(input.ino===after.ino&&input.size===after.size&&input.ctimeMs===after.ctimeMs);
  }
  const restored=createHash('sha256');
  for await(const part of await openFile(identity,output))restored.update(part);
  check(timingSafeEqual(hash.digest(),restored.digest()));
}
async function openFile(identity,path){
  const file=lstatSync(path);
  check(file.isFile()&&file.nlink===1);
  const decrypter=new Decrypter();
  decrypter.addIdentity(identity);
  const stream=createReadStream(path);
  try{return Readable.fromWeb(await decrypter.decrypt(Readable.toWeb(stream,{strategy:{highWaterMark:1}})));}
  catch(error){stream.destroy();throw error;}
}

process.umask(0o077);
try{
  const [mode,input,output,...extra]=process.argv.slice(2);
  check(!extra.length&&input&&output);
  const id=await identity(mode==='wrap-key'||mode==='restore-key');
  if(mode==='verify-archive'){
    check(/^[0-9a-f]{64}$/.test(output));
    const hash=createHash('sha256');
    for await(const part of await openFile(id,input))hash.update(part);
    check(hash.digest('hex')===output);
  }else if(mode==='seal'){
    await sealFile(id,input,output);
  }else if(mode==='convert-archive'){
    await sealFile(id,input,output,await identity(true));
  }else if(mode==='wrap-key'){
    check(input===process.env.XID_STORAGE_KEY_FILE);
    storageKey().fill(0);
    await sealFile(id,input,output);
  }else if(mode==='restore-key'){
    check(lstatSync(input).size<4096);
    const secret=await (await openFile(id,input)).toArray();
    const key=Buffer.concat(secret);
    try{
      check(key.length===32&&!key.every(byte=>byte===0));
      writeFileSync(output,key,{flag:'wx',mode:0o400});
    }finally{key.fill(0);for(const part of secret)part.fill(0);}
  }else if(mode==='restore-archive'){
    // The operator must supply an isolated, private, ephemeral recovery
    // directory. The private file is unusable until final authentication.
    const partial=output+'.unverified';
    check(!lstatSync(output,{throwIfNoEntry:false}));
    const source=await openFile(id,input);
    await pipeline(source,createWriteStream(partial,{flags:'wx',mode:0o600}));
    chmodSync(partial,0o400);
    linkSync(partial,output);
    unlinkSync(partial);
  }else check(false);
  console.log('Verified recovery operation.');
}catch{
  console.error('Recovery refused. Preserve the original and isolate partial output.');
  process.exitCode=1;
}
