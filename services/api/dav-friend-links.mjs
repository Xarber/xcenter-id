// SPDX-License-Identifier: AGPL-3.0-only
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {SaxesParser} from 'saxes';
import {readFileInput} from './file-input.mjs';
import {requestDav} from './dav-accounts.mjs';
import {davChildName} from './dav-delegated.mjs';

const routePattern=/^\/account\/friends\/([0-9a-f-]{36})\/contact-link(?:\/([0-9a-f-]{36}))?$/;
const query='<c:addressbook-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:carddav">'+
  '<d:prop><c:address-data><c:prop name="UID"/><c:prop name="FN"/></c:address-data></d:prop>'+
  '<c:filter/><c:limit><c:nresults>501</c:nresults></c:limit></c:addressbook-query>';
const cardNamespace='urn:ietf:params:xml:ns:carddav';
const sourceKey=account=>createHash('sha256').update(JSON.stringify([account.endpoint,account.username,account.kind])).digest('hex');

function cardProperties(card){
  const lines=card.replace(/\r?\n[ \t]/g,'').split(/\r?\n/);
  const property=name=>{
    const prefix=new RegExp('^'+name+'(?:;[^:]*)?:','i');
    const matches=lines.filter(line=>prefix.test(line));
    if(matches.length!==1)return null;
    const value=matches[0].replace(prefix,'').trim();
    return value&&value.length<=512&&!/[\x00-\x1f\x7f]/.test(value)?value:null;
  };
  // Contact groups (vCard 4 KIND, Apple's X-ADDRESSBOOKSERVER-KIND) cannot be a friend.
  const group=lines.some(line=>/^(?:KIND|X-ADDRESSBOOKSERVER-KIND)(?:;[^:]*)?:\s*group\s*$/i.test(line));
  return {uid:group?null:property('UID'),label:property('FN')?.replace(/\\([\\,;])/g,'$1')};
}

export function parseAddressBook(account,bytes){
  const parser=new SaxesParser({xmlns:true});
  const stack=[],contacts=[];
  let row,prop;
  parser.on('doctype',()=>{throw new Error('Unsupported address book response.');});
  parser.on('opentag',tag=>{
    if(stack.length>=32)throw new Error('Invalid address book response.');
    stack.push(tag);
    if(tag.uri!=='DAV:')return;
    if(tag.local==='response')row={href:'',card:''};
    if(tag.local==='propstat')prop={card:'',status:''};
  });
  const append=text=>{
    const tag=stack.at(-1);
    if(row&&tag?.uri==='DAV:'&&tag.local==='href'&&stack.at(-2)?.local==='response')row.href+=text;
    if(prop&&tag?.uri===cardNamespace&&tag.local==='address-data')prop.card+=text;
    if(prop&&tag?.uri==='DAV:'&&tag.local==='status')prop.status+=text;
  };
  parser.on('text',append);
  parser.on('cdata',append);
  parser.on('closetag',tag=>{
    if(tag.uri==='DAV:'&&tag.local==='propstat'){
      if(row&&prop&&/^HTTP\/\d(?:\.\d)? 200(?: |$)/.test(prop.status.trim()))row.card=prop.card;
      prop=null;
    }
    if(tag.uri==='DAV:'&&tag.local==='response'&&row){
      const name=davChildName(account,row.href.trim());
      const {uid,label}=cardProperties(row.card);
      if(name&&uid&&contacts.length<501)contacts.push({name,uid,label:label??name});
      row=null;
    }
    stack.pop();
  });
  parser.write(new TextDecoder('utf-8',{fatal:true}).decode(bytes)).close();
  const identifiers=new Map();
  for(const entry of contacts)identifiers.set(entry.uid,(identifiers.get(entry.uid)??0)+1);
  return {contacts:contacts.slice(0,500).map(entry=>({...entry,ambiguous:identifiers.get(entry.uid)>1})),
    truncated:contacts.length>500};
}

