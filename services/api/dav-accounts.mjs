// SPDX-License-Identifier: AGPL-3.0-only
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {lookup} from 'node:dns/promises';
import {request as httpsRequest} from 'node:https';
import {BlockList,isIP} from 'node:net';
import {DatabaseSync} from './secure-database.mjs';
import {SaxesParser} from 'saxes';
import {readFileInput} from './file-input.mjs';

const kinds=new Set(['caldav','carddav']);
const restricted=new BlockList();
for(const [prefix,length] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
  ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],
  ['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3],
])restricted.addSubnet(prefix,length,'ipv4');
for(const [prefix,length] of [['2001::',23],['2001:db8::',32],['2002::',16]]){
  restricted.addSubnet(prefix,length,'ipv6');
}
const globalV6=new BlockList();
globalV6.addSubnet('2000::',3,'ipv6');
const publicAddress=(address,family)=>family===4
  ?isIP(address)===4&&!restricted.check(address,'ipv4')
  :family===6&&isIP(address)===6&&globalV6.check(address,'ipv6')&&!restricted.check(address,'ipv6');

export function parseDavEndpoint(value){
  if(typeof value!=='string'||value.length>2048)return null;
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||
      !url.hostname.includes('.')||isIP(url.hostname)||url.hostname.endsWith('.local'))return null;
    return url;
  }catch{return null;}
}

function confirmsCollection(bytes,kind){
  const namespace=kind==='caldav'?'urn:ietf:params:xml:ns:caldav':'urn:ietf:params:xml:ns:carddav';
  const wanted=kind==='caldav'?'calendar':'addressbook';
  const parser=new SaxesParser({xmlns:true});
  const stack=[];
  const responses=[];
  let current;
  parser.on('doctype',()=>{throw new Error('Unsupported DAV response.');});
  parser.on('opentag',tag=>{
    if(stack.length>=32)throw new Error('Invalid DAV response.');
    stack.push(tag);
    if(tag.uri==='DAV:'&&tag.local==='propstat')current={found:false,status:''};
    if(current&&tag.uri===namespace&&tag.local===wanted&&stack.at(-2)?.local==='resourcetype')current.found=true;
  });
  parser.on('text',text=>{
    if(current&&stack.at(-1)?.uri==='DAV:'&&stack.at(-1).local==='status')current.status+=text;
  });
  parser.on('closetag',tag=>{
    if(current&&tag.uri==='DAV:'&&tag.local==='propstat'){responses.push(current);current=undefined;}
    stack.pop();
  });
  parser.write(new TextDecoder('utf-8',{fatal:true}).decode(bytes)).close();
  return responses.some(response=>response.found&&/^HTTP\/\d(?:\.\d)? 200(?: |$)/.test(response.status.trim()));
}

export const davReadLimit=1024*1024;
export const davPermissions={
  calendars_read:['Read selected calendars','Read events or reminders in the calendars you explicitly share with this app.'],
  calendars_write:['Write selected calendars','Create, update and remove events or reminders in the calendars you explicitly share with this app.'],
  contacts_read:['Read selected address books','Read contacts from address books you explicitly share with this app.'],
  contacts_write:['Write selected address books','Create, update and remove contacts in address books you explicitly share with this app.'],
};
export function davScope(kind,write){
  return (kind==='caldav'?'calendars_':'contacts_')+(write?'write':'read');
}

