// SPDX-License-Identifier: AGPL-3.0-only
// A stable, read-only Finder favorites location. Contains only generated native
// aliases to mounted accounts; it never caches remote file bodies.
import {createHash,randomUUID} from 'node:crypto';
import {chmod,lstat,mkdir,readFile,writeFile,rename,rmdir,unlink} from 'node:fs/promises';
import {dirname,join} from 'node:path';
import {nativeFinderIcon,loadIcon} from './finder-icons.mjs';
const validLabel=name=>typeof name==='string'&&/^@?[a-z0-9._-]{3,24}$/.test(name)&&!name.startsWith('.');
const validName=name=>typeof name==='string'&&name!=='.'&&name!=='..'&&!/[/\\:\x00-\x1f]/.test(name)&&name.length>0;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const missing=error=>error.code==='ENOENT';

async function directory(path){
  await mkdir(path,{mode:0o700,recursive:true});
  const stat=await lstat(path);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw new Error('Finder location is not a folder.');
  await chmod(path,0o700);
}
async function exists(path){return lstat(path).then(()=>true,error=>{if(missing(error))return false;throw error;});}
async function identity(path){
  const stat=await lstat(path,{bigint:true});
  if(!stat.isFile()||stat.isSymbolicLink()||stat.size>1024n*1024n)return null;
  return {inode:String(stat.ino),hash:hash(await readFile(path))};
}
async function removeManaged(path,expected){
  try{
    const current=await identity(path);
    if(current&&current.inode===expected?.inode&&current.hash===expected?.hash)await unlink(path);
  }catch(error){if(!missing(error))throw error;}
}
async function avatar(account){
  if(!account.hasPicture)return null;
  try{
    const response=await account.request('/account/avatar',{signal:AbortSignal.timeout(8000)});
    const chunks=[];let length=0;
    for await(const chunk of response.body){length+=chunk.length;if(length>2*1024*1024)return null;chunks.push(chunk);}
    return Buffer.concat(chunks).toString('base64');
  }catch{return null;}
}

export function createFinderService({root,brandIcon}){
  const manifestPath=join(dirname(root),'.managed-finder.json');
  let state={version:1,groups:Object.create(null)},initialized=false,closed=false;
  let pending=Promise.resolve();
  const serial=task=>{const work=pending.then(task);pending=work.catch(()=>{});return work;};
  async function save(){
    const temporary=manifestPath+'.'+randomUUID();
    await writeFile(temporary,JSON.stringify(state),{mode:0o600,flag:'wx'});
    try{await rename(temporary,manifestPath);}finally{await unlink(temporary).catch(()=>{});}
  }
  async function initialize(){
    if(initialized)return;
    await mkdir(dirname(root),{mode:0o700,recursive:true});
    await directory(root);
    try{
      const candidate=JSON.parse(await readFile(manifestPath,'utf8'));
      if(candidate?.version===1&&candidate.groups&&typeof candidate.groups==='object'){
        for(const [label,entry] of Object.entries(candidate.groups)){
          if(!validLabel(label)||!entry?.files||typeof entry.files!=='object')continue;
          state.groups[label]={files:Object.fromEntries(Object.entries(entry.files).filter(([name,value])=>validName(name)&&typeof value?.inode==='string'&&/^[a-f0-9]{64}$/.test(value.hash??''))),icon:entry.icon===true};
        }
      }
    }catch(error){if(!missing(error))throw new Error('Finder shortcut manifest could not be read.');}
    await nativeFinderIcon({kind:'folder',destination:root,icon:brandIcon}).catch(()=>{});
    initialized=true;
  }
  async function clearGroup(label){
    const entry=state.groups[label];
    if(!entry)return;
    const path=join(root,label);
    if(await exists(path)){
      const stat=await lstat(path);
      if(stat.isDirectory()&&!stat.isSymbolicLink()){
        await chmod(path,0o700);
        for(const [name,value] of Object.entries(entry.files))await removeManaged(join(path,name),value);
        if(entry.icon)await nativeFinderIcon({kind:'folder',destination:path,clear:true}).catch(()=>{});
        // Finder can create this disposable metadata while updating the
        // generated directory. Do not remove any other unrecognized file.
        const metadata=join(path,'.DS_Store');
        if(await exists(metadata)){
          const info=await lstat(metadata);
          if(info.isFile()&&!info.isSymbolicLink())await unlink(metadata);
        }
        try{await rmdir(path);}catch(error){if(!['ENOTEMPTY','ENOENT'].includes(error.code))throw error;}
      }
    }
    delete state.groups[label];await save();
  }
  async function addAlias(path,label,name,target,icon,fallback){
    if(!validName(name))throw new Error('Invalid Finder shortcut name.');
    let filename=name;
    for(let suffix=2;await exists(join(path,filename));suffix++)filename=name+' ('+suffix+')';
    const destination=join(path,filename);
    await nativeFinderIcon({target,destination,icon,fallback});
    const value=await identity(destination);
    if(!value)throw new Error('Finder shortcut could not be verified.');
    state.groups[label].files[filename]=value;
    await chmod(destination,0o400);
    await save();
  }
  async function render(current,entries){
    const label=current.label;
    if(!validLabel(label))throw new Error('Invalid account mount name.');
    await clearGroup(label);
    const path=join(root,label);
    // Never reuse a folder containing unrecognized local data.
    if(await exists(path))throw new Error('A local folder already occupies this account shortcut.');
    await mkdir(path,{mode:0o700});
    state.groups[label]={files:Object.create(null),icon:false};await save();
    try{
      const icon=await avatar(current);
      await nativeFinderIcon({kind:'folder',destination:path,icon,fallback:'person'});state.groups[label].icon=true;await save();
      await addAlias(path,label,'Account files',current.volume,icon,'person');
      for(const entry of entries.filter(entry=>entry.appContainer)){
        if(closed)break;
        const appIcon=await loadIcon(current.request,entry.icon).catch(()=>null);
        await addAlias(path,label,entry.name,join(current.volume,entry.name),appIcon);
      }
    }finally{await chmod(path,0o500);}
  }
  return {
    root,
    refresh(currents,entriesFor,{force=false}={}){
      return serial(async()=>{
        if(closed)return;
        await initialize();
        await chmod(root,0o700);
        try{
          const desired=new Set(currents.map(current=>current.label));
          for(const label of Object.keys(state.groups))if(!desired.has(label)||force)await clearGroup(label);
          for(const current of currents){
            if(closed)break;
            if(!state.groups[current.label])await render(current,await entriesFor(current));
          }
        }finally{await chmod(root,0o500);}
      });
    },
    remove(label){return serial(async()=>{await initialize();await chmod(root,0o700);try{await clearGroup(label);}finally{await chmod(root,0o500);}});},
    close(){closed=true;return serial(async()=>{await initialize();await chmod(root,0o700);try{for(const label of Object.keys(state.groups))await clearGroup(label);}finally{await chmod(root,0o500);}});}
  };
}
