import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { statfsSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {fileName as nameOf, readFileInput as readInput, fileDownloadHeaders} from './file-input.mjs';
import {appendTransferChunk, openFileTransfers,uploadChunkSize } from './file-transfers.mjs';
import {openFileDigests} from './file-digests.mjs';
import {openSecureFolders} from './secure-folders.mjs';
import {photoMetadata} from './photo-metadata.mjs';
import {photoRendition} from './photo-rendition.mjs';
import {photoExtension,videoExtension,mediaType} from './photo-library.mjs';
import {processMedia} from './media-rendition.mjs';
import {createFinderAccess} from './finder-access.mjs';

const fileLimit = 2 * 1024 * 1024;
const storageLimit = 10 * 1024 * 1024;
const fileId = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
export function createAccountFiles({ database, key, accounts, origin, friends, usage = () => ({}), appContainers = () => [], fileAccess, secureFoldersEnabled=()=>true }) {
  if (!key || key.length !== 32) return null;
  const db = new DatabaseSync(database);
  db.exec(`PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS user_files(id TEXT PRIMARY KEY,owner TEXT NOT NULL,created INTEGER NOT NULL,
        size INTEGER NOT NULL,envelope BLOB NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS user_files_owner ON user_files(owner,created);
    CREATE TABLE IF NOT EXISTS user_photo_favorites(file TEXT PRIMARY KEY REFERENCES user_files(id) ON DELETE CASCADE) STRICT;
    CREATE TABLE IF NOT EXISTS user_folders(
      id TEXT PRIMARY KEY,owner TEXT NOT NULL,parent TEXT REFERENCES user_folders(id),
      created INTEGER NOT NULL,size INTEGER NOT NULL DEFAULT 0,envelope BLOB NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS user_folders_children ON user_folders(owner,parent);
    CREATE TABLE IF NOT EXISTS user_file_folders(
      file TEXT PRIMARY KEY REFERENCES user_files(id) ON DELETE CASCADE,
      folder TEXT NOT NULL REFERENCES user_folders(id)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS user_files_by_folder ON user_file_folders(folder);
    CREATE TABLE IF NOT EXISTS user_file_shares (
      id TEXT PRIMARY KEY, file TEXT NOT NULL REFERENCES user_files(id) ON DELETE CASCADE,
      owner TEXT NOT NULL, recipient TEXT NOT NULL, friendship TEXT NOT NULL,
      UNIQUE(file,recipient,friendship)
    ) STRICT;
    CREATE INDEX IF NOT EXISTS file_shares_recipient ON user_file_shares(recipient);
  `);
  const secure=openSecureFolders({db,key,origin,accounts,protectContents:(owner,folder)=>
    clearFolderShares.run(owner,JSON.stringify(subtree.all(owner,folder,owner).map(row=>row.id)))});
  const transfers=openFileTransfers(db,key);
  const digests=openFileDigests(db,key,'user_files');
  const hasDiskRoom=()=>{
    if(database===':memory:')return true;
    try{const status=statfsSync(dirname(database));return status.bavail*status.bsize>=256*1024**2;}
    catch{return false;}
  };
  const subtree=db.prepare(`WITH RECURSIVE tree(id,depth) AS (
    SELECT id,1 FROM user_folders WHERE owner=? AND id=? UNION ALL
    SELECT f.id,t.depth+1 FROM user_folders f JOIN tree t ON f.parent=t.id WHERE f.owner=? AND t.depth<8
  ) SELECT id FROM tree ORDER BY depth DESC`);
  const folderSizes=db.prepare(`WITH RECURSIVE tree(root,id,depth) AS (
    SELECT id,id,1 FROM user_folders WHERE owner=? AND parent IS ? AND (?=0 OR id NOT IN (SELECT folder FROM secure_folders))
    UNION ALL
    SELECT t.root,f.id,t.depth+1 FROM tree t JOIN user_folders f ON f.parent=t.id WHERE f.owner=? AND t.depth<8
      AND NOT EXISTS(SELECT 1 FROM secure_folders s WHERE s.folder=f.id AND (?=1 OR s.hidden_key IS NOT NULL))
  ) SELECT tree.root,total(files.size) AS size FROM tree
    LEFT JOIN user_file_folders link ON link.folder=tree.id
    LEFT JOIN user_files files ON files.id=link.file AND files.owner=? GROUP BY tree.root`);
  const subtreeTransfers=db.prepare(`DELETE FROM file_transfers WHERE owner=? AND (
    (committed=0 AND folder IN (SELECT value FROM json_each(?))) OR
    id IN (SELECT file FROM user_file_folders WHERE folder IN (SELECT value FROM json_each(?)))
  )`);
  const subtreeFiles=db.prepare(`DELETE FROM user_files WHERE owner=? AND id IN
    (SELECT file FROM user_file_folders WHERE folder IN (SELECT value FROM json_each(?)))`);
  const folderHeight=db.prepare(`WITH RECURSIVE tree(id,depth) AS (
    SELECT id,1 FROM user_folders WHERE owner=? AND id=? UNION ALL
    SELECT f.id,t.depth+1 FROM user_folders f JOIN tree t ON f.parent=t.id WHERE f.owner=? AND t.depth<=8
  ) SELECT max(depth) AS depth FROM tree`);
  const directory=db.prepare('SELECT * FROM user_folders WHERE owner=? ORDER BY created,id');
  const moveFolder=db.prepare('UPDATE user_folders SET parent=? WHERE owner=? AND id=?');
  const unlinkFile=db.prepare('DELETE FROM user_file_folders WHERE file=?');
  const removeOwnedFiles=db.prepare('DELETE FROM user_files WHERE owner=?');
  const folderForFile=db.prepare('SELECT folder FROM user_file_folders WHERE file=?');
  const clearFileShares=db.prepare('DELETE FROM user_file_shares WHERE owner=? AND file=?');
  const clearFolderShares=db.prepare(`DELETE FROM user_file_shares WHERE owner=? AND file IN
    (SELECT file FROM user_file_folders WHERE folder IN (SELECT value FROM json_each(?)))`);
  const hiddenBytes=db.prepare(`WITH RECURSIVE tree(id) AS (
    SELECT folder FROM secure_folders WHERE owner=? AND hidden_key IS NOT NULL
    UNION SELECT f.id FROM user_folders f JOIN tree t ON t.id=f.parent WHERE f.owner=?
  ) SELECT total(max(1,files.size)) AS bytes FROM tree JOIN user_file_folders link ON link.folder=tree.id
    JOIN user_files files ON files.id=link.file AND files.owner=?`);
  const removeOwnedShares=db.prepare('DELETE FROM user_file_shares WHERE owner=? OR recipient=?');
  const detachOwnedFolders=db.prepare('UPDATE user_folders SET parent=NULL WHERE owner=?');
  const removeOwnedFolders=db.prepare('DELETE FROM user_folders WHERE owner=?');
  const forFolder = db.prepare('SELECT f.id FROM user_files f LEFT JOIN user_file_folders link ON link.file=f.id WHERE f.owner=? AND link.folder IS ? ORDER BY f.created DESC,f.id');
  const children = db.prepare('SELECT * FROM user_folders WHERE owner=? AND parent IS ? ORDER BY created,id');
  const folderById = db.prepare('SELECT * FROM user_folders WHERE owner=? AND id=?');
  const folderCount = db.prepare('SELECT count(*) AS total FROM user_folders WHERE owner=?');
  const fileTotal = db.prepare('SELECT 1 FROM user_file_folders JOIN user_files ON user_files.id=file WHERE folder=? LIMIT 1');
  const folderInsert = db.prepare('INSERT INTO user_folders(id,owner,parent,created,envelope) VALUES (?,?,?,?,?)');
  const folderRemove = db.prepare('DELETE FROM user_folders WHERE owner=? AND id=?');
  const clearOrphans = db.prepare('DELETE FROM user_file_folders WHERE folder=? AND NOT EXISTS(SELECT 1 FROM user_files WHERE id=file)');
  const linkFile = db.prepare('INSERT INTO user_file_folders VALUES (?,?)');
  const select = db.prepare('SELECT * FROM user_files WHERE owner=? AND id=?');
  const count = db.prepare('SELECT total(max(1,size)) AS bytes,count(*) AS total FROM user_files WHERE owner=?');
  const insert = db.prepare('INSERT INTO user_files VALUES (?,?,?,?,?)');
  const remove = db.prepare('DELETE FROM user_files WHERE owner=? AND id=?');
  const incomingShares=db.prepare('SELECT * FROM user_file_shares WHERE recipient=?');
  const outgoingShares=db.prepare('SELECT * FROM user_file_shares WHERE owner=?');
  const shareById=db.prepare('SELECT * FROM user_file_shares WHERE recipient=? AND id=?');
  const saveShare=db.prepare('INSERT OR IGNORE INTO user_file_shares VALUES(?,?,?,?,?)');
  const removeShare=db.prepare('DELETE FROM user_file_shares WHERE owner=? AND id=?');
  const activeShare=share=>friends?.linked(share.owner,share.recipient)===share.friendship;
  const aad = (owner,id,size) => Buffer.from(JSON.stringify(['authnjs.file.v1',owner,id,size]));
  function unpack(row, includeFile) {
    const envelope = Buffer.from(row.envelope);
    const cipher = createDecipheriv('aes-256-gcm',key,envelope.subarray(0,12));
    cipher.setAAD(aad(row.owner,row.id,row.size));
    cipher.setAuthTag(envelope.subarray(12,28));
    const plain=Buffer.concat([cipher.update(envelope.subarray(28)),cipher.final()]);
    const nameLength=plain.readUInt16BE(0);
    return {id:row.id,created:row.created,size:row.size,name:plain.subarray(2,2+nameLength).toString(),
      ...(includeFile?{data:plain.subarray(2+nameLength)}:{})};
  }
  function pack(owner,id,name,bytes,size=bytes.length) {
    const filename=Buffer.from(name);
    const length=Buffer.alloc(2);
    length.writeUInt16BE(filename.length);
    const nonce=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(aad(owner,id,size));
    const crypt=Buffer.concat([cipher.update(Buffer.concat([length,filename,bytes])),cipher.final()]);
    return Buffer.concat([nonce,cipher.getAuthTag(),crypt]);
  }
  const photoMarker=Buffer.from('xid:photos:v1');
  function isPhotoFolder(owner,id){
    const row=id&&folderById.get(owner,id);
    return !!row&&unpack(row,true).data.equals(photoMarker);
  }
  function firstBytes(row){
    const transfer=transfers.byId.get(row.owner,row.id);
    return transfer?.committed?transfers.read(transfer).next().value:unpack(row,true).data;
  }
  let previewCount=0;
  async function photoPreview(res,row,authorized,guard,full=false){
    const type=mediaType(firstBytes(row),unpack(row,false).name);
    if(row.size>(type?.startsWith('video/')?128:32)*1024*1024||previewCount>=2)return json(res,422,{error:'Photo preview unavailable.'});
    previewCount++;
    try{
      const transfer=transfers.byId.get(row.owner,row.id);
      const original=transfer?.committed?Buffer.concat([...transfers.read(transfer)]):unpack(row,true).data;
      const video=type?.startsWith('video/');
      const result=video?await processMedia(original,{kind:'preview',full}):null;
      const content=result?.bytes??await photoRendition(original,full);
      const current=select.get(row.owner,row.id);
      if(!await authorized()||guard()||!current||revision(current)!==revision(row))return json(res,404,{error:'Photo unavailable.'});
      const details=video?{duration:result.duration,mediaType:type}:full?await photoMetadata(original):{};
      if(!await authorized()||guard()||!select.get(row.owner,row.id)||revision(select.get(row.owner,row.id))!==revision(row))return json(res,404,{error:'Photo unavailable.'});
      return json(res,200,{preview:content.toString('base64'),...details});
    }catch{return json(res,422,{error:'Photo preview unavailable.'});}
    finally{previewCount--;}
  }
  function trailRows(owner,id) {
    const ancestors=[];
    while(id) {
      const row=folderById.get(owner,id);
      if(!row || ancestors.length>=8) return null;
      ancestors.unshift(row);
      id=row.parent;
    }
    return ancestors;
  }
  function ancestry(owner,id){
    return trailRows(owner,id)?.map(row=>row.id);
  }
  function protectedFile(owner,id){
    const chain=ancestry(owner,folderForFile.get(id)?.folder);
    return !chain||chain.some(folder=>secure.lock(owner,folder));
  }
  function json(res,status,result) {
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
    res.end(JSON.stringify(result));
  }

  async function describe(owner,id) {
    const row=select.get(owner,id);
    if(!row)return null;
    const transfer=transfers.byId.get(owner,id);
    const getCurrent=()=>select.get(owner,id);
    const sameContent=()=>{const current=getCurrent();return current&&current.size===row.size&&Buffer.from(current.envelope).equals(Buffer.from(row.envelope));};
    const sha256=await digests.get(row,()=>transfer?.committed?transfers.read(transfer):[unpack(row,true).data],sameContent);
    const current=getCurrent();
    return current&&sha256&&sameContent()?{...unpack(current,false),sha256}:null;
  }

  async function describeShares(shares,direction){
    const result=[];
    for(const share of shares){
      if(!activeShare(share)||protectedFile(share.owner,share.file))continue;
      const entry=await describe(share.owner,share.file);
      if(entry&&activeShare(share)&&shareById.get(share.recipient,share.id)){
        result.push({share,entry:{...entry,id:share.id,[direction]:accounts.username(direction==='from'?share.owner:share.recipient)}});
      }
    }
    return result;
  }

  function visibleShares(entries){
    return entries.filter(({share})=>activeShare(share)&&!protectedFile(share.owner,share.file)&&shareById.get(share.recipient,share.id)).map(({entry})=>entry);
  }

  async function download(res,row) {
    const transfer=transfers.byId.get(row.owner,row.id);
    const file=unpack(row,!transfer?.committed);
    res.writeHead(200,fileDownloadHeaders(file.name,row.size));
    if(transfer?.committed){
      try{await pipeline(Readable.from(transfers.read(transfer)),res);}
      catch{res.destroy();}
    }else res.end(file.data);
  }

  async function streamMedia(req,res,row,authorized,guard){
    const type=mediaType(firstBytes(row),unpack(row,false).name);
    if(!type||type==='image')return json(res,415,{error:'Media playback unavailable.'});
    let start=0,end=row.size-1,status=200;
    if(req.headers.range){
      const match=/^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if(match&&(match[1]||match[2])){
        start=match[1]?Number(match[1]):Math.max(0,row.size-Number(match[2]));
        end=match[1]&&match[2]?Math.min(row.size-1,Number(match[2])):row.size-1;
      }
      if(!match||!(match[1]||match[2])||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start>=row.size||end<start){
        res.writeHead(416,{'Content-Range':'bytes */'+row.size,'Cache-Control':'no-store'});return res.end();
      }
      status=206;
    }
    if(!await authorized()||guard())return json(res,404,{error:'Media unavailable.'});
    res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Length':end-start+1,'Accept-Ranges':'bytes',...(status===206?{'Content-Range':`bytes ${start}-${end}/${row.size}`}:{})});
    const transfer=transfers.byId.get(row.owner,row.id);
    const chunks=transfer?.committed?transfers.read(transfer):[unpack(row,true).data];
    async function* slice(){
      let offset=0;
      for(const chunk of chunks){
        if(!await authorized()||guard())throw Error('Media access changed.');
        const next=offset+chunk.length;
        if(next>start&&offset<=end)yield chunk.subarray(Math.max(0,start-offset),Math.min(chunk.length,end-offset+1));
        offset=next;if(offset>end)break;
      }
    }
    try{await pipeline(Readable.from(slice()),res);}catch{res.destroy();}
  }

  function transaction(work){
    db.exec('BEGIN IMMEDIATE');
    try{
      const result=work();
      db.exec('COMMIT');
      return result;
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  const remaining=owner=>Math.max(0,(accounts.storageCapacity?.(owner)??storageLimit)
    -count.get(owner).bytes-transfers.reserved(owner)-Object.values(usage(owner)).reduce((sum,value)=>sum+value,0));
  function destination(owner,folder){
    return folder===null?[]:typeof folder==='string'&&fileId.test(folder)?ancestry(owner,folder):null;
  }
  const finder=createFinderAccess({secure,accounts,trail:ancestry,folderName:(owner,id)=>unpack(folderById.get(owner,id),false).name});
  const revision=row=>createHash('sha256').update(row.envelope).update(JSON.stringify(row.parent??folderForFile.get(row.id)?.folder??null)).digest('hex');
  function matching(owner,folder,name,except,mount){
    const folded=name.normalize('NFC').toLowerCase();
    return [...children.all(owner,folder),...forFolder.all(owner,folder).map(({id})=>select.get(owner,id))]
      .find(row=>row.id!==except&&(!secure.lock(owner,row.id)?.hidden_key||secure.canReveal(mount.identity,row.id))&&unpack(row,false).name.normalize('NFC').toLowerCase()===folded);
  }
  async function upload(req,res,owner,id,client,authorized,folderAccess,fileAccess,mount){
    if(id&&['GET','DELETE'].includes(req.method)){
      const row=transfers.byId.get(owner,id);
      if(!row||row.client!==client||transfers.isExpired(row)||
        (row.committed?fileAccess(id):folderAccess(row.folder)))return json(res,404,{error:'Upload unavailable.'});
      if(req.method==='GET')return json(res,200,{id,size:row.size,received:row.received,chunkSize:uploadChunkSize,committed:!!row.committed});
      transfers.cancel.run(owner,id);
      return json(res,200,{ok:true});
    }
    if(!['POST','PUT'].includes(req.method)||!req.headers['content-type']?.startsWith('application/json')){
      return json(res,405,{error:'Method unavailable.'});
    }
    let input;
    try{input=await readInput(req,req.method==='PUT'?Math.ceil(uploadChunkSize/3)*4+1024:4096);}
    catch{return json(res,422,{error:'Invalid upload request.'});}
    if(!await authorized())return json(res,403,{error:'Your upload authorization is no longer active.'});
    const [status,result]=transaction(()=>{
      if(!id&&req.method==='POST'){
        transfers.purge();
        const name=nameOf(input?.name);
        const size=input?.size;
        const folder=input?.folder??null;
        if(!name||!Number.isSafeInteger(size)||size<0)return [422,{error:'Choose a valid file.'}];
        if(folderAccess(folder))return [404,{error:'Folder unavailable.'}];
        if(isPhotoFolder(owner,folder)&&!(photoExtension(name)||videoExtension(name)))return [422,{error:'Choose a supported photo or video.'}];
        if(Math.max(1,size)>remaining(owner))return [409,{error:'Account storage is full.'}];
        if(!hasDiskRoom())return [503,{error:'File storage is temporarily unavailable.'}];
        if(mount){
          const existing=matching(owner,folder,name,null,mount);
          if(existing){
            const target=select.get(owner,existing.id);
            if(!target||fileAccess(target.id)||input.replace!==target.id||input.revision!==revision(target))
              return [409,{error:'File changed or already exists.'}];
          }else if(input.replace)return [409,{error:'File changed or was removed.'}];
        }
        const next=randomUUID();
        transfers.begin.run(next,owner,folder,Date.now(),size,pack(owner,next,name,Buffer.alloc(0),size),client);
        if(mount&&input.replace)transfers.bind.run(input.replace,next);
        return [201,{id:next,chunkSize:uploadChunkSize}];
      }
      const row=id&&transfers.byId.get(owner,id);
      if(!row||row.client!==client||transfers.isExpired(row)||
        (row.committed?fileAccess(id):folderAccess(row.folder)))return [404,{error:'Upload unavailable.'}];
      if(req.method==='POST'){
        if(row.committed)return [200,{id}];
        if(row.received!==row.size)return [409,{error:'Upload is incomplete.'}];
        if(isPhotoFolder(owner,row.folder)&&!mediaType(transfers.read(row).next().value,unpack({...row,envelope:row.metadata},false).name))return [422,{error:'Choose a supported photo or video.'}];
        if(count.get(owner).bytes+transfers.reserved(owner)+Object.values(usage(owner)).reduce((sum,value)=>sum+value,0)>
          (accounts.storageCapacity?.(owner)??storageLimit)){
          return [409,{error:'Account storage is full.'}];
        }
        if(mount){
          const name=unpack({...row,envelope:row.metadata},false).name;
          const existing=matching(owner,row.folder??null,name,id,mount);
          if(existing){
            const target=select.get(owner,existing.id);
            if(!target||fileAccess(target.id)||input.replace!==target.id||input.revision!==revision(target))
              return [409,{error:'File changed or already exists.'}];
            if(row.binding_id!==target.id)return [409,{error:'Replacement changed.'}];
            const metadata=pack(owner,target.id,name,Buffer.alloc(0),row.size);
            transfers.replace(row,target.id,metadata);
            digests.remove(target.id);
            db.prepare('UPDATE user_files SET size=?,envelope=? WHERE owner=? AND id=?').run(row.size,metadata,owner,target.id);
            return [200,{id:target.id}];
          }else if(input.replace||row.binding_id)return [409,{error:'File changed or was removed.'}];
        }
        insert.run(id,owner,Date.now(),row.size,row.metadata);
        if(row.folder)linkFile.run(id,row.folder);
        transfers.complete.run(id);
        return [201,{id}];
      }
      return appendTransferChunk(transfers,row,input,hasDiskRoom);
    });
    return json(res,status,result);
  }

  const handle=async (req,res,path)=>{
    const delegated=path.startsWith('/v1/');
    const shared=path==='/v1/files/shared'||path.startsWith('/v1/files/shared/');
    if(delegated&&shared&&req.method!=='GET')return json(res,405,{error:'Shared files are read-only.'});
    const uploading=path.startsWith('/v1/files/uploads');
    const scopes=uploading?['files_write']:shared?['shared_files_read']:req.method==='GET'?['files_read','files_write']:['files_write'];
    const token=delegated&&/^Bearer (\S+)$/i.exec(req.headers.authorization??'')?.[1];
    const identity=delegated?(token&&await fileAccess?.(token,scopes)):accounts.current(req);
    if(path==='/account/files/finder'){
      if(req.method!=='POST'||!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent')return json(res,403,{error:'Invalid Finder request.'});
      try{
        const input=await readInput(req,32768);
        if(input?.proof!==undefined){
          if(req.headers.origin!==origin||req.headers.authorization||req.headers['x-authnjs-native']||req.headers['x-xid-finder-mount'])return json(res,403,{error:'Invalid desktop browser approval.'});
          const selected=finder.desktopBrowserIdentity(input,identity);
          // The proof authorizes only this operation, never a browser session.
          const browserRequest=selected.scoped?{headers:{...req.headers,cookie:'scoped-desktop-proof'}}:req;
          return json(res,200,await finder.handle(browserRequest,selected.identity,input));
        }
        if(!identity)return json(res,401,{error:'Sign in to manage your files.'});
        if(req.headers['x-xid-finder-mount']&&!finder.get(req,identity))return json(res,403,{error:'Finder connection expired.'});
        return json(res,200,await finder.handle(req,identity,input));
      }catch(error){if(!error.status)throw error;return json(res,error.status,{error:error.message});}
    }
    if(!identity) return json(res,401,{error:delegated?'An access token with the matching file permission is required.':'Sign in to manage your files.'});
    const owner=identity.owner;
    const query=new URL(req.url,origin).searchParams;
    const metadata=query.get('metadata')==='1';
    const finderView=!delegated&&query.get('view')==='finder';
    const mount=!delegated&&finder.get(req,identity);
    if(req.headers['x-xid-finder-mount']&&!mount)return json(res,403,{error:'Finder connection expired.'});
    if(mount&&!/^\/account\/files(?:\/folders(?:\/[0-9a-f-]{36})?|\/uploads(?:\/[0-9a-f-]{36})?|\/[0-9a-f-]{36})?$/.test(path))return json(res,404,{error:'File unavailable.'});
    const folderSession=mount?mount.identity:identity;
    if(finderView&&(req.method!=='GET'||!/^\/account\/files(?:\/[0-9a-f-]{36})?$/.test(path))){
      return json(res,404,{error:'File unavailable.'});
    }
    async function stillAuthorized(){
      const live=delegated?await fileAccess(token,scopes):accounts.current(req);
      return live?.owner===owner&&(!delegated||live.client===identity.client)&&(!mount||finder.live(mount)&&live.hash===identity.hash);
    }
    if(delegated)path='/account'+path.slice('/v1'.length);
    const missing={status:404,error:'Folder unavailable.'};
    function guardFolder(folder,disclose=false,touch=false){
      const ids=destination(owner,folder??null);
      if(!ids||((finderView||delegated)&&ids.some(id=>secure.lock(owner,id))))return missing;
      return secure.access(req,folderSession,ids,{touch:touch&&!mount,disclose:!delegated&&disclose});
    }
    function guardFile(id,disclose=false,touch=false){
      return guardFolder(folderForFile.get(id)?.folder,disclose,touch);
    }
    function visibleFolder(row){
      const status=secure.lock(owner,row.id);
      if(!status)return true;
      return !delegated&&!finderView&&(!status.hidden_key||secure.canReveal(folderSession,row.id));
    }
    function folderEntry(row){
      const lock=secure.lock(owner,row.id);
      return {...unpack(row,false),...(isPhotoFolder(owner,row.id)?{kind:'photos'}:{}),...(lock?{secure:true,method:lock.method,...(lock.hidden_key?{hidden:true}:{})}:{})};
    }
    const secureAction=/^\/account\/files\/secure\/(enroll|configure|reveal|unlock|options|hide|unhide|pin|leave|lock|reset)$/.exec(path)?.[1];
    if(secureAction){
      if(delegated||req.method!=='POST'||!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent'){
        return json(res,403,{error:'Use the account dashboard for secure folders.'});
      }
      if(['enroll','configure'].includes(secureAction)&&!secureFoldersEnabled())return json(res,503,{error:'Secure folder creation is temporarily unavailable.'});
      try{
        const input=await readInput(req,32768);
        if(!input||typeof input!=='object'||!await stillAuthorized())return json(res,403,{error:'Sign in again.'});
        const result=await secure.handle(req,identity,secureAction,input,folder=>ancestry(owner,folder));
        return json(res,200,{...result,...(accounts.credentialCleanup?.(result.folderCredentials)??{})});
      }catch(error){if(!error.status)throw error;return json(res,error.status,{error:error.message});}
    }
    if(delegated&&shared&&!friends)return json(res,404,{error:'Shared files unavailable.'});
    const shareId=/^\/account\/files\/shared\/([0-9a-f-]{36})$/.exec(path)?.[1];
    const uploadRoute=/^\/account\/files\/uploads(?:\/([0-9a-f-]{36}))?$/.exec(path);
    if(uploadRoute){
      if(!delegated&&req.method!=='GET'&&(!(accounts.allowsMutation?.(req)??req.headers.origin===origin)||
        req.headers['x-authnjs-request']!=='account-consent'))return json(res,403,{error:'Only the account manager can change your files.'});
      const client=delegated?identity.client:mount?'finder-'+mount.key:null;
      if(delegated&&!client)return json(res,403,{error:'Application unavailable.'});
      const authorized=async()=>{
        const live=delegated?await fileAccess(token,['files_write']):accounts.current(req);
        return live?.owner===owner&&(!delegated||live.client===client)&&(!mount||finder.live(mount)&&live.hash===identity.hash);
      };
      return upload(req,res,owner,uploadRoute[1],client,authorized,folder=>guardFolder(folder,false,true),id=>guardFile(id,false,true),mount);
    }
    if (friends && (path==='/account/files/shared'||shareId)) {
      if (req.method==='GET'&&!shareId) {
        const incoming=await describeShares(incomingShares.all(owner),'from');
        const outgoing=delegated?undefined:await describeShares(outgoingShares.all(owner),'to');
        if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
        return json(res,200,{incoming:visibleShares(incoming),outgoing:outgoing&&visibleShares(outgoing)});
      }
      if (req.method==='GET'&&shareId) {
        const share=shareById.get(owner,shareId);
        const row=share&&activeShare(share)&&!protectedFile(share.owner,share.file)&&select.get(share.owner,share.file);
        if(!row)return json(res,404,{error:'Shared file unavailable.'});
        if(!metadata)return download(res,row);
        const entry=await describe(share.owner,share.file);
        if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
        if(!entry||!activeShare(share)||protectedFile(share.owner,share.file)||!shareById.get(owner,shareId))return json(res,404,{error:'Shared file unavailable.'});
        return json(res,200,{...entry,id:share.id,from:accounts.username(share.owner)});
      }
      if (!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent') {
        return json(res,403,{error:'Only the account manager can change file access.'});
      }
      if (req.method==='DELETE'&&shareId) {
        removeShare.run(owner,shareId);
        return json(res,200,{ok:true});
      }
      if (req.method!=='POST'||shareId) return json(res,405,{error:'Method unavailable.'});
      if (!req.headers['content-type']?.startsWith('application/json')) return json(res,415,{error:'JSON required.'});
      const chunks=[];
      let size=0;
      for await (const chunk of req.iterator({destroyOnReturn:false})) {
        size+=chunk.length;
        if (size>1024) {req.resume();return json(res,413,{error:'Request too large.'});}
        chunks.push(chunk);
      }
      let input;
      try { input=JSON.parse(Buffer.concat(chunks).toString()); }
      catch { return json(res,422,{error:'Invalid share.'}); }
      if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
      const friend=friends.list(owner).find(({id})=>id===input?.friend);
      if (!friend||typeof input.file!=='string'||!fileId.test(input.file)||!select.get(owner,input.file)||protectedFile(owner,input.file)) {
        return json(res,404,{error:'File or friend unavailable.'});
      }
      const previous=outgoingShares.all(owner);
      if (previous.length>=1000) {
        for (const share of previous) if (!activeShare(share)) removeShare.run(owner,share.id);
        if (outgoingShares.all(owner).length>=1000) return json(res,409,{error:'Sharing limit reached.'});
      }
      saveShare.run(randomUUID(),input.file,owner,friend.owner,friend.id);
      return json(res,200,{ok:true});
    }
    const capacity=accounts.storageCapacity?.(owner)??storageLimit;
    const foldersRoute=path==='/account/files/folders';
    const folderItem=path.startsWith('/account/files/folders/');
    const id=path.slice(folderItem?'/account/files/folders/'.length:'/account/files/'.length);
    const individual=fileId.test(id);
    if(req.method==='GET'){
      if(path==='/account/files'){
        const location=query.get('folder');
        const denied=guardFolder(location,true,true);
        if(denied)return json(res,denied.status,denied);
        const folder=location||null;
        const files=[];
        for(const {id} of forFolder.all(owner,folder)){
          const entry=await describe(owner,id);
          if(entry)files.push(mount?{...entry,revision:revision(select.get(owner,id))}:!delegated&&isPhotoFolder(owner,folder)?{...entry,favorite:!!db.prepare('SELECT 1 FROM user_photo_favorites WHERE file=?').get(id)}:entry);
        }
        if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
        const deniedAfter=guardFolder(location,true,true);
        if(deniedAfter)return json(res,deniedAfter.status,deniedAfter);
        const excludeProtected=Number(delegated||finderView||!!mount);
        const sizes=new Map(folderSizes.all(owner,folder,excludeProtected,owner,excludeProtected,owner).map(row=>[row.root,row.size]));
        const listing={
          files:files.filter(entry=>(folderForFile.get(entry.id)?.folder??null)===folder&&!guardFile(entry.id)),
          folders:children.all(owner,folder).filter(visibleFolder).map(row=>({...folderEntry(row),size:sizes.get(row.id)??0,...(mount?{revision:revision(row)}:{})})),
          breadcrumbs:trailRows(owner,folder).map(folderEntry),
        };
        if(delegated)return json(res,200,listing);
        if(finderView||mount)return json(res,200,{finder:true,files:listing.files,folders:listing.folders,...(mount&&!folder?{appContainers:appContainers(owner)}:{})});
        const stats=count.get(owner);
        const hidden=hiddenBytes.get(owner,owner,owner).bytes;
        const usageByCategory=usage(owner);
        const categories={files:stats.bytes-hidden,...usageByCategory,other:(usageByCategory.other??0)+hidden};
        return json(res,200,{...listing,categories,secureFolders:secureFoldersEnabled(),appContainers:appContainers(owner),
          used:Object.values(categories).reduce((total,value)=>total+value,0),total:stats.total,limit:capacity});
      }
      if(!delegated&&path==='/account/files/destinations')return json(res,200,{folders:directory.all(owner)
        .filter(row=>!guardFolder(row.id)).map(row=>({...folderEntry(row),parent:row.parent}))});
      const row=individual&&select.get(owner,id);
      if(!row||guardFile(id,false,true))return json(res,404,{error:'File unavailable.'});
      if(!delegated&&!mount&&!finderView&&['1','full'].includes(query.get('preview'))&&isPhotoFolder(owner,folderForFile.get(id)?.folder))return photoPreview(res,row,stillAuthorized,()=>guardFile(id),query.get('preview')==='full');
      if(!delegated&&!mount&&!finderView&&query.get('media')==='1'&&isPhotoFolder(owner,folderForFile.get(id)?.folder))return streamMedia(req,res,row,stillAuthorized,()=>guardFile(id));
      if(!metadata)return download(res,row);
      const entry=await describe(owner,id);
      if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
      return entry&&!guardFile(id)?json(res,200,entry):json(res,404,{error:'File unavailable.'});
    }
    if(!delegated&&(!(accounts.allowsMutation?.(req) ?? req.headers.origin===origin)||req.headers['x-authnjs-request']!=='account-consent')){
      return json(res,403,{error:'Only the account manager can change your files.'});
    }
    if(req.method==='DELETE'&&individual&&folderItem){
      const recursive=!delegated&&new URL(req.url,origin).searchParams.get('recursive')==='1';
      let folderCredentials=[];
      const result=transaction(()=>{
        const target=folderById.get(owner,id);
        if(!target||guardFolder(id,false,true))return 404;
        if(mount&&(req.headers['if-match']!==revision(target)||!finder.authorizeMutation(mount,req,id,'delete',undefined)))return 409;
        if(!recursive&&(children.get(owner,id)||fileTotal.get(id)))return 409;
        const folders=recursive?subtree.all(owner,id,owner).map(row=>row.id):[id];
        if(mount&&folders.some(folder=>folder!==id&&secure.lock(owner,folder)))return 409;
        if(folders.some(folder=>guardFolder(folder)))return 404;
        if(!delegated)folderCredentials=folders.map(folder=>secure.lock(owner,folder)?.credential_id).filter(Boolean);
        if(recursive){
          const selected=JSON.stringify(folders);
          subtreeTransfers.run(owner,selected,selected);
          subtreeFiles.run(owner,selected);
        }
        for(const selected of folders){clearOrphans.run(selected);folderRemove.run(owner,selected);}
        return 200;
      });
      return json(res,result,result===200?{ok:true,...(folderCredentials.length?{folderCredentials,...(accounts.credentialCleanup?.(folderCredentials)??{})}:{})}:result===404?{error:'Folder unavailable.'}:{error:'Use the dashboard to remove the folder and its contents.'});
    }
    if(req.method==='DELETE'&&individual){
      const deleted=transaction(()=>{
        if(guardFile(id,false,true)||mount&&(!select.get(owner,id)||revision(select.get(owner,id))!==req.headers['if-match'])||remove.run(owner,id).changes!==1)return false;
        transfers.remove.run(owner,id);
        return true;
      });
      return deleted?json(res,200,{ok:true}):json(res,404,{error:'File unavailable.'});
    }
    const rename=req.method==='PATCH'&&individual;
    const create=req.method==='POST'&&(path==='/account/files'||foldersRoute);
    if((!rename&&!create)||!req.headers['content-type']?.startsWith('application/json')){
      return json(res,405,{error:'Method unavailable.'});
    }
    let input;
    try{input=await readInput(req,rename?4096:3*1024*1024);}
    catch{return json(res,422,{error:'Invalid file request.'});}
    if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
    if(rename&&!folderItem&&Object.hasOwn(input??{},'mediaEdit')){
      if(delegated||mount||Object.keys(input).length!==1||!['crop','trim','frame'].includes(input.mediaEdit?.kind))return json(res,403,{error:'Use the account manager to edit media.'});
      if(input.mediaEdit.kind!=='frame')return json(res,503,{error:'Crop and trim editing is temporarily unavailable.'});
      const row=select.get(owner,id),folder=folderForFile.get(id)?.folder;
      if(!row||guardFile(id,false,true)||!isPhotoFolder(owner,folder))return json(res,404,{error:'Media unavailable.'});
      if(row.size>128*1024*1024||previewCount>=2)return json(res,422,{error:'Media editing requires an available editor and a file up to 128 MB.'});
      previewCount++;
      try{
        const transfer=transfers.byId.get(owner,id);
        const original=transfer?.committed?Buffer.concat([...transfers.read(transfer)]):unpack(row,true).data;
        const oldName=unpack(row,false).name;
        const result=await processMedia(original,input.mediaEdit,mediaType(firstBytes(row),oldName));
        if(!await stillAuthorized()||guardFile(id)||!select.get(owner,id)||revision(select.get(owner,id))!==revision(row))return json(res,403,{error:'Media access changed.'});
        return transaction(()=>{
          if(result.bytes.length>remaining(owner))return json(res,409,{error:'Account storage is full.'});
          const next=randomUUID(),name=oldName.replace(/\.[^.]+$/,'').slice(0,130)+(input.mediaEdit.kind==='frame'?' frame':' edited')+result.extension;
          insert.run(next,owner,Date.now(),result.bytes.length,pack(owner,next,name,result.bytes));
          linkFile.run(next,folder);
          return json(res,201,{id:next});
        });
      }catch{return json(res,422,{error:'Unable to edit this media. Check crop, trim and format.'});}
      finally{previewCount--;}
    }
    if(rename&&!folderItem&&Object.hasOwn(input??{},'favorite')){
      if(delegated||mount||typeof input.favorite!=='boolean'||Object.keys(input).length!==1)return json(res,422,{error:'Invalid favorite request.'});
      return transaction(()=>{
        if(!select.get(owner,id)||guardFile(id,false,true)||!isPhotoFolder(owner,folderForFile.get(id)?.folder))return json(res,404,{error:'Photo unavailable.'});
        if(input.favorite)db.prepare('INSERT OR IGNORE INTO user_photo_favorites VALUES(?)').run(id);
        else db.prepare('DELETE FROM user_photo_favorites WHERE file=?').run(id);
        return json(res,200,{ok:true});
      });
    }
    if(rename&&folderItem&&Object.hasOwn(input??{},'kind')){
      if(delegated||mount||!['photos','regular'].includes(input.kind)||Object.keys(input).some(key=>key!=='kind'))return json(res,422,{error:'Choose a valid folder type in the account manager.'});
      return transaction(()=>{
        const row=folderById.get(owner,id);
        if(!row||guardFolder(id,false,true))return json(res,404,{error:'Folder unavailable.'});
        if(input.kind==='photos'){
          if(children.get(owner,id)||db.prepare('SELECT 1 FROM file_transfers WHERE owner=? AND folder=? AND committed=0 LIMIT 1').get(owner,id))return json(res,409,{error:'Remove subfolders or finish uploads before converting.'});
          for(const {id:file} of forFolder.all(owner,id)){
            const entry=select.get(owner,file);
            if(!entry||!mediaType(firstBytes(entry),unpack(entry,false).name))return json(res,422,{error:'This folder contains files other than supported photos.'});
          }
        }
        db.prepare('UPDATE user_folders SET envelope=? WHERE owner=? AND id=?').run(pack(owner,id,unpack(row,false).name,input.kind==='photos'?photoMarker:Buffer.alloc(0),row.size),owner,id);
        return json(res,200,{ok:true});
      });
    }
    const name=nameOf(input?.name);
    const moving=rename&&input&&Object.hasOwn(input,'folder');
    if((!moving||Object.hasOwn(input,'name'))&&!name)return json(res,422,{error:'Choose a valid name.'});
    if(rename){
      return transaction(()=>{
        const row=folderItem?folderById.get(owner,id):select.get(owner,id);
        if(!row||(folderItem?guardFolder(id,false,true):guardFile(id,false,true)))return json(res,404,{error:'File or folder unavailable.'});
        if(mount){
          const targetFolder=moving?input.folder:folderItem?row.parent:folderForFile.get(id)?.folder??null;
          const targetName=name??unpack(row,false).name;
          if(req.headers['if-match']!==revision(row))return json(res,409,{error:'File changed. Refresh Finder.'});
          if(folderItem&&!finder.authorizeMutation(mount,req,id,'rename',JSON.stringify([targetFolder,targetName])))return json(res,403,{error:'Confirm the folder operation.'});
          const conflict=matching(owner,targetFolder,targetName,id,mount);
          if(conflict){
            const existing=select.get(owner,conflict.id);
            if(folderItem||!existing||guardFile(existing.id)||input.replace!==existing.id||input.revision!==revision(existing))
              return json(res,409,{error:'File or folder already exists.'});
            // Defer replacement until the move has passed its remaining checks.
          }else if(input.replace)return json(res,409,{error:'Destination changed.'});
        }

        const photoTarget=moving?input.folder:folderItem?row.parent:folderForFile.get(id)?.folder;
        if(moving&&guardFolder(photoTarget,false,true))return json(res,404,{error:'Folder unavailable.'});
        if(isPhotoFolder(owner,photoTarget)&&(folderItem||!mediaType(firstBytes(row),name??unpack(row,false).name)))
          return json(res,422,{error:'Photo libraries accept supported photos and videos only.'});
        if(moving){
          const trail=destination(owner,input.folder);
          if(!trail||guardFolder(input.folder,false,true))return json(res,404,{error:'Folder unavailable.'});
          if(folderItem&&(trail.includes(id)||trail.length+folderHeight.get(owner,id,owner).depth>8)){
            return json(res,409,{error:'This folder can’t be moved there.'});
          }
          const becomesProtected=trail.some(folder=>secure.lock(owner,folder));
          if(folderItem){
            const folders=subtree.all(owner,id,owner).map(row=>row.id);
            if(mount&&(row.parent??null)!==input.folder&&folders.some(folder=>folder!==id&&secure.lock(owner,folder)))
              return json(res,409,{error:'Move protected subfolders individually.'});
            if(folders.some(folder=>guardFolder(folder)))return json(res,404,{error:'Folder unavailable.'});
            if(becomesProtected)clearFolderShares.run(owner,JSON.stringify(folders));
            moveFolder.run(input.folder,owner,id);
          }else{
            if(becomesProtected)clearFileShares.run(owner,id);
            if(mount&&input.replace){remove.run(owner,input.replace);transfers.remove.run(owner,input.replace);}
            unlinkFile.run(id);
            if(input.folder)linkFile.run(id,input.folder);
          }
        }
        if(name){
          const data=!folderItem&&transfers.byId.get(owner,id)?.committed?Buffer.alloc(0):unpack(row,true).data;
          const table=folderItem?'user_folders':'user_files';
          db.prepare('UPDATE '+table+' SET envelope=? WHERE owner=? AND id=?').run(pack(owner,id,name,data,row.size),owner,id);
        }
        return json(res,200,{ok:true});
      });
    }
    const folder=input?.folder??null;
    if(foldersRoute&&input.kind!==undefined&&input.kind!=='photos'&&input.kind!=='regular')return json(res,422,{error:'Invalid folder type.'});
    const bytes=foldersRoute?(input.kind==='photos'?photoMarker:Buffer.alloc(0)):Buffer.from(typeof input.content==='string'?input.content:'','base64');
    if(!foldersRoute&&(!bytes.length||bytes.length>fileLimit||bytes.toString('base64')!==input.content)){
      return json(res,413,{error:'File exceeds 2 MB or is invalid.'});
    }
    if(guardFolder(folder,false,true))return json(res,404,{error:'Folder unavailable.'});
    if(isPhotoFolder(owner,folder)&&(foldersRoute||!mediaType(bytes,name)))return json(res,422,{error:'Photo libraries accept supported photos and videos only.'});
    if(foldersRoute&&!delegated&&secure.hidden(owner,name))return json(res,409,{error:'Open the matching folder from New folder.'});
    let protection;
    if(foldersRoute&&input.secure!==undefined){
      if(delegated||!secure.trusted(req,identity))return json(res,403,{error:'Create the secure folder in the account manager.'});
      if(!secureFoldersEnabled())return json(res,503,{error:'Secure folder creation is temporarily unavailable.'});
      try{protection=await secure.prepare(identity,input.secure);}
      catch(error){if(!error.status)throw error;return json(res,error.status,{error:error.message});}
      if(!await stillAuthorized()||guardFolder(folder,false,true))return json(res,403,{error:'Folder access changed. Try again.'});
    }
    db.exec('BEGIN IMMEDIATE');
    try{
      const breadcrumbs=destination(owner,folder);
      if(!breadcrumbs||guardFolder(folder)||!delegated&&foldersRoute&&secure.hidden(owner,name)||mount&&matching(owner,folder,name,null,mount)){db.exec('ROLLBACK');return json(res,404,{error:'Folder unavailable.'});}
      const next=protection?.id??randomUUID();
      if(foldersRoute){
        if(breadcrumbs.length>=8||folderCount.get(owner).total>=100){
          db.exec('ROLLBACK');return json(res,409,{error:'Folder limit reached.'});
        }
        folderInsert.run(next,owner,folder,Date.now(),pack(owner,next,name,bytes,0));
        if(protection)secure.insert(owner,protection);
      } else {
        if(bytes.length>remaining(owner)){
          db.exec('ROLLBACK');return json(res,409,{error:'Account file storage is full.'});
        }
        insert.run(next,owner,Date.now(),bytes.length,pack(owner,next,name,bytes));
        if(folder) linkFile.run(next,folder);
      }
      db.exec('COMMIT');
      return json(res,201,{id:next});
    } catch(error){db.exec('ROLLBACK');if(error.status)return json(res,error.status,{error:error.message});throw error;}
  };
  return Object.assign(handle,{
    isFolderPasskey:id=>secure.hasCredential(id),
    folderCredentialIds:owner=>secure.credentialIds(owner),
    fileBytes:owner=>count.get(owner).bytes+transfers.reserved(owner),
    removeAccount:owner=>transaction(()=>{
      removeOwnedShares.run(owner,owner);
      removeOwnedFiles.run(owner);
      detachOwnedFolders.run(owner);
      removeOwnedFolders.run(owner);
      transfers.removeOwner.run(owner);
    }),
  });
}