export async function requestDav(account,{name,method,headers={},body='',limit=davReadLimit,stillAllowed=()=>true},{resolve=lookup,request=httpsRequest}={}){
  const base=parseDavEndpoint(account.endpoint);
  if(!base)throw new Error('Enter a public HTTPS collection URL.');
  const url=new URL(base);
  if(name)url.pathname=base.pathname.replace(/\/$/,'')+'/'+encodeURIComponent(name);
  const timeout=AbortSignal.timeout(8000);
  const answers=await new Promise((accept,reject)=>{
    const cancel=()=>reject(new Error('The DAV connection timed out.'));
    timeout.addEventListener('abort',cancel,{once:true});
    Promise.resolve().then(()=>resolve(url.hostname,{all:true})).then(accept,reject).finally(()=>timeout.removeEventListener('abort',cancel));
  });
  if(!answers.length||answers.some(({address,family})=>!publicAddress(address,family))){
    throw new Error('The DAV server must resolve to a public address.');
  }
  if(!await stillAllowed())return {status:403,headers:{},body:Buffer.alloc(0)};
  const pinned=answers[0];
  return new Promise((accept,reject)=>{
    const req=request(url,{
      signal:timeout,method,agent:false,autoSelectFamily:false,rejectUnauthorized:true,
      lookup:(_hostname,options,callback)=>options.all?callback(null,[pinned]):callback(null,pinned.address,pinned.family),
      headers:{
        Authorization:'Basic '+Buffer.from(account.username+':'+account.password).toString('base64'),
        ...(body?{'Content-Length':Buffer.byteLength(body)}:{}),...headers,
      }
    },res=>{
      const chunks=[];
      let size=0;
      res.on('data',chunk=>{
        size+=chunk.length;
        if(size>limit){res.destroy(new Error('The DAV response exceeds the preview limit.'));return;}
        chunks.push(chunk);
      });
      res.on('error',reject);
      res.on('end',()=>accept({status:res.statusCode,headers:res.headers,body:Buffer.concat(chunks,size)}));
    });
    req.on('error',reject);
    req.end(body);
  });
}

export async function testDavConnection(account,transport){
  const body='<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>';
  const result=await requestDav(account,{
    method:'PROPFIND',headers:{Depth:'0','Content-Type':'application/xml; charset=utf-8'},body,limit:65536,
  },transport);
  if(result.status!==207)throw new Error('The server did not accept the credentials or collection URL.');
  if(!confirmsCollection(result.body,account.kind))throw new Error('The URL did not return the expected collection type.');
  return true;
}

