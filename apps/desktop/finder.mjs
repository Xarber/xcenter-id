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
import {createFinderShortcuts} from './finder-icons.mjs';
import {openFinderClient} from './finder-client.mjs';

const run = promisify(execFile);
const sessionName = '__Host-authnjs';
const readMethods = 'OPTIONS, PROPFIND, HEAD, GET';
const writeMethods = readMethods + ', LOCK, UNLOCK, MKCOL, PUT, MOVE, DELETE, PROPPATCH';
const fileId = /^[a-f0-9-]{36}$/;
const root = {directory: true, name: 'X-Center ID Files'};
const escape = text => String(text).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[character]);

function directoryEntries(listing, protectedFolders) {
  const valid = entry => (fileId.test(entry.id)||/^app:[A-Za-z0-9_-]{1,100}(?::[a-f0-9-]{36})?$/.test(entry.id)) && typeof entry.name === 'string'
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

function decodePath(value) {
  if (!value.startsWith('/') || value.includes('?')) throw new Error('Invalid file path');
  const path = value.split('/').filter(Boolean).map(decodeURIComponent);
  if (path.length > 9 || path.some(name => /[\/\\\x00-\x1f]/u.test(name) || name === '.' || name === '..')) throw new Error('Invalid file path');
  return path;
}

export function finderHandler({password, list, download, write, protectedFolders=false, mountPath=''}) {
  const methods=write?writeMethods:readMethods;
  const locks=new Map();
  const keyFor=path=>mountPath+'/'+path.map(encodeURIComponent).join('/');
  function mountRelative(raw){
    if(mountPath&&raw!==mountPath&&!raw.startsWith(mountPath+'/'))throw new Error('Invalid mount path.');
    return decodePath(raw.slice(mountPath.length)||'/');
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
  async function serialized(task){
    const ready=pending;
    let release;
    pending=new Promise(resolve=>{release=resolve;});
    await ready;
    try{return await task();}finally{release();}
  }
  const expected = Buffer.from('Basic ' + Buffer.from('xcenter:' + password).toString('base64'));
  return async (request, response) => {
    const send = (status, headers = {}, body) => response.writeHead(status, {'Cache-Control': 'no-store', ...headers}).end(body);
    if (request.headers.host !== '127.0.0.1:' + request.socket.localPort || request.headers.origin) return send(403);
    const authorization = Buffer.from(request.headers.authorization || '');
    if (authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) {
      return send(401, {'WWW-Authenticate': 'Basic realm="X-Center ID Files"'});
    }
    if (request.method === 'OPTIONS') return send(200, {DAV: write?'1, 2':'1', Allow: methods, 'MS-Author-Via': 'DAV'});
    if (!methods.split(', ').includes(request.method)) return send(405, {Allow: methods});
    let path;
    try {
      path=mountRelative(request.url);
    } catch {
      return send(404);
    }
    const controller = new AbortController();
    response.once('close', () => controller.abort());
    try {
      async function locate(parts) {
        let entry=root, parent=null;
        for(const name of parts){
          if(!entry?.directory)return {};
          parent=entry;
          const children=await list(entry.id,controller.signal);
          entry=directoryEntries(children,protectedFolders).find(child=>child.name===name);
        }
        return {entry,parent};
      }
      const changing=!['HEAD','GET','PROPFIND'].includes(request.method);
      if(changing)return await serialized(async()=>{
        if(controller.signal.aborted)return;
        const {entry,parent}=await locate(path);
        const name=path.at(-1), key=keyFor(path);
        if(!name)return send(403);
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
          locks.delete(key);return send(204);
        }
        if(!permitted(request,path))return send(423);
        if(request.method==='MKCOL'){
          request.resume();
          if(entry)return send(405);
          if(!parent)return send(409);
          await write.mkdir(parent.id,name,controller.signal);
          return send(201);
        }
        if(request.method==='PUT'){
          if(entry?.directory)return send(405);
          if(!parent)return send(409);
          const size=Number(request.headers['content-length']);
          if(!Number.isSafeInteger(size)||size<0)return send(411);
          const lock=lockAt(path);
          if(lock&&lock.revision!==(entry?.revision??null))return send(412);
          if(request.headers['if-none-match']==='*'&&entry)return send(412);
          if(request.headers['if-match']&&request.headers['if-match']!=='*'&&request.headers['if-match']!=='"'+entry?.revision+'"')return send(412);
          await write.put(parent.id,name,entry,size,request,controller.signal);
          if(lock)lock.revision=(await locate(path)).entry?.revision??null;
          return send(entry?204:201);
        }
        request.resume();
        if(!entry)return send(404);
        if(request.method==='DELETE'){
          await write.remove(entry,controller.signal);
          locks.delete(key);return send(204);
        }
        if(request.method==='MOVE'){
          let destination;
          try{
            if(typeof request.headers.destination!=='string')return send(400);
            const url=new URL(request.headers.destination,'http://'+request.headers.host);
            if(url.origin!=='http://'+request.headers.host||url.search||url.hash)return send(502);
            destination=mountRelative(url.pathname);
          }catch{return send(400);}
          if(!destination.length||!permitted(request,destination))return send(423);
          const target=await locate(destination);
          if(!target.parent)return send(409);
          if(target.entry&&request.headers.overwrite==='F')return send(412);
          if(target.entry?.id===entry.id)return send(204);
          await write.move(entry,target.parent.id,destination.at(-1),target.entry,controller.signal);
          locks.delete(key);return send(target.entry?204:201);
        }
        if(request.method==='PROPPATCH')return send(403);
        return send(405);
      });
      const {entry}=await locate(path);
      if(!entry)return send(404);
      if (request.method === 'PROPFIND') {
        request.resume();
        const depth = request.headers.depth;
        if (depth !== '0' && depth !== '1') return send(403);
        const children = depth === '1' && entry.directory ? directoryEntries(await list(entry.id,controller.signal,true),protectedFolders) : [];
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
      const upstream = await download(entry.id, controller.signal);
      const source = Readable.fromWeb(upstream.body);
      response.writeHead(range ? 206 : 200, {'Cache-Control': 'no-store', ...headers});
      await pipeline(range ? ranged(source, range) : source, response);
    } catch (error) {
      if (response.headersSent || response.destroyed) response.destroy();
      else send(error.status || 503);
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

export function createFinderIntegration(session, openPath, {showApproval,notifyReveal}={}) {
  let active;
  let mounting;
  const getCookie = async () => (await session.cookies.get({name: sessionName, url: issuer}))[0]?.value;
  let disconnecting;
  async function isMounted(volume){
    return run('/sbin/mount',[]).then(({stdout})=>stdout.includes(' on '+volume+' (webdav,'));
  }
  async function disconnect(force=false) {
    if(disconnecting)return disconnecting;
    const current=active;
    if(!current)return;
    disconnecting=(async()=>{
      if(force)await current.client.close();
      if(current.volume&&await isMounted(current.volume)){
        try{await run('/usr/sbin/diskutil',['unmount',...(force?['force']:[]),current.volume],{timeout:8000});}
        catch(error){if(!force)throw new Error('Close files on the X-Center ID volume and try disconnecting again.');}
      }
      if(active===current)active=undefined;
      clearTimeout(current.approvalTimer);
      await current.shortcuts?.close();
      clearInterval(current.healthTimer);
      await current.client.close();
      current.server.close();
      current.server.closeAllConnections();
    })().finally(()=>{disconnecting=undefined;});
    return disconnecting;
  }
  async function clearDeadMounts(){
    const {stdout}=await run('/sbin/mount',[]);
    for(const line of stdout.split('\n')){
      const found=/^http:\/\/127\.0\.0\.1:(\d+)\/X-Center-ID\/? on (\/Volumes\/X-Center-ID(?:-\d+)?) \(webdav,/.exec(line);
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

  session.cookies.on('changed', (_event, cookie) => {
    if (active && cookie.name === sessionName && cookie.domain === new URL(issuer).hostname) {
      void getCookie().then(value => {
        if (active && value !== active.cookie) return disconnect(true);
      }).catch(() => disconnect(true));
    }
  });

  async function start() {
    if(disconnecting)await disconnecting;
    if(active?.volume){
      const mounted=await isMounted(active.volume).catch(()=>false);
      if(mounted&&!(await openPath(active.volume)))return;
      await disconnect();
    }
    await clearDeadMounts();
    const cookie = await getCookie();
    if (!cookie || !/^[A-Za-z0-9._~-]+$/.test(cookie)) throw new Error('Sign in to X-Center ID before connecting Finder.');
    const password = randomBytes(32).toString('base64url');
    async function request(path,{signal,method='GET',body,mount,revision,confirmation}={}) {
      if (!(path==='/account/files/finder'&&body?.action==='close')&&await getCookie() !== cookie) throw Object.assign(new Error('Account changed'), {status: 401});
      const headers={Cookie:sessionName+'='+cookie, ...(mount?{'X-XID-Finder-Mount':mount}:{}),
        ...(revision?{'If-Match':revision}:{}), ...(confirmation?{'X-XID-Finder-Confirmation':confirmation}:{}),
        ...(method!=='GET'?{Origin:issuer,'X-AuthNJS-Request':'account-consent'}:{}),
        ...(body!==undefined?{'Content-Type':'application/json'}:{})};
      const response=await fetch(issuer+path,{redirect:'error',signal,method,headers,body:body===undefined?undefined:JSON.stringify(body)});
      if(!response.ok){
        const detail=await response.json().catch(()=>null);
        throw Object.assign(new Error(detail?.error||'Account files unavailable'),{status:response.status,body:detail});
      }
      return response;
    }
    if(!showApproval)throw new Error('Finder approval support is unavailable.');
    let current;
    const client=await openFinderClient(request,{showApproval,notifyReveal,onApproved:()=>{
      // Unmount at the first secure grant's expiry to discard the OS cache.
      if(current&&!current.approvalTimer){
        current.approvalTimer=setTimeout(()=>void disconnect(true).catch(()=>{}),15*60_000);
      }
    }});
    try{await client.list(undefined,AbortSignal.timeout(10000));}
    catch(error){await client.close();throw error;}
    const server=createServer(finderHandler({password,list:client.list,download:client.download,write:client.write,protectedFolders:true,mountPath:'/X-Center-ID'}));
    current={server,cookie,client,shortcuts:createFinderShortcuts(request)};
    active = current;
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      if (active !== current) throw new Error('Your account changed while connecting Finder.');
      current.volume = await mountFinderVolume('http://127.0.0.1:' + server.address().port + '/X-Center-ID/', password);
      if (active !== current) {
        await run('/usr/sbin/diskutil', ['unmount', current.volume], {timeout: 5000}).catch(() => undefined);
        throw new Error('Your account changed while connecting Finder.');
      }
      if(await openPath(current.volume))throw new Error('Finder could not open the mounted volume.');
      current.healthTimer=setInterval(()=>void client.ping().catch(error=>{
        if([401,403,404].includes(error.status))void disconnect(true).catch(()=>{});
      }),30000);
    } catch (error) {
      if (active === current) await disconnect(true);
      throw error;
    }
  }

  const mount=()=>mounting??=start().finally(()=>{mounting=undefined;});
  async function openApps(){
    await mount();
    const current=active;
    if(!current?.volume)throw new Error('Mount your account first.');
    const entries=directoryEntries(await current.client.list(undefined,AbortSignal.timeout(15000)),true).filter(entry=>entry.appContainer);
    const path=await current.shortcuts.refresh(current.volume,entries);
    if(active!==current)throw new Error('Your account changed.');
    if(await openPath(path))throw new Error('Could not open app shortcuts.');
  }
  return {mount, openApps, lock:async()=>{if(active){await disconnect(true);await start();}}, disconnect};
}
