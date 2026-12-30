import {mutationPages} from './mutation-pages.mjs';
import {sendServiceExport} from './service-export.mjs';
import {recordUsage} from './app-container-usage.mjs';
import {serviceWriteBatch} from './service-write-batch.mjs';
import {openRecordNames,readRecordPayload,recordContext} from './app-record-names.mjs';
import {createRecordPages} from './app-record-pages.mjs';
import {openTrackedPermissions} from './tracked-permissions.mjs';
import {openTracking} from './tracked-items.mjs';
import {openStorageDefaults,standardStorage,validDefaultScope,validStorageCapacity} from './storage-defaults.mjs';
import {normalizeSnapshotSelection,openAppSnapshots} from './app-snapshots.mjs';
import {appFileRoute, openApplicationFiles, serviceOwner} from './application-files.mjs';
import {validateSharing,writeSharing} from './application-sharing.mjs';
import {isUsername} from './identity-profile.mjs';
import {createCipheriv,createHash,randomBytes} from 'node:crypto';
import {statfsSync} from 'node:fs';
import {dirname} from 'node:path';
import {DatabaseSync} from './secure-database.mjs';
const hash=value=>createHash('sha256').update(value).digest('hex');
const name=/^[a-zA-Z0-9_-]{1,80}$/;
const clientPattern='([A-Za-z0-9_-]{1,100})';
const registrationPattern='([0-9a-f-]{36})';
const snapshotRoute=/^\/(v1\/apps|account\/app-backups)\/([A-Za-z0-9_-]{1,100})(?:\/backups)?(?:\/([0-9a-f-]{36}))?(?:\/(restore|permission|dismiss))?$/;
const delegatedFiles=new RegExp('^/v1/apps/'+clientPattern+'/files'+appFileRoute);
const accountBinaryFiles=new RegExp('^/account/app-files/'+clientPattern+appFileRoute);
const serviceBinaryFiles=new RegExp('^/account/app-storage/'+registrationPattern+'/files'+appFileRoute);
const serviceRecords=/^\/account\/app-storage\/([0-9a-f-]{36})\/browse(?:\/([A-Za-z0-9_-]{1,80})(?:\/([A-Za-z0-9_-]{1,120}))?)?$/;
const accountToken=req=>/^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(req.headers.authorization??'')?.[1];
const responseHeaders={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
  'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Authorization, Content-Type, If-Match',
  'Access-Control-Allow-Methods':'GET, POST, PUT, PATCH, DELETE, OPTIONS'};
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
export function openApplicationData({path,key,registry,accounts,authenticate,friends,reserveRender,trackingAccess,trackingScopes,otherUsage=()=>0,notify=()=>{}}){
  if(key?.length!==32)throw new Error('Application data requires a 256-bit storage key');
  const db=new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=3000');
  let names;
  try{names=openRecordNames(db,key,{initialize:true});}
  catch(error){db.close();throw error;}
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_records(client TEXT NOT NULL,owner TEXT NOT NULL,collection TEXT NOT NULL,id TEXT NOT NULL,
      public_key TEXT NOT NULL,readers TEXT NOT NULL,public INTEGER NOT NULL DEFAULT 0,revision INTEGER NOT NULL,bytes INTEGER NOT NULL,envelope BLOB NOT NULL${names.extraColumn},
      PRIMARY KEY(client,owner,collection,id)) STRICT;
    CREATE INDEX IF NOT EXISTS app_records_owner ON app_records(owner,client);
    CREATE TABLE IF NOT EXISTS app_readers(client TEXT NOT NULL,owner TEXT NOT NULL,collection TEXT NOT NULL,id TEXT NOT NULL,reader TEXT NOT NULL,PRIMARY KEY(client,owner,collection,id,reader)) STRICT;
    CREATE TABLE IF NOT EXISTS app_storage(client TEXT PRIMARY KEY,capacity INTEGER NOT NULL DEFAULT 10485760,
      secret TEXT,shared TEXT NOT NULL DEFAULT '[]',requests TEXT NOT NULL DEFAULT '[]') STRICT;
    CREATE INDEX IF NOT EXISTS app_storage_publishers ON app_storage(client) WHERE shared<>'[]';
    CREATE TABLE IF NOT EXISTS app_file_visibility(client TEXT PRIMARY KEY) STRICT;
    CREATE TABLE IF NOT EXISTS account_container_preferences(owner TEXT PRIMARY KEY, show_all INTEGER NOT NULL DEFAULT 1, developer_records INTEGER NOT NULL DEFAULT 0) STRICT;
    CREATE TABLE IF NOT EXISTS app_data_grants(owner TEXT NOT NULL,source TEXT NOT NULL,destination TEXT NOT NULL,collection TEXT NOT NULL,
      PRIMARY KEY(owner,source,destination,collection)) STRICT;`);
  if(!db.prepare('PRAGMA table_info(app_storage)').all().some(column=>column.name==='capacity_override')){
    db.exec('BEGIN IMMEDIATE');
    try{
      db.exec('ALTER TABLE app_storage ADD COLUMN capacity_override INTEGER NOT NULL DEFAULT 0');
      const setOverride=db.prepare('UPDATE app_storage SET capacity_override=1 WHERE client=?');
      for(const row of db.prepare('SELECT client,capacity FROM app_storage').all()){
        if(row.capacity!==standardStorage||accounts.wasAppCapacityEdited?.(row.client))setOverride.run(row.client);
      }
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  }
  db.exec('CREATE TABLE IF NOT EXISTS app_storage_resets(client TEXT PRIMARY KEY,since INTEGER NOT NULL) STRICT');
  const recordPages=createRecordPages(db,key,accounts,decode,names);
  const storageDefaults=openStorageDefaults(db);
  const settings=db.prepare('SELECT * FROM app_storage WHERE client=?');
  const setting=client=>settings.get(client);
  const serviceSecret=db.prepare('SELECT secret FROM app_storage WHERE client=?');
  const storageOverride=db.prepare('SELECT capacity_override,capacity FROM app_storage WHERE client=?');
  const storageReset=db.prepare('SELECT since FROM app_storage_resets WHERE client=?');
  const publishedCollections=db.prepare("SELECT client,shared FROM app_storage WHERE shared<>'[]'");
  const sharingClients=db.prepare(`SELECT a.client FROM json_each(?) j CROSS JOIN app_storage a
    ON a.client=j.value WHERE a.requests <> '[]'`);
  const readSharing=db.prepare('SELECT shared,requests FROM app_storage WHERE client=?');
  const hasGrant=db.prepare('SELECT 1 FROM app_data_grants WHERE owner=? AND source=? AND destination=? AND collection=?');
  const capacity=client=>{
    const row=storageOverride.get(client);
    return row?.capacity_override?row.capacity:storageDefaults.at(storageReset.get(client)?.since??registry.storageCreated?.(client));
  };
  const badge=client=>registry.permissionBadge?registry.permissionBadge(client):registry.brand(client);
  const stateOf=client=>registry.activeState?registry.activeState(client):registry.has(client)&&registry.brand(client);
  const available=(app,needsVerification)=>!!app&&(!needsVerification||!!app.verified)&&accounts.available(app.owner);
  const allowedClient=(client,needsVerification)=>available(stateOf(client),needsVerification);
  const registered=client=>allowedClient(client,false);
  const verified=client=>allowedClient(client,true);
  const {serviceUsage,accountUsage,containers}=recordUsage(db);
  const serviceWrites=serviceWriteBatch(db);
  // Reuse compiled commands, never the previous caller's data. Do not copy
  // an old encrypted value into JS merely to check a revision or byte count.
  const existingRecord=db.prepare('SELECT revision,bytes,readers,public FROM app_records WHERE client=? AND owner=? AND collection=? AND id=?');
  const recordRevision=db.prepare('SELECT revision FROM app_records WHERE client=? AND owner=? AND collection=? AND id=?');
  const deleteRecord=db.prepare('DELETE FROM app_records WHERE client=? AND owner=? AND collection=? AND id=? AND revision=?');
  const removeReaders=db.prepare('DELETE FROM app_readers WHERE client=? AND owner=? AND collection=? AND id=?');
  const insertReader=db.prepare('INSERT INTO app_readers VALUES(?,?,?,?,?)');
  const upsertRecord=db.prepare(`INSERT INTO app_records VALUES(?,?,?,?,?,?,?,?,?,?${names.extraPlaceholder})
    ON CONFLICT(client,owner,collection,id) DO UPDATE SET
      readers=excluded.readers,public=excluded.public,revision=excluded.revision,bytes=excluded.bytes,envelope=excluded.envelope`);
  const visible=db.prepare('SELECT 1 FROM app_file_visibility WHERE client=?');
  const preferences=db.prepare('SELECT * FROM account_container_preferences WHERE owner=?');
  const containerPrefs=owner=>{
    const row=preferences.get(owner);
    return {
      showAll:row?.show_all!==0,
      developerRecords:row?!!row.developer_records:(accounts.linkGrants?.(owner)??registry.published())
        .some(app=>visible.get(app.client)&&stateOf(app.client)?.owner===owner),
    };
  };
  const developerContainer=(owner,client)=>{
    const app=stateOf(client);
    return app?.owner===owner&&available(app,false)&&sourceLinked(owner,client)&&containerPrefs(owner).developerRecords;
  };
  const usage=client=>{
    const records=serviceUsage.get(client);
    return {...records,used:records.used+binary.bytes(serviceOwner,client)};
  };
  const accountBytes=owner=>accountUsage.get(owner).used+tracking.totals(owner).reduce((n,r)=>n+r.bytes,0)+binary.bytes(owner)+snapshots.bytes(owner);
  const hasDiskRoom=()=>{
    if(path===':memory:')return true;
    const space=statfsSync(dirname(path));
    return Number(space.bavail)*Number(space.bsize)>=256*1024**2;
  };
  const binary=openApplicationFiles({db,key,reserveRender,hasDiskRoom,remaining:(owner,client)=>owner===serviceOwner
    ?capacity(client)-usage(client).used
    :(accounts.storageCapacity?.(owner)??10485760)-accountBytes(owner)-otherUsage(owner)});
  const snapshots=openAppSnapshots(db,{names,editable:binary.editable,restoredFileMetadata:binary.restoredFileMetadata});
  const remainingBackup=owner=>(accounts.storageCapacity?.(owner)??10485760)-accountBytes(owner)-otherUsage(owner);
  function restoreRecords(snapshot){
    const {id,owner,client}=snapshot;
    const getCurrent=db.prepare('SELECT revision,public,readers FROM app_records WHERE owner=? AND client=? AND collection=? AND id=?');
    const put=db.prepare(`INSERT INTO app_records VALUES(?,?,?,?,?,?,?,?,?,?${names.extraPlaceholder})
      ON CONFLICT(client,owner,collection,id) DO UPDATE SET readers=excluded.readers,public=excluded.public,
      revision=excluded.revision,bytes=excluded.bytes,envelope=excluded.envelope`);
    const rows=mutationPages(db,'v.* FROM app_snapshot_records r JOIN app_snapshot_record_versions v USING(version)',
      'r','r.snapshot=? AND v.owner=? AND v.client=?',[id,owner,client],8);
    for(const saved of rows){
      const current=getCurrent.get(owner,client,saved.collection,saved.id);
      const logical=names.open(saved);
      const content=Buffer.from(JSON.stringify(decode(logical).data));
      const row={...saved,owner,client,revision:Math.max(Date.now(),saved.revision+1,(current?.revision??0)+1),
        public:current?.public??0,readers:current?.readers??'[]'};
      const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
      cipher.setAAD(recordContext({...logical,revision:row.revision,public:row.public,readers:row.readers}));
      const bytes=Buffer.concat([cipher.update(content),cipher.final()]);
      put.run(client,owner,row.collection,row.id,row.public_key,row.readers,row.public,row.revision,
        content.length+1024+JSON.parse(row.readers).length*256,Buffer.concat([nonce,cipher.getAuthTag(),bytes]),...names.labelValues(row));
    }
    if(JSON.parse(snapshot.selection).records===null){
      const missing='NOT EXISTS(SELECT 1 FROM app_snapshot_records r JOIN app_snapshot_record_versions restored USING(version) WHERE r.snapshot=? AND restored.collection=';
      db.prepare(`DELETE FROM app_readers WHERE owner=? AND client=? AND ${missing}app_readers.collection AND restored.id=app_readers.id)`).run(owner,client,id);
      db.prepare(`DELETE FROM app_records WHERE owner=? AND client=? AND ${missing}app_records.collection AND restored.id=app_records.id)`).run(owner,client,id);
    }
    if(remainingBackup(owner)<0)fail(409,'There is not enough account storage to restore this backup.');
  }
  const dashboardServiceClient=(req,id)=>{
    const owner=accounts.current(req)?.owner;
    const client=owner&&registry.lookup(owner,id)?.client;
    return client&&verified(client)&&registry.brand(client)?.owner===owner?client:null;
  };
  const authenticateFileAccess=async (req,client)=>{
    const token=accountToken(req);
    if(!token||!registered(client))return null;
    if(token.startsWith('xid-db-'))return verified(client)&&serviceSecret.get(client)?.secret===hash(token)?{owner:serviceOwner,scopes:new Set()}:null;
    const principal=await authenticate(token);
    return principal?.client===client&&principal.owner!==serviceOwner&&sourceLinked(principal.owner,client)
      ?{owner:principal.owner,scopes:principal.scopes===undefined?null:new Set(principal.scopes)}:null;
  };
  const authenticateFiles=async (req,client)=>(await authenticateFileAccess(req,client))?.owner??null;
  function browseRecords(res,answer,url,owner,client,collection,id,live){
    if(!collection){
      // Fetch one bound label per collection. Do not select any of the payloads.
      const collections=db.prepare(`SELECT collection,count(*) AS records,sum(bytes) AS bytes,
          min(id) AS id,public_key${names.sealed?',sealed_name':''}
        FROM app_records WHERE owner=? AND client=? GROUP BY collection`).all(owner,client)
        .map(row=>({collection:names.open({...row,client,owner}).collection,records:row.records,bytes:row.bytes}))
        .sort((a,b)=>a.collection<b.collection?-1:a.collection>b.collection?1:0);
      return answer(200,{collections});
    }
    const group=names.collection(client,collection);
    const lookup=value=>names.identifier(client,owner,collection,value);
    if(id){
      const stored=db.prepare('SELECT * FROM app_records WHERE client=? AND owner=? AND collection=? AND id=?').get(client,owner,group,lookup(id));
      if(!stored)fail(404,'Record unavailable.');
      const row=names.open(stored);
      const value=decode(row);
      if(url.searchParams.get('metadata')==='1')return answer(200,{id:row.id,revision:row.revision,bytes:row.bytes,sha256:value.sha256});
      if(owner===serviceOwner){
        // Only the app service token on /v1 may obtain the original content.
        const content=Buffer.from(JSON.stringify(value.data));
        return sendServiceExport({res,headers:responseHeaders,key,client,name:id+'.json',size:content.length,chunks:[content],
          live:()=>live()&&db.prepare('SELECT revision FROM app_records WHERE client=? AND owner=? AND collection=? AND id=?')
            .get(client,owner,group,lookup(id))?.revision===row.revision});
      }
      if(url.searchParams.get('edit')==='1')return answer(200,{revision:row.revision,data:value.data,sha256:value.sha256});
      return res.writeHead(200,{'Content-Type':'application/json','Content-Disposition':'attachment; filename="'+id+'.json"',
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).end(JSON.stringify(value.data,null,url.searchParams.get('finder')==='1'?undefined:2));
    }
    const cursor=url.searchParams.get('cursor')??'';
    if(cursor&&!/^[A-Za-z0-9_-]{1,120}$/.test(cursor))fail(422,'Invalid cursor.');
    const rows=db.prepare('SELECT * FROM app_records WHERE client=? AND owner=? AND collection=? AND id>? ORDER BY id LIMIT 101').all(client,owner,group,lookup(cursor));
    const page=rows.slice(0,100).map(names.open);
    return answer(200,{records:page.map(row=>{
      const value=decode(row);
      return {id:row.id,bytes:row.bytes,sha256:value.sha256,...(url.searchParams.get('finder')==='1'?{
        revision:row.revision,contentBytes:Buffer.byteLength(JSON.stringify(value.data)),
      }:{})};
    }),nextCursor:rows.length>100?page[99].id:null});
  }
  const sharing=client=>{
    const row=readSharing.get(client);
    return {shared:JSON.parse(row?.shared??'[]'),requests:JSON.parse(row?.requests??'[]')};
  };
  const prepareSharing=(client,input)=>validateSharing(input,{
    client,verified,existing:sharing(client).requests,
    published:(source,collection)=>verified(source)&&sharing(source).shared.includes(collection),
  });
  // Many destinations can request several collections from the same
  // publisher. Only share lookups within one synchronous response.
  const oncePerClient=read=>{
    const values=new Map();
    return client=>{
      if(!values.has(client))values.set(client,read(client));
      return values.get(client);
    };
  };
  const sharedBy=source=>verified(source)?new Set(JSON.parse(readSharing.get(source)?.shared??'[]')):null;
  const requested=(client,subject=null,exportsFor=oncePerClient(sharedBy))=>{
    const mayRead=oncePerClient(source=>registry.crossReadAllowed(source,client));
    return JSON.parse(readSharing.get(client)?.requests??'[]').filter(item=>
      (subject===null||subject===client||item.source===subject)&&exportsFor(item.source)?.has(item.collection)&&mayRead(item.source));
  };
  const sourceLinked=(owner,client)=>!!accounts.linkedGrant(owner,client)&&registry.access(owner,client).allowed;
  const tracking=openTracking({db,key,accounts,friends,access:trackingAccess,linked:sourceLinked,registry,body,remaining:remainingBackup,hasDiskRoom});
  const trackedPermissions=openTrackedPermissions({db,accounts,registry,linked:sourceLinked,scopes:trackingScopes,notify});
  const requestsForOwner=(owner,client,subject=null,linkedTo=oncePerClient(id=>sourceLinked(owner,id)),exportsFor)=>{
    const requests=requested(client,subject,exportsFor);
    if(!requests.length)return [];
    const connected=registry.has(client)&&linkedTo(client);
    return requests.map(item=>{
      const linked=linkedTo(item.source);
      return {...item,linked,enabled:!!(linked&&connected&&hasGrant.get(owner,item.source,client,item.collection))};
    });
  };
  function decode(row){
    const raw=readRecordPayload(key,row);
    return {id:row.id,revision:row.revision,public:!!row.public,data:JSON.parse(raw),sha256:hash(raw)};
  }
  async function body(req){
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))fail(415,'JSON required.');
    const parts=[];let size=0;
    for await(const part of req.iterator({destroyOnReturn:false})){size+=part.length;if(size>65536){req.resume();fail(413,'Record exceeds 64 KB.');}parts.push(part);}
    try{const input=JSON.parse(Buffer.concat(parts));if(input&&typeof input==='object'&&!Array.isArray(input))return input;}catch{}
    fail(400,'Invalid JSON object.');
  }
  return {
    removeAccount(owner){
      db.exec('BEGIN IMMEDIATE');
      try{
        tracking.remove(owner);
        db.prepare('DELETE FROM account_container_preferences WHERE owner=?').run(owner);
        db.prepare('DELETE FROM app_data_grants WHERE owner=?').run(owner);
        db.prepare('DELETE FROM app_readers WHERE owner=? OR reader=?').run(owner,owner);
        db.prepare('DELETE FROM app_records WHERE owner=?').run(owner);
        snapshots.removeOwner(owner);
        binary.removeAccount(owner);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    canProtectAppData(owner,client){
      return accounts.available(owner)&&sourceLinked(owner,client)&&registry.supportsProtectedStorage(client);
    },
    requested,
    sharing,
    prepareSharing,
    fileVisibility:client=>!!visible.get(client),
    sharingSources(client,owner){
      const exporters=new Map(publishedCollections.all().map(row=>[row.client,row.shared]));
      if(!exporters.size)return [];
      return registry.published([...exporters.keys()])
        .filter(app=>app.client!==client&&exporters.has(app.client)&&verified(app.client)&&
          registry.access(owner,app.client).allowed&&registry.crossReadAllowed(app.client,client))
        .map(app=>({client:app.client,name:app.name,collections:JSON.parse(exporters.get(app.client))})).filter(app=>app.collections.length);
    },
    notifyAccount:tracking.notify,
    trackingTargets(owner,reader){
      return db.prepare('SELECT target,mode FROM tracked_targets WHERE owner=? AND reader=?').all(owner,reader)
        .filter(row=>row.target==='@dashboard'||sourceLinked(owner,row.target))
        .map(row=>({...row,label:row.target==='@dashboard'?'X-Center ID':badge(row.target)?.name??row.target}));
    },
    requestsForOwner:(owner,client)=>requestsForOwner(owner,client),
    accountUsage:accountBytes,
    containers:owner=>{
      const rows=new Map(containers.all(owner).map(row=>[row.client,row]));
      for(const {client,bytes} of tracking.totals(owner)){
        const row=rows.get(client)??{client,bytes:0,records:0};
        rows.set(client,{...row,bytes:row.bytes+bytes,trackingBytes:bytes});
      }
      const fileTotals=new Map(binary.totals(owner).map(row=>[row.client,row]));
      const folderClients=new Set(binary.visibleFolders(owner).map(row=>row.client));
      const rootClients=new Set(binary.writableRoots(owner).map(row=>row.client));
      for(const client of [...fileTotals.keys(),...folderClients,...rootClients]){
        if(!rows.has(client)&&(fileTotals.has(client)||sourceLinked(owner,client)&&registered(client)))rows.set(client,{client,bytes:0,records:0});
      }
      if(!rows.size)return [];
      const prefs=containerPrefs(owner);
      return [...rows.values()].map(row=>{
        const brand=badge(row.client);
        const files=fileTotals.get(row.client);
        const app=stateOf(row.client);
        const linked=available(app,false)&&sourceLinked(owner,row.client);
        const canManage=!!(linked&&app.owner===owner&&prefs.developerRecords);
        const rootWritable=!!linked&&rootClients.has(row.client);
        const browseFiles=!!linked&&(!!files?.browseable||folderClients.has(row.client)||rootWritable);
        const hasData=row.trackingBytes>0||row.records>0||(files?.files??0)>0||browseFiles;
        return {...row,bytes:row.bytes+(files?.bytes??0),name:row.client==='@dashboard'?'X-Center ID':brand?.name??'App storage',
          showInFiles:hasData&&(prefs.showAll||canManage||browseFiles),canManage,canBrowse:hasData&&(canManage||browseFiles),rootWritable,visibleBytes:canManage?row.bytes+(files?.bytes??0):files?.visibleBytes??0,
          icon:brand?.iconUrl??brand?.icon??null};
      });
    },
    revokeApp(owner,client){
      db.exec('BEGIN IMMEDIATE');
      try{
        tracking.remove(owner,client);
        db.prepare('DELETE FROM app_data_grants WHERE owner=? AND (source=? OR destination=?)').run(owner,client,client);
        db.prepare('DELETE FROM app_readers WHERE client=? AND (owner=? OR reader=?)').run(client,owner,owner);
        db.prepare('DELETE FROM app_records WHERE client=? AND owner=?').run(client,owner);
        snapshots.removeOwner(owner,client);
        binary.removeApp(owner,client);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    permissions(owner,subject=null){
      const grants=accounts.linkGrants?.(owner);
      const linked=grants&&sharingClients.all(JSON.stringify(grants.map(row=>row.client))).map(row=>row.client);
      if(linked?.length===0)return [];
      // Reuse presentation data only during this synchronous response. A
      // restriction, unlink, grant or icon change is observed on the next read.
      const brand=oncePerClient(badge);
      const linkedTo=oncePerClient(client=>sourceLinked(owner,client));
      const exportsFor=oncePerClient(sharedBy);
      return registry.published(linked).flatMap(app=>{
        if(!linkedTo(app.client))return [];
        return requestsForOwner(owner,app.client,subject,linkedTo,exportsFor).filter(item=>item.linked).map(item=>{
          const source=brand(item.source),destination=brand(app.client);
          return {...item,destination:app.client,destinationName:app.name,unsecure:!!destination?.local,
            sourceName:source?.name??registry.publicDetails(item.source)?.name??item.source,sourceIcon:source?.iconUrl??null,
            destinationIcon:destination?.iconUrl??null};
        });
      });
    },
    authorize(owner,client,selected){
      const allowed=new Set(selected);
      let changed=false;
      db.exec('BEGIN IMMEDIATE');
      try{
        for(const item of requestsForOwner(owner,client)){
          const id=item.source+'/'+item.collection;
          const update=item.linked&&allowed.has(id)
            ?db.prepare('INSERT OR IGNORE INTO app_data_grants VALUES(?,?,?,?)').run(owner,item.source,client,item.collection)
            :db.prepare('DELETE FROM app_data_grants WHERE owner=? AND source=? AND destination=? AND collection=?').run(owner,item.source,client,item.collection);
          changed=changed||update.changes>0;
        }
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
      return changed;
    },
    async handle(req,res,url){
      const answer=(code,data)=>res.writeHead(code,{...responseHeaders,'Content-Type':'application/json'}).end(JSON.stringify(data));
      try{
        if(req.method==='OPTIONS')return answer(204,{});
        if(['/account/tracked-items','/v1/tracked-items'].includes(url.pathname))return await tracking.handle(req,url,answer);
        if(url.pathname==='/account/admin/service-storage-defaults'){
          if(accounts.adminStatus(req,req.method!=='GET')!==200)fail(403,'Confirm administrator access.');
          if(req.method==='GET')return answer(200,{capacity:storageDefaults.current()});
          if(req.method!=='POST'||!accounts.allowsMutation(req))fail(403,'Invalid storage settings request.');
          const input=await body(req);
          if(!validStorageCapacity(input.capacity)||!validDefaultScope(input.scope))fail(422,'Choose a valid capacity and who receives it.');
          storageDefaults.set(input.capacity,input.scope);
          return answer(200,{capacity:storageDefaults.current()});
        }
        const backup=(url.pathname.startsWith('/account/app-backups/')||/^\/v1\/apps\/[^/]+\/backups(?:\/|$)/.test(url.pathname))&&snapshotRoute.exec(url.pathname);
        if(backup){
          const [,mode,client,id,action]=backup;
          const delegated=mode==='v1/apps';
          const owner=delegated?await authenticateFiles(req,client):accounts.current(req)?.owner;
          if(!owner||owner===serviceOwner||!registered(client)||!sourceLinked(owner,client))fail(403,'App backup access is not granted.');
          const settings=snapshots.policy(client);
          const allowed=snapshots.allowed(owner,client);
          if(delegated&&(!settings||!allowed||action&&action!=='restore'))fail(403,'This account has not granted app backups.');
          if(req.method==='GET'&&!action&&!id)return answer(200,{
            policy:settings?{version:settings.version,restore:!!settings.restore,selection:JSON.parse(settings.selection)}:null,allowApp:allowed,snapshots:snapshots.list(owner,client),
          });
          if(!delegated&&(!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent')){
            fail(403,'Change backups from your account.');
          }
          if(!delegated&&action==='permission'&&!id&&req.method==='PUT'){
            const input=await body(req);
            if(typeof input.enabled!=='boolean'||input.enabled&&!snapshots.policy(client))fail(422,'Choose an available backup permission.');
            if(accounts.current(req)?.owner!==owner||!sourceLinked(owner,client))fail(403,'App backup access changed.');
            snapshots.allow(owner,client,input.enabled);
            return answer(200,{ok:true});
          }
          const remaining=()=>remainingBackup(owner);
          if(req.method==='POST'&&!id&&!action){
            if(!hasDiskRoom())fail(503,'Storage is temporarily unavailable.');
            return answer(201,snapshots.create(owner,client,remaining,fail,delegated));
          }
          if(id&&!action&&req.method==='DELETE'){
            if(!snapshots.delete(owner,client,id,delegated))fail(404,'Backup unavailable.');
            return answer(200,{ok:true});
          }
          if(delegated&&id&&action==='restore'&&req.method==='POST'){
            snapshots.requestRestore(owner,client,id,fail);
            return answer(202,{pending:true});
          }
          if(!delegated&&id&&action==='dismiss'&&req.method==='POST'){
            if(!snapshots.dismissRequest(owner,client,id))fail(404,'Backup unavailable.');
            return answer(200,{ok:true});
          }
          if(!delegated&&id&&action==='restore'&&req.method==='POST'){
            if(!accounts.recentlyConfirmed(req))fail(403,'Confirm your identity before restoring.');
            if(!hasDiskRoom())fail(503,'Storage is temporarily unavailable.');
            snapshots.restore(owner,client,id,remaining,restoreRecords,fail);
            return answer(200,{ok:true});
          }
          fail(405,'Backup method unavailable.');
        }
        const appFiles=delegatedFiles.exec(url.pathname);
        if(appFiles){
          const [,client,...route]=appFiles;
          const auth=await authenticateFileAccess(req,client);
          if(!auth)fail(403,'Application file access is not granted.');
          return await binary.handle(req,res,url,{owner:auth.owner,client,scopes:auth.scopes,
            live:async()=>(await authenticateFileAccess(req,client))?.owner===auth.owner},route,responseHeaders);
        }
        if(url.pathname==='/account/file-container-preferences'){
          const session=accounts.current(req);if(!session)fail(401,'Sign in first.');
          if(req.method==='GET')return answer(200,containerPrefs(session.owner));
          if(req.method!=='POST'||!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent')fail(403,'Use account settings.');
          const input=await body(req);if(accounts.current(req)?.owner!==session.owner)fail(401,'Sign in again.');
          if(!input||Object.keys(input).length!==1||!Object.keys(input).every(k=>['showAll','developerRecords'].includes(k)&&typeof input[k]==='boolean'))fail(422,'Invalid preference.');
          const prefs={...containerPrefs(session.owner),...input};
          db.prepare('INSERT INTO account_container_preferences VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET show_all=excluded.show_all,developer_records=excluded.developer_records').run(session.owner,Number(prefs.showAll),Number(prefs.developerRecords));
          return answer(200,prefs);
        }
        const accountFiles=accountBinaryFiles.exec(url.pathname);
        if(accountFiles){
          const owner=accounts.current(req)?.owner;
          if(!owner)fail(401,'Sign in to open this folder.');
          const [,client,...route]=accountFiles;
          if(!registered(client)||!sourceLinked(owner,client))fail(404,'App folder unavailable.');
          const canManage=!!developerContainer(owner,client);
          const live=()=>accounts.current(req)?.owner===owner&&registered(client)&&sourceLinked(owner,client);
          if(req.method!=='GET'&&(!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent')){
            fail(403,'Change files from your account.');
          }
          return await binary.handle(req,res,url,{owner,client,dashboard:true,browseableOnly:!canManage,live,canReadPrivate:()=>!!developerContainer(owner,client)},route,responseHeaders);
        }
        const serviceFiles=serviceBinaryFiles.exec(url.pathname);
        if(serviceFiles){
          const [,id,...route]=serviceFiles;
          const client=dashboardServiceClient(req,id);
          if(!client)fail(404,'Service storage unavailable.');
          return await binary.handle(req,res,url,{owner:serviceOwner,client,readOnly:true,live:()=>dashboardServiceClient(req,id)===client},route,responseHeaders);
        }
        const browseService=serviceRecords.exec(url.pathname);
        if(browseService){
          const [,registration,collection,id]=browseService;
          const client=dashboardServiceClient(req,registration);
          if(!client)fail(404,'Service storage unavailable.');
          if(req.method!=='GET')fail(405,'This view is read-only.');
          return await browseRecords(res,answer,url,serviceOwner,client,collection,id,()=>dashboardServiceClient(req,registration)===client);
        }
        const container=/^\/account\/file-containers\/([A-Za-z0-9_-]{1,100})(?:\/([A-Za-z0-9_-]{1,80})(?:\/([A-Za-z0-9_-]{1,120}))?)?$/.exec(url.pathname);
        const fileOwner=container&&(()=>{
          const owner=accounts.current(req)?.owner;
          if(!owner)fail(401,'Sign in to open this folder.');
          if(!developerContainer(owner,container[1]))fail(404,'App folder unavailable.');
          if(req.method!=='GET'&&(!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent'))fail(403,'Change app records from your account.');
          return owner;
        })();
        if(container&&req.method==='GET')return browseRecords(res,answer,url,fileOwner,...container.slice(1));
        if(url.pathname==='/account/app-data-permissions'){
          const session=accounts.current(req);if(!session)fail(401,'Sign in first.');
          if(req.method==='GET'){
            const client=url.searchParams.get('client');
            if(client===null)return answer(200,{permissions:this.permissions(session.owner)});
            if(!/^[A-Za-z0-9_-]{1,100}$/.test(client))fail(422,'Choose a linked app.');
            const records=this.permissions(session.owner,client);
            const items=await trackedPermissions.list(session.owner,client);
            if(accounts.current(req)?.owner!==session.owner)fail(401,'Sign in again.');
            return answer(200,{permissions:[...records,...items]});
          }
          if(req.method!=='PUT'||!accounts.allowsMutation(req)||(req.headers.origin&&req.headers['x-authnjs-request']!=='account-consent'))fail(403,'Change permissions from your account.');
          const input=await body(req);if(accounts.current(req)?.owner!==session.owner)fail(401,'Sign in again.');
          if(input?.tracked!==undefined){
            await trackedPermissions.change(req,session.owner,input);
            return answer(200,{ok:true});
          }
          if(typeof input?.destination!=='string')fail(422,'Choose a requested app permission.');
          const permission=this.permissions(session.owner,input.destination).find(p=>p.source===input.source&&p.destination===input.destination&&p.collection===input.collection);
          if(!permission||typeof input.enabled!=='boolean')fail(422,'Choose a requested app permission.');
          if(permission.unsecure&&input.confirmUnsecure!==true)fail(422,'Confirm that you want to edit permissions for this unsecure app.');
          const update=input.enabled
            ?db.prepare('INSERT OR IGNORE INTO app_data_grants VALUES(?,?,?,?)').run(session.owner,permission.source,permission.destination,permission.collection)
            :db.prepare('DELETE FROM app_data_grants WHERE owner=? AND source=? AND destination=? AND collection=?').run(session.owner,permission.source,permission.destination,permission.collection);
          if(update.changes)notify(session.owner,permission.destination,'permissions');
          return answer(200,{ok:true});
        }
        const management=/^\/account\/app-storage\/([0-9a-f-]{36})$/.exec(url.pathname)?.[1];
        if(management){
          const session=accounts.current(req);if(!session)fail(401,'Sign in first.');
          const all=registry.registration(management);
          const owned=registry.lookup(session.owner,management);
          const admin=accounts.adminStatus(req,req.method!=='GET')===200;
          if(!owned&&!admin)fail(403,'App management denied.');
          const app=owned??all;
          // A verification badge never substitutes for active callback ownership.
          const client=app?.client??(all&&registry.clientForId(management));
          if(!client||!registry.has(client))fail(409,'Activate this app first.');
          const serviceEnabled=verified(client);
          const brand=badge(client);
          const unsecure=!!brand?.local;
          db.prepare('INSERT OR IGNORE INTO app_storage(client) VALUES(?)').run(client);
          if(req.method==='GET')return answer(200,{name:brand?.name??'App storage',icon:brand?.iconUrl??brand?.icon??null,...usage(client),capacity:capacity(client),storageOverride:!!setting(client).capacity_override,hasKey:!!setting(client).secret,verified:serviceEnabled,unsecure,
            ...sharing(client),backupPolicy:snapshots.policy(client)?{...snapshots.policy(client),selection:JSON.parse(snapshots.policy(client).selection)}:null,canSetBackupPolicy:!!owned,protectedStorageSupport:registry.supportsProtectedStorage(client),canSetProtectedStorageSupport:!!owned&&!unsecure,sources:this.sharingSources(client,session.owner),showInFiles:!!containerPrefs(session.owner).showAll,canShowInFiles:false,canBrowseService:!!(owned&&serviceEnabled)});
          if(req.method!=='POST'||!accounts.allowsMutation(req)||!accounts.recentlyConfirmed(req))fail(403,'Confirm your identity before changing app storage.');
          const input=await body(req);
          if(input.action==='protected-storage-support'){
            if(!owned||accounts.current(req)?.owner!==session.owner||!accounts.recentlyConfirmed(req)||
              !registry.setProtectedStorageSupport(session.owner,management,input.enabled)){
              fail(403,'Only the owner of an active, secure app can change ADP compatibility.');
            }
            return answer(200,{ok:true});
          }
          if(input.action==='backup-policy'){
            const selection=normalizeSnapshotSelection(input.selection);
            if(!owned||typeof input.enabled!=='boolean'||input.enabled&&(!Number.isSafeInteger(input.version)||input.version<1||!selection||typeof input.restore!=='boolean')){
              fail(422,'Choose a valid backup policy and version.');
            }
            if(accounts.current(req)?.owner!==session.owner||!accounts.recentlyConfirmed(req)||!registry.lookup(session.owner,management))fail(403,'Developer access changed.');
            snapshots.set(client,input.enabled?{version:input.version,restore:input.restore,selection}:null);
            return answer(200,{ok:true});
          }
          if(!serviceEnabled&&(input.action!=='sharing'||!Array.isArray(input.shared)||input.shared.length))fail(403,'Service storage requires a verified app.');
          if(unsecure&&input.confirmUnsecure!==true)fail(422,'Confirm editing sharing for an unsecure app.');
          if(input.action==='file-visibility'){
            if(!owned||!serviceEnabled||typeof input.enabled!=='boolean')fail(403,'Only the developer of a verified app can change file browser visibility.');
            // Legacy client field is obsolete; account-wide preferences govern browsing.
            return answer(200,{ok:true});
          }
          if(['rotate-key','revoke-key'].includes(input.action)&&
             (!owned||dashboardServiceClient(req,management)!==client||!accounts.recentlyConfirmed(req)))
            fail(403,'Only the verified app owner can manage its service credential.');
          if(input.action==='rotate-key'){
            const secret='xid-db-'+randomBytes(32).toString('base64url');
            db.prepare('UPDATE app_storage SET secret=? WHERE client=?').run(hash(secret),client);
            return answer(200,{secret});
          }
          if(input.action==='revoke-key')db.prepare('UPDATE app_storage SET secret=NULL WHERE client=?').run(client);
          else if(input.action==='capacity'||input.action==='reset-capacity'){
            if(!admin)fail(403,'Only administrators can change app capacity.');
            if(input.action==='reset-capacity'){
              db.prepare('INSERT OR REPLACE INTO app_storage_resets VALUES(?,?)').run(client,Date.now());
              db.prepare('UPDATE app_storage SET capacity_override=0 WHERE client=?').run(client);
            }
            else{
              if(!validStorageCapacity(input.capacity)||input.capacity<usage(client).used)fail(422,'Choose a capacity above current usage, from 1 MB to 100 TB.');
              db.prepare('UPDATE app_storage SET capacity=?,capacity_override=1 WHERE client=?').run(input.capacity,client);
            }
          }else if(input.action==='sharing'){
            let plan;
            try{plan=prepareSharing(client,{...input,requests:input.requests??[]});}catch(error){fail(422,error.message);}
            db.exec('BEGIN IMMEDIATE');
            try{
              writeSharing(db,'main',client,plan);
              db.exec('COMMIT');
            }catch(error){db.exec('ROLLBACK');throw error;}
          }else if(input.action!=='revoke-key')fail(422,'Choose a storage action.');
          if(admin)accounts.auditAdmin(req,client,'app-storage-'+input.action);
          return answer(200,{ok:true});
        }
        const match=container?[null,'account',...container.slice(1)]:/^\/(public|v1)\/apps\/([a-zA-Z0-9_-]{1,100})\/data\/([a-zA-Z0-9_-]{1,80})(?:\/([a-zA-Z0-9_-]{1,120}))?$/.exec(url.pathname);
        if(!match)fail(404,'Unknown data endpoint.');
        const [,mode,client,collection,id]=match;
        if(!registered(client))fail(404,'Application unavailable.');
        const cursor=url.searchParams.get('cursor')??'';
        function page(owner=null,includeShares=false){
          const value=recordPages({client,collection,owner,includeShares,id,cursor});
          return value?answer(200,value):answer(404,{error:'Record unavailable.'});
        }
        if(mode==='public'){
          if(!verified(client))fail(404,'Application unavailable.');
          if(req.method!=='GET')fail(405,'Public endpoints are read-only.');
          return page();
        }
        if(id&&!/^[a-zA-Z0-9_-]{1,120}$/.test(id))fail(422,'Invalid record ID.');
        const token=/^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(req.headers.authorization??'')?.[1];
        const authenticateRequest=(privateWrite=false)=>{
          if(container)return accounts.current(req)?.owner===fileOwner&&developerContainer(fileOwner,client)&&accounts.allowsMutation(req)?{client,owner:fileOwner}:null;
          return token?.startsWith('xid-db-')
          ? (verified(client)&&serviceSecret.get(client)?.secret===hash(token)?{client,owner:'~app'}:null)
          : (token?authenticate(token,{privateWrite}):null);
        };
        const principal=await authenticateRequest();
        if(!principal?.owner||!registered(principal.client))fail(401,'A valid registered application credential is required.');
        const own=principal.client===client;
        if(!own){
          if(req.method!=='GET'||!verified(client)||!registry.crossReadAllowed(client,principal.client)|| !sourceLinked(principal.owner,client)||!requested(principal.client).some(permission=>permission.source===client&&permission.collection===collection)||!db.prepare('SELECT 1 FROM app_data_grants WHERE owner=? AND source=? AND destination=? AND collection=?').get(principal.owner,client,principal.client,collection))fail(403,'This data permission has not been granted.');
        }
        if(req.method==='GET')return page(principal.owner,own);
        if(cursor&&!/^[a-zA-Z0-9_-]{1,120}$/.test(cursor))fail(422,'Invalid cursor.');
        if(!own||!id||!name.test(id)||!['PUT','DELETE'].includes(req.method))fail(405,'Choose a record and supported method.');
        const stored=names.pack({client,owner:principal.owner,collection,id});
        const params=[client,principal.owner,stored.collection,stored.id];
        const previous=existingRecord.get(...params);
        const containerInput=container?await body(req):null;
        if(container&&(await authenticateRequest())?.owner!==fileOwner)fail(403,'App folder access changed.');
        const expected=container&&Number.isSafeInteger(containerInput.revision)?JSON.stringify(String(containerInput.revision)):req.headers['if-match'];
        if((previous&&expected!=='"'+previous.revision+'"')||(!previous&&expected!=='"0"'))fail(409,'Record changed. Read its revision before writing.');
        if(req.method==='DELETE'){
          if(!previous)fail(404,'Record unavailable.');
          db.exec('BEGIN IMMEDIATE');
          try{
            const removed=deleteRecord.run(...params,previous.revision);
            if(removed.changes!==1)fail(409,'Record changed.');
            removeReaders.run(...params);
            db.exec('COMMIT');return answer(200,{ok:true});
          }catch(error){db.exec('ROLLBACK');throw error;}
        }
        const input=containerInput??await body(req);
        if(!Object.hasOwn(input,'data')||(!container&&typeof input.public!=='boolean'))fail(422,'Provide data and an explicit public flag.');
        if(container)input.public=!!previous?.public;
        const readers=input.readers??[];
        if(!Array.isArray(readers)||readers.length>50||!readers.every(value=>typeof value==='string'&&isUsername(value)))fail(422,'Choose up to 50 recipient usernames.');
        const readerOwners=container?JSON.parse(previous?.readers??'[]'):[...new Set(readers.map(username=>accounts.ownerForUsername?.(username)))];
        if(!container&&readerOwners.some(owner=>!owner||!accounts.available(owner)||!accounts.linkedGrant(owner,client)))fail(422,'Recipients must have linked this app.');
        const privateWrite=!container&&principal.owner!==serviceOwner&&!input.public&&!previous?.public&&
          !readerOwners.length&&(!previous||previous.readers==='[]');
        function authorize(identity){
          if(!identity||identity.owner!==principal.owner||identity.client!==principal.client||!registered(client))
            fail(401,'Application access changed.');
          return identity;
        }
        const currentIdentity=authorize(await authenticateRequest(privateWrite));
        if(input.public&&!verified(client))fail(403,'Public records require a verified application.');
        const raw=Buffer.from(JSON.stringify(input.data));if(raw.length>60000)fail(413,'Record too large.');
        const charged=raw.length+1024+readerOwners.length*256;
        if(!hasDiskRoom())fail(503,'Storage is temporarily unavailable.');
        const row={client,owner:principal.owner,collection,id,readers:JSON.stringify(readerOwners.sort()),public:Number(input.public),revision:(previous?.revision??0)+1};
        const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);cipher.setAAD(recordContext(row));
        const ciphertext=Buffer.concat([cipher.update(raw),cipher.final()]);
        const write=()=>{
          const current=recordRevision.get(...params);
          if((current?.revision??0)!==(previous?.revision??0))fail(409,'Record changed.');
          const delta=charged-(previous?.bytes??0);
          if(row.owner==='~app'){
            if(delta>0&&usage(client).used+delta>capacity(client))fail(409,'App storage quota exceeded.');
          }else if(delta>0&&accountBytes(row.owner)+otherUsage(row.owner)+delta>(accounts.storageCapacity?.(row.owner)??10485760)){
            fail(409,'Account storage quota exceeded.');
          }
          upsertRecord
            .run(...params,stored.public_key,row.readers,row.public,row.revision,charged,
              Buffer.concat([nonce,cipher.getAuthTag(),ciphertext]),...names.labelValues(stored));
          removeReaders.run(...params);
          for(const reader of readerOwners)insertReader.run(...params,reader);
        };
        if(row.owner===serviceOwner&&token?.startsWith('xid-db-')&&!readerOwners.length){
          // Recheck the app secret inside the shared commit.
          await serviceWrites.submit(client,()=>{
            if(authenticateRequest()?.owner!==serviceOwner)fail(401,'Application access changed.');
            write();
          });
        }else{
          let immediate=true;
          if(privateWrite&&raw.length<=16384&&typeof currentIdentity.currentForCommit==='function'){
            // Group only the same app and owner. No database lock is held
            // while authenticating. Give every write its own savepoint.
            await serviceWrites.submit(JSON.stringify([client,row.owner]),()=>{
              if(currentIdentity.currentForCommit()!==true)return;
              if(!registered(client))fail(401,'Application access changed.');
              if(!hasDiskRoom())fail(503,'Storage is temporarily unavailable.');
              write();
              immediate=false;
            });
            if(immediate)authorize(await authenticateRequest());
          }
          if(immediate){
            db.exec('BEGIN IMMEDIATE');
            try{write();db.exec('COMMIT');}
            catch(error){db.exec('ROLLBACK');throw error;}
          }
        }
        return answer(200,{id,revision:row.revision,public:!!row.public,sha256:hash(raw)});
      }catch(error){return answer(error.status??500,{error:error.status?error.message:'Application data unavailable.'});}
    },
    close(){serviceWrites.flush();recordPages.close();db.close();},
  };
}
