import {spawn, execFile} from 'node:child_process';
import {randomBytes, randomUUID, timingSafeEqual} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {connect} from 'node:net';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {promisify} from 'node:util';
import {issuer} from './navigation.mjs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {mkdtemp,open,unlink,rmdir,statfs} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {createFinderAccounts,sessionName,switcherName} from './finder-accounts.mjs';
import {createListingCache} from './finder-listing-cache.mjs';
import {containerId,validEntryId} from './finder-entries.mjs';
import {openFinderClient} from './finder-client.mjs';
import {createFinderIconMetadata} from './finder-icons.mjs';
import {createFinderTimingLog} from './finder-timing.mjs';

const run = promisify(execFile);
const readMethods = 'OPTIONS, PROPFIND, HEAD, GET';
const writeMethods = readMethods + ', LOCK, UNLOCK, MKCOL, PUT, COPY, MOVE, DELETE, PROPPATCH';

const root = {directory: true, name: 'X-Center ID Files', root: true};
const escape = text => String(text).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[character]);

function directoryEntries(listing, protectedFolders) {
  const valid = entry => validEntryId(entry.id) && typeof entry.name === 'string'
    && !/[\/\\\x00-\x1f]/u.test(entry.name) && entry.name !== '.' && entry.name !== '..';
  const entries = [
    ...listing.folders.filter(entry => (!entry.secure || protectedFolders) && valid(entry)).map(entry => ({...entry, directory: true})),
    ...listing.files.filter(valid).map(entry => ({...entry, directory: false})),
  ];
  const reserved = new Set(entries.map(entry => entry.name.normalize('NFC').toLowerCase()));
  const seen = new Set();
  return entries.map(entry => {
    const key = entry.name.normalize('NFC').toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      return entry;
    }
    let name = entry.name + ' (' + entry.id.replace(/:/g,'-') + ')';
    while (reserved.has(name.normalize('NFC').toLowerCase())) name += '_';
    reserved.add(name.normalize('NFC').toLowerCase());
    return {...entry, name};
  });
}

function propertyRow(entry, path, lock, prefix) {
  const href = prefix + '/' + path.map(encodeURIComponent).join('/') + (entry.directory && path.length ? '/' : '');
  const created = new Date(entry.created || 0);
  return '<D:response><D:href>' + escape(href) + '</D:href><D:propstat><D:prop>' +
    '<D:displayname>' + escape(entry.name) + '</D:displayname>' +
    '<D:resourcetype>' + (entry.directory ? '<D:collection/>' : '') + '</D:resourcetype>' +
    '<D:creationdate>' + created.toISOString() + '</D:creationdate>' +
    '<D:getlastmodified>' + created.toUTCString() + '</D:getlastmodified>' +
    '<D:supportedlock><D:lockentry><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockentry></D:supportedlock>' +
    '<D:lockdiscovery>' + (lock ? lockXml(lock) : '') + '</D:lockdiscovery>' +
    (entry.directory ? '' : '<D:getcontentlength>' + entry.size + '</D:getcontentlength>' +
      '<D:getcontenttype>application/octet-stream</D:getcontenttype>' +
      (entry.revision ? '<D:getetag>&quot;' + escape(entry.revision) + '&quot;</D:getetag>' : '')) +
    '</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>';
}

function fileRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || size <= 0) return false;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return Number.isSafeInteger(start) && start <= end ? {start, end} : false;
}

async function* ranged(chunks, {start, end}) {
  let offset = 0;
  for await (const chunk of chunks) {
    const length = chunk.byteLength;
    if (offset + length > start) yield chunk.subarray(Math.max(start - offset, 0), end + 1 - offset);
    offset += length;
    if (offset > end) break;
  }
}

function lockXml(lock) {
  return '<D:activelock><D:locktype><D:write/></D:locktype><D:lockscope><D:exclusive/></D:lockscope>' +
    '<D:depth>0</D:depth><D:timeout>Second-300</D:timeout><D:locktoken><D:href>' + lock.token +
    '</D:href></D:locktoken><D:lockroot><D:href>' + escape(lock.path) + '</D:href></D:lockroot></D:activelock>';
}

function decodePath(value,metadata=false) {
  if (!value.startsWith('/') || value.includes('?')) throw new Error('Invalid file path');
  const path = value.split('/').filter(Boolean).map(decodeURIComponent);
  if (path.length > 9 || path.some((name,index) => metadata&&index===path.length-1&&['Icon\r','._Icon\r'].includes(name)?false:/[\/\\\x00-\x1f]/u.test(name) || name === '.' || name === '..')) throw new Error('Invalid file path');
  return path;
}