export function openDavFriendLinks(database,key){
  const db=new DatabaseSync(database);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS dav_friend_links(
      owner TEXT NOT NULL,friend TEXT NOT NULL,relationship TEXT NOT NULL,collection TEXT NOT NULL,
      envelope BLOB NOT NULL,PRIMARY KEY(owner,friend)
    ) STRICT;`);
  const select=db.prepare('SELECT * FROM dav_friend_links WHERE owner=? AND friend=? AND relationship=?');
  const save=db.prepare(`INSERT INTO dav_friend_links VALUES(?,?,?,?,?)
    ON CONFLICT(owner,friend) DO UPDATE SET relationship=excluded.relationship,collection=excluded.collection,envelope=excluded.envelope`);
  const remove=db.prepare('DELETE FROM dav_friend_links WHERE owner=? AND friend=? AND relationship=?');
  const purge=db.prepare('DELETE FROM dav_friend_links WHERE owner=? OR friend=?');
  const removeCollection=db.prepare('DELETE FROM dav_friend_links WHERE owner=? AND collection=?');
  const relationshipRemoved=db.prepare('DELETE FROM dav_friend_links WHERE relationship=?');
  const inCollection=db.prepare('SELECT friend,relationship FROM dav_friend_links WHERE owner=? AND collection=?');
  const context=(owner,friend,relationship,collection)=>Buffer.from(JSON.stringify(['dav-contact-v1',owner,friend,relationship,collection]));
  function read(owner,friend,relationship){
    const row=select.get(owner,friend,relationship);
    if(!row)return null;
    const envelope=Buffer.from(row.envelope);
    const decipher=createDecipheriv('aes-256-gcm',key,envelope.subarray(0,12));
    decipher.setAAD(context(owner,friend,relationship,row.collection));
    decipher.setAuthTag(envelope.subarray(12,28));
    return {collection:row.collection,...JSON.parse(Buffer.concat([decipher.update(envelope.subarray(28)),decipher.final()]).toString('utf8'))};
  }
  return {
    read,
    // The friendship (if any) other than `friend` whose link points at this contact.
    linkedElsewhere(owner,friend,collection,uid){
      for(const row of inCollection.all(owner,collection)){
        if(row.friend!==friend&&read(owner,row.friend,row.relationship)?.uid===uid)return row.relationship;
      }
      return null;
    },
    write(owner,friend,relationship,collection,uid,source){
      const nonce=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',key,nonce);
      cipher.setAAD(context(owner,friend,relationship,collection));
      const data=Buffer.concat([cipher.update(JSON.stringify({uid,source}),'utf8'),cipher.final()]);
      save.run(owner,friend,relationship,collection,Buffer.concat([nonce,cipher.getAuthTag(),data]));
    },
    remove:(owner,friend,relationship)=>remove.run(owner,friend,relationship),
    removeOwner:owner=>purge.run(owner,owner),
    removeCollection:(owner,collection)=>removeCollection.run(owner,collection),
    removeRelationship:relationship=>relationshipRemoved.run(relationship),
    close:()=>db.close(),
  };
}

export function createDavFriendRoutes({accounts,friends,collections,links,transport=requestDav}){
  const active=new Set();
  return async(req,res,path)=>{
    const reply=(status,value)=>res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(value));
    const owner=accounts.current(req)?.owner;
    if(!owner)return reply(401,{error:'Sign in to X-Center ID.'});
    if(path==='/account/friends/contact-links'){
      if(req.method!=='GET')return reply(405,{error:'Method unavailable.'});
      // Resolve only the current owner's active friendships in their hosted book.
      // Return relationship ids, never the other accounts' internal owner ids.
      const book=collections.list(owner).find(entry=>entry.kind==='carddav'&&entry.enabled);
      const account=book&&collections.get(owner,book.id);
      if(!account?.enabled||account.kind!=='carddav')return reply(200,{collection:null,links:[]});
      const source=sourceKey(account),current=[];
      for(const {id,owner:friend} of friends.list(owner)){
        const link=links.read(owner,friend,id);
        if(link?.collection===book.id&&link.source===source)current.push({id,uid:link.uid});
      }
      return reply(200,{collection:book.id,links:current});
    }
    const route=routePattern.exec(path);
    if(!route)return reply(404,{error:'Friend contact unavailable.'});
    const [,relationship,collection]=route;
    const friend=friends.list(owner).find(item=>item.id===relationship)?.owner;
    if(!friend)return reply(404,{error:'Friend contact unavailable.'});
    if(req.method!=='GET'&&(!accounts.allowsMutation(req)||req.headers['x-authnjs-request']!=='account-consent')){
      return reply(403,{error:'Change contact links from your account.'});
    }
    if(!collection&&req.method==='GET'){
      const available=collections.list(owner).filter(item=>item.kind==='carddav'&&item.enabled)
        .map(({id,label})=>({id,label}));
      const link=links.read(owner,friend,relationship);
      const account=link&&collections.get(owner,link.collection);
      const current=account?.enabled&&account.kind==='carddav'&&link.source===sourceKey(account);
      return reply(200,{collections:available,link:current?{collection:link.collection,uid:link.uid}:null});
    }
    if(!collection&&req.method==='DELETE'){
      links.remove(owner,friend,relationship);
      return reply(200,{ok:true});
    }
    if(!collection||!['GET','PUT'].includes(req.method))return reply(405,{error:'Method unavailable.'});
    const account=collections.get(owner,collection);
    if(!account?.enabled||account.kind!=='carddav')return reply(404,{error:'Address book unavailable.'});
    if(active.has(owner)||active.size>=12)return reply(429,{error:'Try again when the current address book request finishes.'});
    active.add(owner);
    try{
      let selection;
      if(req.method==='PUT'){
        try{selection=await readFileInput(req,4096);}catch{return reply(422,{error:'Choose a contact from this address book.'});}
        if(typeof selection?.uid!=='string'||selection.uid.length>512||typeof selection.name!=='string'||selection.name.length>160){
          return reply(422,{error:'Choose a contact from this address book.'});
        }
      }
      const stillAllowed=()=>accounts.current(req)?.owner===owner&&friends.linked(owner,friend)===relationship&&
        JSON.stringify(collections.get(owner,collection))===JSON.stringify(account);
      const result=await transport(account,{
        method:'REPORT',headers:{Depth:'1','Content-Type':'application/xml; charset=utf-8'},body:query,limit:512*1024,stillAllowed,
      });
      if(!stillAllowed())return reply(409,{error:'The address book or friendship changed.'});
      if(result.status!==207)return reply(502,{error:'The CardDAV server did not return contact choices.'});
      const data=parseAddressBook(account,result.body);
      if(req.method==='GET')return reply(200,data);
      const selected=data.contacts.find(entry=>entry.uid===selection.uid&&entry.name===selection.name&&!entry.ambiguous);
      if(!selected)return reply(409,{error:'Choose an unambiguous contact from the current address book.'});
      if(selection.onlyIfAvailable){
        const previous=links.read(owner,friend,relationship);
        if(previous?.collection===collection&&previous.source===sourceKey(account)&&previous.uid!==selected.uid)
          return reply(409,{error:'This friend is already linked to another contact.',taken:true});
      }
      const other=links.linkedElsewhere?.(owner,friend,collection,selected.uid);
      if(other)return reply(409,{error:'This contact is already linked to another friend.',friend:other});
      links.write(owner,friend,relationship,collection,selected.uid,sourceKey(account));
      return reply(200,{ok:true});
    }catch{return reply(502,{error:'Could not read the address book.'});}
    finally{active.delete(owner);}
  };
}