export function openDavAccounts(database,key,hostedOrigin){
  // Never reuse an existing calendar grant for a second collection.
  const hosted=hostedOrigin?[
    ['Calendar','caldav','calendar/default','VEVENT'],
    ['Contacts','carddav','contacts/default','VCARD'],
    ['Reminders','caldav','calendar/reminders','VTODO'],
  ].map(([label,kind,path,component],i)=>({
    id:'00000000-0000-4000-8000-00000000000'+(i+1),kind,label,component,enabled:true,
    endpoint:new URL('/dav/'+path+'/',hostedOrigin).href,
  })):null;
  const db=new DatabaseSync(database);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS account_dav (
      owner TEXT NOT NULL,id TEXT NOT NULL,envelope BLOB NOT NULL,
      PRIMARY KEY(owner,id)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS account_dav_grants(
      owner TEXT NOT NULL,id TEXT NOT NULL,client TEXT NOT NULL,linkage TEXT NOT NULL,
      read INTEGER NOT NULL,write INTEGER NOT NULL,PRIMARY KEY(owner,id,client)
    ) STRICT;`);
  const select=db.prepare('SELECT id,envelope FROM account_dav WHERE owner=? AND id=?');
  const list=db.prepare('SELECT id,envelope FROM account_dav WHERE owner=? ORDER BY id');
  const save=db.prepare('INSERT INTO account_dav VALUES(?,?,?) ON CONFLICT(owner,id) DO UPDATE SET envelope=excluded.envelope');
  const remove=db.prepare('DELETE FROM account_dav WHERE owner=? AND id=?');
  const purge=db.prepare('DELETE FROM account_dav WHERE owner=?');
  const grants=db.prepare('SELECT client,linkage,read,write FROM account_dav_grants WHERE owner=? AND id=?');
  const saveGrant=db.prepare(`INSERT INTO account_dav_grants VALUES(?,?,?,?,?,?)
    ON CONFLICT(owner,id,client) DO UPDATE SET linkage=excluded.linkage,read=excluded.read,write=excluded.write`);
  const deleteGrant=db.prepare('DELETE FROM account_dav_grants WHERE owner=? AND id=? AND client=?');
  const clearGrants=db.prepare('DELETE FROM account_dav_grants WHERE owner=? AND id=?');
  const purgeGrants=db.prepare('DELETE FROM account_dav_grants WHERE owner=?');
  const revokeClient=db.prepare('DELETE FROM account_dav_grants WHERE owner=? AND client=?');

  const context=(owner,id)=>Buffer.from(JSON.stringify(['xcenter-dav-v1',owner,id]));
  function decrypt(owner,row){
    if(!row)return null;
    const envelope=Buffer.from(row.envelope);
    const cipher=createDecipheriv('aes-256-gcm',key,envelope.subarray(0,12));
    cipher.setAAD(context(owner,row.id));
    cipher.setAuthTag(envelope.subarray(12,28));
    return JSON.parse(Buffer.concat([cipher.update(envelope.subarray(28)),cipher.final()]));
  }
  const summary=({password:_password,...value})=>value;
  return {
    hosted:!!hosted,
    list:owner=>hosted??list.all(owner).map(row=>summary(decrypt(owner,row))),
    get(owner,id){
      if(!hosted)return decrypt(owner,select.get(owner,id));
      const source=hosted.find(a=>a.id===id);
      return source?{...source,owner}:null;
    },
    write(owner,id,input,previous){
      if(!input||typeof input!=='object'||Array.isArray(input))return null;
      const label=typeof input.label==='string'?input.label.trim():'';
      const endpoint=parseDavEndpoint(input.endpoint);
      const username=typeof input.username==='string'?input.username:'';
      const password=input.password??(previous&&previous.endpoint===endpoint?.href&&previous.username===username?previous.password:null);
      if(!label||label.length>100||!endpoint||!kinds.has(input.kind)||!username||username.length>512||
        /[:\x00-\x1f\x7f]/.test(username)||typeof password!=='string'||!password||password.length>2048||
        typeof input.enabled!=='boolean')return null;
      if(!id&&list.all(owner).length>=20)return null;
      const value={id:id??randomUUID(),label,endpoint:endpoint.href,kind:input.kind,username,password,enabled:input.enabled};
      const nonce=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',key,nonce);
      cipher.setAAD(context(owner,value.id));
      const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
      db.exec('BEGIN IMMEDIATE');
      try{
        save.run(owner,value.id,Buffer.concat([nonce,cipher.getAuthTag(),data]));
        if(previous&&(previous.endpoint!==value.endpoint||previous.kind!==value.kind||previous.username!==value.username)){
          clearGrants.run(owner,value.id);
        }
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
      return summary(value);
    },
    grants:(owner,id)=>grants.all(owner,id),
    setGrant(owner,id,client,linkage,read,write){
      if(read||write)saveGrant.run(owner,id,client,linkage,Number(read),Number(write));
      else deleteGrant.run(owner,id,client);
    },
    revokePermissions(owner,client,scopes){
      if(!scopes.some(scope=>Object.hasOwn(davPermissions,scope)))return;
      db.exec('BEGIN IMMEDIATE');
      try{
        for(const account of this.list(owner)){
          const grant=grants.all(owner,account.id).find(entry=>entry.client===client);
          if(!grant)continue;
          const read=grant.read&&!scopes.includes(davScope(account.kind,false));
          const write=grant.write&&!scopes.includes(davScope(account.kind,true));
          if(read||write)saveGrant.run(owner,account.id,client,grant.linkage,Number(read),Number(write));
          else deleteGrant.run(owner,account.id,client);
        }
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    revokeClient:(owner,client)=>revokeClient.run(owner,client),
    remove(owner,id){
      db.exec('BEGIN IMMEDIATE');
      try{
        clearGrants.run(owner,id);
        const result=remove.run(owner,id).changes===1;
        db.exec('COMMIT');
        return result;
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    removeOwner(owner){
      db.exec('BEGIN IMMEDIATE');
      try{
        purgeGrants.run(owner);
        purge.run(owner);
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    },
    close:()=>db.close(),
  };
}

export function createDavRoutes({accounts,store,linkedApps,appPermissions,collectionRemoved,testConnection=testDavConnection}){
  const activeTests=new Set();
  return async(req,res,path)=>{
    const reply=(status,value)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value));
    const owner=accounts.current(req)?.owner;
    if(!owner)return reply(401,{error:'Sign in to X-Center ID.'});
    const route=/^\/account\/dav-accounts(?:\/([0-9a-f-]{36})(\/(?:test|grants))?)?$/.exec(path);
    if(!route)return reply(404,{error:'DAV account unavailable.'});
    const [,id,action]=route;
    if(store.hosted&&!(action==='/grants'&&['GET','PUT'].includes(req.method)||!id&&req.method==='GET'))return reply(410,{error:'Use Internet Accounts to connect to X-Center ID.'});
    if(!id&&req.method==='GET')return reply(200,{entries:store.list(owner)});
    if(action==='/grants'&&req.method==='GET'){
      const account=store.get(owner,id);
      if(!account)return reply(404,{error:'DAV account unavailable.'});
      const saved=new Map(store.grants(owner,id).map(grant=>[grant.client,grant]));
      const apps=await linkedApps(owner,account.kind);
      if(accounts.current(req)?.owner!==owner)return reply(401,{error:'Sign in again.'});
      return reply(200,{apps:apps.map(app=>{
        const entry=saved.get(app.client);
        const current=entry?.linkage===accounts.linkedGrant(owner,app.client)?entry:null;
        return {...app,read:app.canRead&&!!current?.read,write:app.canWrite&&!!current?.write};
      })});
    }

    if(!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent'){
      return reply(403,{error:'Change DAV accounts from account settings.'});
    }
    const previous=id&&store.get(owner,id);
    if(id&&!previous)return reply(404,{error:'DAV account unavailable.'});
    if(action==='/grants'&&req.method==='PUT'){
      let input;
      try{input=await readFileInput(req,4096);}catch{return reply(422,{error:'Choose an app and collection permissions.'});}
      if(typeof input?.client!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(input.client)||
        typeof input.read!=='boolean'||typeof input.write!=='boolean')return reply(422,{error:'Choose an app and collection permissions.'});
      const linkage=accounts.linkedGrant(owner,input.client);
      const permissions=linkage?await appPermissions(owner,input.client,previous.kind):null;
      if(accounts.current(req)?.owner!==owner)return reply(401,{error:'Sign in again.'});
      const current=store.get(owner,id);
      if(!current||JSON.stringify(current)!==JSON.stringify(previous)||linkage!==accounts.linkedGrant(owner,input.client)){
        return reply(409,{error:'The DAV account or app link changed.'});
      }
      if(input.read&&!permissions?.canRead||input.write&&!permissions?.canWrite){
        return reply(403,{error:'The connected app needs the corresponding DAV consent first.'});
      }
      const previousGrant=store.grants(owner,id).find(entry=>entry.client===input.client&&entry.linkage===linkage);
      if(input.write&&!previousGrant?.write&&!accounts.recentlyConfirmed?.(req)){
        return reply(403,{error:'Confirm your identity before granting write access.'});
      }
      store.setGrant(owner,id,input.client,linkage??'',input.read,input.write);
      return reply(200,{ok:true});
    }
    if(action==='/test'&&req.method==='POST'){
      if(!previous.enabled)return reply(409,{error:'Enable this DAV account to test the connection.'});
      if(activeTests.size>=20||activeTests.has(owner))return reply(429,{error:'A connection test is already running.'});
      activeTests.add(owner);
      try{
        await testConnection(previous);
        const current=store.get(owner,id);
        if(accounts.current(req)?.owner!==owner||!current||JSON.stringify(current)!==JSON.stringify(previous)){
          return reply(409,{error:'The DAV account changed during the test.'});
        }
        return reply(200,{ok:true});
      }catch{return reply(422,{error:'Connection failed. Check the HTTPS collection URL, credentials and collection type.'});}
      finally{activeTests.delete(owner);}
    }
    if(!action&&id&&req.method==='DELETE'){
      if(store.remove(owner,id))collectionRemoved?.(owner,id);
      return reply(200,{ok:true});
    }
    if(!action&&req.method===(id?'PUT':'POST')){
      if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return reply(415,{error:'JSON required.'});
      let input;
      try{input=await readFileInput(req,8192);}catch{return reply(422,{error:'Enter valid DAV account settings.'});}
      if(accounts.current(req)?.owner!==owner)return reply(401,{error:'Sign in again.'});
      const current=id&&store.get(owner,id);
      if(id&&(!current||JSON.stringify(current)!==JSON.stringify(previous)))return reply(409,{error:'The DAV account has changed.'});
      const saved=store.write(owner,id,input,current);
      return saved?reply(id?200:201,saved):reply(422,{error:'Enter valid DAV account settings and credentials.'});
    }
    return reply(405,{error:'Method unavailable.'});
  };
}