export function finderHandler({password, list, download, write, protectedFolders=false, mountPath='',isAuthorized=()=>true,iconMetadata,trace}) {
  const methods=write?writeMethods:readMethods;
  const locks=new Map();
  const removedIcons=new Map();
  const suffixAliases=new Map();
  const libraryKinds=new Set(['library','photos','music','recordings','notes','pdfs','code','zip','apps','vector','spreadsheets','presentations','models']);
  const isLibraryFolder=e=>!!(e?.directory&&e.kind&&libraryKinds.has(e.kind));
  const isFinderNoise=name=>
    typeof name==='string'&&
    (name==='.DS_Store'||name.startsWith('._'));

  const isAccountFolder=entry=>
    !!entry?.directory&&(
      entry.root||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.id??'')
    );

  const isAccountFile=entry=>
    !!entry&&!entry.directory&&
    !entry.metadata&&!entry.ephemeral&&!entry.probe&&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(entry.id??'');
  const ephemeralFiles=new Map();
  const zeroProbes=new Map();
  function transientKey(parentId,name){return JSON.stringify([parentId??null,name]);}
  function liveTransient(map,key){
    const item=map.get(key);
    if(!item)return undefined;
    if(item.expires<=Date.now()){map.delete(key);return undefined;}
    return item;
  }
  async function readLimited(stream,maxBytes){
    const chunks=[];let total=0;
    for await(const chunk of stream){
      total+=chunk.length;
      if(total>maxBytes)throw Object.assign(new Error('File too large.'),{status:413});
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  const maximumChunkedUpload=512*1024*1024;
  const maximumMetadataUpload=512*1024;
  const maximumConcurrentReceivers=4;
  const minimumFreeSpoolSpace=512*1024*1024;

  const receivingPaths=new Map();
  function noteLibraryAdoption(parent,commit){
    const proof=commit?.libraryAdoption;
    const kind=commit?.folderKind;
    if(parent.kind!=='library'||!proof||kind==='library'||!libraryKinds.has(kind)||
       proof.before!==parent.revision||!/^[a-f0-9]{64}$/.test(proof.before)||
       !/^[a-f0-9]{64}$/.test(proof.after)||proof.before===proof.after)return;
    // Only advance sibling creates already in flight on this mount, and
    // only to the exact folder version produced by this successful commit.
    // Upload contents, grants, locks and the destination are checked again.
    for(const pending of receivingPaths.values()){
      if(pending.parentId===parent.id&&pending.parentKind==='library'&&
         pending.parentRevision===proof.before&&(!pending.entryId||pending.probe||pending.metadata)){
        pending.parentKind=kind;
        pending.parentRevision=proof.after;
      }
    }
  }
  let reservedSpoolBytes=0;

  // Limit the number of uncommitted request bodies.
  // Known-length files retain their existing ability to
  // exceed the unknown-length 512 MiB limit, subject to
  // available local disk space and upstream storage quota.

  async function reserveSpoolSpace(bytes){
    if(bytes===0)return;

    const disk=await statfs(tmpdir());

    const available=
      Number(disk.bavail)*Number(disk.bsize);

    if(
      !Number.isFinite(available)||
      bytes>available-minimumFreeSpoolSpace-reservedSpoolBytes
    ){
      throw Object.assign(
        new Error('Insufficient local upload storage.'),
        {status:507}
      );
    }

    reservedSpoolBytes+=bytes;
  }

  async function spoolChunkedUpload(
    request,signal,maximumBytes=maximumChunkedUpload
  ){
    const directory=await mkdtemp(
      join(tmpdir(),'xid-finder-upload-')
    );

    const filename=join(directory,'body');
    let handle;
    let size=0;

    try{
      handle=await open(filename,'wx+',0o600);

      // macOS permits an open file descriptor to remain
      // usable after its directory entry is removed.
      // No named plaintext file remains during the upload.
      await unlink(filename);
      await rmdir(directory);

      for await(const chunk of request.iterator({
        destroyOnReturn:false
      })){
        if(signal.aborted)
          throw Object.assign(
            new Error('Upload interrupted.'),
            {status:400}
          );

        if(size+chunk.length>maximumBytes)
          throw Object.assign(
            new Error('Upload exceeds its permitted length.'),
            {status:413}
          );

        let offset=0;

        while(offset<chunk.length){
          const {bytesWritten}=await handle.write(
            chunk,
            offset,
            chunk.length-offset,
            size+offset
          );

          if(!bytesWritten)
            throw new Error('Could not buffer upload.');

          offset+=bytesWritten;
        }

        size+=chunk.length;
      }

      if(signal.aborted||!request.complete)
        throw Object.assign(
          new Error('Upload interrupted.'),
          {status:400}
        );

      const file=handle;

      return {
        size,
        async *chunks(){
          let position=0;

          while(position<size){
            if(signal.aborted)
              throw Object.assign(
                new Error('Upload interrupted.'),
                {status:400}
              );

            const buffer=Buffer.allocUnsafe(
              Math.min(256*1024,size-position)
            );

            const {bytesRead}=await file.read(
              buffer,0,buffer.length,position
            );

            if(!bytesRead)
              throw new Error('Buffered upload was truncated.');

            position+=bytesRead;
            yield buffer.subarray(0,bytesRead);
          }
        },

        async close(){
          await file.close();
        }
      };
    }catch(error){
      request.resume();

      if(handle)
        await handle.close().catch(()=>{});

      await unlink(filename).catch(()=>{});
      await rmdir(directory).catch(()=>{});

      if(error.code==='ENOSPC'||error.code==='EDQUOT')
        throw Object.assign(
          new Error('Insufficient local upload storage.'),
          {status:507}
        );

      throw error;
    }
  }

  function stripFolderSuffix(name){
    if(typeof name!=='string')return null;
    for(const ext of ['.library','.folder']){
      if(name.toLowerCase().endsWith(ext)){
        const clean=name.slice(0,-ext.length).trim();
        return clean||null;
      }
    }
    return null;
  }
  function recordSuffixAlias(parentId,requestedName){
    const clean=stripFolderSuffix(requestedName);
    if(!clean)return;
    if(suffixAliases.size>=256)suffixAliases.delete(suffixAliases.keys().next().value);
    suffixAliases.set(JSON.stringify([parentId??null,requestedName]),{clean,expires:Date.now()+5000});
  }
  function resolveSuffixAlias(parentId,children,name){
    const key=JSON.stringify([parentId??null,name]);
    const alias=suffixAliases.get(key);
    if(!alias)return undefined;
    if(alias.expires<=Date.now()){suffixAliases.delete(key);return undefined;}
    return children.find(child=>child.directory&&child.name===alias.clean);
  }
  function iconRemoved(id,name){const key=JSON.stringify([id??null,name]);const expires=removedIcons.get(key);if(expires>Date.now())return true;removedIcons.delete(key);return false;}
  function removeIcon(id,name){if(removedIcons.size>=512)removedIcons.delete(removedIcons.keys().next().value);removedIcons.set(JSON.stringify([id??null,name]),Date.now()+180000);}
  const lookup=createListingCache(list);
  const keyFor=path=>mountPath+'/'+path.map(encodeURIComponent).join('/');
  function mountRelative(raw,metadata=false){
    if(mountPath&&raw!==mountPath&&!raw.startsWith(mountPath+'/'))throw new Error('Invalid mount path.');
    return decodePath(raw.slice(mountPath.length)||'/',metadata);
  }
  function lockAt(path){
    const key=keyFor(path), lock=locks.get(key);
    if(lock?.expires>Date.now())return lock;
    locks.delete(key);
  }
  function permitted(request,path){
    const key=keyFor(path);
    for(const [name,lock] of locks){
      if(lock.expires<=Date.now()){locks.delete(name);continue;}
      if((name===key||name.startsWith(key+'/'))&&!String(request.headers.if??'').includes('<'+lock.token+'>'))return false;
    }
    return true;
  }
  let pending=Promise.resolve();

  const tracePrefix=randomBytes(6).toString('hex');
  let traceSequence=0;
  async function serialized(task){
    const ready=pending;
    let release;
    pending=new Promise(resolve=>{release=resolve;});
    await ready;
    try{return await task();}finally{release();}
  }
  const expected = Buffer.from('Basic ' + Buffer.from('xcenter:' + password).toString('base64'));
  return async (request, response) => {
    let receivingPath,putReply;
    const reply = (status, headers = {}, body) => response.writeHead(status, {'Cache-Control': 'no-store', ...headers}).end(body);
    // Finder immediately follows a PUT with another file or its AppleDouble
    // metadata. Acknowledge it only once the receiver and disk space are free.
    // The slow close stays outside the serialized mutation queue.
    const send = (status, headers, body) => {
      if(receivingPath===undefined)return reply(status,headers,body);
      putReply=()=>reply(status,headers,body);
    };

    const mutationStarted=performance.now();
    const traceId=tracePrefix+'-'+(++traceSequence);
    let queueMs=0;
    let lookupMs=0;
    let listingMs=0;
    let listingCalls=0;
    let authenticated=false;

    function timing(stage,extra={}){
      if(!trace||!authenticated)return;

      try{
        trace({
          id:traceId,
          method:request.method,
          stage,
          elapsedMs:performance.now()-mutationStarted,
          ...extra
        });
      }catch{}
    }

    let chunkedReceiveMs;
    let upstreamWriteMs;
    let mutationFolderKind='unknown';
    let mutationResource='unknown';
    let mutationPhase='request';
    let measuredBytes;

    if(['LOCK','UNLOCK','PUT','COPY','MOVE','DELETE','MKCOL'].includes(request.method)){
      response.once('finish',()=>{
        const bytes=Number(request.headers['content-length']??0);

        console.info(
          'Finder mutation',
          request.method,
          response.statusCode,
          'bytes='+(
            Number.isSafeInteger(bytes)&&bytes>=0
              ?bytes:0
          ),
          'framing='+(
            request.headers['content-length']!==undefined
              ?'length'
              :request.headers['transfer-encoding']==='chunked'
                ?'chunked':'none'
          ),
          'received='+(measuredBytes??'unknown'),
          'folder='+mutationFolderKind,
          'resource='+mutationResource,
          'phase='+mutationPhase,
          'elapsedMs='+Math.round(performance.now()-mutationStarted),
          'receiveMs='+(chunkedReceiveMs??'unknown'),
          'upstreamMs='+(upstreamWriteMs??'unknown')
        );
      });
    }
    if (request.headers.host !== '127.0.0.1:' + request.socket.localPort || request.headers.origin) return send(403);
    const authorization = Buffer.from(request.headers.authorization || '');
    if (authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) {
      return send(401, {'WWW-Authenticate': 'Basic realm="X-Center ID Files"'});
    }
    if(!await Promise.resolve(isAuthorized()).catch(()=>false))return send(401);

    authenticated=true;

    const declaredBytes=Number(request.headers['content-length']??0);

    const framing=request.headers['content-length']!==undefined
      ?'length'
      :request.headers['transfer-encoding']==='chunked'
        ?'chunked':'none';

    timing('arrival',{
      bytes:Number.isSafeInteger(declaredBytes)&&declaredBytes>=0
        ?declaredBytes:0,
      framing
    });

    timing('authenticated');

    response.once('finish',()=>{
      timing('finished',{
        status:response.statusCode,
        queueMs,
        lookupMs,
        listingMs,
        listingCalls,
        receiveMs:chunkedReceiveMs,
        upstreamMs:upstreamWriteMs,
        received:measuredBytes,
        framing
      });
    });

    response.once('close',()=>{
      if(!response.writableFinished){
        timing('disconnected',{
          queueMs,lookupMs,listingMs,listingCalls,
          receiveMs:chunkedReceiveMs,
          upstreamMs:upstreamWriteMs
        });
      }
    });

    if (request.method === 'OPTIONS') return send(200, {DAV: write?'1, 2':'1', Allow: methods, 'MS-Author-Via': 'DAV'});
    if (!methods.split(', ').includes(request.method)) return send(405, {Allow: methods});
    let path;
    try {
      path=mountRelative(request.url,!!iconMetadata&&['GET','HEAD','PROPFIND','DELETE'].includes(request.method));
    } catch {
      return send(404);
    }
    const controller = new AbortController();
    response.once('close', () => controller.abort());

    let preparedPut;
    let bufferedPut;
    let metadataPut;
    let reservedPutBytes=0;
    let bodyReceived=false;

    try {
      const synthetic=(name,data)=>({name,size:data.length,metadata:data,directory:false});
      async function iconChildren(entry,names=new Set()){
        const icon=entry.directory&&iconMetadata?await iconMetadata(entry):null;
        if(!icon)return [];
        const items=[];
        if(entry.root){
          if(icon.root&&!names.has('._.')&&!iconRemoved(undefined,'._.'))items.push(synthetic('._.',icon.root));
          if(icon.volumeIcon&&!names.has('.volumeicon.icns')&&!iconRemoved(undefined,'.VolumeIcon.icns'))items.push(synthetic('.VolumeIcon.icns',icon.volumeIcon));
          return items;
        }
        if(icon.resource&&!iconRemoved(entry.id,'Icon\r'))items.push(synthetic('Icon\r',Buffer.alloc(0)));
        if(icon.resource&&!iconRemoved(entry.id,'._Icon\r'))items.push(synthetic('._Icon\r',icon.resource));
        return items;
      }
      async function actualChildren(entry,refresh=false){
        const started=performance.now();

        listingCalls++;

        try{
          return directoryEntries(
            await lookup.get(
              entry.id,controller.signal,refresh
            ),
            protectedFolders
          );
        }finally{
          listingMs+=performance.now()-started;
        }
      }
      async function listedChildren(entry){
        const actual=await actualChildren(entry,!iconRemoved(entry.id,'Icon\r')&&!iconRemoved(entry.id,'._Icon\r'));
        const probes=[];

        if(zeroProbes.size&&isAccountFolder(entry)){
          const existingNames=new Set(
            actual.map(child=>child.name.normalize('NFC').toLowerCase())
          );

          for(const [key,item] of zeroProbes){
            if(item.expires<=Date.now()){
              zeroProbes.delete(key);
              continue;
            }

            if(item.parentId===entry.id&&
               !existingNames.has(item.name.normalize('NFC').toLowerCase()))
              probes.push(item);
          }
        }

        // Provisional entries are visible only inside Finder
        // while the macOS write transaction is in progress.
        const merged=[...actual,...probes];
        if(!iconMetadata)return merged;
        const names=new Set(merged.map(child=>child.name.normalize('NFC').toLowerCase()));
        const result=[...merged];
        for(const child of actual){
          if(!child.directory||names.has(('._'+child.name).normalize('NFC').toLowerCase()))continue;
          const icon=await iconMetadata(child);
          if(icon?.folder&&!iconRemoved(entry.id,'._'+child.name))result.push(synthetic('._'+child.name,icon.folder));
        }
        return [...result,...await iconChildren(entry,names)];
      }
      async function locate(parts) {
        let entry=root, parent=null;
        for(const name of parts){
          if(!entry?.directory)return {};
          parent=entry;
          if(iconMetadata&&!entry.root&&['Icon\r','._Icon\r'].includes(name)){
            entry=(await iconChildren(entry)).find(child=>child.name===name);continue;
          }
          const children=await actualChildren(entry);
          const existing=children.find(child=>child.name===name)
            ??resolveSuffixAlias(entry.id,children,name)
            ??(isAccountFolder(entry)
               ?(liveTransient(zeroProbes,transientKey(entry.id,name))??
                 liveTransient(ephemeralFiles,transientKey(entry.id,name)))
               :undefined);
          if(!existing&&entry.root&&iconMetadata&&['._.','.VolumeIcon.icns'].includes(name)&&!children.some(child=>child.name.normalize('NFC').toLowerCase()===name.normalize('NFC').toLowerCase())){
            const icon=await iconMetadata(entry);
            const data=name==='._.'?icon?.root:icon?.volumeIcon;
            if(data){entry=iconRemoved(undefined,name)?{...synthetic(name,data),suppressed:true}:synthetic(name,data);continue;}
          }
          entry=existing;
          if(!entry&&iconMetadata&&name.startsWith('._')&&!children.some(child=>child.name.normalize('NFC').toLowerCase()===name.normalize('NFC').toLowerCase())){
            const targetName=name.slice(2);
            const folder=children.find(child=>child.directory&&child.name===targetName)??resolveSuffixAlias(parent.id,children,targetName);
            const icon=folder?await iconMetadata(folder):null;
            if(icon?.folder)entry=iconRemoved(parent.id,name)?{...synthetic(name,icon.folder),suppressed:true}:synthetic(name,icon.folder);
          }
        }
        return {entry,parent};
      }
      // XID_TWO_PHASE_PUT_V1
      //
      // Preflight under the mutation queue, receive outside
      // it, then acquire it again for a validated commit.
      // No request-body network reads may occur in the
      // serialized PUT commit section.

      if(request.method==='PUT'){
        const problem=(status,message)=>
          Object.assign(new Error(message),{status});

        const rawLength=request.headers['content-length'];

        const chunked=rawLength===undefined&&
          request.headers['transfer-encoding']?.toLowerCase()==='chunked';

        if(rawLength===undefined&&!chunked){
          mutationPhase='missing-length';
          request.resume();
          return send(411);
        }

        if(rawLength!==undefined&&!/^\d+$/.test(rawLength)){
          request.resume();
          return send(400);
        }

        const declaredSize=rawLength===undefined
          ?undefined:Number(rawLength);

        if(declaredSize!==undefined&&(
          !Number.isSafeInteger(declaredSize)||
          declaredSize<0
        )){
          request.resume();
          return send(400);
        }

        preparedPut=await serialized(async()=>{
          if(controller.signal.aborted||response.destroyed)
            throw problem(400,'Upload interrupted.');

          if(!await Promise.resolve(isAuthorized()).catch(()=>false))
            throw problem(401,'Upload authorization expired.');

          lookup.invalidate();

          const {entry,parent}=await locate(path);
          const name=path.at(-1);

          if(!name||entry?.metadata)
            throw problem(403,'Destination unavailable.');

          if(entry?.directory)
            throw problem(405,'Destination is a directory.');

          if(!parent)
            throw problem(409,'Destination folder unavailable.');

          if(!permitted(request,path))
            throw problem(423,'Destination is locked.');

          const lock=lockAt(path);

          if(lock&&lock.revision!==(entry?.revision??null))
            throw problem(412,'Destination revision changed.');

          if(request.headers['if-none-match']==='*'&&entry)
            throw problem(412,'Destination already exists.');

          const match=request.headers['if-match'];

          if(match&&(
            match==='*'?!entry:
            match!=='"'+entry?.revision+'"'
          ))
            throw problem(412,'Destination revision changed.');

          if(chunked&&!isAccountFolder(parent)&&!(containerId(parent.id)&&(parent.canUpload||entry?.writable)))
            throw problem(411,'Unsupported upload framing.');

          const metadata=isAccountFolder(parent)&&
            isFinderNoise(name);

          if(metadata&&entry&&!entry.ephemeral)
            throw problem(409,'Metadata destination conflicts.');

          const maximumBytes=metadata
            ?maximumMetadataUpload
            :declaredSize??maximumChunkedUpload;

          if(declaredSize!==undefined&&declaredSize>maximumBytes)
            throw problem(413,'Upload exceeds its permitted length.');

          const pathIdentity=JSON.stringify([
            parent.id??null,
            name.normalize('NFC').toLowerCase()
          ]);

          if(receivingPaths.has(pathIdentity))
            throw problem(423,'Another upload is in progress.');

          if(receivingPaths.size>=maximumConcurrentReceivers)
            throw problem(503,'Too many concurrent uploads.');

          if(controller.signal.aborted||response.destroyed)
            throw problem(400,'Upload interrupted.');

          receivingPath=pathIdentity;

          mutationFolderKind=isLibraryFolder(parent)
            ?parent.kind:isAccountFolder(parent)?'regular':'other';

          mutationResource=entry?.ephemeral
            ?'metadata':entry?.probe?'provisional':
              entry?'existing':'new';

          const pending={
            declaredSize,
            maximumBytes,
            metadata,
            name,
            parentId:parent.id??null,
            parentRevision:parent.revision??null,
            parentKind:parent.kind??null,
            parentSecure:!!parent.secure,
            parentHidden:!!parent.hidden,
            entryId:entry?.id??null,
            entryRevision:entry?.revision??null,
            probe:!!entry?.probe,
            lockToken:lock?.token??null
          };
          receivingPaths.set(pathIdentity,pending);
          return pending;
        });

        if(controller.signal.aborted||response.destroyed)
          throw problem(400,'Upload interrupted.');

        mutationPhase=chunked
          ?'receive-chunked':'receive-length';

        const receiveStarted=performance.now();

        if(preparedPut.metadata){
          // Metadata never leaves the local Finder mount.
          // Its complete bounded body is received here,
          // outside the serialized mutation queue.
          metadataPut=await readLimited(
            request,maximumMetadataUpload
          );

          measuredBytes=metadataPut.length;
        }else if(declaredSize===0){
          await readLimited(request,0);

          bufferedPut={
            size:0,
            async *chunks(){},
            async close(){}
          };

          measuredBytes=0;
        }else{
          await reserveSpoolSpace(
            preparedPut.maximumBytes
          );

          reservedPutBytes=preparedPut.maximumBytes;

          bufferedPut=await spoolChunkedUpload(
            request,
            controller.signal,
            preparedPut.maximumBytes
          );

          measuredBytes=bufferedPut.size;
        }

        chunkedReceiveMs=Math.round(
          performance.now()-receiveStarted
        );

        if(
          controller.signal.aborted||
          response.destroyed||
          !request.complete
        )
          throw problem(400,'Upload interrupted.');

        if(
          declaredSize!==undefined&&
          measuredBytes!==declaredSize
        )
          throw problem(400,'Upload length changed.');

        bodyReceived=true;
        mutationPhase='awaiting-commit';

        if(!await Promise.resolve(isAuthorized()).catch(()=>false))
          throw problem(401,'Upload authorization expired.');
      }

      const changing=!['HEAD','GET','PROPFIND'].includes(request.method);
      const queuedAt=performance.now();

      if(changing)timing('queue-enter');

      if(changing)return await serialized(async()=>{
        queueMs=performance.now()-queuedAt;

        timing('queue-acquired',{queueMs});

        if(controller.signal.aborted)return;
        const mutating=['MKCOL','PUT','COPY','MOVE','DELETE'].includes(request.method);
        if(mutating)lookup.invalidate();
        try{
        const lookupStarted=performance.now();
        const {entry,parent}=await locate(path);

        lookupMs+=performance.now()-lookupStarted;

        timing('lookup-complete',{
          queueMs,lookupMs,listingMs,listingCalls
        });

        const name=path.at(-1), key=keyFor(path);

        mutationFolderKind=
          isLibraryFolder(parent)?parent.kind:
          isAccountFolder(parent)?'regular':'other';

        mutationResource=
          entry?.metadata?'icon':
          entry?.ephemeral?'metadata':
          entry?.probe?'provisional':
          entry?'existing':'new';

        if(!name)return send(403);
        if(entry?.metadata){
          if(request.method==='DELETE'){
            removeIcon(parent?.id,name);

            if(parent?.secure&&['Icon\r','._Icon\r'].includes(name))
              await write.cancelOpen?.(parent.id);

            return send(204);
          }

          return send(403);
        }
        if(request.method==='LOCK'){
          request.resume();
          if(request.headers.depth!=='0'&&request.headers.depth!==undefined)return send(403);
          for(const [name,value] of locks)if(value.expires<=Date.now())locks.delete(name);
          if(locks.size>=1000&&!lockAt(path))return send(507);
          let lock=lockAt(path);
          if(lock&&!String(request.headers.if??'').includes('<'+lock.token+'>'))return send(423);
          if(!entry&&!parent)return send(409);
          lock=lock??{token:'opaquelocktoken:'+randomUUID(),path:key,revision:entry?.revision??null};
          lock.expires=Date.now()+300000;
          locks.set(key,lock);
          return send(entry?200:201,{'Content-Type':'application/xml; charset=utf-8','Lock-Token':'<'+lock.token+'>'},'<D:prop xmlns:D="DAV:"><D:lockdiscovery>'+lockXml(lock)+'</D:lockdiscovery></D:prop>');
        }
        if(request.method==='UNLOCK'){
          request.resume();
          const lock=lockAt(path);
          if(!lock||request.headers['lock-token']!=='<'+lock.token+'>')return send(409);
          locks.delete(key);

          const probe=liveTransient(
            zeroProbes,
            transientKey(parent?.id,name)
          );

          if(probe){
            // Finder can unlock and relock an empty
            // provisional resource before sending its data.
            probe.expires=Date.now()+300_000;

            mutationPhase='release-provisional-lock';
          }else{
            mutationPhase='release-lock';
          }

          return send(204);
        }
        if(!permitted(request,path))return send(423);
        if(request.method==='MKCOL'){
          request.resume();
          if(entry)return send(405);
          if(!parent)return send(409);
          await write.mkdir(parent.id,name,controller.signal);
          recordSuffixAlias(parent.id,name);
          return send(201);
        }
        if(request.method==='PUT'){
          if(!preparedPut||!bodyReceived)
            return send(400);

          if(controller.signal.aborted||response.destroyed)
            return;

          if(!await Promise.resolve(isAuthorized()).catch(()=>false))
            return send(401);

          if(controller.signal.aborted||response.destroyed)
            return;

          // The destination may have changed while Finder
          // was supplying the body. Never silently commit
          // against a replacement file or renamed folder.

          if(
            !parent||
            entry?.directory||
            entry?.metadata||
            (parent.id??null)!==preparedPut.parentId||
            (parent.revision??null)!==preparedPut.parentRevision||
            (parent.kind??null)!==preparedPut.parentKind||
            !!parent.secure!==preparedPut.parentSecure||
            !!parent.hidden!==preparedPut.parentHidden
          ){
            mutationPhase='destination-changed';
            return send(409);
          }

          if(
            (entry?.id??null)!==preparedPut.entryId||
            (entry?.revision??null)!==preparedPut.entryRevision
          ){
            mutationPhase='revision-changed';
            return send(412);
          }

          const lock=lockAt(path);

          if(
            (lock?.token??null)!==preparedPut.lockToken||
            !permitted(request,path)
          ){
            mutationPhase='lock-changed';
            return send(423);
          }

          if(lock&&lock.revision!==(entry?.revision??null))
            return send(412);

          if(request.headers['if-none-match']==='*'&&entry)
            return send(412);

          const match=request.headers['if-match'];

          if(match&&(
            match==='*'?!entry:
            match!=='"'+entry?.revision+'"'
          ))
            return send(412);

          const size=measuredBytes;

          if(!Number.isSafeInteger(size)||size<0)
            return send(400);

          if(preparedPut.metadata){
            if(entry&&!entry.ephemeral)return send(409);

            if(!metadataPut)return send(400);

            mutationPhase='local-metadata';

            const data=metadataPut;

            if(ephemeralFiles.size>=256)
              ephemeralFiles.delete(
                ephemeralFiles.keys().next().value
              );

            const item={
              id:'ephemeral:'+randomUUID(),
              name,
              parentId:parent.id,
              size:data.length,
              data,
              created:Date.now(),
              revision:randomUUID(),
              directory:false,
              ephemeral:true,
              expires:Date.now()+600_000
            };

            ephemeralFiles.set(
              transientKey(parent.id,name),item
            );

            if(lock)lock.revision=item.revision;

            return send(entry?204:201);
          }

          if(!bufferedPut)return send(400);

          const buffered=bufferedPut;

          try{
            if((isLibraryFolder(parent)||(isAccountFolder(parent)&&/\.library$/i.test(name)))&&
               size===0&&(!entry||entry.probe)){
              request.resume();

              for(const [probeKey,probe] of zeroProbes){
                if(probe.expires<=Date.now())
                  zeroProbes.delete(probeKey);
              }

              if(zeroProbes.size>=128&&!entry?.probe)
                return send(507);

              // Repeated preliminary writes retain the
              // provisional resource's identity and ETag.
              const probe=entry?.probe?entry:{
                id:'probe:'+randomUUID(),
                name,
                parentId:parent.id,
                size:0,
                created:Date.now(),
                revision:randomUUID(),
                directory:false,
                probe:true
              };

              probe.expires=lock?.expires??Date.now()+300_000;

              zeroProbes.set(
                transientKey(parent.id,name),probe
              );

              if(lock)
                lock.revision=probe.revision;

              measuredBytes=0;
              mutationPhase='provisional';

              return send(entry?204:201);
            }

            const realEntry=entry?.probe?undefined:entry;

            mutationPhase='server-upload';
            const upstreamStarted=performance.now();

            // The server still validates actual file bytes,
            // permissions, library type and storage quota.
            // write.put still checks the committed-file ID.
            const receipt=await write.put(
              parent.id,
              name,
              realEntry,
              size,
              buffered.chunks(),
              controller.signal
            );
            noteLibraryAdoption(parent,receipt);

            upstreamWriteMs=Math.round(
              performance.now()-upstreamStarted
            );

            measuredBytes=size;

            zeroProbes.delete(
              transientKey(parent.id,name)
            );

            lookup.invalidate();

            if(lock)
              lock.revision=(await locate(path)).entry?.revision??null;

            mutationPhase='committed';

            return send(entry?204:201);
          }catch(error){
            mutationPhase='upload-failed';

            // A rejected upload must not leave a provisional
            // resource pretending to be a completed file.
            if(entry?.probe){
              zeroProbes.delete(
                transientKey(parent.id,name)
              );

              if(lock)lock.revision=null;
            }

            throw error;
          }
        }
        request.resume();
        if(!entry)return send(404);
        if(request.method==='DELETE'){
          if(entry.ephemeral){ephemeralFiles.delete(transientKey(parent?.id,name));locks.delete(key);return send(204);}
          if(entry.probe){zeroProbes.delete(transientKey(parent?.id,name));locks.delete(key);return send(204);}
          await write.remove(entry,controller.signal);
          locks.delete(key);return send(204);
        }
        if(request.method==='MOVE'||request.method==='COPY'){
          let destination;
          try{
            if(typeof request.headers.destination!=='string')return send(400);
            const url=new URL(request.headers.destination,'http://'+request.headers.host);
            if(url.origin!=='http://'+request.headers.host||url.search||url.hash)return send(502);
            destination=mountRelative(url.pathname);
          }catch{return send(400);}
          if(!destination.length||!permitted(request,destination))return send(423);
          const target=await locate(destination);
          if(target.entry?.metadata)return send(403);
          if(!target.parent)return send(409);
          if(target.entry&&request.headers.overwrite==='F')return send(412);
          if(target.entry?.id===entry.id)
            return send(request.method==='COPY'?403:204);

          const targetName=destination.at(-1);

          if(request.method==='COPY'){
            const fromApp=!!containerId(entry.id)?.[2];
            const toApp=!!containerId(target.parent.id)&&target.parent.canUpload===true;
            // App copies create a new destination. The source download and destination upload
            // each recheck their account authorization through their normal routes.
            if(!(isAccountFile(entry)||fromApp&&entry.browseable)||
               !(isAccountFolder(target.parent)||toApp)||
               isFinderNoise(targetName)||
               target.entry&&(fromApp||toApp||!isAccountFile(target.entry)))
              return send(403);

            if(!Number.isSafeInteger(entry.size)||entry.size<0)
              return send(409);

            const upstream=await download(
              entry.id,controller.signal,entry
            );

            if(!upstream.ok||!upstream.body)
              return send(502);

            await write.put(
              target.parent.id,
              targetName,
              target.entry,
              entry.size,
              Readable.fromWeb(upstream.body),
              controller.signal
            );

            return send(target.entry?204:201);
          }

          // A real user file must not be renamed into a
          // synthetic metadata sidecar by Finder.
          if(!entry.ephemeral&&isFinderNoise(targetName))
            return send(409);

          // An unfinished upload cannot become a real file
          // merely by renaming it.
          if(entry.probe||target.entry?.probe)return send(409);
          if(entry.ephemeral){
            const nextName=destination.at(-1);
            if(target.parent.id!==parent?.id||
              target.entry&&!target.entry.ephemeral||
              !isFinderNoise(nextName))return send(409);
            ephemeralFiles.delete(transientKey(parent?.id,name));
            ephemeralFiles.set(transientKey(target.parent.id,nextName),{...entry,name:nextName,parentId:target.parent.id,revision:randomUUID()});
            locks.delete(key);return send(target.entry?204:201);
          }
          if(target.entry?.ephemeral)return send(409);
          await write.move(entry,target.parent.id,destination.at(-1),target.entry,controller.signal);
          if(entry.directory)recordSuffixAlias(target.parent.id,destination.at(-1));
          locks.delete(key);return send(target.entry?204:201);
        }
        if(request.method==='PROPPATCH')return send(403);
        return send(405);
        }finally{if(mutating)lookup.invalidate();}
      });
      const lookupStarted=performance.now();
      const {entry}=await locate(path);

      lookupMs+=performance.now()-lookupStarted;

      timing('lookup-complete',{
        lookupMs,listingMs,listingCalls
      });

      if(!entry||entry.suppressed)return send(404);
      if (request.method === 'PROPFIND') {
        request.resume();
        const depth = request.headers.depth;
        if (depth !== '0' && depth !== '1') return send(403);
        const children = depth === '1' && entry.directory ? await listedChildren(entry) : [];
        const xml = '<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">' +
          propertyRow(entry, path,lockAt(path),mountPath) + children.map(child => propertyRow(child, [...path, child.name],lockAt([...path,child.name]),mountPath)).join('') + '</D:multistatus>';
        return send(207, {'Content-Type': 'application/xml; charset=utf-8'}, xml);
      }
      if (entry.directory) return send(200);
      const range = fileRange(request.headers.range, entry.size);
      if (range === false) return send(416, {'Content-Range': 'bytes */' + entry.size});
      const headers = {'Content-Type': 'application/octet-stream', 'Content-Length': entry.size, 'Accept-Ranges': 'bytes',...(entry.revision?{ETag:'"'+entry.revision+'"'}:{})};
      if (range) {
        headers['Content-Length'] = range.end - range.start + 1;
        headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + entry.size;
      }
      if (request.method === 'HEAD') return send(range ? 206 : 200, headers);
      if(entry.metadata)return send(range?206:200,headers,range?entry.metadata.subarray(range.start,range.end+1):entry.metadata);
      if(entry.probe)return send(200,headers,Buffer.alloc(0));
      if(entry.ephemeral){
        const buf=entry.data??Buffer.alloc(0);
        return send(range?206:200,headers,range?buf.subarray(range.start,range.end+1):buf);
      }
      const upstream = await download(entry.id, controller.signal,entry);
      const source = Readable.fromWeb(upstream.body);
      response.writeHead(range ? 206 : 200, {'Cache-Control': 'no-store', ...headers});
      await pipeline(range ? ranged(source, range) : source, response);
    } catch (error) {
      if(request.method==='PUT'){
        // A rejected preflight can populate the listing
        // cache without reaching the mutation callback's
        // existing finally block.
        //
        // Restore the original invalidation behavior so
        // synthetic icons cannot shadow newly created
        // real files after a rejected PUT.
        lookup.invalidate();

        request.resume();

        // A failed receive may clean up only the exact
        // provisional resource seen during preflight.
        // Never delete a replacement or newer probe.
        if(preparedPut?.probe&&!bodyReceived){
          await serialized(async()=>{
            const key=transientKey(
              preparedPut.parentId,preparedPut.name
            );

            const probe=liveTransient(zeroProbes,key);
            const lock=lockAt(path);

            if(
              probe?.id===preparedPut.entryId&&
              probe?.revision===preparedPut.entryRevision&&
              (lock?.token??null)===preparedPut.lockToken
            ){
              zeroProbes.delete(key);

              if(lock&&lock.revision===probe.revision)
                lock.revision=null;
            }
          }).catch(()=>{});
        }
      }

      if (response.headersSent || response.destroyed) response.destroy();
      else {
        const status=error.status||503;
        if(status===429||status>=500)console.warn('Finder request unavailable',request.method,status);
        send(status);
      }
    }finally{
      if(bufferedPut)
        await bufferedPut.close().catch(()=>{});

      if(receivingPath!==undefined)
        receivingPaths.delete(receivingPath);

      reservedSpoolBytes-=reservedPutBytes;
      if(putReply&&!response.destroyed)putReply();
    }
  };
}

export async function mountFinderVolume(url, password, helper=process.resourcesPath&&!process.defaultApp?
  join(process.resourcesPath,'xid-mount'):fileURLToPath(new URL('./macos/xid-mount',import.meta.url))) {
  const child=spawn(helper,[],{stdio:['pipe','pipe','pipe']});
  let result='',diagnostic='';
  child.stdout.on('data',chunk=>{result+=chunk;});
  child.stderr.on('data',chunk=>{diagnostic+=chunk;});
  child.stdin.on('error',()=>undefined);
  const timeout=setTimeout(()=>child.kill(),30000);
  try{
    const completed=once(child,'close');
    child.stdin.end(JSON.stringify({url,password}));
    const [code]=await completed;
    if(code!==0||!result.trim().startsWith('/Volumes/'))
      throw new Error('Finder could not mount your account files.'+(diagnostic.includes('Mount failed')?' '+diagnostic.trim():''));
    return result.trim().replace(/\/$/,'');
  }finally{clearTimeout(timeout);}
}

// One independently authorized loopback server and mount grant per saved account.
export function createFinderIntegration(session, openPath, {showApproval,notifyReveal,onCredentialsRemoved,send=fetch,onError=()=>{},onMounts=()=>{}}={}){
  const accountStore=createFinderAccounts(session,send);
  const active=new Map(),ejected=new Set();
  let pending=Promise.resolve(),stopped=false,enabled=true,started=false,debounce,healthTimer;
  function queue(task){
    const work=pending.then(task);pending=work.catch(()=>{});return work;
  }
  async function mounts(){
    const {stdout}=await run('/sbin/mount',[],{timeout:5000});return stdout;
  }
  function mounted(current,output){return !!current.volume&&output.includes(' on '+current.volume+' (webdav,');}
  async function dispose(current,force=true){
    current.retired=true;
    if(active.get(current.id)===current)active.delete(current.id);
    clearTimeout(current.approvalTimer);
    await current.client.close();
    try{
      if(current.volume&&mounted(current,await mounts())){
        await run('/usr/sbin/diskutil',['unmount',...(force?['force']:[]),current.volume],{timeout:8000});
      }
    }catch(error){
      // Even if macOS refuses to eject, the account grant and local server are
      // revoked. Never leave an old account accessible through a stale volume.
      if(!force)onError(new Error('Close files on the account volume before ejecting.'));
    }finally{
      current.server.close();current.server.closeAllConnections();
      onMounts(active.size);
    }
  }
  async function clearDeadMounts(){
    for(const line of (await mounts()).split('\n')){
      const found=/^http:\/\/127\.0\.0\.1:(\d+)\/X-Center-ID(?:\/(?:X-Center-ID-)?[@a-z0-9._-]{3,25})?\/? on (\/Volumes\/[^ ]+) \(webdav,/.exec(line);
      if(!found)continue;
      const running=await new Promise(resolve=>{
        const socket=connect(Number(found[1]),'127.0.0.1');
        socket.setTimeout(1000);
        socket.once('connect',()=>{socket.destroy();resolve(true);});
        socket.once('error',()=>{socket.destroy();resolve(false);});
        socket.once('timeout',()=>{socket.destroy();resolve(true);});
      });
      if(!running)await run('/usr/sbin/diskutil',['unmount','force',found[2]],{timeout:8000}).catch(()=>{});
    }
  }
  async function createMount(account){
    if(!showApproval)throw new Error('Finder approval support is unavailable.');
    const password=randomBytes(32).toString('base64url'),mountPath='/X-Center-ID/'+account.label;
    let current;
    const client=await openFinderClient(account.request,{
      showApproval:approval=>showApproval({...approval,account}),
      notifyReveal:()=>notifyReveal?.(account),
      onCredentialsRemoved,
      onApproved:()=>{
        if(current&&!current.approvalTimer){
          current.approvalTimer=setTimeout(()=>void queue(async()=>{
            if(active.get(current.id)!==current)return;
            await dispose(current);await reconcile();
          }).catch(onError),15*60_000);
        }
      }
    });
    try{await client.list(undefined,AbortSignal.timeout(15000));}
    catch(error){await client.close();throw error;}
    const server=createServer(finderHandler({password,list:client.list,download:client.download,write:client.write,protectedFolders:true,mountPath,iconMetadata:createFinderIconMetadata(account.request),isAuthorized:async()=>!current?.retired&&(await accountStore.tokens()).includes(account.cookie),trace:createFinderTimingLog()}));
    current={...account,client,server};
    active.set(account.id,current);
    try{
      server.listen(0,'127.0.0.1');await once(server,'listening');
      current.volume=await mountFinderVolume('http://127.0.0.1:'+server.address().port+mountPath+'/',password);
      if(stopped||!(await accountStore.tokens()).includes(account.cookie)){
        await dispose(current);return;
      }
      onMounts(active.size);
    }catch(error){await dispose(current);throw error;}
  }
  async function reconcile({remountEjected=false}={}){
    if(stopped||!enabled)return;
    if(!started){await clearDeadMounts();started=true;}
    const saved=await accountStore.tokens();
    for(const current of [...active.values()]){
      if(!saved.includes(current.cookie)){await dispose(current);}
    }
    const {accounts,unavailable,temporary}=await accountStore.discover();
    const output=await mounts();
    for(const current of [...active.values()]){
      const latest=accounts.find(account=>account.id===current.id);
      if(unavailable.includes(current.cookie)||latest&&(latest.cookie!==current.cookie||latest.label!==current.label)){
        await dispose(current);continue;
      }
      if(!mounted(current,output)){ejected.add(current.id);await dispose(current);continue;}
      try{await current.client.ping();}
      catch(error){if([401,403,404].includes(error.status)){await dispose(current);}}
    }
    if(remountEjected)ejected.clear();
    for(const account of accounts){
      if(stopped||!enabled)break;
      if(active.has(account.id)||ejected.has(account.id))continue;
      try{await createMount(account);}
      catch(error){onError(new Error('Could not connect an account volume. '+(error.status===401?'Sign in again.':'Try reopening X-Center ID.')));}
    }
    onMounts(active.size);
    if(temporary&&!active.size)onError(new Error('Account service temporarily unavailable.'));
    return active.size;
  }
  function schedule(){
    if(stopped||!enabled)return;
    clearTimeout(debounce);
    debounce=setTimeout(()=>void queue(()=>reconcile()).catch(onError),400);
  }
  function cookiesChanged(_event,cookie){
    if([sessionName,switcherName].includes(cookie.name)&&cookie.domain===new URL(issuer).hostname)schedule();
  }
  session.cookies.on('changed',cookiesChanged);
  function start(){
    if(stopped||!enabled)return Promise.resolve();
    if(!healthTimer)healthTimer=setInterval(()=>void queue(()=>reconcile()).catch(onError),30000);
    return queue(()=>reconcile());
  }
  async function setEnabled(value){
    if(stopped)return;
    enabled=value;
    clearTimeout(debounce);
    if(value){ejected.clear();return start();}
    clearInterval(healthTimer);
    healthTimer=undefined;
    return queue(async()=>{
      try{
        for(const current of [...active.values()]){
          // Give macOS a chance to flush pending writes while the server
          // and its account grant are still available.
          if(current.volume&&mounted(current,await mounts())){
            await run('/usr/sbin/diskutil',['unmount',current.volume],{timeout:15000});
          }
          await dispose(current,false);
        }
      }catch{
        enabled=true;
        void start().catch(onError);
        throw new Error('Close open account files in Finder and try again.');
      }
    });
  }
  async function openFiles(){
    await queue(()=>reconcile({remountEjected:true}));
    if(!active.size)throw new Error('Sign in to X-Center ID first.');
    const saved=await accountStore.tokens();
    const selected=[...active.values()].find(current=>current.cookie===saved[0]) ?? active.values().next().value;
    if(!selected?.volume||await openPath(selected.volume))throw new Error('Could not open X-Center ID in Finder.');
  }
  async function lock(){
    await queue(async()=>{
      for(const current of [...active.values()])await dispose(current);
      await reconcile();
    });
  }
  async function disconnect(){
    stopped=true;clearTimeout(debounce);clearInterval(healthTimer);
    session.cookies.removeListener('changed',cookiesChanged);
    await queue(async()=>{
      for(const current of [...active.values()])await dispose(current);
    });
  }
  return {start,openFiles,lock,disconnect,setEnabled};
}
