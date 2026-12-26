import {reserveRender as defaultReserve,busyRender} from './render-capacity.mjs';
import {thumbnail} from './library-thumbnail.mjs';
import {acceptsLibraryText,editableLibraryTextLimit,libraryTextDigest,supportsLibraryText} from './library-text.mjs';
import {renderModel} from './textured-model.mjs';
import {modelPreviewLimit} from './model-library.mjs';
import {wordPreview,officePreviewLimit,presentationPreview,workbookPreview} from './office-library.mjs';
import {vectorLimit,vectorPreview} from './vector-library.mjs';
import {createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {appendTransferChunk, authorizedChunks, mediaHeaders, mediaRange, openFileTransfers, uploadChunkSize, uploadIdleMs} from './file-transfers.mjs';
import {fileName, readFileInput, fileDownloadHeaders} from './file-input.mjs';
import {openFileDigests} from './file-digests.mjs';
import {appPackageDetails,appPackagePreviewLimit,detectLibraryFile,folderConversionTarget,isLibraryKind,libraryLabels,parseFolderSuffix,readZipDirectory,scopeForLibraryOperation} from './libraries.mjs';
import {photoExtension,videoExtension,mediaType} from './photo-library.mjs';
import {photoMetadata} from './photo-metadata.mjs';
import {photoRendition} from './photo-rendition.mjs';
import {processMedia} from './media-rendition.mjs';

export const appFileRoute = '(?:/(uploads|folders)(?:/([0-9a-f-]{36}))?|/([0-9a-f-]{36})|/(access))?$';
export const serviceOwner = '~app';

export function openApplicationFiles({db,key,hasDiskRoom,remaining,reserveRender=defaultReserve}) {
  db.exec('PRAGMA foreign_keys=ON');
  const transfers=openFileTransfers(db,key);
  const digests=openFileDigests(db,key,'file_transfers',hasDiskRoom);
  db.exec(`CREATE TABLE IF NOT EXISTS app_files(
    id TEXT PRIMARY KEY REFERENCES file_transfers(id) ON DELETE CASCADE,
    client TEXT NOT NULL,owner TEXT NOT NULL,size INTEGER NOT NULL,created INTEGER NOT NULL,
    browseable INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE INDEX IF NOT EXISTS app_files_scope ON app_files(owner,client,id);
  CREATE TABLE IF NOT EXISTS app_file_folders(
    id TEXT PRIMARY KEY,client TEXT NOT NULL,owner TEXT NOT NULL,parent TEXT REFERENCES app_file_folders(id),
    created INTEGER NOT NULL,browseable INTEGER NOT NULL DEFAULT 1,envelope BLOB NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS app_file_folders_scope ON app_file_folders(owner,client,parent);
  CREATE TABLE IF NOT EXISTS app_file_folder_links(
    file TEXT PRIMARY KEY REFERENCES app_files(id) ON DELETE CASCADE,
    folder TEXT NOT NULL REFERENCES app_file_folders(id) ON DELETE CASCADE
  ) STRICT;
  CREATE INDEX IF NOT EXISTS app_file_folder_links_folder ON app_file_folder_links(folder);
  CREATE TABLE IF NOT EXISTS app_file_root_access(
    owner TEXT NOT NULL,client TEXT NOT NULL,PRIMARY KEY(owner,client)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS app_file_favorites(
    file TEXT PRIMARY KEY REFERENCES app_files(id) ON DELETE CASCADE
  ) STRICT;`);
  if(!db.prepare('PRAGMA table_info(app_files)').all().some(field=>field.name==='content_id')){
    db.exec('ALTER TABLE app_files ADD COLUMN content_id TEXT');
  }
  const uuid=/^[0-9a-f]{8}-[0-9a-f-]{27}$/;
  const file=db.prepare('SELECT * FROM app_files WHERE owner=? AND client=? AND id=? AND (browseable=1 OR ?=0)');
  const list=db.prepare(`SELECT f.* FROM app_files f LEFT JOIN app_file_folder_links l ON l.file=f.id
    WHERE f.owner=? AND f.client=? AND l.folder IS ? AND f.id>? AND (f.browseable=1 OR ?=0) ORDER BY f.id LIMIT 101`);
  const listInFolder=db.prepare('SELECT f.* FROM app_files f JOIN app_file_folder_links l ON l.file=f.id WHERE f.owner=? AND f.client=? AND l.folder=? ORDER BY f.id');
  const folderRow=db.prepare('SELECT * FROM app_file_folders WHERE owner=? AND client=? AND id=?');
  const folderChildren=db.prepare('SELECT * FROM app_file_folders WHERE owner=? AND client=? AND parent IS ? AND (browseable=1 OR ?=0) ORDER BY created,id');
  const rootAccess=db.prepare('SELECT 1 FROM app_file_root_access WHERE owner=? AND client=?');
  const grantRoot=db.prepare('INSERT OR IGNORE INTO app_file_root_access VALUES(?,?)');
  const revokeRoot=db.prepare('DELETE FROM app_file_root_access WHERE owner=? AND client=?');
  const siblings=db.prepare(`SELECT f.* FROM app_files f LEFT JOIN app_file_folder_links l ON l.file=f.id
    WHERE f.owner=? AND f.client=? AND l.folder IS ?`);
  const visibleFolderClients=db.prepare('SELECT DISTINCT client FROM app_file_folders WHERE owner=? AND parent IS NULL AND browseable=1');
  const writableRootClients=db.prepare('SELECT client FROM app_file_root_access WHERE owner=?');
  const folderCount=db.prepare('SELECT count(*) AS total FROM app_file_folders WHERE owner=? AND client=?');
  const folderSizes=db.prepare(`WITH RECURSIVE tree(root,id,depth) AS (
    SELECT id,id,1 FROM app_file_folders WHERE owner=? AND client=? AND parent IS ?
    UNION ALL
    SELECT t.root,f.id,t.depth+1 FROM tree t JOIN app_file_folders f ON f.parent=t.id WHERE f.owner=? AND f.client=? AND t.depth<8
  ) SELECT tree.root,total(af.size) AS size FROM tree
    LEFT JOIN app_file_folder_links l ON l.folder=tree.id
    LEFT JOIN app_files af ON af.id=l.file AND af.owner=? AND af.client=? GROUP BY tree.root`);
  const folderSubtree=db.prepare(`WITH RECURSIVE tree(id,depth) AS (
    SELECT id,1 FROM app_file_folders WHERE owner=? AND client=? AND id=? UNION ALL
    SELECT f.id,t.depth+1 FROM app_file_folders f JOIN tree t ON f.parent=t.id WHERE f.owner=? AND f.client=? AND t.depth<8
  ) SELECT id FROM tree ORDER BY depth DESC`);
  const folderHeight=db.prepare(`WITH RECURSIVE tree(id,depth) AS (
    SELECT id,1 FROM app_file_folders WHERE owner=? AND client=? AND id=? UNION ALL
    SELECT f.id,t.depth+1 FROM app_file_folders f JOIN tree t ON f.parent=t.id WHERE f.owner=? AND f.client=? AND t.depth<=8
  ) SELECT max(depth) AS depth FROM tree`);
  const folderInsert=db.prepare('INSERT INTO app_file_folders(id,client,owner,parent,created,browseable,envelope) VALUES(?,?,?,?,?,?,?)');
  const folderUpdate=db.prepare('UPDATE app_file_folders SET envelope=? WHERE owner=? AND client=? AND id=?');
  const folderVisibility=db.prepare('UPDATE app_file_folders SET browseable=? WHERE owner=? AND client=? AND id=?');
  const folderMove=db.prepare('UPDATE app_file_folders SET parent=? WHERE owner=? AND client=? AND id=?');
  const folderDelete=db.prepare('DELETE FROM app_file_folders WHERE owner=? AND client=? AND id=?');
  const folderForFile=db.prepare('SELECT folder FROM app_file_folder_links WHERE file=?');
  const linkToFolder=db.prepare('INSERT OR REPLACE INTO app_file_folder_links VALUES(?,?)');
  const unlinkFromFolder=db.prepare('DELETE FROM app_file_folder_links WHERE file=?');
  const folderHasFiles=db.prepare('SELECT 1 FROM app_file_folder_links WHERE folder=? LIMIT 1');
  const pendingInFolder=db.prepare('SELECT 1 FROM file_transfers WHERE owner=? AND client=? AND folder=? AND committed=0 AND updated>=? LIMIT 1');
  const aggregate=db.prepare(`SELECT client,count(*) AS files,sum(max(size,1)) AS bytes,
    sum(browseable) AS browseable, sum(CASE WHEN browseable=1 THEN size ELSE 0 END) AS visibleBytes FROM app_files WHERE owner=? GROUP BY client`);
  const used=db.prepare('SELECT total(max(1,size)) AS bytes FROM app_files WHERE owner=? AND (? IS NULL OR client=?)');
  const materialize=db.prepare('INSERT INTO app_files(id,client,owner,size,created,browseable) VALUES(?,?,?,?,?,?)');
  const swap=db.prepare('UPDATE app_files SET content_id=?,size=? WHERE id=?');
  const retained=id=>!!db.prepare('SELECT 1 FROM app_snapshot_files WHERE id=? OR content=? LIMIT 1').get(id,id);
  const clearChunks=db.prepare('DELETE FROM file_transfer_chunks WHERE id=?');
  const unlink=db.prepare('DELETE FROM app_files WHERE id=?');
  const replacement=db.prepare('SELECT 1 FROM file_transfers WHERE owner=? AND client=? AND folder=? AND committed=0 AND updated>=?');
  const clearDrafts=db.prepare('DELETE FROM file_transfers WHERE owner=? AND client=? AND folder=? AND committed=0');
  const setBrowseable=db.prepare('UPDATE app_files SET browseable=? WHERE id=?');
  const updateMetadata=db.prepare('UPDATE file_transfers SET metadata=? WHERE owner=? AND id=?');
  const reserve=db.prepare(`SELECT total(max(0,max(1,t.size)-coalesce(max(1,f.size),0))) AS bytes
    FROM file_transfers t LEFT JOIN app_files f ON f.id=t.folder AND f.owner=t.owner AND f.client=t.client
    WHERE t.owner=? AND t.committed=0 AND t.updated>=? AND (? IS NULL OR t.client=?)`);
  const favoriteFile=db.prepare('SELECT 1 FROM app_file_favorites WHERE file=?');
  const fingerprint=transfer=>createHash('sha256').update(transfer.metadata).digest('hex');
  const metadataContext=(owner,client,id,size)=>Buffer.from(JSON.stringify(['xcenter.appfile.v1',owner,client,id,size]));
  function seal(owner,client,id,size,metadata){
    const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(metadataContext(owner,client,id,size));
    const bytes=Buffer.concat([cipher.update(JSON.stringify(metadata)),cipher.final()]);
    return Buffer.concat([nonce,cipher.getAuthTag(),bytes]);
  }
  function open(row){
    const bytes=Buffer.from(row.metadata);
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    cipher.setAAD(metadataContext(row.owner,row.client,row.id,row.size));
    cipher.setAuthTag(bytes.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]));
  }
  function transaction(work){
    db.exec('BEGIN IMMEDIATE');
    try{const result=work();db.exec('COMMIT');return result;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  const hidden={error:'File unavailable.'};
  function committed(row){
    const transfer=transfers.byId.get(row.owner,row.content_id??row.id);
    if(!transfer?.committed||transfer.client!==row.client||transfer.size!==row.size)throw new Error('Invalid file metadata.');
    const metadata=open(transfer);
    if(metadata.browseable!==!!row.browseable|| (metadata.target??transfer.id)!==row.id ||
        (metadata.editable===true&&(!metadata.browseable||row.owner===serviceOwner))||
        (metadata.writable===true&&metadata.editable!==true))throw new Error('Invalid file visibility.');
    return {transfer,metadata};
  }
  async function view(row,browseableOnly){
    const {transfer}=committed(row);
    const getCurrent=()=>file.get(row.owner,row.client,row.id,0);
    const sameContent=()=> {
      const current=getCurrent();
      return current&&(current.content_id??current.id)===transfer.id?current:null;
    };
    const sha256=await digests.get(transfer,()=>transfers.read(transfer),sameContent);
    const current=sameContent();
    if(!current||!sha256||(browseableOnly&&!current.browseable))return null;
    const {metadata}=committed(current);
    return {contentId:transfer.id,id:current.id,favorite:!!favoriteFile.get(current.id)&&folderKindOf(current.owner,current.client,folderForFile.get(current.id)?.folder)==='photos',size:current.size,created:current.created,browseable:!!current.browseable,
      editable:metadata.editable===true,writable:metadata.writable===true,name:metadata.name,sha256};
  }
  function visibleFolderPath(row){
    const folder=folderForFile.get(row.id)?.folder;
    if(!folder)return true;
    const trail=folderTrail(row.owner,row.client,folder);
    return !!trail&&trail.every(item=>item.browseable);
  }
  function editTarget(owner,client,id){
    const row=file.get(owner,client,id,1);
    if(!row||!visibleFolderPath(row))return [404,hidden];
    const content=committed(row);
    return content.metadata.editable===true?{row,...content}:[405,{error:'This app file is read-only.'}];
  }
  function writeTarget(owner,client,id){
    const target=editTarget(owner,client,id);
    if(Array.isArray(target))return target;
    return target.metadata.writable===true?target:[403,{error:'This app file does not allow content replacement.'}];
  }
  function folderAad(owner,client,id){return Buffer.from(JSON.stringify(['xcenter.appfolder.v1',owner,client,id]));}
  function sealFolder(owner,client,id,info){
    const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
    cipher.setAAD(folderAad(owner,client,id));
    const bytes=Buffer.concat([cipher.update(JSON.stringify(info)),cipher.final()]);
    return Buffer.concat([nonce,cipher.getAuthTag(),bytes]);
  }
  function openFolder(row){
    const bytes=Buffer.from(row.envelope);
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    cipher.setAAD(folderAad(row.owner,row.client,row.id));
    cipher.setAuthTag(bytes.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]));
  }
  function folderAccess(row,meta){
    const browseable=!!row.browseable;
    const editable=browseable&&meta.editable===true;
    return {browseable,editable,writable:editable&&meta.writable===true};
  }
  function accessInput(input,current){
    const browseable=input.browseable===undefined?current.browseable:input.browseable;
    const editable=input.editable===undefined?(browseable&&current.editable):input.editable;
    const writable=input.writable===undefined?(editable&&current.writable):input.writable;
    if([browseable,editable,writable].some(value=>typeof value!=='boolean')||
      (editable&&!browseable)||(writable&&!editable))return null;
    return {browseable,editable,writable};
  }
  const accessFields=['browseable','editable','writable'];
  const hasAccessInput=input=>accessFields.some(key=>Object.hasOwn(input??{},key));
  const childAccess={browseable:true,editable:true,writable:true};
  const locationDenied=[403,{error:'This app location is not writable.'}];
  function locationWritable(owner,client,id){
    if(id===null)return !!rootAccess.get(owner,client);
    const trail=folderTrail(owner,client,id);
    return !!trail&&trail.every(item=>item.writable);
  }
  function subtreeAllowed(owner,client,ids,level){
    return ids.every(id=>{
      const row=folderRow.get(owner,client,id);
      return folderAccess(row,openFolder(row))[level]&&listInFolder.all(owner,client,id).every(file=>{
        const {metadata}=committed(file);
        return metadata.browseable&&metadata[level]===true;
      });
    });
  }
  function nameTaken(owner,client,parent,name,except){
    const equal=candidate=>candidate.normalize('NFC').toLowerCase()===name.normalize('NFC').toLowerCase();
    if(folderChildren.all(owner,client,parent,0).some(row=>row.id!==except&&equal(openFolder(row).name)))return true;
    for(const row of siblings.iterate(owner,client,parent)){
      if(row.id!==except&&equal(committed(row).metadata.name))return true;
    }
    return false;
  }
  function folderTrail(owner,client,id){
    const items=[];
    let cur=id;
    while(cur){
      if(!uuid.test(cur)||items.length>=8)return null;
      const row=folderRow.get(owner,client,cur);
      if(!row)return null;
      const meta=openFolder(row);
      items.unshift({row,id:row.id,name:meta.name,...(meta.kind?{kind:meta.kind}:{}),...folderAccess(row,meta),created:row.created});
      cur=row.parent;
    }
    return items;
  }
  function folderKindOf(owner,client,id){
    const row=id&&uuid.test(id)&&folderRow.get(owner,client,id);
    return row?openFolder(row).kind??null:null;
  }
  function setFolderBrowseable(owner,client,id,browseable){
    folderVisibility.run(Number(browseable),owner,client,id);
  }
  function setFolderKind(owner,client,id,kind){
    const row=folderRow.get(owner,client,id);
    if(!row)return;
    const meta=openFolder(row);
    folderUpdate.run(sealFolder(owner,client,id,{...meta,kind:kind&&kind!=='regular'?kind:undefined}),owner,client,id);
  }
  function resetIfEmptyLibrary(owner,client,folderId){
    if(!folderId)return;
    const kind=folderKindOf(owner,client,folderId);
    if(kind&&kind!=='library'&&!folderHasFiles.get(folderId)&&!pendingInFolder.get(owner,client,folderId,Date.now()-uploadIdleMs)){
      setFolderKind(owner,client,folderId,'library');
    }
  }
  function firstBytes(row){
    const {transfer}=committed(row);
    return transfers.read(transfer).next().value;
  }
  function removeFile(row){
    const parent=folderForFile.get(row.id)?.folder;
    unlink.run(row.id);
    if(row.content_id&&!retained(row.content_id))transfers.remove.run(row.owner,row.content_id);
    clearDrafts.run(row.owner,row.client,row.id);
    if(!retained(row.id))transfers.remove.run(row.owner,row.id);
    resetIfEmptyLibrary(row.owner,row.client,parent);
  }

  return {
    editable:row=>committed(row).metadata.editable===true,
    restoredFileMetadata(owner,client,saved,fail){
      const historical=open({...saved,owner,client,id:saved.content});
      const current=file.get(owner,client,saved.id,0);
      const access=current?committed(current).metadata:{...historical,writable:false};
      // Snapshots restore binary files at the root and do not restore folder grants.
      if(current&&(access.writable||historical.writable)&&folderForFile.get(saved.id)){
        fail(409,'Restoring this backup would move a Writable file to the root.');
      }
      const browseable=!!access.browseable,editable=access.editable===true,writable=access.writable===true;
      const metadata=browseable===historical.browseable&&editable===(historical.editable===true)&&writable===(historical.writable===true)
        ?saved.metadata:seal(owner,client,saved.content,saved.size,{...historical,browseable,editable,writable});
      return {id:saved.id,content:saved.content,metadata,browseable:Number(browseable)};
    },
    totals:owner=>aggregate.all(owner),
    visibleFolders:owner=>visibleFolderClients.all(owner),
    writableRoots:owner=>writableRootClients.all(owner),
    bytes:(owner,client=null)=>used.get(owner,client,client).bytes+reserve.get(owner,Date.now()-uploadIdleMs,client,client).bytes,
    removeAccount:owner=>{db.prepare('DELETE FROM app_file_root_access WHERE owner=?').run(owner);db.prepare('DELETE FROM app_file_folders WHERE owner=?').run(owner);transfers.removeOwner.run(owner);},
    removeApp:(owner,client)=>{revokeRoot.run(owner,client);db.prepare('DELETE FROM app_file_folders WHERE owner=? AND client=?').run(owner,client);db.prepare('DELETE FROM file_transfers WHERE owner=? AND client=?').run(owner,client);},
    async handle(req,res,url,{owner,client,readOnly=false,dashboard=false,browseableOnly=false,scopes=null,live,canReadPrivate},route,headers) {
      const respond=(status,value)=>res.writeHead(status,{...headers,'Content-Type':'application/json'}).end(JSON.stringify(value));
      const [section,subId,directId,accessRoute]=route;
      const uploading=section==='uploads';
      const folderRoute=section==='folders';
      const uploadId=uploading?subId:undefined;
      const folderIdRoute=folderRoute?subId:undefined;
      const fileId=!section?directId:undefined;
      const granted=scopes instanceof Set?scopes:Array.isArray(scopes)?new Set(scopes):null;
      const checkScope=(kind)=>!granted||scopeForLibraryOperation(granted,kind);
      if(readOnly&&req.method!=='GET')return respond(405,{error:'This view is read-only.'});
      if(accessRoute){
        if(owner===serviceOwner)return respond(404,hidden);
        if(req.method==='GET'){
          if(!await live())return respond(403,{error:'File authorization changed.'});
          return respond(200,{rootWritable:!!rootAccess.get(owner,client)});
        }
        if(dashboard||req.method!=='PUT')return respond(405,{error:'Only the application can set root access.'});
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return respond(415,{error:'JSON required.'});
        let input;
        try{input=await readFileInput(req,4096);}catch{return respond(422,{error:'Invalid root access.'});}
        if(typeof input?.rootWritable!=='boolean'||Object.keys(input).length!==1)return respond(422,{error:'Specify rootWritable.'});
        if(!await live())return respond(403,{error:'File authorization changed.'});
        (input.rootWritable?grantRoot:revokeRoot).run(owner,client);
        return respond(200,{rootWritable:input.rootWritable});
      }
      if(!uploading&&!folderRoute&&req.method==='GET'){
        if(!fileId){
          const cursor=url.searchParams.get('cursor')??'';
          if(cursor&&!uuid.test(cursor))return respond(422,{error:'Invalid cursor.'});
          const folderParam=url.searchParams.get('folder');
          const location=folderParam||null;
          let trail=location?folderTrail(owner,client,location):[];
          if(!trail)return respond(404,{error:'Folder unavailable.'});
          if(location&&browseableOnly&&trail.some(item=>!item.browseable))return respond(404,{error:'Folder unavailable.'});
          const folderKind=location?trail.at(-1)?.kind??null:null;
          const rows=list.all(owner,client,location,cursor,Number(browseableOnly));
          const files=[];
          const detectedForFolder=[];
          for(const original of rows.slice(0,100)){
            const row=file.get(owner,client,original.id,Number(browseableOnly));
            const entry=row&&await view(row,browseableOnly);
            if(entry){
              const detected=dashboard&&location?detectLibraryFile(firstBytes(row),entry.name)?.kind??null:undefined;
              if(dashboard&&location&&!folderKind)detectedForFolder.push({id:entry.id,detectedKind:detected??null});
              files.push(entry);
            }
          }
          if(!await live())return respond(403,{error:'File authorization changed.'});
          const onlyVisible=browseableOnly||canReadPrivate?.()===false;
          trail=location?folderTrail(owner,client,location):[];
          if(!trail||onlyVisible&&trail.some(item=>!item.browseable))return respond(404,{error:'Folder unavailable.'});
          const visible=files.flatMap(({contentId,...entry})=>{
            const current=file.get(owner,client,entry.id,Number(onlyVisible));
            if(!current||(current.content_id??current.id)!==contentId||current.browseable!==Number(entry.browseable)||
              (folderForFile.get(entry.id)?.folder??null)!==location)return [];
            const {metadata}=committed(current);
            return [{...entry,name:metadata.name,editable:metadata.editable===true,writable:metadata.writable===true}];
          });
          const sizes=new Map(folderSizes.all(owner,client,location,owner,client,owner,client).map(r=>[r.root,r.size]));
          const folders=folderChildren.all(owner,client,location,Number(onlyVisible)).map(r=>{
            const meta=openFolder(r);
            return {id:r.id,name:meta.name,...(meta.kind?{kind:meta.kind}:{}),...folderAccess(r,meta),created:r.created,size:sizes.get(r.id)??0};
          });
          const breadcrumbs=trail.map(({row:_r,...item})=>item);
          let convertError;
          if(dashboard&&location&&!folderKind){
            if(folders.length||pendingInFolder.get(owner,client,location,Date.now()-uploadIdleMs)){
              convertError='Converting to library is unavailable while this folder contains subfolders or active uploads.';
            }else{
              convertError=folderConversionTarget(detectedForFolder).error;
            }
          }
          if(convertError&&breadcrumbs.length)breadcrumbs[breadcrumbs.length-1]={...breadcrumbs.at(-1),convertError};
          const canUpload=locationWritable(owner,client,location);
          return respond(200,{files:visible,folders,breadcrumbs,rootWritable:!!rootAccess.get(owner,client),
            canUpload,canCreate:canUpload&&!folderKind,nextCursor:rows.length>100?rows[99].id:null});
        }
        const row=file.get(owner,client,fileId,Number(browseableOnly));
        if(!row||(browseableOnly&&!visibleFolderPath(row)))return respond(404,hidden);
        const parentId=folderForFile.get(fileId)?.folder;
        const parentKind=folderKindOf(owner,client,parentId);
        const allowed=async()=>{
          if(!await live())return false;
          const requireVisible=browseableOnly||canReadPrivate?.()===false;
          const current=file.get(owner,client,fileId,Number(requireVisible));
          return !!current&&(current.content_id??current.id)===(row.content_id??row.id)&&
            (!requireVisible||visibleFolderPath(current));
        };
        const canRender=async()=>await allowed()&&folderForFile.get(fileId)?.folder===parentId&&
          folderKindOf(owner,client,parentId)===parentKind;
        if(url.searchParams.get('thumbnail')==='1'){
          if(!dashboard||!isLibraryKind(parentKind)||['library','photos'].includes(parentKind)||row.size>16*1024*1024)
            return respond(404,hidden);
          const release=await reserveRender(row,res);
          if(!release)return busyRender(res,respond);
          try{
            if(!await canRender())return respond(404,hidden);
            const {transfer,metadata}=committed(row);
            const detected=detectLibraryFile(firstBytes(row),metadata.name,parentKind);
            if(detected?.kind!==parentKind)return respond(404,hidden);
            const data=await transfers.readForRendering(transfer,res);
            const image=await thumbnail(data,metadata.name,parentKind,detected.mime);
            if(!image||!await canRender())return respond(404,hidden);
            return respond(200,{preview:image.toString('base64')});
          }catch{return respond(422,{error:'Thumbnail unavailable.'});}
          finally{release();}
        }
        if(dashboard&&['1','full'].includes(url.searchParams.get('preview')??'')&&parentKind==='photos'){
          const full=url.searchParams.get('preview')==='full';
          if(row.size>128*1024**2)return respond(422,{error:'Photo preview unavailable.'});
          const release=await reserveRender(row,res);
          if(!release)return busyRender(res,respond);
          try{
            if(!await canRender())return respond(404,hidden);
            const {transfer,metadata}=committed(row);
            const type=mediaType(firstBytes(row),metadata.name);
            const video=type?.startsWith('video/');
            if(!video&&row.size>32*1024**2)return respond(422,{error:'Photo preview unavailable.'});
            const original=await transfers.readForRendering(transfer,res);
            const result=video?await processMedia(original,{kind:'preview',full},type):null;
            const content=result?.bytes??await photoRendition(original,full);
            const details=video?{duration:result.duration,mediaType:type}:full?await photoMetadata(original):{};
            if(!await canRender())return respond(404,hidden);
            return respond(200,{preview:content.toString('base64'),...details});
          }catch{return respond(422,{error:'Photo preview unavailable.'});}
          finally{release();}
        }
        if(dashboard&&url.searchParams.get('text')==='1'&&supportsLibraryText(parentKind,committed(row).metadata.name)){
          const {transfer,metadata}=committed(row);
          const detected=detectLibraryFile(transfers.read(transfer).next().value,metadata.name,parentKind);
          if(!detected||!supportsLibraryText(detected.kind,metadata.name))return respond(415,{error:'Text preview unavailable.'});
          if(row.size>2*1024*1024)return respond(422,{error:'Text file exceeds 2 MB preview limit.'});
          const content=Buffer.concat([...transfers.read(transfer)]);
          if(!await live())return respond(403,{error:'File authorization changed.'});
          return respond(200,{content:content.toString('utf8'),mime:detected.mime,kind:detected.kind,sha256:libraryTextDigest(content)});
        }
        if(dashboard&&url.searchParams.get('document')==='1'&&['spreadsheets','presentations','models'].includes(parentKind)){
          if(row.size>(parentKind==='models'?modelPreviewLimit:officePreviewLimit))return respond(422,{error:'This file exceeds the preview limit.'});
          try{
            const {transfer,metadata}=committed(row);
            const content=Buffer.concat([...transfers.read(transfer)]);
            const page=Number(url.searchParams.get('page')??0);
            const data=parentKind==='models'?await renderModel(content,metadata.name):
              parentKind==='spreadsheets'?workbookPreview(content,metadata.name,page):await presentationPreview(content,page,metadata.name);
            if(!await live())return respond(404,hidden);
            const onlyVisible=browseableOnly||canReadPrivate?.()===false;
            const current=file.get(owner,client,fileId,Number(onlyVisible));
            if(!current||(current.content_id??current.id)!==transfer.id||(onlyVisible&&!visibleFolderPath(current)))return respond(404,hidden);
            return respond(200,data);
          }catch{return respond(422,{error:'This document cannot be previewed. Use Download to open the original.'});}
        }
        if(dashboard&&url.searchParams.get('vector')==='1'&&parentKind==='vector'){
          if(row.size>vectorLimit)return respond(422,{error:'Vector preview is limited to 1 MB.'});
          try{
            const {transfer}=committed(row);
            const preview=await vectorPreview(Buffer.concat([...transfers.read(transfer)]),url.searchParams.get('raster')==='1');
            if(!await live())return respond(404,hidden);
            const onlyVisible=browseableOnly||canReadPrivate?.()===false;
            const current=file.get(owner,client,fileId,Number(onlyVisible));
            if(!current||(current.content_id??current.id)!==transfer.id||(onlyVisible&&!visibleFolderPath(current)))return respond(404,hidden);
            return respond(200,preview);
          }catch{return respond(422,{error:'This drawing uses unsupported features or cannot be previewed safely. The original file is available for download.'});}
        }
        if(dashboard&&url.searchParams.get('appInfo')==='1'&&parentKind==='apps'){
          const {transfer,metadata}=committed(row);
          const bytes=transfers.read(transfer).next().value;
          const app=bytes&&await appPackageDetails(bytes,metadata.name,()=>
            row.size<=appPackagePreviewLimit?Buffer.concat([...transfers.read(transfer)]):null,
          (offset,length)=>offset<row.size?transfers.readRange(transfer,offset,Math.min(length,row.size-offset)):null);
          if(!app)return respond(415,{error:'Application metadata unavailable.'});
          if(!await live())return respond(404,hidden);
          const current=file.get(owner,client,fileId,Number(browseableOnly||canReadPrivate?.()===false));
          if(!current||(current.content_id??current.id)!==transfer.id||
            ((browseableOnly||canReadPrivate?.()===false)&&!visibleFolderPath(current)))return respond(404,hidden);
          return respond(200,app);
        }
        if(dashboard&&url.searchParams.get('zip')==='1'&&parentKind==='zip'){
          const {transfer,metadata}=committed(row);
          const detected=detectLibraryFile(transfers.read(transfer).next().value,metadata.name,'zip');
          if(detected?.kind!=='zip')return respond(415,{error:'ZIP preview unavailable.'});
          if(row.size>256*1024*1024)return respond(422,{error:'ZIP archives over 256 MB cannot be previewed.'});
          const content=Buffer.concat([...transfers.read(transfer)]);
          if(!await live())return respond(403,{error:'File authorization changed.'});
          const directory=readZipDirectory(content);
          if(directory.error)return respond(422,{error:directory.error});
          return respond(200,{...directory,name:metadata.name,documentText:wordPreview(content,metadata.name)});
        }
        if(dashboard&&url.searchParams.get('media')==='1'&&isLibraryKind(parentKind)){
          const {transfer,metadata}=committed(row);
          const detected=detectLibraryFile(transfers.read(transfer).next().value,metadata.name);
          const type=detected?.mime;
          if(!detected||(!['music','recordings','pdfs'].includes(detected.kind)&&!(detected.kind==='photos'&&(type?.startsWith('video/')||type==='image/gif')))){
            return respond(415,{error:'Media playback unavailable.'});
          }
          const range=mediaRange(req.headers.range,row.size);
          if(!range){
            res.writeHead(416,{...headers,'Content-Range':'bytes */'+row.size});return res.end();
          }
          if(!await allowed())return respond(403,{error:'File authorization changed.'});
          res.writeHead(range.status,{...headers,...mediaHeaders(type,row.size,range)});
          const chunks=transfers.read(transfer,range.start,range.end);
          try{await pipeline(Readable.from(authorizedChunks(chunks,allowed)),res);}catch{res.destroy();}
          return;
        }
        if(url.searchParams.get('metadata')==='1'){
          const entry=await view(row,browseableOnly);
          if(!await live())return respond(403,{error:'File authorization changed.'});
          const current=file.get(owner,client,fileId,Number(browseableOnly||canReadPrivate?.()===false));
          if(!entry||!current||((browseableOnly||canReadPrivate?.()===false)&&!visibleFolderPath(current)))return respond(404,hidden);
          const {contentId,...descriptor}=entry;
          if((current.content_id??current.id)!==contentId||current.browseable!==Number(descriptor.browseable)){
            return respond(409,{error:'The file changed. Try again.'});
          }
          return respond(200,descriptor);
        }
        const {transfer,metadata}=committed(row);
        res.writeHead(200,{...headers,...fileDownloadHeaders(metadata.name,row.size)});
        try{await pipeline(Readable.from(authorizedChunks(transfers.read(transfer),allowed)),res);}
        catch{res.destroy();}
        return;
      }
      function pending(){
        const row=uploadId&&transfers.byId.get(owner,uploadId);
        if(row?.client!==client||transfers.isExpired(row))return null;
        const meta=open(row);
        if(dashboard!==!!(meta.target||meta.accountUpload))return null;
        const targetId=meta.target??row.id;
        if(row.committed&&(file.get(owner,client,targetId,0)?.content_id??targetId)!==row.id)return null;
        if(row.committed&&!file.get(owner,client,targetId,0))return null;
        return row;
      }
      if(uploading&&uploadId&&req.method==='GET'){
        const row=pending();
        const meta=row&&open(row);
        if(dashboard&&meta?.target){
          const target=writeTarget(owner,client,meta.target);
          if(Array.isArray(target))return respond(...target);
        }
        if(meta?.accountUpload&&!row.committed&&!locationWritable(owner,client,row.folder??null))return respond(...locationDenied);
        return row?respond(200,{id:row.id,size:row.size,received:row.received,chunkSize:uploadChunkSize,committed:!!row.committed}):respond(404,hidden);
      }
      if(folderRoute){
        if(owner===serviceOwner)return respond(403,{error:'Use an account app link to manage container folders.'});
        if(req.method==='DELETE'&&folderIdRoute){
          if(!await live())return respond(403,{error:'File authorization changed.'});
          const recursive=url.searchParams.get('recursive')==='1';
          const [status,result]=transaction(()=>{
            const target=folderRow.get(owner,client,folderIdRoute);
            if(!target)return [404,{error:'Folder unavailable.'}];
            const targetKind=openFolder(target).kind??null;
            if(!dashboard&&targetKind&&!checkScope(targetKind))return [403,{error:'Manage photo libraries permission is required.'}];
            if(dashboard){
              const trail=folderTrail(owner,client,folderIdRoute);
              if(!trail?.every(item=>item.browseable))return [404,{error:'Folder unavailable.'}];
              if(!trail.at(-1).editable)return locationDenied;
            }
            const hasChildren=!!db.prepare('SELECT 1 FROM app_file_folders WHERE owner=? AND client=? AND parent=? LIMIT 1').get(owner,client,folderIdRoute);
            const hasFiles=!!folderHasFiles.get(folderIdRoute);
            if(!recursive&&(hasChildren||hasFiles))return [409,{error:'Folder is not empty.'}];
            const subtree=recursive?folderSubtree.all(owner,client,folderIdRoute,owner,client).map(r=>r.id):[folderIdRoute];
            if(dashboard&&!subtreeAllowed(owner,client,subtree,'editable'))return [403,{error:'This folder contains entries the app does not allow you to delete.'}];
            if(!dashboard){
              for(const fid of subtree){
                const k=folderKindOf(owner,client,fid);
                if(k&&!checkScope(k))return [403,{error:'Library management permission is required.'}];
              }
            }
            for(const fid of subtree){
              for(const f of listInFolder.all(owner,client,fid))removeFile(f);
              clearDrafts.run(owner,client,fid);
              folderDelete.run(owner,client,fid);
            }
            return [200,{ok:true}];
          });
          return respond(status,result);
        }
        if(!['POST','PATCH'].includes(req.method))return respond(405,{error:'Method unavailable.'});
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return respond(415,{error:'JSON required.'});
        let input;
        try{input=await readFileInput(req,4096);}catch{return respond(422,{error:'Invalid folder request.'});}
        if(!await live())return respond(403,{error:'File authorization changed.'});
        if(dashboard&&hasAccessInput(input))return respond(403,{error:'Only the application can set access.'});
        if(req.method==='POST'&&!folderIdRoute){
          const rawName=fileName(input?.name);
          const parent=input?.folder??null;
          const kind=input?.kind;
          if(!rawName||(kind!==undefined&&kind!=='regular'&&!isLibraryKind(kind)))return respond(422,{error:'Invalid folder request.'});
          const suffixCmd=parseFolderSuffix(rawName,fileName);
          if(suffixCmd.suffix&&!suffixCmd.name)return respond(422,{error:'Choose a name before '+suffixCmd.suffix+'.'});
          const name=suffixCmd.name;
          const resolvedKind=isLibraryKind(kind)?kind:(suffixCmd.targetKind==='library'?'library':null);
          if(!dashboard&&resolvedKind&&!checkScope(resolvedKind))return respond(403,{error:resolvedKind==='photos'?'Manage photo libraries permission is required.':'Library management permission is required.'});
          if(parent!==null&&(!uuid.test(parent)||!folderTrail(owner,client,parent)))return respond(404,{error:'Folder unavailable.'});
          if(parent&&folderKindOf(owner,client,parent))return respond(422,{error:'Libraries cannot contain subfolders.'});
          const [status,result]=transaction(()=>{
            const trail=parent?folderTrail(owner,client,parent):[];
            if(!trail||trail.length>=8||folderCount.get(owner,client).total>=100)return [409,{error:'Folder limit reached.'}];
            if(dashboard&&!locationWritable(owner,client,parent))return locationDenied;
            if(dashboard&&nameTaken(owner,client,parent,name))return [409,{error:'An entry with this name already exists.'}];
            const access=dashboard?childAccess:accessInput(input,{browseable:true,editable:false,writable:false});
            if(!access)return [422,{error:'Invalid folder visibility.'}];
            const id=randomUUID();
            const {browseable,...grants}=access;
            folderInsert.run(id,client,owner,parent,Date.now(),Number(browseable),sealFolder(owner,client,id,{name,...grants,...(resolvedKind?{kind:resolvedKind}:{})}));
            return [201,{id}];
          });
          return respond(status,result);
        }
        if(req.method==='PATCH'&&folderIdRoute){
          const [status,result]=transaction(()=>{
            const target=folderRow.get(owner,client,folderIdRoute);
            if(!target)return [404,{error:'Folder unavailable.'}];
            const meta=openFolder(target);
            const hasVisibility=hasAccessInput(input);
            const currentAccess=folderAccess(target,meta);
            const access=hasVisibility?accessInput(input,currentAccess):currentAccess;
            if(!access)return [422,{error:'Invalid folder visibility.'}];
            const sourceTrail=folderTrail(owner,client,folderIdRoute);
            if(dashboard&&!sourceTrail?.every(item=>item.browseable))return [404,{error:'Folder unavailable.'}];
            if(dashboard&&!currentAccess.editable)return locationDenied;
            const hasName=Object.hasOwn(input??{},'name');
            const hasKind=Object.hasOwn(input??{},'kind');
            const hasParent=Object.hasOwn(input??{},'folder');
            if(meta.kind&&!checkScope(meta.kind)){
              return [403,{error:'Library management permission is required.'}];
            }

            const rawName=hasName?fileName(input.name):meta.name;
            const suffix=hasName&&rawName?parseFolderSuffix(rawName,fileName):null;
            const name=suffix?.name??rawName;
            if(!name)return [422,{error:'Choose a valid folder name.'}];
            if(hasKind&&suffix?.targetKind&&input.kind!==suffix.targetKind){
              return [422,{error:'Conflicting folder types.'}];
            }
            const requestedKind=hasKind?input.kind:suffix?.targetKind;
            if(dashboard&&requestedKind!==undefined&&requestedKind!==null&&
              (!locationWritable(owner,client,folderIdRoute)||
                !subtreeAllowed(owner,client,[folderIdRoute],'writable')))return locationDenied;
            let kind=meta.kind??null;
            if(requestedKind==='regular'){
              kind=null;
            }else if(requestedKind!==undefined&&requestedKind!==null){
              if(!isLibraryKind(requestedKind))return [422,{error:'Invalid folder type.'}];
              if(db.prepare('SELECT 1 FROM app_file_folders WHERE owner=? AND client=? AND parent=? LIMIT 1').get(owner,client,folderIdRoute)
                ||pendingInFolder.get(owner,client,folderIdRoute,Date.now()-uploadIdleMs)){
                return [409,{error:'Remove subfolders or finish uploads before converting.'}];
              }
              const entries=listInFolder.all(owner,client,folderIdRoute).map(row=>{
                const {metadata}=committed(row);
                return {id:row.id,detectedKind:detectLibraryFile(firstBytes(row),metadata.name,requestedKind)?.kind??null};
              });
              if(requestedKind==='library'){
                const conversion=folderConversionTarget(entries);
                if(conversion.error)return [422,{error:conversion.error}];
                kind=conversion.kind;
              }else{
                if(entries.some(entry=>entry.detectedKind!==requestedKind)){
                  return [422,{error:'Converting to library is unavailable due to mixed or incompatible file types.'}];
                }
                kind=requestedKind;
              }
              if(!checkScope(kind)){
                return [403,{error:kind==='photos'?'Manage photo libraries permission is required.':'Library management permission is required.'}];
              }
            }

            const parent=hasParent?input.folder??null:target.parent;
            if(dashboard&&hasParent&&parent!==target.parent&&
              (!locationWritable(owner,client,folderIdRoute)||!locationWritable(owner,client,target.parent)||
                !locationWritable(owner,client,parent)||!subtreeAllowed(owner,client,
                  folderSubtree.all(owner,client,folderIdRoute,owner,client).map(row=>row.id),'writable')))return locationDenied;
            if(dashboard&&(hasName||hasParent)&&nameTaken(owner,client,parent,name,folderIdRoute)){
              return [409,{error:'An entry with this name already exists.'}];
            }
            if(hasParent){
              const trail=parent&&uuid.test(parent)?folderTrail(owner,client,parent):parent===null?[]:null;
              if(!trail)return [404,{error:'Folder unavailable.'}];
              if(trail.at(-1)?.kind)return [422,{error:'Libraries cannot contain subfolders.'}];
              const depth=folderHeight.get(owner,client,folderIdRoute,owner,client).depth??1;
              if(trail.some(item=>item.id===folderIdRoute)||trail.length+depth>8){
                return [409,{error:'This folder can’t be moved there.'}];
              }
            }

            if(hasVisibility)setFolderBrowseable(owner,client,folderIdRoute,access.browseable);
            if(hasParent)folderMove.run(parent,owner,client,folderIdRoute);
            if(hasName||hasKind||hasVisibility){
              folderUpdate.run(sealFolder(owner,client,folderIdRoute,{
                ...meta,name,kind:kind??undefined,editable:access.editable,writable:access.writable
              }),owner,client,folderIdRoute);
            }
            return [200,{ok:true,parent,...(kind||requestedKind==='regular'?{kind:kind??'regular'}:{})}];
          });
          return respond(status,result);
        }
        return respond(405,{error:'Method unavailable.'});
      }
      if(readOnly)return respond(405,{error:'Upload operations are unavailable in this view.'});
      if(req.method==='DELETE'&&(fileId||uploadId)){
        if(!await live())return respond(403,{error:'File authorization changed.'});
        if(uploading){
          if(!pending())return respond(404,hidden);
          transfers.cancel.run(owner,uploadId);
        }else{
          const [status,result]=transaction(()=>{
            const target=dashboard?editTarget(owner,client,fileId):{row:file.get(owner,client,fileId,0)};
            if(Array.isArray(target))return target;
            if(!target.row)return [404,hidden];
            removeFile(target.row);
            return [200,{ok:true}];
          });
          return respond(status,result);
        }
        return respond(200,{ok:true});
      }
      if(!(uploading&&(req.method==='POST'||(uploadId&&req.method==='PUT'))||
        fileId&&(req.method==='PUT'||req.method==='PATCH')&&owner!==serviceOwner))return respond(405,{error:'Method unavailable.'});
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return respond(415,{error:'JSON required.'});
      let input;
      try{input=await readFileInput(req,uploading&&req.method==='PUT'?Math.ceil(uploadChunkSize/3)*4+1024:3*1024*1024);}
      catch{return respond(422,{error:'Invalid file request.'});}
      if(!await live())return respond(403,{error:'File authorization changed.'});
      if(fileId&&Object.hasOwn(input??{},'mediaEdit')){
        if(dashboard)return respond(403,{error:'Only the application can add or edit media in its container.'});
        const row=file.get(owner,client,fileId,Number(dashboard));
        const parent=row&&folderForFile.get(fileId)?.folder;
        if(!row||folderKindOf(owner,client,parent)!=='photos')return respond(404,hidden);
        if(!dashboard&&!checkScope('photos'))return respond(403,{error:'Manage photo libraries permission is required.'});
        if(row.size>128*1024**2||!['crop','trim','frame'].includes(input.mediaEdit?.kind))return respond(422,{error:'Media editing unavailable.'});
        const permitted=async()=>{
          if(!await live()||!checkScope('photos'))return false;
          const current=file.get(owner,client,fileId,0);
          return !!current&&(current.content_id??current.id)===(row.content_id??row.id)&&
            current.browseable===row.browseable&&folderForFile.get(fileId)?.folder===parent&&
            folderKindOf(owner,client,parent)==='photos';
        };
        const release=await reserveRender(row,res,true);
        if(!release)return busyRender(res,respond);
        try{
          if(!await permitted())return respond(403,{error:'File authorization changed.'});
          const {transfer,metadata}=committed(row);
          const original=await transfers.readForRendering(transfer,res);
          const result=await processMedia(original,input.mediaEdit,mediaType(firstBytes(row),metadata.name));
          if(!await permitted())return respond(403,{error:'File authorization changed.'});
          const [status,value]=transaction(()=>{
            if(result.bytes.length>remaining(owner,client))return [409,{error:'Storage quota exceeded.'}];
            if(!hasDiskRoom())return [503,{error:'File storage temporarily unavailable.'}];
            const id=randomUUID();
            const nextName=metadata.name.replace(/\.[^.]+$/,'').slice(0,130)+(input.mediaEdit.kind==='frame'?' frame':' edited')+result.extension;
            const nextMeta={name:nextName,browseable:metadata.browseable,editable:metadata.editable};
            transfers.begin.run(id,owner,null,Date.now(),result.bytes.length,seal(owner,client,id,result.bytes.length,nextMeta),client);
            for(let offset=0;offset<result.bytes.length;offset+=uploadChunkSize){
              const chunk=result.bytes.subarray(offset,offset+uploadChunkSize);
              const step=appendTransferChunk(transfers,transfers.byId.get(owner,id),{position:offset,content:chunk.toString('base64')},hasDiskRoom);
              if(step[0]!==200)return step;
            }
            materialize.run(id,client,owner,result.bytes.length,Date.now(),Number(metadata.browseable));
            if(parent)linkToFolder.run(id,parent);
            transfers.complete.run(id);
            return [201,{id}];
          });
          return respond(status,value);
        }catch{return respond(422,{error:'Unable to edit media.'});}
        finally{release();}
      }
      let expectedReplacement;
      if(dashboard&&uploading&&!uploadId&&Object.hasOwn(input??{},'revision')){
        if(typeof input.revision!=='string'||!/^[a-f0-9]{64}$/.test(input.revision)||
           typeof input.replace!=='string'||!uuid.test(input.replace)){
          return respond(422,{error:'Invalid replacement revision.'});
        }
        const target=writeTarget(owner,client,input.replace);
        if(Array.isArray(target))return respond(...target);
        const descriptor=await view(target.row,true);
        if(!await live())return respond(403,{error:'File authorization changed.'});
        if(descriptor?.sha256!==input.revision)return respond(409,{error:'The original file changed. Refresh and retry.'});
        expectedReplacement=descriptor.contentId;
      }
      const [status,value]=transaction(()=>{
        if(fileId){
          if(Object.hasOwn(input??{},'favorite')){
            if(dashboard)return [403,{error:'Only the application can modify file metadata in its container.'}];
            const row=file.get(owner,client,fileId,Number(dashboard));
            if(!row||folderKindOf(owner,client,folderForFile.get(fileId)?.folder)!=='photos')return [404,hidden];
            if(!dashboard&&!checkScope('photos'))return [403,{error:'Manage photo libraries permission is required.'}];
            if(typeof input.favorite!=='boolean')return [422,{error:'Invalid favorite request.'}];
            if(input.favorite)db.prepare('INSERT OR IGNORE INTO app_file_favorites VALUES(?)').run(fileId);
            else db.prepare('DELETE FROM app_file_favorites WHERE file=?').run(fileId);
            return [200,{ok:true}];
          }
          if(Object.hasOwn(input??{},'text')){
            const row=file.get(owner,client,fileId,Number(dashboard));
            const parent=row&&folderForFile.get(fileId)?.folder;
            const pKind=folderKindOf(owner,client,parent);
            if(!row)return [404,hidden];
            const {metadata,transfer}=committed(row);
            if(!supportsLibraryText(pKind,metadata.name))return [404,hidden];
            if(dashboard){
              const target=writeTarget(owner,client,fileId);
              if(Array.isArray(target))return target;
            }
            if(!checkScope(pKind))return [403,{error:'Library management permission is required.'}];
            if(typeof input.text!=='string'||(dashboard&&Object.keys(input).some(key=>!['text','baseSha256'].includes(key)))||
              input.baseSha256!==undefined&&!/^[a-f0-9]{64}$/.test(input.baseSha256)){
              return [422,{error:'Provide the edited text.'}];
            }
            const content=Buffer.from(input.text,'utf8');
            const nextName=input.name!==undefined?fileName(input.name):metadata.name;
            if(!nextName||detectLibraryFile(content,nextName,pKind)?.kind!==pKind||!acceptsLibraryText(pKind,nextName,content))
              return [422,{error:'Content does not match this library type or contains unsupported features.'}];
            if(input.baseSha256!==undefined&&(
              row.size>editableLibraryTextLimit||libraryTextDigest(Buffer.concat([...transfers.read(transfer)]))!==input.baseSha256
            ))return [409,{error:'The file changed. Reopen it before editing.'}];
            if(content.length-row.size>remaining(owner,client))return [409,{error:'Storage quota exceeded.'}];
            if(!hasDiskRoom())return [503,{error:'File storage temporarily unavailable.'}];
            const newId=randomUUID();
            const nextMeta={...metadata,name:nextName,target:fileId};
            transfers.begin.run(newId,owner,fileId,Date.now(),content.length,seal(owner,client,newId,content.length,nextMeta),client);
            for(let offset=0;offset<content.length;offset+=uploadChunkSize){
              const chunk=content.subarray(offset,offset+uploadChunkSize);
              const step=appendTransferChunk(transfers,transfers.byId.get(owner,newId),{position:offset,content:chunk.toString('base64')},hasDiskRoom);
              if(step[0]!==200){transfers.cancel.run(owner,newId);return step;}
            }
            const oldTransfer=transfer;
            swap.run(newId,content.length,fileId);
            transfers.complete.run(newId);
            if(oldTransfer.id!==newId&&!retained(oldTransfer.id)){clearChunks.run(oldTransfer.id);digests.remove(oldTransfer.id);}
            return [200,{ok:true,sha256:libraryTextDigest(content)}];
          }
          if(Object.hasOwn(input??{},'folder')){
            if(dashboard&&hasAccessInput(input))return [403,{error:'Only the application can set access.'}];
            const row=file.get(owner,client,fileId,0);
            if(!row)return [404,hidden];
            const oldFolder=folderForFile.get(fileId)?.folder??null;
            if(dashboard){
              const target=writeTarget(owner,client,fileId);
              if(Array.isArray(target))return target;
              if(!locationWritable(owner,client,oldFolder)||!locationWritable(owner,client,input.folder??null))return locationDenied;
            }
            const dest=input.folder??null;
            if(dest!==null&&(!uuid.test(dest)||!folderTrail(owner,client,dest)))return [404,{error:'Folder unavailable.'}];
            const destKind=dest?folderKindOf(owner,client,dest):null;
            const {metadata,transfer}=committed(row);
            const name=dashboard&&Object.hasOwn(input,'name')?fileName(input.name):metadata.name;
            if(!name)return [422,{error:'Choose a valid file name.'}];
            if(dashboard&&nameTaken(owner,client,dest,name,fileId))return [409,{error:'An entry with this name already exists.'}];
            let adoptedKind=null;
            if(destKind){
              const detected=detectLibraryFile(firstBytes(row),name,destKind);
              if(destKind==='library'){
                if(!detected)return [422,{error:'This file type is not supported inside a library.'}];
                if(!dashboard&&!checkScope(detected.kind))return [403,{error:'Library management permission is required.'}];
                adoptedKind=detected.kind;
              }else if(detected?.kind!==destKind){
                return [422,{error:libraryLabels[destKind]+' accepts matching files only.'}];
              }
            }
            if(name!==metadata.name)updateMetadata.run(seal(owner,client,transfer.id,row.size,{...metadata,name}),owner,transfer.id);
            unlinkFromFolder.run(fileId);
            if(dest)linkToFolder.run(fileId,dest);
            if(adoptedKind)setFolderKind(owner,client,dest,adoptedKind);
            if(oldFolder!==dest)resetIfEmptyLibrary(owner,client,oldFolder);
            return [200,{ok:true,...(adoptedKind?{folderKind:adoptedKind}:{})}];
          }
          if(dashboard){
            if(hasAccessInput(input))return [403,{error:'Only the application can set access.'}];
            const target=editTarget(owner,client,fileId);
            if(Array.isArray(target))return target;
            const name=fileName(input?.name);
            if(!name)return [422,{error:'Choose a valid file name.'}];
            const {row,transfer,metadata}=target;
            if(name!==metadata.name&&nameTaken(owner,client,folderForFile.get(fileId)?.folder??null,name,fileId)){
              return [409,{error:'An entry with this name already exists.'}];
            }
            updateMetadata.run(seal(owner,client,transfer.id,row.size,{...metadata,name}),owner,transfer.id);
            return [200,{ok:true}];
          }
          const row=file.get(owner,client,fileId,0);
          if(!row)return [404,hidden];
          const {transfer,metadata}=committed(row);
          const browseable=input?.browseable;
          const editable=input?.editable===undefined?(browseable&&metadata.editable===true):input.editable;
          const writable=input?.writable===undefined?(editable&&metadata.writable===true):input.writable;
          if(typeof writable!=='boolean'||(writable&&!editable)||typeof browseable!=='boolean'||typeof editable!=='boolean'||(editable&&!browseable)){
            return [422,{error:'Writable files must be Editable and Browseable.'}];
          }
          updateMetadata.run(seal(owner,client,transfer.id,row.size,{...metadata,browseable,editable,writable}),owner,transfer.id);
          setBrowseable.run(Number(browseable),fileId);
          return [200,{ok:true}];
        }
        if(!uploadId){
          transfers.purge();
          if(dashboard&&hasAccessInput(input))return [403,{error:'Only the application can set access.'}];
          if(dashboard&&input?.replace){
            const targetId=input?.replace;
            if(typeof targetId!=='string'||!uuid.test(targetId)||!Number.isSafeInteger(input.size)||input.size<0){
              return [422,{error:'Choose an existing file and replacement size.'}];
            }
            const target=writeTarget(owner,client,targetId);
            if(Array.isArray(target))return target;
            if(expectedReplacement&&target.transfer.id!==expectedReplacement)return [409,{error:"The original file changed. Refresh and retry."}];
            if(replacement.get(owner,client,targetId,Date.now()-uploadIdleMs))return [409,{error:'A replacement is already in progress.'}];
            if(Math.max(0,Math.max(1,input.size)-Math.max(1,target.row.size))>remaining(owner,client)){
              return [409,{error:'Storage quota exceeded.'}];
            }
            if(!hasDiskRoom())return [503,{error:'File storage temporarily unavailable.'}];
            const id=randomUUID();
            const metadata={...target.metadata,target:targetId,base:fingerprint(target.transfer)};
            transfers.begin.run(id,owner,targetId,Date.now(),input.size,seal(owner,client,id,input.size,metadata),client);
            return [201,{id,chunkSize:uploadChunkSize}];
          }
          const name=fileName(input?.name), size=input?.size;
          const {browseable,editable,writable}=dashboard?childAccess:{
            browseable:input?.browseable??false,editable:input?.editable===undefined?false:input.editable,writable:input?.writable??false
          };
          const targetFolder=input?.folder??null;
          if(targetFolder!==null&&(!uuid.test(targetFolder)||!folderTrail(owner,client,targetFolder))){
            if(!uuid.test(String(targetFolder)))return [422,{error:'Provide a file name, size, and valid visibility.'}];
            return [404,{error:'Folder unavailable.'}];
          }
          if(!name||!Number.isSafeInteger(size)||size<0||typeof browseable!=='boolean'||typeof editable!=='boolean'||editable&&!browseable||typeof writable!=='boolean'||writable&&!editable||(owner===serviceOwner&&browseable)){
            return [422,{error:'Provide a file name, size, and valid visibility.'}];
          }
          if(dashboard&&!locationWritable(owner,client,targetFolder))return locationDenied;
          if(dashboard&&nameTaken(owner,client,targetFolder,name))return [409,{error:'An entry with this name already exists.'}];
          const fKind=targetFolder?folderKindOf(owner,client,targetFolder):null;
          if(fKind==='photos'&&!(photoExtension(name)||videoExtension(name)))return [422,{error:'Choose a supported photo or video.'}];
          if(Math.max(1,size)>remaining(owner,client))return [409,{error:'Storage quota exceeded.'}];
          if(!hasDiskRoom())return [503,{error:'File storage temporarily unavailable.'}];
          const id=randomUUID();
          transfers.begin.run(id,owner,targetFolder,Date.now(),size,seal(owner,client,id,size,{name,browseable,editable,writable,...(dashboard?{accountUpload:true}:{}),...(targetFolder?{targetFolder}:{})}),client);
          return [201,{id,chunkSize:uploadChunkSize}];
        }
        const row=pending();
        if(!row)return dashboard?[403,{error:"This upload cannot be edited from the dashboard."}]:[404,hidden];
        if(dashboard&&open(row).target){
          const metadata=open(row);
          const target=writeTarget(owner,client,metadata.target);
          if(Array.isArray(target))return target;
          if(row.committed)return req.method==='POST'?[200,{id:target.row.id}]:[409,{error:'The replacement is already finished.'}];
          if(metadata.target!==row.folder||metadata.base!==fingerprint(target.transfer)){
            return [409,{error:'The original file changed. Start the replacement again.'}];
          }
          if(req.method==='PUT')return appendTransferChunk(transfers,row,input,hasDiskRoom);
          if(row.received!==row.size)return [409,{error:'Upload is incomplete.'}];
          if(remaining(owner,client)<0)return [409,{error:'Storage quota exceeded.'}];
          const parent=folderForFile.get(target.row.id)?.folder;
          const kind=folderKindOf(owner,client,parent);
          if(kind&&detectLibraryFile(transfers.read(row).next().value,target.metadata.name,kind)?.kind!==kind){
            return [422,{error:'The replacement must match the library type.'}];
          }
          // Preserve current app-controlled permissions even if metadata changed during upload.
          updateMetadata.run(seal(owner,client,row.id,row.size,{
            ...target.metadata,target:target.row.id
          }),owner,row.id);
          swap.run(row.id,row.size,target.row.id);
          transfers.complete.run(row.id);
          if(target.row.content_id){
            if(!retained(target.row.content_id))transfers.remove.run(owner,target.row.content_id);
          }else if(!retained(target.row.id)){
            clearChunks.run(target.row.id);
            digests.remove(target.row.id);
          }
          return [201,{id:target.row.id}];
        }
        const meta=open(row);
        const destFolder=meta.targetFolder??row.folder??null;
        if(!row.committed&&dashboard&&!locationWritable(owner,client,destFolder))return locationDenied;
        if(req.method==='PUT')return appendTransferChunk(transfers,row,input,hasDiskRoom);
        if(row.committed)return [200,{id:uploadId}];
        if(row.received!==row.size)return [409,{error:'Upload is incomplete.'}];
        if(dashboard&&nameTaken(owner,client,destFolder,meta.name))return [409,{error:'An entry with this name already exists.'}];
        const destKind=destFolder?folderKindOf(owner,client,destFolder):null;
        let adoptedKind=null;
        if(destKind){
          const detected=detectLibraryFile(transfers.read(row).next().value,meta.name,destKind);
          if(destKind==='library'){
            if(!detected)return [422,{error:'This file type is not supported inside a library.'}];
            if(!dashboard&&!checkScope(detected.kind))return [403,{error:'Library management permission is required.'}];
            adoptedKind=detected.kind;
          }else if(detected?.kind!==destKind){
            return [422,{error:destKind==='photos'?'Choose a supported photo or video.':libraryLabels[destKind]+' accepts matching files only.'}];
          }
        }
        if(remaining(owner,client)<0)return [409,{error:'Storage quota exceeded.'}];
        materialize.run(uploadId,client,owner,row.size,Date.now(),Number(meta.browseable));
        if(destFolder)linkToFolder.run(uploadId,destFolder);
        if(adoptedKind)setFolderKind(owner,client,destFolder,adoptedKind);
        transfers.complete.run(uploadId);
        return [201,{id:uploadId,...(adoptedKind?{folderKind:adoptedKind}:{}) }];
      });
      return respond(status,value);
    },
  };
}
