// SPDX-License-Identifier: AGPL-3.0-only
// One private, bounded preference document per hosted collection. It is
// independent of both app grants and the member sync journal.
import {createHmac,hkdfSync} from 'node:crypto';
import {escapeXML} from './dav-properties.mjs';

const dav='DAV:';
const cal='urn:ietf:params:xml:ns:caldav';
const card='urn:ietf:params:xml:ns:carddav';
const apple='http://apple.com/ns/ical/';
const scope='dav-collection-preferences-v1';
const invalid={status:400};
const statuses={200:'OK',403:'Forbidden',409:'Conflict',424:'Failed Dependency'};
const nodeIs=(node,name)=>node?.uri===dav&&node.local===name;
const validLanguage=name=>!name||/^[a-zA-Z]{1,8}(?:-[a-zA-Z0-9]{1,8}){0,7}$/.test(name);
function supportedKey(node,kind){
  if(nodeIs(node,'displayname'))return 'title';
  if(kind==='contacts')return node.uri===card&&node.local==='addressbook-description'?'description':null;
  if(node.uri===cal&&node.local==='calendar-description')return 'description';
  if(node.uri!==apple)return null;
  if(node.local==='calendar-color')return 'color';
  if(node.local==='calendar-order')return 'order';
  return null;
}
function validate(key,node){
  if(node.children.length||!validLanguage(node.lang))return false;
  const value=node.text;
  switch(key){
    case 'title':return value.trim().length>0&&Buffer.byteLength(value)<=256&&!/[\r\n]/.test(value);
    case 'description':return Buffer.byteLength(value)<=2048;
    case 'color':return /^#[a-fA-F0-9]{6}(?:[a-fA-F0-9]{2})?$/.test(value);
    case 'order':return /^\d{1,10}$/.test(value)&&Number(value)<=2_147_483_647;
    default:return false;
  }
}
function parse(root,kind){
  if(!nodeIs(root,'propertyupdate')||root.text.trim()||!root.children.length)return;
  const edits=[];
  for(const action of root.children){
    const remove=nodeIs(action,'remove');
    if((!remove&&!nodeIs(action,'set'))||action.text.trim()||action.children.length!==1)return;
    const props=action.children[0];
    if(!nodeIs(props,'prop')||props.text.trim()||!props.children.length)return;
    for(const node of props.children){
      if(edits.length>=32||!node.uri||node.uri.length>512||node.local.length>128)return;
      const key=supportedKey(node,kind);
      const bad=remove?node.text.trim()||node.children.length:!validate(key,node);
      const status=!key?403:bad?409:200;
      edits.push({key,remove,text:node.text,lang:node.lang,status,
        element:'<p:'+node.local+' xmlns:p="'+escapeXML(node.uri)+'"/>'});
    }
  }
  return edits;
}
function multistatus(href,edits,failed){
  const groups=new Map();
  for(const edit of edits){
    const code=failed&&edit.status===200?424:edit.status;
    groups.set(code,(groups.get(code)??'')+edit.element);
  }
  const parts=[...groups].map(([code,props])=>'<d:propstat><d:prop>'+props+'</d:prop>'+
    '<d:status>HTTP/1.1 '+code+' '+statuses[code]+'</d:status>'+
    (code===403?'<d:error><d:cannot-modify-protected-property/></d:error>':'')+'</d:propstat>');
  return {status:207,body:'<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:">'+
    '<d:response><d:href>'+escapeXML(href)+'</d:href>'+parts.join('')+'</d:response></d:multistatus>'};
}
export function davCollectionSettings(db,{key,encrypt,decrypt}){
  db.exec(`CREATE TABLE IF NOT EXISTS hosted_dav_preferences(
    owner TEXT NOT NULL,kind TEXT NOT NULL CHECK(kind IN ('calendar','contacts')),
    encrypted BLOB NOT NULL,PRIMARY KEY(owner,kind)) STRICT;`);
  const row=db.prepare('SELECT encrypted FROM hosted_dav_preferences WHERE owner=? AND kind=?');
  const save=db.prepare('INSERT INTO hosted_dav_preferences VALUES(?,?,?) ON CONFLICT(owner,kind) DO UPDATE SET encrypted=excluded.encrypted');
  const forget=db.prepare('DELETE FROM hosted_dav_preferences WHERE owner=? AND kind=?');
  const purge=db.prepare('DELETE FROM hosted_dav_preferences WHERE owner=?');
  const indexKey=hkdfSync('sha256',key,'','xcenter.dav.resource-id.v1',32);
  // Keep the existing table constraint and rollback compatibility. Calendar
  // and task preferences share one envelope, never a user-visible property.
  function readDocument(owner,kind){
    const current=row.get(owner,kind);
    return current?JSON.parse(decrypt({...current,owner,kind:scope,name:kind})):{};
  }
  function read(owner,kind){
    if(kind==='reminders')return readDocument(owner,'calendar').reminders??{};
    const {reminders:_,...values}=readDocument(owner,kind);
    return values;
  }
  function update(owner,kind,href,root,authorized){
    const edits=parse(root,kind);
    if(!edits)return invalid;
    if(edits.some(edit=>edit.status!==200))return multistatus(href,edits,true);
    db.exec('BEGIN IMMEDIATE');
    try{
      if(!authorized()){db.exec('ROLLBACK');return {status:403};}
      const tasks=kind==='reminders',slot=tasks?'calendar':kind;
      const document=readDocument(owner,slot);
      const prefs=tasks?(document.reminders??={}):document;
      for(const {key:field,remove,text,lang} of edits){
        if(remove)delete prefs[field];
        else prefs[field]=lang?{text,lang}:{text};
      }
      if(tasks&&!Object.keys(prefs).length)delete document.reminders;
      if(!Object.keys(document).length)forget.run(owner,slot);
      else save.run(owner,slot,encrypt(owner,scope,slot,JSON.stringify(document)));
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
    return multistatus(href,edits,false);
  }
  function resourceId(owner,path){
    return 'urn:xid:dav:'+createHmac('sha256',indexKey).update(JSON.stringify([owner,path])).digest('base64url');
  }
  return {read,update,resourceId,purge};
}
