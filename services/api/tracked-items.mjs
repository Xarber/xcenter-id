// SPDX-License-Identifier: AGPL-3.0-only
import {trackingUsage} from './app-container-usage.mjs';
import {itemPush} from './item-push.mjs';
import {selectedFriend} from './friend-directory.mjs';
import {createHash,createCipheriv,createDecipheriv,hkdfSync,randomBytes,randomUUID} from 'node:crypto';

export const trackingPermissions={
  tracked_own:['Manage this app’s tracked items','Create, read and update items and their history in this app.'],
  tracked_read:['Read selected apps’ tracked items','See locations and history from sources you choose in Permissions.'],
  tracked_write:['Update selected apps’ tracked items','Requires read access and permission to update each source in Permissions.'],
  tracked_read_all:['Read all tracked items','See all your items, locations and histories across apps.'],
  tracked_write_all:['Update all tracked items','Update any of your items across apps. Requires Read all tracked items.']
};
const dashboard='@dashboard';
const modes=['off','once','three','hour','hours3','day','always'];
function check(ok,status=422,message='Invalid tracked item.'){
  if(!ok)throw Object.assign(new Error(message),{status});
}
function validate(data){
  check(data&&typeof data==='object'&&!Array.isArray(data));
  check(Object.keys(data).every(k=>['name','icon','battery','location','fields'].includes(k)));
  const label=v=>typeof v==='string'&&v.trim().length&&v.length<=100;
  const icon=v=>typeof v==='string'&&/^[a-z][a-z0-9-]{0,47}$/.test(v);
  check(label(data.name)&&icon(data.icon));
  check(data.battery==null||Number.isFinite(data.battery)&&data.battery>=0&&data.battery<=100);
  if(data.location!=null){
    const {latitude,longitude}=data.location;
    check(Number.isFinite(latitude)&&Math.abs(latitude)<=90&&Number.isFinite(longitude)&&Math.abs(longitude)<=180);
    data.location={latitude,longitude};
  }
  check(Array.isArray(data.fields)&&data.fields.length<=32);
  data.fields=data.fields.map(field=>{
    check(field&&label(field.label)&&icon(field.icon)&&
      (Number.isFinite(field.value)||typeof field.value==='boolean'||typeof field.value==='string'&&field.value.length<=500));
    return {icon:field.icon,label:field.label,value:field.value};
  });
  return data;
}
// The dashboard accepts a small, already cropped JPEG. Decode a single bounded
// frame and re-encode it without EXIF, GPS or other untrusted metadata.
async function thumbnail(value){
  if(value===null)return null;
  check(typeof value==='string'&&value.length<=45000&&value.startsWith('/9j/')&&/^[A-Za-z0-9+/]+={0,2}$/.test(value));
  const {default:sharp}=await import('sharp');
  try{
    return await sharp(Buffer.from(value,'base64'),{limitInputPixels:512*512,failOn:'warning'})
      .autoOrient().resize(128,128,{fit:'cover'}).jpeg({quality:76}).toBuffer();
  }catch{check(false,422,'Choose a valid item photo.');}
}
export function openTracking({db,key,accounts,friends,access,linked,registry,body,remaining,hasDiskRoom}){
  db.exec(`
    CREATE TABLE IF NOT EXISTS account_alerts(owner TEXT,kind TEXT,pending INTEGER,PRIMARY KEY(owner,kind)) STRICT;
    CREATE TABLE IF NOT EXISTS tracked_poll(session TEXT PRIMARY KEY,owner TEXT,ticket TEXT UNIQUE) STRICT;
    CREATE TABLE IF NOT EXISTS tracked_history(owner TEXT,client TEXT,item TEXT,revision INTEGER,payload BLOB,
      PRIMARY KEY(owner,item,revision)) STRICT;
    CREATE INDEX IF NOT EXISTS tracked_container ON tracked_history(owner,client);
    CREATE TABLE IF NOT EXISTS tracked_photos(owner TEXT,client TEXT,item TEXT,payload BLOB,
      PRIMARY KEY(owner,item)) STRICT;
    CREATE TABLE IF NOT EXISTS tracked_targets(owner TEXT,reader TEXT,target TEXT,mode TEXT,PRIMARY KEY(owner,reader,target)) STRICT;
    CREATE TABLE IF NOT EXISTS tracked_shares(owner TEXT,item TEXT,friend TEXT,relation TEXT,PRIMARY KEY(owner,item,friend)) STRICT;
    CREATE INDEX IF NOT EXISTS tracked_share_recipient ON tracked_shares(friend);
    CREATE TABLE IF NOT EXISTS tracked_alerts(owner TEXT,item TEXT,low INTEGER,mode TEXT,until_ms INTEGER,left_count INTEGER,seen INTEGER,
      PRIMARY KEY(owner,item)) STRICT;
  `);
  const summary=trackingUsage(db);
  const push=itemPush(db,key);
  const q=sql=>db.prepare(sql);
  function setAccountAlert(owner,kind,enabled){
    check(['friends','apps'].includes(kind)&&typeof enabled==='boolean');
    if(enabled)q('INSERT OR IGNORE INTO account_alerts VALUES(?,?,0)').run(owner,kind);
    else q('DELETE FROM account_alerts WHERE owner=? AND kind=?').run(owner,kind);
  }
  const secret=hkdfSync('sha256',key,'','xid.tracking.v1',32);
  const aad=r=>Buffer.from(JSON.stringify([r.owner,r.client,r.item,r.revision]));
  function decode(row){
    const buf=Buffer.from(row.payload);
    const cipher=createDecipheriv('aes-256-gcm',secret,buf.subarray(0,12));
    cipher.setAAD(aad(row));cipher.setAuthTag(buf.subarray(12,28));
    return {id:row.item,revision:row.revision,client:row.client,...JSON.parse(Buffer.concat([cipher.update(buf.subarray(28)),cipher.final()]))};
  }
  // The item photo changes independently of sensor readings. Never copy it
  // into every historical snapshot or include it in delegated API results.
  const photoKey=hkdfSync('sha256',key,'','xid.tracking.photo.v1',32);
  const photoByItem=q('SELECT payload FROM tracked_photos WHERE owner=? AND item=?');
  const alertByItem=q('SELECT low,mode,until_ms,left_count,seen FROM tracked_alerts WHERE owner=? AND item=?');
  const sharesByItem=q('SELECT relation FROM tracked_shares WHERE owner=? AND item=?');
  const incomingShares=q('SELECT owner,item,relation FROM tracked_shares WHERE friend=?');
  function photo(row){
    const value=photoByItem.get(row.owner,row.item);
    if(!value)return undefined;
    const buf=Buffer.from(value.payload);
    const decipher=createDecipheriv('aes-256-gcm',photoKey,buf.subarray(0,12));
    decipher.setAAD(aad({...row,revision:0}));decipher.setAuthTag(buf.subarray(12,28));
    return Buffer.concat([decipher.update(buf.subarray(28)),decipher.final()]).toString('base64');
  }
  function sealPhoto(row,bytes){
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',photoKey,iv);
    cipher.setAAD(aad({...row,revision:0}));
    const encrypted=Buffer.concat([cipher.update(bytes),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
  }
  const currentReading=db.prepare('SELECT * FROM tracked_history WHERE owner=? AND item=? ORDER BY revision DESC LIMIT 1');
  const latest=(owner,id)=>currentReading.get(owner,id);
  const peers=owner=>friends?.list(owner)??[];
  function drop(owner,item){
    for(const table of ['tracked_history','tracked_shares','tracked_photos'])q('DELETE FROM '+table+' WHERE owner=? AND item=?').run(owner,item);
    q('DELETE FROM tracked_alerts WHERE owner=? AND item=?').run(owner,item);
  }
  return {
    notify(owner,kind){
      const alert=randomBytes(6).readUIntBE(0,6)+1;
      if(!q('UPDATE account_alerts SET pending=? WHERE owner=? AND kind=?').run(alert,owner,kind).changes)return;
      void push.send(owner,session=>accounts.sessionActive(owner,session)).then(sent=>{
        if(sent)q('UPDATE account_alerts SET pending=0 WHERE owner=? AND kind=? AND pending=?').run(owner,kind,alert);
      }).catch(()=>{});
    },
    totals:summary.totals,
    remove(owner,client){
      for(const row of q('SELECT DISTINCT item,client FROM tracked_history WHERE owner=?').all(owner))
        if(!client||client===row.client)drop(owner,row.item);
      if(client)q('DELETE FROM tracked_targets WHERE owner=? AND (reader=? OR target=?)').run(owner,client,client);
      else{
        push.remove(owner);
        q('DELETE FROM account_alerts WHERE owner=?').run(owner);
        q('DELETE FROM tracked_poll WHERE owner=?').run(owner);
        q('DELETE FROM tracked_targets WHERE owner=?').run(owner);
        q('DELETE FROM tracked_shares WHERE friend=?').run(owner);
      }
    },
    async handle(req,url,answer){
      const first=url.pathname==='/account/tracked-items';
      const write=req.method==='POST';
      check(write||req.method==='GET',405);
      const input=write?await body(req):{};
      check(input&&typeof input==='object'&&!Array.isArray(input));
      const token=/^Bearer ([\w-]{20,200})$/.exec(req.headers.authorization??'')?.[1];
      const digest=value=>createHash('sha256').update(value).digest('hex');
      if(first&&write&&input.action==='poll'){
        check(typeof input.ticket==='string'&&input.ticket.length===43,401);
        const binding=q('SELECT * FROM tracked_poll WHERE ticket=?').get(digest(input.ticket));
        check(binding&&accounts.sessionActive(binding.owner,binding.session),401);
        const pending=q(`SELECT item,latest FROM (
          SELECT a.item,a.seen,(SELECT max(revision) FROM tracked_history h
            WHERE h.owner=a.owner AND h.item=a.item) AS latest
          FROM tracked_alerts a WHERE a.owner=?
        ) WHERE latest>seen`).all(binding.owner);
        for(const row of pending)q('UPDATE tracked_alerts SET seen=? WHERE owner=? AND item=?').run(row.latest,binding.owner,row.item);
        const events=q('UPDATE account_alerts SET pending=0 WHERE owner=? AND pending>0').run(binding.owner);
        return answer(200,{pending:pending.length>0||events.changes>0});
      }
      const principal=first?accounts.current(req):token&&await access(token,Object.keys(trackingPermissions));
      check(principal?.owner,401,'Sign in again.');
      if(first&&write)check(accounts.allowsMutation(req)&&req.headers['x-authnjs-request']==='account-consent',403);
      const {owner,scopes}=principal,actor=first?dashboard:principal.client;
      if(first&&write&&['poll-ticket','subscribe'].includes(input.action)&&input.owner!==undefined)
        check(input.owner===owner,403,'Sign in again.');
      // Settings needs only the account's two enabled channels. Never open
      // readings, friend locations, notification receipts or app metadata here.
      if(url.searchParams.get('view')==='notifications'){
        check(first,403);
        if(write){
          check(input.owner===owner,403,'Sign in again.');
          check(input.action==='account-alert'&&input.pending===undefined);
          setAccountAlert(owner,input.kind,input.enabled);
        }
        const enabled=new Set(q('SELECT kind FROM account_alerts WHERE owner=?').all(owner).map(row=>row.kind));
        return answer(200,{owner,preferences:{friends:enabled.has('friends'),apps:enabled.has('apps')},pushKey:push.publicKey});
      }
      const active=client=>client===dashboard||linked(owner,client);
      const can=(client,edit=false)=>{
        if(first)return true;
        if(!active(client)||!active(actor))return false;
        if(client!==actor&&client!==dashboard&&!registry.crossReadAllowed(client,actor))return false;
        if(client===actor&&scopes.has('tracked_own'))return true;
        if(scopes.has('tracked_read_all')&&(!edit||scopes.has('tracked_write_all')))return true;
        const mode=q('SELECT mode FROM tracked_targets WHERE owner=? AND reader=? AND target=?').get(owner,actor,client)?.mode;
        return !!mode&&scopes.has('tracked_read')&&(!edit||mode==='write'&&scopes.has('tracked_write'));
      };
      const id=write?input.id:url.searchParams.get('id');
      const now=Date.now();
      if(!write&&!id){
        // Recheck the real row for authorization. The derived index only
        // selects candidate item IDs. Keep this synchronous with decoding.
        const items=[];
        for(const r of summary.items(owner)){
          const current=latest(owner,r.item);
          if(!current||!can(current.client))continue;
          const item=decode(current);
          if(first){
            item.photo=photo(current);
            item.alerts=alertByItem.get(owner,r.item);
            item.sharedWith=sharesByItem.all(owner,r.item).map(v=>v.relation);
          }
          items.push(item);
        }
        if(!first)return answer(200,{items});
        // Check the current relationship on every request. Re-adding the same
        // person must never restore shares belonging to a previous friendship.
        const people=peers(owner).map(p=>({...p,name:accounts.username(p.owner)}));
        const senders=new Map(people.map(person=>[person.id,person]));
        for(const share of senders.size?incomingShares.iterate(owner):[]){
          const sender=senders.get(share.relation);
          if(!sender||sender.owner!==share.owner)continue;
          const row=latest(share.owner,share.item);
          if(row){
            const {actor,client,...item}=decode(row);
            items.push({...item,photo:photo(row),from:sender.name});
          }
        }
        const clients=[...new Set(accounts.linkGrants(owner).map(r=>r.client))].filter(active);
        const events=q('SELECT kind,pending FROM account_alerts WHERE owner=?').all(owner);
        return answer(200,{items,events,pushKey:push.publicKey,apps:clients.map(client=>{
          const profile=registry.brand(client);
          return {client,name:profile?.name??client,icon:profile?.iconUrl??undefined};
        }),
          grants:q('SELECT reader,target,mode FROM tracked_targets WHERE owner=?').all(owner),
          friends:people.map(({id,name})=>({id,name}))});
      }
      if(first&&input.action==='account-alert'){
        check(['friends','apps'].includes(input.kind));
        if(input.pending!==undefined){
          check(Number.isSafeInteger(input.pending));
          q('UPDATE account_alerts SET pending=0 WHERE owner=? AND kind=? AND pending=?').run(owner,input.kind,input.pending);
        }else{
          setAccountAlert(owner,input.kind,input.enabled);
        }
        return answer(200,{ok:true});
      }
      if(first&&input.action==='poll-ticket'){
        check(accounts.nativeCurrent?.(req)?.hash===principal.hash&&!!principal.hash,403);
        const ticket=randomBytes(32).toString('base64url');
        q('INSERT OR REPLACE INTO tracked_poll VALUES(?,?,?)').run(principal.hash,owner,digest(ticket));
        return answer(200,{ticket});
      }
      if(first&&input.action==='subscribe'){
        check(push.subscribe(owner,principal.hash,input.endpoint));
        return answer(200,{ok:true});
      }
      if(first&&input.action==='grant'){
        const {reader,target,mode}=input;
        check(typeof reader==='string'&&typeof target==='string'&&reader!==target&&reader!==dashboard&&['off','read','write'].includes(mode));
        if(mode==='off')q('DELETE FROM tracked_targets WHERE owner=? AND reader=? AND target=?').run(owner,reader,target);
        else{
          check(active(reader)&&active(target));
          check(target===dashboard||registry.crossReadAllowed(target,reader),403,'The source app restricts access to this app.');
          q('INSERT OR REPLACE INTO tracked_targets VALUES(?,?,?,?)').run(owner,reader,target,mode);
        }
        return answer(200,{ok:true});
      }
      check(id==null||typeof id==='string');
      const row=id?latest(owner,id):null;
      if(id!=null)check(row&&can(row.client,write),404,'Item unavailable.');
      if(!write){
        const before=Number(url.searchParams.get('before')??Number.MAX_SAFE_INTEGER);
        check(Number.isSafeInteger(before)&&before>0);
        const history=q('SELECT * FROM tracked_history WHERE owner=? AND item=? AND revision<? ORDER BY revision DESC LIMIT 50').all(owner,id,before).map(decode);
        return answer(200,{history});
      }
      if(input.action==='remove'){
        check(first,403,'Only the account owner can remove an item.');
        check(row,404,'Item unavailable.');
        db.exec('BEGIN IMMEDIATE');
        try{
          const current=latest(owner,id);
          check(current&&current.revision===input.revision,409,'Item changed. Refresh and retry.');
          drop(owner,id);
          db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error;}
        return answer(200,{removed:id});
      }
      if(first&&row&&input.action==='share'){
        const friend=selectedFriend(friends,owner,input.friend);
        check(friend&&typeof input.enabled==='boolean');
        if(input.enabled)q('INSERT OR REPLACE INTO tracked_shares VALUES(?,?,?,?)').run(owner,id,friend.owner,friend.id);
        else q('DELETE FROM tracked_shares WHERE owner=? AND item=? AND friend=?').run(owner,id,friend.owner);
        return answer(200,{ok:true});
      }
      if(first&&row&&input.action==='alerts'){
        check(modes.includes(input.mode)&&typeof input.low==='boolean');
        if(input.lowOnly===true){
          // A battery toggle cannot restart or consume a limited notification window.
          q(`INSERT INTO tracked_alerts VALUES(?,?,?,'off',0,-1,?)
            ON CONFLICT(owner,item) DO UPDATE SET low=excluded.low`).run(owner,id,+input.low,row.revision);
          return answer(200,{ok:true});
        }
        const duration={hour:1,hours3:3,day:24}[input.mode];
        q('INSERT OR REPLACE INTO tracked_alerts VALUES(?,?,?,?,?,?,?)').run(owner,id,+input.low,input.mode,duration?now+duration*3600000:0,input.mode==='once'?1:input.mode==='three'?3:-1,row.revision);
        return answer(200,{ok:true});
      }
      if(first&&row&&input.action==='ack'){
        const prefs=q('SELECT * FROM tracked_alerts WHERE owner=? AND item=?').get(owner,id);
        if(prefs&&input.revision===row.revision&&prefs.seen<row.revision)
          q('UPDATE tracked_alerts SET seen=? WHERE owner=? AND item=?').run(row.revision,owner,id);
        return answer(200,{ok:true});
      }
      check(input.action==='save'&&input.data&&typeof input.data==='object'&&!Array.isArray(input.data));
      if(!row)check(first||scopes.has('tracked_own')&&active(actor),403,'Item creation requires own-item permission.');
      if(row)check(input.revision===row.revision,409,'Item changed. Refresh and retry.');
      const changingPhoto=input.photo!==undefined;
      if(changingPhoto)check(first,403,'Only the account owner can change the photo.');
      const data=validate({...row?decode(row).data:{icon:'cube',fields:[]},...input.data});
      const next={owner,item:id??randomUUID(),client:row?.client??actor,revision:(row?.revision??0)+1};
      const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secret,nonce);
      cipher.setAAD(aad(next));
      const encrypted=Buffer.concat([cipher.update(JSON.stringify({actor,updated:now,data})),cipher.final()]);
      const payload=Buffer.concat([nonce,cipher.getAuthTag(),encrypted]);
      const bytes=changingPhoto?await thumbnail(input.photo):null;
      const image=bytes&&sealPhoto(next,bytes);
      if(changingPhoto)check(accounts.current(req)?.owner===owner,401,'Sign in again.');
      db.exec('BEGIN IMMEDIATE');
      try{
        if(row)check(latest(owner,id)?.revision===row.revision,409,'Item changed. Refresh and retry.');
        const prior=changingPhoto?q('SELECT length(payload) AS size FROM tracked_photos WHERE owner=? AND item=?').get(owner,next.item)?.size??0:0;
        check(hasDiskRoom()&&remaining(owner)>=payload.length+(image?.length??0)-prior,409,'Storage unavailable.');
        q('INSERT INTO tracked_history VALUES(?,?,?,?,?)').run(owner,next.client,next.item,next.revision,payload);
        if(image)q('INSERT OR REPLACE INTO tracked_photos VALUES(?,?,?,?)').run(owner,next.client,next.item,image);
        else if(changingPhoto)q('DELETE FROM tracked_photos WHERE owner=? AND item=?').run(owner,next.item);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
      const settings=q('SELECT * FROM tracked_alerts WHERE owner=? AND item=?').get(owner,next.item);
      if(settings){
        const low=settings.low&&data.battery!=null&&data.battery<=20&&(decode(row).data.battery??100)>20;
        const updates=settings.mode!=='off'&&settings.left_count!==0&&(!settings.until_ms||now<settings.until_ms);
        if(low||updates){
          q('UPDATE tracked_alerts SET left_count=CASE WHEN ? AND left_count>0 THEN left_count-1 ELSE left_count END WHERE owner=? AND item=?').run(+updates,owner,next.item);
          void push.send(owner,session=>accounts.sessionActive(owner,session)).then(sent=>{
            if(sent)q('UPDATE tracked_alerts SET seen=max(seen,?) WHERE owner=? AND item=?').run(next.revision,owner,next.item);
          }).catch(()=>{});
        }else q('UPDATE tracked_alerts SET seen=? WHERE owner=? AND item=? AND seen=?').run(next.revision,owner,next.item,next.revision-1);
      }
      return answer(row?200:201,{id:next.item,revision:next.revision});
    }
  };
}
