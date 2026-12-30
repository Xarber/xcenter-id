import {thumbnailWork} from './thumbnail-work.mjs';
import {selectedFriend} from './friend-directory.mjs';
import {reserveRender,busyRender} from './render-capacity.mjs';
import {thumbnail} from './library-thumbnail.mjs';
import {acceptsLibraryText,editableLibraryTextLimit,libraryTextDigest,supportsLibraryText} from './library-text.mjs';
import {lyricsLimit,openLyrics,parseLyrics} from './music-lyrics.mjs';
import {exportLibraryArchive,importLibraryArchive,libraryArchiveEntries,libraryArchiveLimit} from './library-archive.mjs';
import {wordPreview} from './office-library.mjs';
import {documentRequest,renderDocument,supportsDocument} from './document-renderer.mjs';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { statfsSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from './secure-database.mjs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {fileName as nameOf, readFileInput as readInput, fileDownloadHeaders} from './file-input.mjs';
import {appendTransferChunk, authorizedChunks, mediaHeaders, mediaRange, openFileTransfers, uploadChunkSize} from './file-transfers.mjs';
import {openFileDigests} from './file-digests.mjs';
import {fileRevision,openUserFileIndex} from './user-file-index.mjs';
import {ensureFileInventory} from './user-file-inventory.mjs';
import {serviceWriteBatch} from './service-write-batch.mjs';
import {fileListRepairs,FileListBusy} from './file-list-repairs.mjs';
import {setImmediate as yieldToIO} from 'node:timers/promises';
import {openSecureFolders} from './secure-folders.mjs';
import {photoMetadata} from './photo-metadata.mjs';
import {photoRendition} from './photo-rendition.mjs';
import {photoExtension,videoExtension,mediaType} from './photo-library.mjs';
import {allLibraryManageScopes,appPackageDetails,appPackagePreviewLimit,detectLibraryFile,folderConversionTarget,isLibraryKind,libraryLabels,libraryManageScope,libraryMarker,parseFolderSuffix,parseLibraryMarker,readZipDirectory,scopeForLibraryOperation} from './libraries.mjs';
import {processMedia} from './media-rendition.mjs';
import {
  readAudioMetadata,
  audioMetadataLimit
} from './audio-metadata.mjs';
import {createFinderAccess} from './finder-access.mjs';

const fileLimit = 2 * 1024 * 1024;
const storageLimit = 10 * 1024 * 1024;
const fileId = /^[0-9a-f]{8}-[0-9a-f-]{27}$/;
export function createAccountFiles({ database, key, accounts, origin, friends, usage = () => ({}), appContainers = () => [], fileAccess, lyricsCatalog, secureFoldersEnabled=()=>true, diskStats=statfsSync }) {
  if (!key || key.length !== 32) return null;
  const db = new DatabaseSync(database);
  db.exec(`PRAGMA busy_timeout = 3000; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS user_files(id TEXT PRIMARY KEY,owner TEXT NOT NULL,created INTEGER NOT NULL,
        size INTEGER NOT NULL,envelope BLOB NOT NULL) STRICT;
    CREATE INDEX IF NOT EXISTS user_files_owner ON user_files(owner,created);
    CREATE TABLE IF NOT EXISTS user_photo_favorites(file TEXT PRIMARY KEY REFERENCES user_files(id) ON DELETE CASCADE) STRICT;
    CREATE TABLE IF NOT EXISTS user_music_favorites(file TEXT PRIMARY KEY REFERENCES user_files(id) ON DELETE CASCADE) STRICT;
    CREATE TABLE IF NOT EXISTS user_folders(
      id TEXT PRIMARY KEY,owner TEXT NOT NULL,parent TEXT REFERENCES user_folders(id),
      created INTEGER NOT NULL,size INTEGER NOT NULL DEFAULT 0,envelope BLOB NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS user_folders_children ON user_folders(owner,parent);
    CREATE TABLE IF NOT EXISTS user_library_imports(
      upload TEXT PRIMARY KEY,owner TEXT NOT NULL,folder TEXT NOT NULL REFERENCES user_folders(id) ON DELETE CASCADE
    ) STRICT;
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
  // Dedicated upload-only credentials for the iOS
  // share extension. Persist hashes, never raw credentials.
  db.exec(`CREATE TABLE IF NOT EXISTS share_upload_grants(
    digest TEXT PRIMARY KEY,
    owner TEXT NOT NULL,
    session TEXT NOT NULL,
    expires INTEGER NOT NULL,
    UNIQUE(owner,session)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS share_upload_expiry ON share_upload_grants(expires);`);

  const shareUploadGrant=db.prepare(
    'SELECT * FROM share_upload_grants WHERE digest=?'
  );

  const storeShareUploadGrant=db.prepare(
    'INSERT INTO share_upload_grants VALUES(?,?,?,?)'
  );

  const renewShareUploadGrant=db.prepare(
    'UPDATE share_upload_grants SET expires=? WHERE digest=?'
  );

  const revokeShareUploadGrant=db.prepare(
    'DELETE FROM share_upload_grants WHERE owner=? AND session=?'
  );

  const removeOwnerShareUploadGrants=db.prepare(
    'DELETE FROM share_upload_grants WHERE owner=?'
  );

  const pruneShareUploadGrants=db.prepare(
    'DELETE FROM share_upload_grants WHERE expires<=?'
  );

  const secure=openSecureFolders({db,key,origin,accounts,protectContents:(owner,folder)=>
    clearFolderShares.run(owner,JSON.stringify(subtree.all(owner,folder,owner).map(row=>row.id)))});
  const transfers=openFileTransfers(db,key);
  const lyrics=openLyrics(db,key);
  const headroom=()=>{
    if(database===':memory:')return Infinity;
    try{const status=diskStats(dirname(database));return status.bavail*status.bsize-256*1024**2;}
    catch{return -1;}
  };
  const hasDiskRoom=(extra=0)=>headroom()>=extra;
  const dashboardUploads=serviceWriteBatch(db);
  const digests=openFileDigests(db,key,'user_files',hasDiskRoom);
  const indexed=ensureFileInventory(db,hasDiskRoom);
  const subtree=db.prepare(`WITH RECURSIVE tree(id,depth) AS (
    SELECT id,1 FROM user_folders WHERE owner=? AND id=? UNION ALL
    SELECT f.id,t.depth+1 FROM tree t CROSS JOIN user_folders f ON f.parent=t.id WHERE f.owner=? AND t.depth<8
  ) SELECT id FROM tree ORDER BY depth DESC`);
  const folderSizes=db.prepare(`WITH RECURSIVE tree(root,id,depth) AS (
    SELECT id,id,1 FROM user_folders WHERE owner=? AND parent IS ? AND (?=0 OR id NOT IN (SELECT folder FROM secure_folders))
    UNION ALL
    SELECT t.root,f.id,t.depth+1 FROM tree t CROSS JOIN user_folders f ON f.parent=t.id WHERE f.owner=? AND t.depth<8
      AND NOT EXISTS(SELECT 1 FROM secure_folders s WHERE s.folder=f.id AND (?=1 OR s.hidden_key IS NOT NULL))
  ) SELECT tree.root,total(files.${indexed?'bytes':'size'}) AS size FROM tree
    ${indexed?'LEFT JOIN user_folder_totals files ON files.folder=tree.id AND files.owner=?':
      'LEFT JOIN user_file_folders link ON link.folder=tree.id LEFT JOIN user_files files ON files.id=link.file AND files.owner=?'}
    GROUP BY tree.root`);
  const subtreeTransfers=db.prepare(`DELETE FROM file_transfers WHERE owner=? AND (
    (committed=0 AND folder IN (SELECT value FROM json_each(?))) OR
    id IN (SELECT file FROM user_file_folders WHERE folder IN (SELECT value FROM json_each(?)))
  )`);
  const subtreeFiles=db.prepare(`DELETE FROM user_files WHERE owner=? AND id IN
    (SELECT file FROM user_file_folders WHERE folder IN (SELECT value FROM json_each(?)))`);
  const folderHeight=db.prepare(`WITH RECURSIVE tree(id,depth) AS (
    SELECT id,1 FROM user_folders WHERE owner=? AND id=? UNION ALL
    SELECT f.id,t.depth+1 FROM tree t CROSS JOIN user_folders f ON f.parent=t.id WHERE f.owner=? AND t.depth<=8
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
    UNION SELECT f.id FROM tree t CROSS JOIN user_folders f ON t.id=f.parent WHERE f.owner=?
  ) SELECT total(${indexed?'files.charged':'max(1,files.size)'}) AS bytes FROM tree
    ${indexed?'CROSS JOIN user_folder_totals files ON files.folder=tree.id AND files.owner=?':
      'CROSS JOIN user_file_folders link ON link.folder=tree.id CROSS JOIN user_files files ON files.id=link.file AND files.owner=?'}`);
  const removeOwnedShares=db.prepare('DELETE FROM user_file_shares WHERE owner=? OR recipient=?');
  const detachOwnedFolders=db.prepare('UPDATE user_folders SET parent=NULL WHERE owner=?');
  const removeOwnedFolders=db.prepare('DELETE FROM user_folders WHERE owner=?');
  const forFolder=db.prepare(`SELECT f.id,f.size FROM user_file_folders l CROSS JOIN user_files f ON f.id=l.file
    WHERE f.owner=? AND l.folder=? ORDER BY f.created DESC,f.id LIMIT ?`);
  const children = db.prepare('SELECT * FROM user_folders WHERE owner=? AND parent IS ? ORDER BY created,id');
  const folderById = db.prepare('SELECT * FROM user_folders WHERE owner=? AND id=?');
  const folderCount = db.prepare('SELECT count(*) AS total FROM user_folders WHERE owner=?');
  const fileTotal = db.prepare('SELECT 1 FROM user_file_folders JOIN user_files ON user_files.id=file WHERE folder=? LIMIT 1');
  const folderInsert = db.prepare('INSERT INTO user_folders(id,owner,parent,created,envelope) VALUES (?,?,?,?,?)');
  const folderRemove = db.prepare('DELETE FROM user_folders WHERE owner=? AND id=?');
  const clearOrphans = db.prepare('DELETE FROM user_file_folders WHERE folder=? AND NOT EXISTS(SELECT 1 FROM user_files WHERE id=file)');
  const pendingTransferForFolder = db.prepare('SELECT 1 FROM file_transfers WHERE owner=? AND folder=? AND committed=0 LIMIT 1');
  const linkFile = db.prepare('INSERT INTO user_file_folders VALUES (?,?)');
  const select = db.prepare('SELECT * FROM user_files WHERE owner=? AND id=?');
  const count=db.prepare(indexed?
    'SELECT coalesce(sum(charged),0) AS bytes,coalesce(sum(files),0) AS total FROM user_folder_totals WHERE owner=?':
    'SELECT total(max(1,size)) AS bytes,count(*) AS total FROM user_files WHERE owner=?');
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
    const envelope = Buffer.from(row.envelope.buffer,row.envelope.byteOffset,row.envelope.byteLength);
    const cipher = createDecipheriv('aes-256-gcm',key,envelope.subarray(0,12));
    cipher.setAAD(aad(row.owner,row.id,row.size));
    cipher.setAuthTag(envelope.subarray(12,28));
    const body=cipher.update(envelope.subarray(28));
    // Authenticate before reading even the name. GCM normally has no tail.
    const tail=cipher.final();
    const plain=tail.length?Buffer.concat([body,tail]):body;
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
    const prefix=cipher.update(Buffer.concat([length,filename]));
    const encrypted=cipher.update(bytes);
    const tail=cipher.final();
    return Buffer.concat([nonce,cipher.getAuthTag(),prefix,encrypted,tail]);
  }
  function folderKindOf(owner,id){
    const row=id&&folderById.get(owner,id);
    return row?parseLibraryMarker(unpack(row,true).data):null;
  }
  function isPhotoFolder(owner,id){
    return folderKindOf(owner,id)==='photos';
  }

  function supportsLibraryFavorites(kind){
    return isLibraryKind(kind)&&kind!=='library';
  }

  // Each favorite belongs to one actual library membership.
  // Legacy Photo and Music tables are retained for existing
  // clients and previous runtime compatibility.

  db.exec('BEGIN IMMEDIATE');

  try{
    const alreadyMigrated=!!db.prepare(
      "SELECT 1 FROM sqlite_master WHERE type='table' AND name='user_library_favorites'"
    ).get();

    db.exec(`
      CREATE UNIQUE INDEX IF NOT EXISTS user_file_membership
        ON user_file_folders(file,folder);

      CREATE TABLE IF NOT EXISTS user_library_favorites(
        owner TEXT NOT NULL,
        library TEXT NOT NULL,
        file TEXT NOT NULL,
        kind TEXT NOT NULL,
        PRIMARY KEY(owner,library,file),
        FOREIGN KEY(file,library)
          REFERENCES user_file_folders(file,folder)
          ON DELETE CASCADE
      ) STRICT;

      CREATE INDEX IF NOT EXISTS user_library_favorites_file
        ON user_library_favorites(file);
    `);

    if(!alreadyMigrated){
      const insertFavorite=db.prepare(
        'INSERT OR IGNORE INTO user_library_favorites VALUES(?,?,?,?)'
      );

      for(const [kind,table] of [
        ['photos','user_photo_favorites'],
        ['music','user_music_favorites']
      ]){
        const entries=db.prepare(`
          SELECT f.owner,f.id,link.folder
          FROM ${table} favorite
          JOIN user_files f ON f.id=favorite.file
          JOIN user_file_folders link ON link.file=f.id
          JOIN user_folders folder
            ON folder.id=link.folder AND folder.owner=f.owner
        `).all();

        for(const entry of entries){
          if(folderKindOf(entry.owner,entry.folder)!==kind)
            continue;

          insertFavorite.run(
            entry.owner,entry.folder,entry.id,kind
          );
        }
      }
    }

    // Mirror legacy favorite writes into the new membership
    // table. This also handles older runtime favorite
    // mutations if production is temporarily rolled back.

    for(const [kind,table] of [
      ['photos','user_photo_favorites'],
      ['music','user_music_favorites']
    ]){
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS ${table}_membership_insert
        AFTER INSERT ON ${table}
        BEGIN
          INSERT OR IGNORE INTO user_library_favorites(
            owner,library,file,kind
          )
          SELECT f.owner,link.folder,f.id,'${kind}'
          FROM user_files f
          JOIN user_file_folders link ON link.file=f.id
          JOIN user_folders folder
            ON folder.id=link.folder AND folder.owner=f.owner
          WHERE f.id=NEW.file;
        END;

        CREATE TRIGGER IF NOT EXISTS ${table}_membership_delete
        AFTER DELETE ON ${table}
        BEGIN
          DELETE FROM user_library_favorites
          WHERE file=OLD.file AND kind='${kind}';
        END;
      `);
    }

    db.exec(`
      CREATE TRIGGER IF NOT EXISTS user_favorite_membership_removed
      AFTER DELETE ON user_file_folders
      BEGIN
        DELETE FROM user_library_favorites
        WHERE file=OLD.file AND library=OLD.folder;

        DELETE FROM user_photo_favorites WHERE file=OLD.file;
        DELETE FROM user_music_favorites WHERE file=OLD.file;
      END;
    `);

    db.exec('COMMIT');
  }catch(error){
    db.exec('ROLLBACK');
    throw error;
  }

  const fileIndex=openUserFileIndex(db,key,hasDiskRoom,indexed);
  const getLibraryFavorite=db.prepare(`
    SELECT 1 FROM user_library_favorites
    WHERE owner=? AND library=? AND file=? AND kind=?
  `);

  const insertLibraryFavorite=db.prepare(`
    INSERT OR IGNORE INTO user_library_favorites
      (owner,library,file,kind)
    VALUES(?,?,?,?)
  `);

  const removeLibraryFavorite=db.prepare(`
    DELETE FROM user_library_favorites
    WHERE owner=? AND library=? AND file=?
  `);

  function clearLibraryFavorites(owner,library){
    for(const table of [
      'user_photo_favorites',
      'user_music_favorites'
    ]){
      db.prepare(`
        DELETE FROM ${table}
        WHERE file IN (
          SELECT f.id FROM user_files f
          JOIN user_file_folders link ON link.file=f.id
          WHERE f.owner=? AND link.folder=?
        )
      `).run(owner,library);
    }

    db.prepare(`
      DELETE FROM user_library_favorites
      WHERE owner=? AND library=?
    `).run(owner,library);
  }

  function setFolderKind(owner,id,kind){
    const row=id&&folderById.get(owner,id);
    if(!row)return;

    const previousKind=folderKindOf(owner,id);

    if(
      supportsLibraryFavorites(previousKind)&&
      previousKind!==kind
    ){
      clearLibraryFavorites(owner,id);
    }
    db.prepare('UPDATE user_folders SET envelope=? WHERE owner=? AND id=?').run(pack(owner,id,unpack(row,false).name,libraryMarker(kind),row.size),owner,id);
  }
  function resetIfEmptyLibrary(owner,folderId){
    if(!folderId)return;
    const kind=folderKindOf(owner,folderId);
    if(kind&&kind!=='library'&&!fileTotal.get(folderId)&&!pendingTransferForFolder.get(owner,folderId)){
      setFolderKind(owner,folderId,'library');
    }
  }
  function firstBytes(row){
    const transfer=transfers.byId.get(row.owner,row.id);
    return transfer?.committed?transfers.read(transfer).next().value:unpack(row,true).data;
  }
  // Capture the original folder as well as the encrypted revision before a request waits.
  function watchFile(row){
    const original=revision(row);
    return ()=>{
      const current=select.get(row.owner,row.id);
      return !!current&&revision(current)===original;
    };
  }
  async function renderSource(row,res){
    const transfer=transfers.byId.get(row.owner,row.id);
    return transfer?.committed?transfers.readForRendering(transfer,res):unpack(row,true).data;
  }
  const previewBusy=res=>busyRender(res,(status,data)=>json(res,status,data));
  const thumbnails=thumbnailWork();
  async function renderRendition(row,kind,full,signal){
    const transfer=transfers.byId.get(row.owner,row.id);
    // Legacy files store bytes beside the name. Open that envelope only once.
    const {name,data}=unpack(row,!transfer?.committed);
    const head=data??transfers.read(transfer).next().value;
    const source=()=>data??transfers.readForRendering(transfer,signal);
    if(kind==='photos'){
      const type=mediaType(head,name);
      const video=type?.startsWith('video/');
      if(!video&&row.size>32*1024**2)throw Error('Photo too large.');
      const original=await source();
      const result=video?await processMedia(original,{kind:'preview',full},type):null;
      const content=result?.bytes??await photoRendition(original,full);
      const details=video?{duration:result.duration,mediaType:type}:full?await photoMetadata(original):{};
      return {preview:content.toString('base64'),...details};
    }
    const detected=detectLibraryFile(head,name,kind);
    if(detected?.kind!==kind)return;
    const bytes=await source();
    const image=supportsDocument(kind)?await renderDocument(bytes,{kind,name,thumb:true,mime:detected.mime},signal):
      await thumbnail(bytes,name,kind,detected.mime);
    if(image)return {preview:image.toString('base64')};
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

  const unchangedFile=db.prepare('SELECT 1 FROM user_files WHERE owner=? AND id=? AND size=? AND created=? AND envelope=?');
  const coldMember=db.prepare(`SELECT f.* FROM user_files f
    LEFT JOIN user_file_folders l ON l.file=f.id
    WHERE f.owner=? AND f.id=? AND f.size=? AND l.folder IS ?
    AND NOT EXISTS(SELECT 1 FROM user_file_index x WHERE x.file=f.id)`);
  // Reserve extra headroom for the sealed projections and SQLite pages.
  // Repairs recheck after each yield, before the next 32 files / 1 MiB.
  const canIndexBatch=()=>hasDiskRoom(1024*1024);
  const prepareListing=fileListRepairs({index:fileIndex,transaction,describe,mayPersist:canIndexBatch,
    inline(owner,id,size,folder,transient){
      const row=coldMember.get(owner,id,size,folder);
      if(!row)return true;
      if(transfers.byId.get(owner,id)?.committed)return false;
      const {name,data}=unpack(row,true);
      indexInline(row,folder,name,data,transient);
      return true;
    }
  });
  function indexInline(row,folder,name,data,transient){
    const sha256=digests.inline(row,data);
    if(sha256)indexFile(row,folder,name,sha256,data,transient,{reserved:true});
  }
  function indexFile(row,folder,name,sha256,first,transient,budget){
    const libraryKind=detectLibraryFile(first,name)?.kind??null;
    fileIndex.save(row,folder,{name,sha256,libraryKind,revision:fileRevision(row,folder)},transient,budget);
  }
  async function describe(owner,id,folder=undefined,transient) {
    const row=select.get(owner,id);
    if(!row)return null;
    const transfer=transfers.byId.get(owner,id);
    const sameContent=()=>!!unchangedFile.get(owner,id,row.size,row.created,row.envelope);
    const {data,...entry}=unpack(row,!transfer?.committed);
    let first=data;
    function* contents(){
      if(!transfer?.committed){yield data;return;}
      for(const chunk of transfers.read(transfer)){
        first??=chunk;
        yield chunk;
      }
    }
    const sha256=await digests.get(row,contents,sameContent);
    if(!sha256||!sameContent())return null;
    if(folder!==undefined)indexFile(row,folder,entry.name,sha256,first??firstBytes(row),transient);
    return {...entry,sha256};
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

  async function download(res,row,allowed) {
    const transfer=transfers.byId.get(row.owner,row.id);
    const file=unpack(row,!transfer?.committed);
    res.writeHead(200,fileDownloadHeaders(file.name,row.size));
    if(transfer?.committed){
      try{await pipeline(Readable.from(authorizedChunks(transfers.read(transfer),allowed)),res);}
      catch{res.destroy();}
    }else res.end(file.data);
  }


  async function audioPreviewMetadata(res,row,authorized,guard,lyricsOnly=false,catalogMode=false){
    const detected=detectLibraryFile(
      firstBytes(row),
      unpack(row,false).name
    );

    if(!detected||!['music','recordings'].includes(detected.kind))
      return json(res,415,{error:'Audio metadata unavailable.'});

    const catalog=lyricsOnly&&lyricsCatalog&&!protectedFile(row.owner,row.id)?lyricsCatalog.provider:undefined;
    if(catalogMode&&!catalog)return json(res,404,{error:'Lyrics catalog unavailable.'});
    if(row.size>audioMetadataLimit)
      return json(res,200,lyricsOnly?{lyrics:null}:{});

    const unchanged=watchFile(row);
    const release=await reserveRender(row,res);
    if(!release)return previewBusy(res);

    try{
      if(!await authorized()||guard()||!unchanged())
        return json(res,404,{error:'File unavailable.'});

      const original=await renderSource(row,res);

      const metadata=await readAudioMetadata(
        original,
        detected.mime,
        detected.kind==='music'&&!lyricsOnly,
        lyricsOnly
      ).catch(()=>({}));

      release();
      if(!await authorized()||guard()||!unchanged())
        return json(res,404,{error:'File unavailable.'});

      if(catalogMode){
        try{
          const document=await lyricsCatalog.lookup(metadata);
          if(!await authorized()||guard()||protectedFile(row.owner,row.id)||!unchanged())
            return json(res,404,{error:'File unavailable.'});
          return json(res,200,{lyrics:document,catalog});
        }catch{return json(res,503,{error:'Lyrics catalog temporarily unavailable.'});}
      }
      if(lyricsOnly){
        let document=null;
        if(metadata.lyrics){
          try{document={...parseLyrics(metadata.lyrics,'auto'),source:'embedded'};}catch{}
        }
        return json(res,200,{lyrics:document,...(catalog?{catalog}:{})});
      }
      return json(res,200,metadata);
    }finally{
      release();
    }
  }

  async function textPreview(res,row,authorized,guard,kind){
    const name=unpack(row,false).name;
    const detected=detectLibraryFile(firstBytes(row),name,kind);
    if(!detected||!supportsLibraryText(detected.kind,name))return json(res,415,{error:'Text preview unavailable.'});
    if(row.size>2*1024*1024)return json(res,422,{error:'Text file exceeds 2 MB preview limit.'});
    const transfer=transfers.byId.get(row.owner,row.id);
    const content=transfer?.committed?Buffer.concat([...transfers.read(transfer)]):unpack(row,true).data;
    if(!await authorized()||guard())return json(res,404,{error:'File unavailable.'});
    return json(res,200,{content:content.toString('utf8'),mime:detected.mime,kind:detected.kind,sha256:libraryTextDigest(content)});
  }

  async function zipPreview(res,row,authorized,guard){
    const detected=detectLibraryFile(firstBytes(row),unpack(row,false).name,'zip');
    if(detected?.kind!=='zip')return json(res,415,{error:'ZIP preview unavailable.'});
    if(row.size>256*1024*1024)return json(res,422,{error:'ZIP archives over 256 MB cannot be previewed.'});
    const transfer=transfers.byId.get(row.owner,row.id);
    const content=transfer?.committed?Buffer.concat([...transfers.read(transfer)]):unpack(row,true).data;
    if(!await authorized()||guard())return json(res,404,{error:'File unavailable.'});
    const directory=readZipDirectory(content);
    if(directory.error)return json(res,422,{error:directory.error});
    return json(res,200,{...directory,name:unpack(row,false).name,documentText:wordPreview(content,unpack(row,false).name)});
  }

  // Ephemeral, video-only receiver capabilities.
  // Never persist account tokens or playback secrets.

  const airplayGrants=new Map();
  const airplayLifetime=2*60*60*1000;
  const airplayLimit=1024;

  const airplayStreamLimit=32;

  let activeAirplayStreams=0;

  const playbackDigest=value=>
    createHash('sha256').update(value).digest('hex');

  function pruneAirplay(){
    const now=Date.now();

    for(const [key,grant] of airplayGrants){
      if(grant.expires<=now||
         !accounts.sessionActive?.(
           grant.owner,grant.session
         )){
        airplayGrants.delete(key);
      }
    }
  }

  function airplayCandidate(owner,id){
    const row=select.get(owner,id);

    if(!row||protectedFile(owner,id))
      return null;

    if(folderKindOf(
      owner,folderForFile.get(id)?.folder
    )!=='photos')return null;
    return row;
  }

  function videoForAirplay(owner,id){
    const row=airplayCandidate(owner,id);
    if(!row)return null;
    const detected=detectLibraryFile(
      firstBytes(row),
      unpack(row,false).name
    );

    return detected?.mime?.startsWith('video/')
      ?row:null;
  }

  async function receiveAirplay(req,res,path){
    const prefix='/airplay-media/';

    const capability=path.startsWith(prefix)
      ?path.slice(prefix.length)
      :'';

    const validCapability=
      /^[A-Za-z0-9_-]{43}$/.test(capability);

    res.setHeader('Referrer-Policy','no-referrer');

    if(!validCapability||req.url!==path)
      return json(res,404,{error:'Media unavailable.'});

    if(!['GET','HEAD'].includes(req.method))
      return json(res,405,{error:'Method unavailable.'});

    const key=playbackDigest(capability);
    const grant=airplayGrants.get(key);

    const authorized=()=>{
      if(!grant||
         airplayGrants.get(key)!==grant||
         grant.expires<=Date.now()||
         !accounts.sessionActive?.(
           grant.owner,grant.session
         ))return false;

      const current=airplayCandidate(
        grant.owner,grant.id
      );

      return !!current&&
        revision(current)===grant.revision;
    };

    if(!authorized()){
      airplayGrants.delete(key);
      return json(res,404,{error:'Media unavailable.'});
    }

    if(grant.active>=6||
       activeAirplayStreams>=airplayStreamLimit){
      res.setHeader('Retry-After','1');
      return json(res,429,{error:'Media temporarily busy.'});
    }

    const row=select.get(grant.owner,grant.id);

    grant.active++;
    activeAirplayStreams++;

    try{
      await streamMedia(
        req,res,row,
        authorized,
        ()=>false
      );
    }finally{
      grant.active--;
      activeAirplayStreams--;
    }
  }

  async function streamMedia(req,res,row,authorized,guard,identified){
    const detected=identified??detectLibraryFile(firstBytes(row),unpack(row,false).name);
    const type=detected?.mime;
    if(!detected||(!['music','recordings','pdfs'].includes(detected.kind)&&!(detected.kind==='photos'&&(type?.startsWith('video/')||type==='image/gif')))){
      return json(res,415,{error:'Media playback unavailable.'});
    }
    const range=mediaRange(req.headers.range,row.size);
    if(!range){
      res.writeHead(416,{'Content-Range':'bytes */'+row.size,'Cache-Control':'no-store'});return res.end();
    }
    const allowed=async()=>await authorized()&&!guard();
    if(!await allowed())return json(res,404,{error:'Media unavailable.'});
    res.writeHead(range.status,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...mediaHeaders(type,row.size,range)});
    if(req.method==='HEAD')return res.end();

    const transfer=transfers.byId.get(row.owner,row.id);
    const chunks=transfer?.committed?transfers.read(transfer,range.start,range.end)
      :[unpack(row,true).data.subarray(range.start,range.end)];
    try{await pipeline(Readable.from(authorizedChunks(chunks,allowed)),res);}catch{res.destroy();}
  }

  function transaction(work){
    db.exec('BEGIN IMMEDIATE');
    try{
      const result=work();
      db.exec('COMMIT');
      return result;
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  const availableCapacity=owner=>(accounts.storageCapacity?.(owner)??storageLimit)
    -count.get(owner).bytes-transfers.reserved(owner)-Object.values(usage(owner)).reduce((sum,value)=>sum+value,0);
  const remaining=owner=>Math.max(0,availableCapacity(owner));
  function destination(owner,folder){
    return folder===null?[]:typeof folder==='string'&&fileId.test(folder)?ancestry(owner,folder):null;
  }
  const finder=createFinderAccess({secure,accounts,trail:ancestry,folderName:(owner,id)=>unpack(folderById.get(owner,id),false).name});
  const revision=row=>fileRevision(row,row.parent??folderForFile.get(row.id)?.folder??null);
  function matching(owner,folder,name,except,mount){
    const folded=name.normalize('NFC').toLowerCase();
    const matches=value=>value.normalize('NFC').toLowerCase()===folded;
    const directory=children.all(owner,folder).find(row=>row.id!==except&&
      (!secure.lock(owner,row.id)?.hidden_key||secure.canReveal(mount.identity,row.id))&&matches(unpack(row,false).name));
    return directory??fileIndex.findName(owner,folder,except,matches,id=>unpack(select.get(owner,id),false).name);
  }
  const finderUploadBatchSize=4;
  const libraryImport=db.prepare('SELECT folder FROM user_library_imports WHERE upload=? AND owner=?');
  const recordLibraryImport=db.prepare('INSERT INTO user_library_imports VALUES(?,?,?)');
  const isArchive=name=>/\.library$/i.test(name);
  const ordinaryFolder=(owner,folder)=>ancestry(owner,folder)?.every(id=>!secure.lock(owner,id));
  function readFileBytes(row){
    const stored=transfers.byId.get(row.owner,row.id);
    return stored?.committed?Buffer.concat([...transfers.read(stored)]):unpack(row,true).data;
  }
  // Keep the entry/byte cap and content selection on one consistent
  // snapshot. Do not retain a database lock during ZIP assembly or delivery.
  function librarySnapshot(owner,id){
    db.exec('BEGIN');
    try{
      const folder=folderById.get(owner,id),kind=folderKindOf(owner,id);
      if(!folder||!isLibraryKind(kind)||!ordinaryFolder(owner,id)||children.get(owner,id))return null;
      const rows=forFolder.all(owner,id,libraryArchiveEntries+1);
      if(rows.length>libraryArchiveEntries||rows.reduce((total,row)=>total+row.size,0)>libraryArchiveLimit)
        return {tooLarge:true};
      const files=rows.map(({id:file})=>{
        const row=select.get(owner,file);
        const {name}=unpack(row,false);
        return {name,data:readFileBytes(row),favorite:!!getLibraryFavorite.get(owner,id,file,kind)};
      });
      return {name:unpack(folder,false).name,kind,files};
    }finally{db.exec('ROLLBACK');}
  }
  function importIntoFolder(owner,folder,bytes,filename,credit=0,folderId=randomUUID()){
    const name=nameOf(filename.slice(0,-'.library'.length));
    if(!name)return [422,{error:'Choose a valid library filename.'}];
    if(folderKindOf(owner,folder)||!ordinaryFolder(owner,folder))return [422,{error:'Import into an ordinary folder.'}];
    let archive;
    try{archive=importLibraryArchive(bytes);}
    catch{return [422,{error:'Invalid .library archive or archive limit exceeded.'}];}
    const matches=value=>value.toLowerCase()===name.toLowerCase();
    if(children.all(owner,folder).some(row=>matches(unpack(row,false).name))||
      fileIndex.findName(owner,folder,null,matches,id=>unpack(select.get(owner,id),false).name)||
      folderCount.get(owner).total>=100||destination(owner,folder).length>=8)
      return [409,{error:'A library with this name exists or the folder limit was reached.'}];
    if(archive.size>availableCapacity(owner)+credit||!hasDiskRoom())return [409,{error:'There is insufficient space for this library.'}];
    const id=folderId;
    folderInsert.run(id,owner,folder,Date.now(),pack(owner,id,name,libraryMarker(archive.kind),0));
    for(const entry of archive.files){
      const file=randomUUID();
      insert.run(file,owner,Date.now(),entry.data.length,pack(owner,file,entry.name,entry.data));
      linkFile.run(file,id);
      if(entry.favorite&&supportsLibraryFavorites(archive.kind)){
        insertLibraryFavorite.run(owner,id,file,archive.kind);
        if(archive.kind==='photos')db.prepare('INSERT INTO user_photo_favorites VALUES(?)').run(file);
        if(archive.kind==='music')db.prepare('INSERT INTO user_music_favorites VALUES(?)').run(file);
      }
    }
    return [201,{id,imported:archive.files.length,kind:archive.kind}];
  }

  async function upload(req,res,owner,id,client,authorized,folderAccess,fileAccess,mount,delegatedScopes=null,shareOnly=false){
    const canImport=!delegatedScopes&&!shareOnly;
    const receipt=mount?client+'/'+id:id;
    if(id&&['GET','DELETE'].includes(req.method)){
      if(canImport&&req.method==='GET'){
        const previous=libraryImport.get(receipt,owner);
        if(previous&&!folderAccess(previous.folder))
          return json(res,200,{id,committed:true,folder:previous.folder});
      }
      const row=transfers.byId.get(owner,id);
      if(!row||row.client!==client||transfers.isExpired(row)||
        (row.committed?fileAccess(id):folderAccess(row.folder)))return json(res,404,{error:'Upload unavailable.'});
      if(req.method==='GET')return json(res,200,{id,size:row.size,received:row.received,chunkSize:uploadChunkSize,committed:!!row.committed});
      if(shareOnly&&row.committed)
        return json(res,409,{error:'This upload is already saved.'});

      transfers.cancel.run(owner,id);
      return json(res,200,{ok:true});
    }
    if(!['POST','PUT'].includes(req.method)||!req.headers['content-type']?.startsWith('application/json')){
      return json(res,405,{error:'Method unavailable.'});
    }
    let input;
    try{
      const base64Bytes=Math.ceil(uploadChunkSize/3)*4;
      // Foundation can escape each base64 slash as \/. Count the
      // worst-case JSON representation while keeping decoded chunks bounded.
      const maximumBody=req.method==='PUT'
        ?base64Bytes*(mount?finderUploadBatchSize:shareOnly?2:1)+4096
        :4096;

      input=await readInput(req,maximumBody);
    }
    catch{return json(res,422,{error:'Invalid upload request.'});}
    if(!await authorized())return json(res,403,{error:'Your upload authorization is no longer active.'});
    if(shareOnly){
      const allowed=!id
        ?['name','size','folder']
        :req.method==='PUT'
          ?['position','content']
          :[];

      if(!input||typeof input!=='object'||
         Array.isArray(input)||
         Object.keys(input).some(key=>!allowed.includes(key)))
        return json(res,422,{error:'Invalid share upload request.'});

      if(!id&&input.size>512*1024*1024)
        return json(res,413,{error:'Shared file exceeds the 512 MB limit.'});
    }

    const firstParty=!mount&&canImport;
    if(input?.queuedOwner!==undefined){
      if(!firstParty||input.queuedOwner!==owner)return json(res,403,{error:'Upload account changed.'});
      const destination=id?transfers.byId.get(owner,id)?.folder:input.folder;
      const chain=ancestry(owner,destination);
      if(!chain||chain.some(folder=>secure.lock(owner,folder)))return json(res,403,{error:'Offline upload destination unavailable.'});
    }
    const [status,result]=transaction(()=>{
      if(!id&&req.method==='POST'){
        transfers.purge();
        const name=nameOf(input?.name);
        const size=input?.size;
        const folder=input?.folder??null;
        if(!name||!Number.isSafeInteger(size)||size<0)return [422,{error:'Choose a valid file.'}];
        if(folderAccess(folder))return [404,{error:'Folder unavailable.'}];
        const folderKind=folder?folderKindOf(owner,folder):null;
        if(canImport&&isArchive(name)&&!folderKind&&size>libraryArchiveLimit)
          return [413,{error:'The library archive exceeds 32 MiB.'}];
        if(delegatedScopes){
          if(folderKind==='library'&&!allLibraryManageScopes.some(s=>delegatedScopes.has(s))&&!delegatedScopes.has('files_write'))return [403,{error:'Library management permission is required.'}];
          if(folderKind&&folderKind!=='library'&&!delegatedScopes.has('files_write')&&!scopeForLibraryOperation(delegatedScopes,folderKind))return [403,{error:'File write or library management permission is required.'}];
          if(!folderKind&&!delegatedScopes.has('files_write'))return [403,{error:'Read and write account files permission is required.'}];
        }
        if(folderKind==='photos'&&!(photoExtension(name)||videoExtension(name)))return [422,{error:'Choose a supported photo or video.'}];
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
        return [201,{
          id:next,
          chunkSize:uploadChunkSize,
          ...(mount?{maxBatchChunks:finderUploadBatchSize}:{})
        }];
      }
      if(canImport&&id&&req.method==='POST'){
        const previous=libraryImport.get(receipt,owner);
        if(previous&&!folderAccess(previous.folder))return [200,{id:previous.folder}];
      }
      const row=id&&transfers.byId.get(owner,id);
      if(!row||row.client!==client||transfers.isExpired(row)||
        (row.committed?fileAccess(id):folderAccess(row.folder)))return [404,{error:'Upload unavailable.'}];
      if(req.method==='POST'){
        if(row.committed)return [200,{id}];
        if(row.received!==row.size)return [409,{error:'Upload is incomplete.'}];
        const uploadName=unpack({...row,envelope:row.metadata},false).name;
        const folderKind=row.folder?folderKindOf(owner,row.folder):null;
        if(canImport&&!folderKind&&isArchive(uploadName)){
          if(mount&&(row.binding_id||input.replace||matching(owner,row.folder,uploadName,id,mount)))
            return [409,{error:'Import the archive under a new name.'}];
          if(row.size>libraryArchiveLimit)return [413,{error:'The library archive exceeds 32 MiB.'}];
          const imported=importIntoFolder(owner,row.folder,Buffer.concat([...transfers.read(row)]),
            uploadName,row.size,mount?id:undefined);
          if(imported[0]===201){
            recordLibraryImport.run(receipt,owner,imported[1].id);
            transfers.cancel.run(owner,id);
          }
          return imported;
        }
        let adoptedKind=null;
        if(folderKind){
          const detected=detectLibraryFile(transfers.read(row).next().value,uploadName,folderKind);
          if(folderKind==='library'){
            if(!detected)return [422,{error:'This file type is not supported inside a library.'}];
            if(delegatedScopes&&!scopeForLibraryOperation(delegatedScopes,detected.kind)&&!delegatedScopes.has('files_write')){
              return [403,{error:libraryLabels[detected.kind]+' management permission is required.'}];
            }
            adoptedKind=detected.kind;
          }else if(detected?.kind!==folderKind){
            return [422,{error:folderKind==='photos'?'Choose a supported photo or video.':libraryLabels[folderKind]+' accepts matching '+folderKind+' files only.'}];
          }
        }
        if(count.get(owner).bytes+transfers.reserved(owner)+Object.values(usage(owner)).reduce((sum,value)=>sum+value,0)>
          (accounts.storageCapacity?.(owner)??storageLimit)){
          return [409,{error:'Account storage is full.'}];
        }
        if(mount){
          const existing=matching(owner,row.folder??null,uploadName,id,mount);
          if(existing){
            const target=select.get(owner,existing.id);
            if(!target||fileAccess(target.id)||input.replace!==target.id||input.revision!==revision(target))
              return [409,{error:'File changed or already exists.'}];
            if(row.binding_id!==target.id)return [409,{error:'Replacement changed.'}];
            const metadata=pack(owner,target.id,uploadName,Buffer.alloc(0),row.size);
            transfers.replace(row,target.id,metadata);
            digests.remove(target.id);
            db.prepare('UPDATE user_files SET size=?,envelope=? WHERE owner=? AND id=?').run(row.size,metadata,owner,target.id);
            return [200,{id:target.id}];
          }else if(input.replace||row.binding_id)return [409,{error:'File changed or was removed.'}];
        }
        insert.run(id,owner,Date.now(),row.size,row.metadata);
        if(row.folder)linkFile.run(id,row.folder);
        // A Finder batch can have several bodies in flight when its first
        // commit types an empty library. Bind that one change to both revisions.
        const before=adoptedKind&&mount?revision(folderById.get(owner,row.folder)):null;
        if(adoptedKind)setFolderKind(owner,row.folder,adoptedKind);
        transfers.complete.run(id);
        return [201,{id,...(adoptedKind?{folderKind:adoptedKind}:{}),
          ...(before?{libraryAdoption:{before,after:revision(folderById.get(owner,row.folder))}}:{})}];
      }
      if(!mount){
        if(input?.chunks!==undefined)
          return [422,{error:'Batch uploads require a Finder connection.'}];

        return appendTransferChunk(
          transfers,row,input,hasDiskRoom
        );
      }

      const batched=input?.chunks!==undefined;
      const chunks=batched?input.chunks:[input];

      if(
        !Array.isArray(chunks)||
        !chunks.length||
        chunks.length>finderUploadBatchSize||
        chunks.some(chunk=>
          !chunk||
          typeof chunk!=='object'||
          !Number.isSafeInteger(chunk.position)||
          typeof chunk.content!=='string'||
          chunk.content.length>
            Math.ceil(uploadChunkSize/3)*4
        )||
        (batched&&(
          input.position!==undefined||
          input.content!==undefined
        ))
      ){
        return [422,{error:'Invalid upload batch.'}];
      }

      for(let index=1;index<chunks.length;index++){
        if(
          chunks[index].position!==
          chunks[index-1].position+uploadChunkSize
        ){
          return [422,{error:'Upload batch is out of order.'}];
        }
      }

      db.exec('SAVEPOINT finder_upload_batch');

      try{
        let received=row.received;

        for(const chunk of chunks){
          const current=transfers.byId.get(owner,id);

          if(
            !current||
            current.client!==client||
            current.committed
          ){
            db.exec('ROLLBACK TO finder_upload_batch');
            db.exec('RELEASE finder_upload_batch');

            return [409,{error:'Upload state changed.'}];
          }

          const result=appendTransferChunk(
            transfers,current,chunk,hasDiskRoom
          );

          if(result[0]!==200){
            db.exec('ROLLBACK TO finder_upload_batch');
            db.exec('RELEASE finder_upload_batch');

            return result;
          }

          // Use the canonical server-side classifier as
          // soon as the first complete storage chunk is
          // available. The final commit still repeats
          // all existing content and permission checks.
          if(chunk.position===0&&current.received===0){
            const folderKind=current.folder
              ?folderKindOf(owner,current.folder)
              :null;

            if(folderKind&&isLibraryKind(folderKind)){
              const uploadName=unpack({
                ...current,
                envelope:current.metadata
              },false).name;

              const bytes=Buffer.from(
                chunk.content,'base64'
              );

              const detected=detectLibraryFile(
                bytes,uploadName,folderKind
              );

              if(
                !detected||
                (
                  folderKind!=='library'&&
                  detected.kind!==folderKind
                )
              ){
                db.exec('ROLLBACK TO finder_upload_batch');
                db.exec('RELEASE finder_upload_batch');

                return [422,{
                  error:
                    folderKind==='library'
                      ?'This file type is not supported inside a library.'
                      :libraryLabels[folderKind]+
                        ' accepts matching files only.'
                }];
              }
            }
          }

          received=transfers.byId.get(owner,id).received;
        }

        db.exec('RELEASE finder_upload_batch');

        return batched
          ?[200,{received}]
          :[200,{
            received:
              chunks[0].position+
              Buffer.from(chunks[0].content,'base64').length
          }];
      }catch(error){
        db.exec('ROLLBACK TO finder_upload_batch');
        db.exec('RELEASE finder_upload_batch');
        throw error;
      }
    });
    return json(res,status,result);
  }


  const shareUploadPrefix='/account/files/share-extension';

  const shareUploadLifetime=7*24*60*60*1000;

  const shareUploadDigest=value=>
    createHash('sha256')
      .update('xid-share-upload-v1\0')
      .update(value)
      .digest('hex');

  function readShareUploadGrant(value){
    if(typeof value!=='string'||
       !/^[A-Za-z0-9_-]{43}$/.test(value))
      return null;

    const row=shareUploadGrant.get(
      shareUploadDigest(value)
    );

    if(!row||
       row.expires<=Date.now()||
       !accounts.shareUploadSessionActive?.(
         row.owner,row.session
       ))return null;

    return row;
  }

  async function handleShareExtension(req,res,path){

    if(new URL(req.url,origin).search||
       req.headers.origin!==undefined||
       req.headers.cookie!==undefined||
       req.headers['x-xid-finder-mount']!==undefined)
      return json(res,403,{error:'Invalid share extension request.'});

    const credential=req.headers['x-xid-share-upload'];

    if(path===shareUploadPrefix+'/credential'){

      // Only a valid native iOS account session may
      // provision or revoke the extension credential.
      if(credential!==undefined||
         req.headers['x-authnjs-native']!=='account-manager'||
         req.headers['x-authnjs-device-platform']!=='ios'||
         req.headers['x-authnjs-request']!=='account-consent'||
         !/^Bearer [A-Za-z0-9_-]{43}$/.test(
           req.headers.authorization??''
         ))
        return json(res,403,{error:'Use the signed-in iOS application.'});

      const identity=accounts.nativeCurrent?.(req);

      if(!identity?.owner||!identity.hash||
         !accounts.shareUploadSessionActive?.(
           identity.owner,identity.hash
         ))
        return json(res,401,{error:'Sign in again.'});

      if(req.method==='DELETE'){
        revokeShareUploadGrant.run(
          identity.owner,identity.hash
        );
        return json(res,200,{ok:true});
      }

      if(req.method!=='POST')
        return json(res,405,{error:'Method unavailable.'});

      let input;

      try{
        input=await readInput(req,4096);
      }catch{
        return json(res,422,{error:'Invalid credential request.'});
      }

      if(!input||typeof input!=='object'||
         Array.isArray(input)||
         Object.keys(input).some(key=>key!=='credential'))
        return json(res,422,{error:'Invalid credential request.'});

      if(input.credential!==undefined&&
         (typeof input.credential!=='string'||
          !/^[A-Za-z0-9_-]{43}$/.test(input.credential)))
        return json(res,422,{error:'Invalid credential request.'});

      if(!accounts.shareUploadSessionActive?.(
        identity.owner,identity.hash
      ))
        return json(res,401,{error:'Sign in again.'});

      const expires=Math.min(
        Date.now()+shareUploadLifetime,
        identity.expires
      );

      if(!Number.isSafeInteger(expires)||
         expires<=Date.now())
        return json(res,401,{error:'Sign in again.'});

      const result=transaction(()=>{
        pruneShareUploadGrants.run(Date.now());

        const existing=readShareUploadGrant(
          input.credential
        );

        // Renewal retains the same credential and any
        // in-progress uploads belonging to it.
        if(existing&&
           existing.owner===identity.owner&&
           existing.session===identity.hash){

          renewShareUploadGrant.run(
            expires,existing.digest
          );

          return {
            credential:input.credential,
            expires
          };
        }

        // Replacing a credential invalidates the previous
        // credential for this exact native session.
        revokeShareUploadGrant.run(
          identity.owner,identity.hash
        );

        const value=randomBytes(32).toString('base64url');

        storeShareUploadGrant.run(
          shareUploadDigest(value),
          identity.owner,
          identity.hash,
          expires
        );

        return {credential:value,expires};
      });

      return json(res,200,result);
    }

    // The extension never sends the ordinary account
    // bearer token or browser cookies.
    if(req.headers.authorization!==undefined||
       req.headers['x-authnjs-native']!==undefined)
      return json(res,403,{error:'Mixed account authorization refused.'});

    const grant=readShareUploadGrant(credential);

    if(!grant)
      return json(res,401,{error:'Open X-Center ID to enable sharing again.'});

    const owner=grant.owner;

    const authorized=async()=>{
      const current=readShareUploadGrant(credential);

      return current?.digest===grant.digest&&
        current.owner===owner&&
        current.session===grant.session;
    };

    const folderAccess=folder=>{
      const ids=destination(owner,folder??null);

      return !ids||
        ids.some(id=>secure.lock(owner,id))
          ?{status:404,error:'Folder unavailable.'}
          :null;
    };

    const fileAccess=id=>{
      if(!select.get(owner,id))
        return {status:404,error:'File unavailable.'};

      return folderAccess(
        folderForFile.get(id)?.folder??null
      );
    };

    if(path===shareUploadPrefix+'/destinations'){
      let selection;
      if(req.method==='POST'){
        try{
          const input=await readInput(req,240*1024);
          if(!Array.isArray(input?.files)||input.files.length<1||input.files.length>20)
            throw new Error('Invalid selection');
          const items=input.files.map(file=>{
            const name=nameOf(file?.name);
            const encoded=file?.header;
            if(!name||typeof encoded!=='string'||encoded.length>10924||!/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))
              throw new Error('Invalid file description');
            const header=Buffer.from(encoded,'base64');
            if(header.length>8192||header.toString('base64')!==encoded)
              throw new Error('Invalid file header');
            const detected=detectLibraryFile(header,name);
            const kind=detected?.kind??null;
            const category=kind==='photos'?(detected.mime.startsWith('video/')?'videos':'pictures'):
              kind??'file:'+name.split('.').at(-1).toLowerCase();
            return {kind,category,header,name};
          });
          const categories=new Set(items.map(item=>item.category));
          const labels={pictures:'picture',videos:'video',music:'song',recordings:'recording',notes:'note',
            pdfs:'PDF',code:'code file',zip:'archive',apps:'app package',vector:'vector graphic',
            spreadsheets:'spreadsheet',presentations:'presentation',models:'3D model'};
          const first=items[0];
          const label=labels[first.category]??'file';
          selection={label:categories.size>1?'Mixed':items.length+' '+label+(items.length===1?'':'s'),items,
            mixed:categories.size>1};
        }catch{return json(res,422,{error:'Could not classify the shared files.'});}
        if(!await authorized())return json(res,403,{error:'Your upload authorization is no longer active.'});
      }else if(req.method!=='GET'){
        return json(res,405,{error:'Method unavailable.'});
      }

      // Classify only previews for the picker. Each upload is independently
      // validated from its actual bytes when it commits.
      const folders=directory.all(owner)
        .filter(row=>!folderAccess(row.id))
        .map(row=>({
          id:row.id,
          name:unpack(row,false).name,
          parent:row.parent,
          kind:folderKindOf(owner,row.id)
        }))
        .filter(({kind})=>{
          if(!selection||!kind)return true;
          if(kind==='library')return !selection.mixed&&!!selection.items[0].kind;
          return selection.items.every(({header,name})=>detectLibraryFile(header,name,kind)?.kind===kind);
        });

      return json(res,200,{folders,...(selection?{selectionLabel:selection.label}:{})});
    }

    const route=/^\/account\/files\/share-extension\/uploads(?:\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}))?$/.exec(path);

    if(!route)
      return json(res,404,{error:'Method unavailable.'});

    const id=route[1];

    if(!id&&req.method!=='POST'||
       id&&!['GET','POST','PUT','DELETE'].includes(req.method))
      return json(res,405,{error:'Method unavailable.'});

    // Reuse the canonical encrypted, quota-checked upload
    // implementation. The client namespace isolates
    // transfers from ordinary accounts and other grants.
    return upload(
      req,res,owner,id,
      'share-extension:'+grant.digest,
      authorized,folderAccess,fileAccess,
      null,null,true
    );
  }

  const handle=async (req,res,path)=>{
    if(path===shareUploadPrefix||
       path.startsWith(shareUploadPrefix+'/'))
      return handleShareExtension(req,res,path);

    if(path.startsWith('/airplay-media/'))
      return receiveAirplay(req,res,path);

    const delegated=path.startsWith('/v1/');
    const shared=path==='/v1/files/shared'||path.startsWith('/v1/files/shared/');
    if(delegated&&shared&&req.method!=='GET')return json(res,405,{error:'Shared files are read-only.'});
    const uploading=path.startsWith('/v1/files/uploads');
    const scopes=uploading?['files_write',...allLibraryManageScopes]:shared?['shared_files_read']:req.method==='GET'?['files_read','files_write',...allLibraryManageScopes]:['files_write',...allLibraryManageScopes];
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
    const offlineIndex=query.get('view')==='offline-index';
    if(offlineIndex&&(delegated||path!=='/account/files'||req.method!=='GET'||req.headers['x-xid-finder-mount']))
      return json(res,403,{error:'Use the account dashboard.'});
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
      if(!ids||((finderView||delegated||offlineIndex)&&ids.some(id=>secure.lock(owner,id))))return missing;
      return secure.access(req,folderSession,ids,{touch:touch&&!mount,disclose:!delegated&&disclose});
    }
    function guardFile(id,disclose=false,touch=false){
      return guardFolder(folderForFile.get(id)?.folder,disclose,touch);
    }
    // Only the signed-in dashboard reaches this route. Never reuse a full
    // rendition or join another reader while a folder unlock is required.
    async function serveRendition(row,kind,full=false){
      const error=kind==='photos'?'Photo preview unavailable.':'Thumbnail unavailable.';
      const unavailable=kind==='photos'?'Photo unavailable.':'No thumbnail.';
      if(row.size>128*1024**2)return json(res,422,{error});
      const folder=folderForFile.get(row.id)?.folder;
      const membership=folderKindOf(owner,folder);
      const share=!full&&!protectedFile(owner,row.id);
      const allowed=()=>accounts.current(req)?.owner===owner&&
        folderForFile.get(row.id)?.folder===folder&&!guardFile(row.id)&&
        (!share||!protectedFile(owner,row.id))&&folderKindOf(owner,folder)===membership&&
        !!unchangedFile.get(owner,row.id,row.size,row.created,row.envelope);
      const render=signal=>renderRendition(row,kind,full,signal);
      try{
        let result;
        if(share){
          result=await thumbnails.read({row,revision:fileRevision(row,folder??null),kind,response:res,allowed,render});
        }else{
          const release=await reserveRender(row,res);
          if(!release)return previewBusy(res);
          try{if(allowed())result={data:await render(res)};}
          finally{release();}
        }
        if(res.destroyed||res.writableEnded)return;
        if(!allowed())return json(res,404,{error:unavailable});
        if(result?.busy)return previewBusy(res);
        if(!result?.data)return json(res,404,{error:unavailable});
        return json(res,200,result.data);
      }catch{
        if(!res.destroyed&&!res.writableEnded)return json(res,422,{error});
      }
    }
    function visibleFolder(row){
      const status=secure.lock(owner,row.id);
      if(!status)return true;
      return !delegated&&!finderView&&!offlineIndex&&(!status.hidden_key||secure.canReveal(folderSession,row.id));
    }
    const delegatedScopes=delegated?(identity.scopes===undefined?new Set(scopes):identity.scopes instanceof Set?identity.scopes:new Set(identity.scopes)):null;
    function folderEntry(row){
      const lock=secure.lock(owner,row.id);
      const kind=folderKindOf(owner,row.id);
      return {...unpack(row,false),...(kind?{kind}:{}),...(lock?{secure:true,method:lock.method,...(lock.hidden_key?{hidden:true}:{})}:{})};
    }
    if(path==='/account/files/offline-leases'){
      // Dashboard-only. Never inherit a folder unlock when extending a copy.
      if(delegated||mount||finderView||req.method!=='POST'||!(accounts.allowsMutation?.(req)??req.headers.origin===origin)||
          req.headers['x-authnjs-request']!=='account-consent')
        return json(res,403,{error:'Use the account dashboard.'});
      let input;
      try{input=await readInput(req,4096);}
      catch(error){if(!error.status)throw error;return json(res,error.status,{error:error.message});}
      const {ids}=input??{};
      if(input?.owner!==owner||!Array.isArray(ids)||ids.length===0||ids.length>64||new Set(ids).size!==ids.length||
          ids.some(id=>typeof id!=='string'||!fileId.test(id)))
        return json(res,400,{error:'Invalid offline file selection.'});
      const session=accounts.current(req);
      if(!session||session.owner!==owner||session.hash!==identity.hash||
          !Number.isSafeInteger(session.expires)||session.expires<=Date.now())
        return json(res,403,{error:'Sign in again.'});
      // One synchronous snapshot. Reuse ancestor checks across siblings. Do
      // not read file bytes or repair an index on this background path.
      const parents=new Map();
      const items=ids.map(id=>{
        const row=fileIndex.copy(owner,id);
        if(!row)return {id,available:false};
        const {folder,size}=row;
        if(!parents.has(folder)){
          const chain=ancestry(owner,folder);
          parents.set(folder,chain&&!chain.some(node=>secure.lock(owner,node))
            ?folderKindOf(owner,folder)==='music'?'music':'file':null);
        }
        const storage=parents.get(folder);
        if(!storage)return {id,available:false};
        return {id,available:true,storage,folder,size,sha256:fileIndex.digest(owner,row)??digests.peek({owner,id,size})};
      });
      return json(res,200,{owner,leaseExpiresAt:session.expires,items});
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
        const result=await secure.handle(req,identity,secureAction,input,folder=>ancestry(owner,folder),
          ()=>!req.aborted&&!res.destroyed&&(secureAction!=='configure'||secureFoldersEnabled()));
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
        const live=delegated?await fileAccess(token,['files_write',...allLibraryManageScopes]):accounts.current(req);
        return live?.owner===owner&&(!delegated||live.client===client)&&(!mount||finder.live(mount)&&live.hash===identity.hash);
      };
      return upload(req,res,owner,uploadRoute[1],client,authorized,folder=>guardFolder(folder,false,true),id=>guardFile(id,false,true),mount,delegatedScopes);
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
        if(!metadata)return download(res,row,async()=>await stillAuthorized()&&activeShare(share)&&
          !protectedFile(share.owner,share.file)&&!!shareById.get(owner,shareId));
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
      const friend=selectedFriend(friends,owner,input?.friend);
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

    if(query.has('airplay')){
      const native=accounts.nativeCurrent?.(req);

      // Browser receiver authorization uses the
      // authenticated account cookie and an exact
      // same-origin mutation request.
      //
      // Never accept a delegated bearer token, Finder
      // identity, or mixed native/browser credentials.

      const browser=(
        req.headers.origin===origin&&
        typeof req.headers.cookie==='string'&&
        !!req.headers.cookie&&
        req.headers.authorization===undefined&&
        req.headers['x-authnjs-native']===undefined&&
        req.headers['x-xid-finder-mount']===undefined
      )?identity:null;

      const playbackSession=native??browser;

      if(!individual||folderItem||delegated||
         mount||finderView||
         query.get('airplay')!=='1'||
         [...query.keys()].length!==1||
         !playbackSession||
         playbackSession.owner!==owner||
         playbackSession.hash!==identity.hash||
         typeof playbackSession.hash!=='string'||
         req.headers['x-authnjs-request']!=='account-consent'||
         !accounts.allowsMutation?.(req)){
        return json(res,403,{
          error:'AirPlay authorization unavailable.'
        });
      }

      if(!['POST','DELETE'].includes(req.method))
        return json(res,405,{
          error:'Method unavailable.'
        });

      if(!accounts.sessionActive?.(
        owner,playbackSession.hash
      ))return json(res,403,{
        error:'Account access changed.'
      });

      let input;

      try{
        input=await readInput(req,1024);
      }catch{
        return json(res,422,{
          error:'Invalid playback request.'
        });
      }

      if(!accounts.sessionActive(
        owner,playbackSession.hash
      ))return json(res,403,{
        error:'Account access changed.'
      });

      pruneAirplay();

      if(req.method==='DELETE'){
        if(typeof input?.grant==='string'&&
           /^[A-Za-z0-9_-]{43}$/.test(input.grant)){
          const key=playbackDigest(input.grant);
          const existing=airplayGrants.get(key);

          if(existing?.owner===owner&&
             existing.session===playbackSession.hash&&
             existing.id===id){
            airplayGrants.delete(key);
          }
        }

        return json(res,200,{ok:true});
      }

      const row=videoForAirplay(owner,id);

      if(!row)return json(res,404,{
        error:'AirPlay is unavailable for this file.'
      });

      // Limit outstanding capabilities per session
      // and across the server.

      const sessionGrants=[...airplayGrants.values()]
        .filter(grant=>
          grant.owner===owner&&
          grant.session===playbackSession.hash
        );

      if(sessionGrants.length>=8||
         airplayGrants.size>=airplayLimit){
        return json(res,429,{
          error:'Too many active playback sessions.'
        });
      }

      const grant=randomBytes(32).toString('base64url');

      const expires=Date.now()+airplayLifetime;

      airplayGrants.set(playbackDigest(grant),{
        owner,
        session:playbackSession.hash,
        id,
        revision:revision(row),
        expires,
        active:0
      });

      return json(res,201,{
        grant,
        expires,
        path:'/airplay-media/'+grant
      });
    }

    if(req.method==='GET'){
      if(folderItem&&individual&&query.get('libraryArchive')==='1'){
        if(delegated||finderView||mount||!await stillAuthorized()||guardFolder(id)||!ordinaryFolder(owner,id))
          return json(res,404,{error:'Library unavailable.'});
        try{
          const snapshot=librarySnapshot(owner,id);
          if(!snapshot)return json(res,404,{error:'Library unavailable.'});
          if(snapshot.tooLarge)return json(res,413,{error:'The library exceeds the archive limits.'});
          const {name,kind,files}=snapshot;
          const archive=exportLibraryArchive(name,kind,files);
          if(!await stillAuthorized()||guardFolder(id)||!ordinaryFolder(owner,id))
            return json(res,404,{error:'Library unavailable.'});
          res.writeHead(200,fileDownloadHeaders(name+'.library',archive.length));
          return res.end(archive);
        }catch{return json(res,422,{error:'Could not create the library archive.'});}
      }
      if(path==='/account/files'){
        const location=query.get('folder');
        const denied=guardFolder(location,true,true);
        if(denied)return json(res,denied.status,denied);
        const folder=location||null;
        let files,folderKind;
        for(let attempt=0;attempt<3&&!files;attempt++){
          let transient;
          try{
            transient=await prepareListing(owner,folder,async()=>await stillAuthorized()&&!guardFolder(location,true),res);
          }catch(error){
            if(!(error instanceof FileListBusy))throw error;
            if(res.destroyed||res.writableEnded)return;
            res.setHeader('Retry-After','2');
            return json(res,429,{error:'File listing busy. Please retry.'});
          }
          if(res.destroyed||res.writableEnded)return;
          if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
          const deniedAfter=guardFolder(location,true,true);
          if(deniedAfter)return json(res,deniedAfter.status,deniedAfter);
          folderKind=folder?folderKindOf(owner,folder):null;
          // One final owner + exact folder query reads only current members,
          // after checking the whole folder chain. No per-file async gap.
          files=fileIndex.list(owner,folder,supportsLibraryFavorites(folderKind)?folderKind:null,{mount,finderView,delegated,transient,
            ordinary:!folder||ordinaryFolder(owner,folder)});
        }
        if(!files)return json(res,503,{error:'Folder changed during listing. Please retry.'});
        const excludeProtected=Number(delegated||finderView||offlineIndex||!!mount);
        const sizes=new Map(folderSizes.all(owner,folder,excludeProtected,owner,excludeProtected,owner).map(row=>[row.root,row.size]));
        const folderItems=children.all(owner,folder).filter(visibleFolder).map(row=>({...folderEntry(row),size:sizes.get(row.id)??0,...(mount?{revision:revision(row)}:{})}));
        const breadcrumbs=trailRows(owner,folder).map(folderEntry);
        if(!delegated&&!mount&&!finderView&&folder&&!folderKind&&breadcrumbs.length){
          const convError=folderItems.length||pendingTransferForFolder.get(owner,folder)
            ?'Converting to library is unavailable while this folder contains subfolders or active uploads.'
            :folderConversionTarget(files.map(entry=>({id:entry.id,detectedKind:entry.libraryKind??null}))).error;
          if(convError)breadcrumbs[breadcrumbs.length-1]={...breadcrumbs.at(-1),convertError:convError};
        }
        const listing={
          files,
          folders:folderItems,
          breadcrumbs,
        };
        if(delegated)return json(res,200,listing);
        if(finderView||mount)return json(res,200,{finder:true,files:listing.files,folders:listing.folders,...(mount&&!folder?{appContainers:appContainers(owner)}:{})});
        if(offlineIndex&&folder)return json(res,200,{...listing,indexOwner:owner});
        const stats=count.get(owner);
        const hidden=hiddenBytes.get(owner,owner,owner).bytes;
        const usageByCategory=usage(owner);
        const categories={files:stats.bytes-hidden,...usageByCategory,other:(usageByCategory.other??0)+hidden};
        return json(res,200,{...listing,...(offlineIndex?{indexOwner:owner}:{}),categories,secureFolders:secureFoldersEnabled(),appContainers:appContainers(owner),
          used:Object.values(categories).reduce((total,value)=>total+value,0),total:stats.total,limit:capacity});
      }
      if(!delegated&&path==='/account/files/destinations')return json(res,200,{folders:directory.all(owner)
        .filter(row=>!guardFolder(row.id)).map(row=>({...folderEntry(row),parent:row.parent}))});
      if(individual&&metadata&&[...query.keys()].every(name=>name==='metadata')){
        if(guardFile(id,false,true))return json(res,404,{error:'File unavailable.'});
        const transient=new Map();
        if(!fileIndex.item(owner,id))await describe(owner,id,folderForFile.get(id)?.folder??null,transient);
        if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
        const entry=fileIndex.item(owner,id,transient);
        if(!entry||guardFile(id))return json(res,404,{error:'File unavailable.'});
        const folder=folderForFile.get(id)?.folder;
        const kind=folderKindOf(owner,folder);
        return json(res,200,{...entry,favorite:supportsLibraryFavorites(kind)&&!!getLibraryFavorite.get(owner,folder,id,kind)});
      }
      const row=individual&&select.get(owner,id);
      if(!row||guardFile(id,false,true))return json(res,404,{error:'File unavailable.'});
      if(query.get('thumbnail')==='1'){
        const kind=folderKindOf(owner,folderForFile.get(id)?.folder);
        if(delegated||mount||finderView||!isLibraryKind(kind)||kind==='library'||row.size>16*1024*1024||
          !['pdfs','music','recordings','code','notes','models','zip','vector','presentations','spreadsheets','apps'].includes(kind))
          return json(res,404,{error:'No thumbnail.'});
        return serveRendition(row,kind);
      }
      const previewRequested=['preview','text','document','vector','appInfo','zip','audioMetadata','lyrics','media'].some(key=>query.has(key));
      const libraryKind=folderKindOf(owner,folderForFile.get(id)?.folder);
      const identified=!libraryKind&&!delegated&&!mount&&!finderView&&previewRequested
        ?detectLibraryFile(firstBytes(row),unpack(row,false).name):null;
      const parentKind=libraryKind??identified?.kind??null;
      const offlineDescriptor=query.get('offlineDescriptor');
      if(!delegated&&!mount&&!finderView&&['1','2'].includes(offlineDescriptor)){
        if(protectedFile(owner,id))return json(res,404,{error:'This file is unavailable for managed offline storage.'});
        const entry=await describe(owner,id);
        if(!await stillAuthorized()||!entry||guardFile(id)||protectedFile(owner,id)){
          return json(res,404,{error:'File unavailable.'});
        }
        const folder=folderForFile.get(id)?.folder??null;
        return json(res,200,{id:entry.id,owner,name:entry.name,size:entry.size,sha256:entry.sha256,
          folder,kind:folderKindOf(owner,folder),
          previewKind:folderKindOf(owner,folder)??detectLibraryFile(firstBytes(row),entry.name)?.kind??null,
          leaseExpiresAt:offlineDescriptor==='2'?identity.expires:
            Math.min(identity.expires,Date.now()+24*60*60*1000)});
      }
      if(!delegated&&!mount&&!finderView&&query.get('lyrics')==='1'&&parentKind==='music'){
        const entry=await describe(owner,id);
        if(!entry||!await stillAuthorized()||guardFile(id))return json(res,404,{error:'Track unavailable.'});
        const saved=lyrics.read(owner,id,entry.sha256);
        if(saved)return json(res,200,{lyrics:saved});
        return audioPreviewMetadata(res,row,stillAuthorized,()=>guardFile(id),true);
      }
      if(!delegated&&!mount&&!finderView&&['1','full'].includes(query.get('preview'))&&parentKind==='photos')return serveRendition(row,'photos',query.get('preview')==='full');
      if(!delegated&&!mount&&!finderView&&query.get('text')==='1'&&supportsLibraryText(parentKind,unpack(row,false).name))return textPreview(res,row,stillAuthorized,()=>guardFile(id),parentKind);
      const doc=!delegated&&!mount&&!finderView&&documentRequest(query,parentKind);
      if(doc){
        if(row.size>doc.limit)return json(res,422,{error:doc.tooLarge});
        const unchanged=watchFile(row);
        const permitted=async()=>await stillAuthorized()&&!guardFile(id)&&unchanged()&&
          folderKindOf(owner,folderForFile.get(id)?.folder)===libraryKind;
        const release=await reserveRender(row,res);
        if(!release)return previewBusy(res);
        try{
          if(!await permitted())return json(res,404,{error:'File unavailable.'});
          const content=await renderSource(row,res);
          if(res.destroyed||res.writableEnded)return;
          const data=await renderDocument(content,{...doc.options,name:unpack(row,false).name},res);
          if(!await permitted())return json(res,404,{error:'File unavailable.'});
          return json(res,200,data);
        }catch{return json(res,422,{error:doc.failure});}
        finally{release();}
      }
      if(!delegated&&!mount&&!finderView&&query.get('appInfo')==='1'&&parentKind==='apps'){
        const bytes=firstBytes(row);
        const readArchive=()=>{
          if(row.size>appPackagePreviewLimit)return null;
          const transfer=transfers.byId.get(row.owner,row.id);
          return transfer?.committed?Buffer.concat([...transfers.read(transfer)]):unpack(row,true).data;
        };
        // Installer metadata can sit deep inside large files; read only those bytes.
        const readRange=(offset,length)=>{
          const transfer=transfers.byId.get(row.owner,row.id);
          if(!transfer?.committed||offset>=row.size)return null;
          return transfers.readRange(transfer,offset,Math.min(length,row.size-offset));
        };
        const info=bytes&&await appPackageDetails(bytes,unpack(row,false).name,readArchive,readRange);
        if(!await stillAuthorized()||guardFile(id))return json(res,404,{error:'File unavailable.'});
        const current=select.get(owner,id);
        if(!current||revision(current)!==revision(row))return json(res,404,{error:'File unavailable.'});
        return info?json(res,200,info):json(res,415,{error:'Application metadata unavailable.'});
      }
      if(!delegated&&!mount&&!finderView&&query.get('zip')==='1'&&parentKind==='zip')return zipPreview(res,row,stillAuthorized,()=>guardFile(id));
      if(!delegated&&!mount&&!finderView&&
         query.get('audioMetadata')==='1'&&
         ['music','recordings'].includes(parentKind??''))
        return audioPreviewMetadata(
          res,row,stillAuthorized,()=>guardFile(id)
        );

      if(!delegated&&!mount&&!finderView&&query.get('media')==='1'&&isLibraryKind(parentKind))return streamMedia(req,res,row,stillAuthorized,()=>guardFile(id),identified);
      if(!metadata)return download(res,row,async()=>await stillAuthorized()&&!guardFile(id));
      const entry=await describe(owner,id);
      if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
      if(!entry||guardFile(id))return json(res,404,{error:'File unavailable.'});
      const folder=folderForFile.get(id)?.folder;
      const kind=folderKindOf(owner,folder);
      const favorite=supportsLibraryFavorites(kind)&&!!getLibraryFavorite.get(owner,folder,id,kind);
      return json(res,200,{...entry,favorite});
    }
    if(!delegated&&(!(accounts.allowsMutation?.(req) ?? req.headers.origin===origin)||req.headers['x-authnjs-request']!=='account-consent')){
      return json(res,403,{error:'Only the account manager can change your files.'});
    }
    if(!delegated&&!mount&&!finderView&&individual&&!folderItem&&query.get('lyricsCatalog')==='1'&&req.method==='POST'){
      const row=select.get(owner,id);
      if(!row||guardFile(id)||protectedFile(owner,id)||folderKindOf(owner,folderForFile.get(id)?.folder)!=='music')
        return json(res,404,{error:'Track unavailable.'});
      let consent;
      try{consent=await readInput(req,256);}
      catch{return json(res,422,{error:'Confirm metadata sharing before searching.'});}
      if(consent?.shareMetadata!==true||Object.keys(consent).length!==1)
        return json(res,422,{error:'Confirm metadata sharing before searching.'});
      return audioPreviewMetadata(res,row,stillAuthorized,()=>guardFile(id)||protectedFile(owner,id),true,true);
    }
    if(!delegated&&!mount&&!finderView&&individual&&!folderItem&&query.get('lyrics')==='1'&&['PUT','DELETE'].includes(req.method)){
      const row=select.get(owner,id);
      if(!row||guardFile(id,false,true)||folderKindOf(owner,folderForFile.get(id)?.folder)!=='music'){
        return json(res,404,{error:'Track unavailable.'});
      }
      if(req.method==='DELETE'){
        lyrics.remove(owner,id);
        return json(res,200,{ok:true});
      }
      let parsed;
      try{
        const input=await readInput(req,lyricsLimit*2);
        let text=input?.content;
        if(typeof input?.base64==='string'){
          const bytes=Buffer.from(input.base64,'base64');
          if(bytes.length>lyricsLimit||bytes.toString('base64')!==input.base64)throw new Error('Invalid lyrics encoding.');
          text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
        }
        parsed={...parseLyrics(text,input?.format),source:'imported'};
      }catch{return json(res,422,{error:'Choose a valid TTML, LRC or plain text lyrics file under 128 KB.'});}
      const entry=await describe(owner,id);
      if(!await stillAuthorized()||!entry||guardFile(id)||folderKindOf(owner,folderForFile.get(id)?.folder)!=='music'){
        return json(res,404,{error:'Track unavailable.'});
      }
      const current=select.get(owner,id);
      if(!current||revision(current)!==revision(row))return json(res,409,{error:'Track changed. Refresh and retry.'});
      lyrics.write(owner,id,entry.sha256,parsed);
      return json(res,200,{lyrics:parsed});
    }
    if(req.method==='DELETE'&&individual&&folderItem){
      const recursive=(!delegated||new URL(req.url,origin).searchParams.get('recursive')==='1')&&new URL(req.url,origin).searchParams.get('recursive')==='1';
      let folderCredentials=[];
      const result=transaction(()=>{
        const target=folderById.get(owner,id);
        if(!target||guardFolder(id,false,true))return 404;
        const targetKind=folderKindOf(owner,id);
        if(delegated){
          if(targetKind&&!scopeForLibraryOperation(delegatedScopes,targetKind))return 403;
          if(!targetKind&&!delegatedScopes.has('files_write'))return 403;
          if(recursive&&!targetKind)return 409;
        }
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
      return json(res,result,result===200?{ok:true,...(folderCredentials.length?{folderCredentials,...(accounts.credentialCleanup?.(folderCredentials)??{})}:{})}:result===403?{error:'Library management permission is required.'}:result===404?{error:'Folder unavailable.'}:{error:'Use the dashboard to remove the folder and its contents.'});
    }
    if(req.method==='DELETE'&&individual){
      const statusCode=transaction(()=>{
        const oldFolder=folderForFile.get(id)?.folder;
        const row=select.get(owner,id);
        if(!row||guardFile(id,false,true))return 404;
        if(delegated){
          const oldKind=folderKindOf(owner,oldFolder);
          if(!delegatedScopes.has('files_write')&&(!oldKind||!scopeForLibraryOperation(delegatedScopes,oldKind)))return 403;
        }
        if(mount&&revision(row)!==req.headers['if-match'])return 409;
        if(remove.run(owner,id).changes!==1)return 404;
        transfers.remove.run(owner,id);
        resetIfEmptyLibrary(owner,oldFolder);
        return 200;
      });
      return statusCode===200?json(res,200,{ok:true}):json(res,statusCode,{error:statusCode===403?'File write or library management permission is required.':statusCode===409?'File changed. Refresh Finder.':'File unavailable.'});
    }
    const rename=req.method==='PATCH'&&individual;
    const create=req.method==='POST'&&(path==='/account/files'||foldersRoute);
    if((!rename&&!create)||!req.headers['content-type']?.startsWith('application/json')){
      return json(res,405,{error:'Method unavailable.'});
    }
    let input;
    try{input=await readInput(req,rename&&folderItem?4096:3*1024*1024);}
    catch{return json(res,422,{error:'Invalid file request.'});}
    if(!await stillAuthorized())return json(res,403,{error:'File access was revoked.'});
    if(((create&&!foldersRoute)||(rename&&!folderItem&&(Object.hasOwn(input??{},'text')||Object.hasOwn(input??{},'mediaEdit'))))&&!hasDiskRoom())
      return json(res,503,{error:'File storage is temporarily unavailable.'});
    if(rename&&!folderItem&&Object.hasOwn(input??{},'mediaEdit')){
      if(mount||(delegated&&!delegatedScopes.has('manage_photo_libraries'))||Object.keys(input).length!==1||!['crop','trim','frame'].includes(input.mediaEdit?.kind)){
        return json(res,403,{error:delegated?'Manage photo libraries permission is required.':'Use the account manager to edit media.'});
      }
      const row=select.get(owner,id),folder=folderForFile.get(id)?.folder;
      if(!row||guardFile(id,false,true)||!isPhotoFolder(owner,folder))return json(res,404,{error:'Media unavailable.'});
      if(row.size>128*1024**2)return json(res,422,{error:'Media editing requires a file up to 128 MB.'});
      const unchanged=watchFile(row);
      const release=await reserveRender(row,res,true);
      if(!release)return previewBusy(res);
      const permitted=async()=>await stillAuthorized()&&!guardFile(id)&&unchanged()&&isPhotoFolder(owner,folder);
      try{
        if(!await permitted())return json(res,403,{error:'Media access changed.'});
        const original=await renderSource(row,res);
        const oldName=unpack(row,false).name;
        const result=await processMedia(original,input.mediaEdit,mediaType(firstBytes(row),oldName));
        if(!await permitted())return json(res,403,{error:'Media access changed.'});
        return transaction(()=>{
          if(!hasDiskRoom())return json(res,503,{error:'File storage is temporarily unavailable.'});
          if(result.bytes.length>remaining(owner))return json(res,409,{error:'Account storage is full.'});
          const next=randomUUID(),name=oldName.replace(/\.[^.]+$/,'').slice(0,130)+(input.mediaEdit.kind==='frame'?' frame':' edited')+result.extension;
          insert.run(next,owner,Date.now(),result.bytes.length,pack(owner,next,name,result.bytes));
          linkFile.run(next,folder);
          return json(res,201,{id:next});
        });
      }catch{return json(res,422,{error:'Unable to edit this media. Check crop, trim and format.'});}
      finally{release();}
    }
    if(rename&&!folderItem&&Object.hasOwn(input??{},'favorite')){
      if(mount||finderView)
        return json(res,403,{error:'Favorite metadata requires account access.'});

      if(delegated&&!delegatedScopes.has('manage_photo_libraries'))
        return json(res,403,{error:'Manage photo libraries permission is required.'});

      if(typeof input.favorite!=='boolean'||Object.keys(input).length!==1)
        return json(res,422,{error:'Invalid favorite request.'});

      return transaction(()=>{
        if(!select.get(owner,id)||guardFile(id,false,true))
          return json(res,404,{error:'File unavailable.'});

        const parent=folderForFile.get(id)?.folder;
        const kind=folderKindOf(owner,parent);

        if(!parent||!supportsLibraryFavorites(kind))
          return json(res,404,{error:'Library file unavailable.'});

        // Preserve the existing delegated Photo management
        // behavior. Do not grant apps access to other kinds
        // of personal favorite metadata.
        if(delegated&&kind!=='photos')
          return json(res,404,{error:'Library file unavailable.'});

        if(input.favorite)
          insertLibraryFavorite.run(owner,parent,id,kind);
        else
          removeLibraryFavorite.run(owner,parent,id);

        const legacyTable=kind==='photos'
          ?'user_photo_favorites'
          :kind==='music'
            ?'user_music_favorites'
            :null;

        if(legacyTable){
          if(input.favorite)
            db.prepare(
              'INSERT OR IGNORE INTO '+legacyTable+' VALUES(?)'
            ).run(id);
          else
            db.prepare(
              'DELETE FROM '+legacyTable+' WHERE file=?'
            ).run(id);
        }

        return json(res,200,{ok:true});
      });
    }
    if(rename&&!folderItem&&Object.hasOwn(input??{},'text')){
      const queued=Object.hasOwn(input,'queuedOwner')||Object.hasOwn(input,'queuedFolder');
      if(queued&&(delegated||mount||input.queuedOwner!==owner||!Object.hasOwn(input,'queuedFolder')||
        typeof input.baseSha256!=='string'||Object.hasOwn(input,'name')))
        return json(res,403,{error:'Offline edit account or destination changed.'});
      if(mount||typeof input.text!=='string'||Object.keys(input).some(k=>!['text','name','baseSha256','queuedOwner','queuedFolder'].includes(k))||
        input.baseSha256!==undefined&&!/^[a-f0-9]{64}$/.test(input.baseSha256))return json(res,422,{error:'Invalid text update.'});
      const content=Buffer.from(input.text,'utf8');
      if(content.length>fileLimit)return json(res,413,{error:'Note exceeds 2 MB limit.'});
      return transaction(()=>{
        const row=select.get(owner,id),parent=folderForFile.get(id)?.folder;
        if(queued&&row&&protectedFile(owner,id))return json(res,403,{error:'Offline access unavailable.'});
        if(queued&&row&&(parent??null)!==input.queuedFolder)
          return json(res,409,{error:'The original library is unavailable.'});
        const pKind=folderKindOf(owner,parent);
        if(!row||guardFile(id,false,true))return json(res,404,{error:'File unavailable.'});
        const currentName=unpack(row,false).name;
        if(!supportsLibraryText(pKind,currentName))return json(res,404,{error:'Text editing is unavailable.'});
        if(delegated&&!delegatedScopes.has('files_write')&&!scopeForLibraryOperation(delegatedScopes,pKind))return json(res,403,{error:'Library management permission is required.'});
        const nextName=input.name!==undefined?nameOf(input.name):currentName;
        if(!nextName)return json(res,422,{error:'Choose a valid file name.'});
        if(detectLibraryFile(content,nextName,pKind)?.kind!==pKind||!acceptsLibraryText(pKind,nextName,content))
          return json(res,422,{error:'Content does not match this library type or contains unsupported features.'});
        if(input.baseSha256!==undefined){
          if(row.size>editableLibraryTextLimit)return json(res,409,{error:'The file changed. Reopen it before editing.'});
          const transfer=transfers.byId.get(owner,id);
          const current=transfer?.committed?Buffer.concat([...transfers.read(transfer)]):unpack(row,true).data;
          const sha256=libraryTextDigest(current);
          if(queued&&current.equals(content))return json(res,200,{ok:true,sha256});
          if(sha256!==input.baseSha256)return json(res,409,{error:'The file changed. Reopen it before editing.'});
        }
        if(content.length-row.size>remaining(owner))return json(res,409,{error:'Account storage is full.'});
        if(transfers.byId.get(owner,id)?.committed)transfers.remove.run(owner,id);
        digests.remove(id);
        db.prepare('UPDATE user_files SET size=?,envelope=? WHERE owner=? AND id=?').run(content.length,pack(owner,id,nextName,content),owner,id);
        return json(res,200,{ok:true,sha256:libraryTextDigest(content)});
      });
    }
    function convertFolderType(id,requestedKind){
      const currentKind=folderKindOf(owner,id);
      if(requestedKind==='regular'){
        if(delegated&&currentKind&&!scopeForLibraryOperation(delegatedScopes,currentKind))return [403,{error:'Library management permission is required.'}];
        if(delegated&&!currentKind&&!delegatedScopes.has('files_write'))return [403,{error:'File write permission is required.'}];
        setFolderKind(owner,id,'regular');
        return [200,{ok:true,kind:'regular'}];
      }
      if(children.get(owner,id)||pendingTransferForFolder.get(owner,id))return [409,{error:'Remove subfolders or finish uploads before converting.'}];
      const entries=forFolder.all(owner,id,-1).map(({id:file})=>{
        const entry=select.get(owner,file);
        return entry?{id:file,detectedKind:detectLibraryFile(firstBytes(entry),unpack(entry,false).name,requestedKind)?.kind??null}:{id:file,detectedKind:null};
      });
      let resolved=requestedKind;
      if(requestedKind==='library'){
        const conversion=folderConversionTarget(entries);
        if(conversion.error)return [422,{error:conversion.error}];
        resolved=conversion.kind;
      }else{
        for(const entry of entries){
          if(entry.detectedKind!==requestedKind)return [422,{error:requestedKind==='photos'?'This folder contains files other than supported photos.':'Converting to library is unavailable due to mixed or incompatible file types.'}];
        }
      }
      if(delegated&&!scopeForLibraryOperation(delegatedScopes,resolved))return [403,{error:resolved==='photos'?'Manage photo libraries permission is required.':'Library management permission is required.'}];
      setFolderKind(owner,id,resolved);
      return [200,{ok:true,kind:resolved}];
    }
    if(rename&&folderItem&&Object.hasOwn(input??{},'kind')){
      if(mount||(input.kind!=='regular'&&!isLibraryKind(input.kind))||Object.keys(input).some(key=>key!=='kind'))return json(res,422,{error:'Choose a valid folder type in the account manager.'});
      return transaction(()=>{
        const row=folderById.get(owner,id);
        if(!row||guardFolder(id,false,true))return json(res,404,{error:'Folder unavailable.'});
        const [status,body]=convertFolderType(id,input.kind);
        return json(res,status,body);
      });
    }
    const rawName=nameOf(input?.name);
    const moving=rename&&input&&Object.hasOwn(input,'folder');
    if((!moving||Object.hasOwn(input,'name'))&&!rawName)return json(res,422,{error:'Choose a valid name.'});
    const renameSuffix=rename&&folderItem&&rawName?parseFolderSuffix(rawName,nameOf):null;
    if(renameSuffix?.suffix&&!renameSuffix.name)return json(res,422,{error:'Choose a name before '+renameSuffix.suffix+'.'});
    const name=renameSuffix?renameSuffix.name:rawName;
    if(rename){
      return transaction(()=>{
        const row=folderItem?folderById.get(owner,id):select.get(owner,id);
        if(!row||(folderItem?guardFolder(id,false,true):guardFile(id,false,true)))return json(res,404,{error:'File or folder unavailable.'});
        if(mount){
          const targetFolder=moving?input.folder:folderItem?row.parent:folderForFile.get(id)?.folder??null;
          const existingName=unpack(row,false).name;
          const authName=rawName??existingName;
          const cleanTargetName=name??existingName;
          if(req.headers['if-match']!==revision(row))return json(res,409,{error:'File changed. Refresh Finder.'});
          if(folderItem&&!finder.authorizeMutation(mount,req,id,'rename',JSON.stringify([targetFolder,authName])))return json(res,403,{error:'Confirm the folder operation.'});
          const conflict=matching(owner,targetFolder,cleanTargetName,id,mount);
          if(conflict){
            const existing=select.get(owner,conflict.id);
            if(folderItem||!existing||guardFile(existing.id)||input.replace!==existing.id||input.revision!==revision(existing))
              return json(res,409,{error:'File or folder already exists.'});
            // Defer replacement until the move has passed its remaining checks.
          }else if(input.replace)return json(res,409,{error:'Destination changed.'});
        }

        const oldFolder=folderItem?row.parent:folderForFile.get(id)?.folder??null;
        const targetFolder=moving?input.folder:oldFolder;
        if(moving&&guardFolder(targetFolder,false,true))return json(res,404,{error:'Folder unavailable.'});
        const targetKind=folderKindOf(owner,targetFolder);
        const itemKind=folderItem?folderKindOf(owner,id):null;
        if(delegated){
          if(folderItem){
            if(itemKind&&!scopeForLibraryOperation(delegatedScopes,itemKind))return json(res,403,{error:'Library management permission is required.'});
            if(!itemKind&&!delegatedScopes.has('files_write'))return json(res,403,{error:'File write permission is required.'});
          }else{
            const oldKind=folderKindOf(owner,oldFolder);
            if(!delegatedScopes.has('files_write')&&!(oldKind&&scopeForLibraryOperation(delegatedScopes,oldKind))&&!(targetKind&&targetKind!=='library'&&scopeForLibraryOperation(delegatedScopes,targetKind))){
              return json(res,403,{error:'File write permission is required.'});
            }
          }
        }
        let adoptedKind=null;
        if(targetKind){
          if(folderItem)return json(res,422,{error:'Libraries cannot contain subfolders.'});
          const detected=detectLibraryFile(firstBytes(row),name??unpack(row,false).name,targetKind);
          if(targetKind==='library'){
            if(!detected)return json(res,422,{error:'This file type is not supported inside a library.'});
            if(delegated&&!scopeForLibraryOperation(delegatedScopes,detected.kind)&&!delegatedScopes.has('files_write'))return json(res,403,{error:'Library management permission is required.'});
            adoptedKind=detected.kind;
          }else if(detected?.kind!==targetKind){
            return json(res,422,{error:targetKind==='photos'?'Photo libraries accept supported photos and videos only.':libraryLabels[targetKind]+' accepts matching '+targetKind+' files only.'});
          }
        }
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
            // A same-folder operation must not discard
            // membership metadata. A real move removes the
            // old association through the membership trigger.
            if(oldFolder!==input.folder){
              unlinkFile.run(id);
              if(input.folder)linkFile.run(id,input.folder);
            }
            if(adoptedKind)setFolderKind(owner,input.folder,adoptedKind);
            if(oldFolder!==input.folder)resetIfEmptyLibrary(owner,oldFolder);
          }
        }
        let convertedKind=null;
        if(folderItem&&renameSuffix?.targetKind){
          const [convStatus,convBody]=convertFolderType(id,renameSuffix.targetKind);
          if(convStatus!==200)return json(res,convStatus,convBody);
          convertedKind=convBody.kind;
        }
        if(name){
          const refreshed=folderItem?folderById.get(owner,id):row;
          const data=folderItem?unpack(refreshed,true).data:transfers.byId.get(owner,id)?.committed?Buffer.alloc(0):unpack(row,true).data;
          const table=folderItem?'user_folders':'user_files';
          db.prepare('UPDATE '+table+' SET envelope=? WHERE owner=? AND id=?').run(pack(owner,id,name,data,refreshed.size),owner,id);
        }
        return json(res,200,{ok:true,...(adoptedKind?{folderKind:adoptedKind}:{}),...(convertedKind?{kind:convertedKind}:{})});
      });
    }
    const folder=input?.folder??null;
    if(input?.queuedOwner!==undefined){
      if(delegated||mount||foldersRoute||owner!==input.queuedOwner)return json(res,403,{error:'Offline account changed.'});
      const chain=destination(owner,folder);
      if(!chain)return json(res,404,{error:'Offline destination unavailable.'});
      if(chain.some(id=>secure.lock(owner,id)))return json(res,403,{error:'Offline destination unavailable.'});
    }
    if(foldersRoute&&input.kind!==undefined&&input.kind!=='regular'&&!isLibraryKind(input.kind))return json(res,422,{error:'Invalid folder type.'});
    let createName=name;
    let folderCreateKind=foldersRoute&&isLibraryKind(input.kind)?input.kind:null;
    if(foldersRoute&&createName){
      const createSuffix=parseFolderSuffix(createName,nameOf);
      if(createSuffix.suffix){
        if(!createSuffix.name)return json(res,422,{error:'Choose a name before '+createSuffix.suffix+'.'});
        createName=createSuffix.name;
        if(createSuffix.targetKind==='library'&&input.kind===undefined)folderCreateKind='library';
      }
    }
    if(delegated){
      if(foldersRoute){
        if(folderCreateKind&&!scopeForLibraryOperation(delegatedScopes,folderCreateKind))return json(res,403,{error:folderCreateKind==='photos'?'Manage photo libraries permission is required.':'Library management permission is required.'});
        if(!folderCreateKind&&!delegatedScopes.has('files_write'))return json(res,403,{error:'Read and write account files permission is required.'});
      }else{
        const targetKind=folder?folderKindOf(owner,folder):null;
        if(!targetKind&&!delegatedScopes.has('files_write'))return json(res,403,{error:'Read and write account files permission is required.'});
        if(targetKind&&targetKind!=='library'&&!delegatedScopes.has('files_write')&&!scopeForLibraryOperation(delegatedScopes,targetKind))return json(res,403,{error:'File write or library management permission is required.'});
        if(targetKind==='library'&&!delegatedScopes.has('files_write')&&!allLibraryManageScopes.some(s=>delegatedScopes.has(s)))return json(res,403,{error:'Library management permission is required.'});
      }
    }
    const bytes=foldersRoute?(folderCreateKind?libraryMarker(folderCreateKind):Buffer.alloc(0)):Buffer.from(typeof input.content==='string'?input.content:'','base64');
    if(!foldersRoute&&(!bytes.length||bytes.length>fileLimit||bytes.toString('base64')!==input.content)){
      return json(res,413,{error:'File exceeds 2 MB or is invalid.'});
    }
    if(guardFolder(folder,false,true))return json(res,404,{error:'Folder unavailable.'});
    const targetKind=folder?folderKindOf(owner,folder):null;
    if(!foldersRoute&&!delegated&&!mount&&!targetKind&&isArchive(name)){
      const [status,result]=transaction(()=>importIntoFolder(owner,folder,bytes,name));
      return json(res,status,result);
    }
    let adoptedKind=null;
    if(targetKind){
      if(foldersRoute)return json(res,422,{error:'Libraries cannot contain subfolders.'});
      const detected=detectLibraryFile(bytes,name,targetKind);
      if(targetKind==='library'){
        if(!detected)return json(res,422,{error:'This file type is not supported inside a library.'});
        if(delegated&&!scopeForLibraryOperation(delegatedScopes,detected.kind)&&!delegatedScopes.has('files_write'))return json(res,403,{error:'Library management permission is required.'});
        adoptedKind=detected.kind;
      }else if(detected?.kind!==targetKind){
        return json(res,422,{error:targetKind==='photos'?'Photo libraries accept supported photos and videos only.':libraryLabels[targetKind]+' accepts matching '+targetKind+' files only.'});
      }
    }
    if(foldersRoute&&!delegated&&secure.hidden(owner,createName))return json(res,409,{error:'Open the matching folder from New folder.'});
    let protection;
    if(foldersRoute&&input.secure!==undefined){
      if(delegated||!secure.trusted(req,identity))return json(res,403,{error:'Create the secure folder in the account manager.'});
      if(!secureFoldersEnabled())return json(res,503,{error:'Secure folder creation is temporarily unavailable.'});
      try{protection=await secure.prepare(identity,input.secure);}
      catch(error){if(!error.status)throw error;return json(res,error.status,{error:error.message});}
      const current=accounts.current(req);
      if(req.aborted||res.destroyed||current?.owner!==owner||current.hash!==identity.hash||!secureFoldersEnabled()||guardFolder(folder,false,true))
        return json(res,403,{error:'Folder access changed. Try again.'});
    }
    // Only ordinary dashboard inserts share a disk commit (up to 8 x
    // 128 KiB). Each owns its request, quota, session and savepoint.
    // No browser response is emitted until the outer commit succeeds.
    const queued=!foldersRoute&&!delegated&&!mount&&!targetKind&&bytes.length<=128*1024&&
      (folder===null||ordinaryFolder(owner,folder));
    function createEntry(){
      if(queued){
        const current=accounts.current(req);
        if(req.aborted||res.destroyed||current?.owner!==owner||current.hash!==identity.hash)
          return [403,{error:'File access was revoked.'}];
        if(folder&&(!ordinaryFolder(owner,folder)||folderKindOf(owner,folder)))
          return [409,{error:'Folder changed. Try again.'}];
      }
      const available=foldersRoute?0:headroom();
      if(!(available>=0))return [503,{error:'File storage is temporarily unavailable.'}];
      const breadcrumbs=destination(owner,folder);
      if(!breadcrumbs||guardFolder(folder)||!delegated&&foldersRoute&&secure.hidden(owner,createName)||mount&&matching(owner,folder,createName,null,mount))return [404,{error:'Folder unavailable.'}];
      const next=protection?.id??randomUUID();
      if(foldersRoute){
        if(breadcrumbs.length>=8||folderCount.get(owner).total>=100){
          return [409,{error:'Folder limit reached.'}];
        }
        folderInsert.run(next,owner,folder,Date.now(),pack(owner,next,createName,bytes,0));
        if(protection)secure.insert(owner,protection);
      } else {
        if(bytes.length>remaining(owner)){
          return [409,{error:'Account file storage is full.'}];
        }
        const row={id:next,owner,created:Date.now(),size:bytes.length,envelope:pack(owner,next,name,bytes)};
        insert.run(row.id,owner,row.created,row.size,row.envelope);
        if(folder) linkFile.run(next,folder);
        if(adoptedKind)setFolderKind(owner,folder,adoptedKind);
        // The link trigger invalidates old projections, so publish only after
        // finalizing membership. Reuse these bytes while they're still hot.
        // Larger inputs stay on the yielding reader path.
        if(row.size<=1024*1024&&available>=1024*1024+row.size){
          // A new file has no pre-existing digest. Store it once inside
          // the sealed listing. Streaming readers keep their own cache.
          indexFile(row,folder,name,createHash('sha256').update(bytes).digest('hex'),bytes,undefined,{reserved:true,insert:true});
        }
      }
      return [201,{id:next,...(adoptedKind?{folderKind:adoptedKind}:{})}];
    }
    let outcome;
    try{
      if(queued)await dashboardUploads.submit('dashboard',()=>{outcome=createEntry();});
      else outcome=transaction(createEntry);
    }catch(error){
      if(error.status)return json(res,error.status,{error:error.message});
      throw error;
    }
    return json(res,...outcome);
  };
  return Object.assign(handle,{
    isFolderPasskey:id=>secure.hasCredential(id),
    folderCredentialIds:owner=>secure.credentialIds(owner),
    fileBytes:owner=>count.get(owner).bytes+transfers.reserved(owner),
    removeAccount:owner=>transaction(()=>{
      thumbnails.forget(owner);
      removeOwnerShareUploadGrants.run(owner);
      removeOwnedShares.run(owner,owner);
      removeOwnedFiles.run(owner);
      detachOwnedFolders.run(owner);
      removeOwnedFolders.run(owner);
      transfers.removeOwner.run(owner);
    }),
  });
}
