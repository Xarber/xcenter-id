// SPDX-License-Identifier: AGPL-3.0-only
import {randomUUID} from "node:crypto";
import {contactSummary,contactPhoto,makePortrait} from './directory-attributes.mjs';
import {editDirectoryBody} from "./directory-edit.mjs";
import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {SaxesParser} from 'saxes';
import {openMailCredentials} from './mail-credentials.mjs';
import {requestAddress} from './request-budget.mjs';
import {CredentialWorkBusy} from './internet-credential-work.mjs';
import {matchesFilter,UnsupportedFilter} from './dav-query.mjs';
import {calendarSummary} from './calendar-summary.mjs';
import {davProperties,escapeXML} from './dav-properties.mjs';
import {identityDomain} from './service-domains.mjs';
import {createDavSync} from './dav-sync.mjs';

const formats={
  calendar:{root:'VCALENDAR',media:'text/calendar',namespace:'urn:ietf:params:xml:ns:caldav',
    home:'calendar-home-set',resource:'calendar',data:'calendar-data',suffix:'ics',name:'Calendar'},
  contacts:{root:'VCARD',media:'text/vcard',namespace:'urn:ietf:params:xml:ns:carddav',
    home:'addressbook-home-set',resource:'addressbook',data:'address-data',suffix:'vcf',name:'Contacts'},
};
const objectLimit=512*1024;
const reportLimit=8*1024*1024;
const resourceName=(name,format)=>/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,180}$/.test(name)&&name.toLowerCase().endsWith('.'+format.suffix);
const missing=target=>'<d:response><d:href>'+escapeXML(target)+'</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>';
// Resolve only direct resources below this collection. Never fetch a client URL.
function requestedResources(root,collection,format){
  const found=new Set();
  for(const node of root.children){
    if(node.uri!=='DAV:'||node.local!=='href')continue;
    const target=node.text.trim();
    const origin='https://'+identityDomain;
    const path=target.startsWith(origin+'/')?target.slice(origin.length):target;
    if(node.children.length||!path.startsWith(collection))return null;
    let name;
    try{name=decodeURIComponent(path.slice(collection.length));}catch{return null;}
    if(!resourceName(name,format))return null;
    found.add(name);
  }
  return found.size?[...found].sort():null;
}
const etag=()=>'"'+randomBytes(32).toString('hex')+'"';

async function readBounded(req,max){
  const parts=[];
  let size=0;
  for await(const part of req.iterator({destroyOnReturn:false})){
    size+=part.length;
    if(size>max){req.resume();throw Error('Request too large');}
    parts.push(part);
  }
  return new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts,size));
}

function requestXML(source){
  if(!source.trim())return {root:null};
  const parser=new SaxesParser({xmlns:true});
  const open=[];
  let root,depth=0,tags=0;
  parser.on('doctype',()=>{throw Error('DTD is unsupported');});
  parser.on('opentag',tag=>{
    if(++depth>16||++tags>512)throw Error('XML request exceeds limits');
    // Unprefixed attributes only: filters use name, start, end, collation and similar.
    const node={uri:tag.uri,local:tag.local,attributes:{},children:[],text:''};
    for(const value of Object.values(tag.attributes))if(!value.prefix)node.attributes[value.local]=value.value;
    open.at(-1)?.children.push(node);
    open.push(node);
    root??=node;
  });
  const append=text=>{
    const node=open.at(-1);
    if(node&&node.text.length<4096)node.text+=text;
  };
  parser.on('text',append);
  parser.on('cdata',append);
  parser.on('closetag',()=>{
    open.pop();
    depth--;
  });
  parser.write(source).close();
  return {root};
}

function basic(value){
  const encoded=/^Basic ([A-Za-z0-9+/]{1,684}={0,2})$/i.exec(value??'')?.[1];
  if(!encoded)return [];
  const text=Buffer.from(encoded,'base64').toString('utf8');
  const colon=text.indexOf(':');
  return colon>0?[text.slice(0,colon),text.slice(colon+1)]:[];
}

export function createHostedDav({database,key,sourceAddress=requestAddress()}){
  const db=new DatabaseSync(database);
  const credentials=openMailCredentials(database);
  db.exec(`PRAGMA busy_timeout=3000;
    CREATE TABLE IF NOT EXISTS hosted_dav_objects(
      owner TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
      encrypted BLOB NOT NULL, tag TEXT NOT NULL, size INTEGER NOT NULL,
      modified INTEGER NOT NULL, PRIMARY KEY(owner,kind,name)
    ) STRICT;`);
  const item=db.prepare('SELECT * FROM hosted_dav_objects WHERE owner=? AND kind=? AND name=?');
  const metadata=db.prepare('SELECT name,tag,size,modified FROM hosted_dav_objects WHERE owner=? AND kind=? AND name=?');
  const list=db.prepare('SELECT name,tag,size,modified FROM hosted_dav_objects WHERE owner=? AND kind=? AND name>? ORDER BY name');
  const objects=db.prepare('SELECT * FROM hosted_dav_objects WHERE owner=? AND kind=? ORDER BY name');
  const quota=db.prepare('SELECT count(*) AS count,coalesce(sum(size),0) AS bytes FROM hosted_dav_objects WHERE owner=?');
  const put=db.prepare(`INSERT INTO hosted_dav_objects VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(owner,kind,name) DO UPDATE SET encrypted=excluded.encrypted,tag=excluded.tag,size=excluded.size,modified=excluded.modified`);
  const remove=db.prepare('DELETE FROM hosted_dav_objects WHERE owner=? AND kind=? AND name=?');
  const purge=db.prepare('DELETE FROM hosted_dav_objects WHERE owner=?');
  const aad=(owner,kind,name)=>Buffer.from(JSON.stringify([owner,kind,name]));
  function encrypt(owner,kind,name,body){
    const iv=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',key,iv);
    cipher.setAAD(aad(owner,kind,name));
    const data=Buffer.concat([cipher.update(body,'utf8'),cipher.final()]);
    return Buffer.concat([iv,cipher.getAuthTag(),data]);
  }
  function decrypt(row){
    const bytes=Buffer.from(row.encrypted.buffer,row.encrypted.byteOffset,row.encrypted.byteLength);
    const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
    cipher.setAAD(aad(row.owner,row.kind,row.name));
    cipher.setAuthTag(bytes.subarray(12,28));
    return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8');
  }

  const sync=createDavSync({db,encrypt,decrypt});
  async function handle(req,res,path,internal){
    const principal=path==='/dav/'||path==='/dav';
    const route=/^\/dav\/(calendar|contacts)(?:\/(.*))?$/.exec(path);
    const [,kind,tail='']=route??[];
    const dav='1, '+(principal?'calendar-access, addressbook':kind==='calendar'?'calendar-access':'addressbook');
    const send=(status,headers={},body)=>res.writeHead(status,{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      ...(principal||route?{DAV:dav}:{}),...headers}).end(body);
    if(/^\/\.well-known\/(caldav|carddav)\/?$/.test(path)){
      return send(308,{Location:path.includes('/caldav')?'/dav/calendar/':'/dav/contacts/'});
    }
    // A client configured with just the issuer hostname can check capabilities
    // before following discovery. This does not grant CORS or any DAV rights.
    if(path==='/'&&req.method==='OPTIONS')
      return send(204,{DAV:'1, calendar-access, addressbook',Allow:'GET, HEAD, OPTIONS, PROPFIND'});
    if(path==='/'&&req.method==='PROPFIND')return send(308,{Location:'/dav/'});
    if(!route&&!principal)return send(404);
    const isHome=!principal&&tail==='';
    const isCollection=tail==='default/'||tail==='default';
    const methods=principal||isHome?'OPTIONS, PROPFIND':isCollection?'OPTIONS, PROPFIND, REPORT':'OPTIONS, PROPFIND, GET, HEAD, PUT, DELETE';
    if(req.method==='OPTIONS')return send(204,{Allow:methods});
    if(principal&&req.method!=='PROPFIND')return send(405,{Allow:methods});
    const [username,password]=basic(req.headers.authorization);
    let identity=internal;
    if(!identity&&username){
      try{identity=await credentials.authenticateDav(username,password,sourceAddress(req));}
      catch(error){
        if(error instanceof CredentialWorkBusy)return send(503,{'Retry-After':'2'});
        throw error;
      }
    }
    if(!identity)return send(401,{'WWW-Authenticate':'Basic realm="X-Center ID Internet Accounts", charset="UTF-8"'});
    const {owner,id}=identity;
    const format=formats[kind];
    const base=principal?'/dav/':'/dav/'+kind+'/';
    const collection=base+'default/';
    let name;
    if(!principal&&!isHome&&!isCollection){
      try{name=decodeURIComponent(tail.startsWith('default/')?tail.slice(8):'');}catch{return send(400);}
      if(!resourceName(name,format))return send(404);
    }
    const href=name?collection+encodeURIComponent(name):isHome?base:collection;
    const existing=(read=item)=>name?read.get(owner,kind,name):null;
    const media={'Content-Type':format?.media+'; charset=utf-8'};

    if(req.method==='GET'||req.method==='HEAD'){
      const row=existing(req.method==='HEAD'?metadata:item);
      if(!row)return send(404);
      if(req.headers['if-none-match']===row.tag)return send(304,{ETag:row.tag});
      return send(200,{...media,ETag:row.tag,'Content-Length':row.size},req.method==='HEAD'?undefined:decrypt(row));
    }
    if(req.method==='PUT'||req.method==='DELETE'){
      if(!name)return send(405,{Allow:methods});
      // Reject browser form and script requests that carry a cached Basic credential.
      if(req.headers.origin||req.headers['sec-fetch-site'])return send(403);
      let body;
      if(req.method==='PUT'){
        if(!req.headers['content-type']?.toLowerCase().startsWith(format.media))return send(415);
        try{body=await readBounded(req,objectLimit);}catch{return send(413);}
        const lines=body.replace(/\r\n/g,'\n').trim().split('\n');
        if(lines[0]?.toUpperCase()!=='BEGIN:'+format.root||lines.at(-1)?.toUpperCase()!=='END:'+format.root||
          !lines.some(line=>/^UID(?:;[^:]*)?:\S/i.test(line))||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(body))return send(422);
      }
      if(!(internal?await internal.stillAllowed():credentials.valid(owner,id)))return send(403);
      db.exec('BEGIN IMMEDIATE');
      try{
        const row=existing();
        const match=req.headers['if-match'];
        const none=req.headers['if-none-match'];
        if(match&&(!row||match!=='*'&&match!==row.tag)||none&&row&&(none==='*'||none===row.tag)){
          db.exec('ROLLBACK');return send(412);
        }
        if(req.method==='DELETE'){
          if(row){
            remove.run(owner,kind,name);
            sync.record(owner,kind,name);
          }
          db.exec('COMMIT');
          return send(row?204:404);
        }
        const size=Buffer.byteLength(body);
        const usage=quota.get(owner);
        if((!row&&usage.count>=2000)||usage.bytes-(row?.size??0)+size>64*1024*1024){
          db.exec('ROLLBACK');return send(507);
        }
        if(row&&decrypt(row)===body){
          db.exec('COMMIT');
          return send(204,{ETag:row.tag});
        }
        const tag=etag();
        put.run(owner,kind,name,encrypt(owner,kind,name,body),tag,size,Date.now());
        sync.record(owner,kind,name);
        db.exec('COMMIT');
        return send(row?204:201,{ETag:tag});
      }catch(error){db.exec('ROLLBACK');throw error;}
    }
    if(req.method!=='PROPFIND'&&req.method!=='REPORT')return send(405,{Allow:methods});
    let xml;
    try{xml=requestXML(await readBounded(req,64*1024));}catch{return send(400);}
    if(!(internal?await internal.stillAllowed():credentials.valid(owner,id)))return send(403);
    const depth=req.headers.depth??'0';
    if(req.method==='PROPFIND'&&depth!=='0'&&depth!=='1')return send(403);
    const resource=existing(metadata);
    if(name&&!resource)return send(404);
    const inventory=(after='')=>list.iterate(owner,kind,after);
    if(req.method==='PROPFIND'&&xml.root&&(xml.root.uri!=='DAV:'||xml.root.local!=='propfind'))return send(400);
    let projection;
    try{
      projection=davProperties({root:xml.root,format,kind,username:identity.username,report:req.method==='REPORT',
        token:()=>sync.latest(owner,kind),content:row=>row.body??decrypt(row.encrypted?row:item.get(owner,kind,row.name))});
    }catch(error){if(error instanceof RangeError)return send(413);throw error;}
    const {response,start}=projection;
    let output='';
    if(req.method==='PROPFIND'){
      output=principal?response(base,'principal'):response(href,name?'item':isHome?'home':'collection',resource);
      if(depth==='1'&&isHome)output+=response(collection,'collection');
      if(depth==='1'&&isCollection)for(const row of inventory())output+=response(collection+encodeURIComponent(row.name),'item',row);
    }else if(isCollection&&xml.root?.uri==='DAV:'&&xml.root.local==='sync-collection'){
      // Seed an empty collection before opening a read-only snapshot. Readers
      // do not need to hold the writer reservation across XML rendering.
      sync.latest(owner,kind);
      db.exec('BEGIN');
      try{
        const page=sync.report({owner,kind,root:xml.root,depth,inventory,data:format,
          item:resource=>metadata.get(owner,kind,resource)});
        if(page.status){
          db.exec('ROLLBACK');
          return send(page.status,{'Content-Type':'application/xml; charset=utf-8'},
            page.error?'<d:error xmlns:d="DAV:"><d:'+page.error+'/></d:error>':undefined);
        }
        for(const row of page.rows){
          const target=collection+encodeURIComponent(row.name);
          output+=row.removed?missing(target):response(target,'item',row);
        }
        if(page.more)output+='<d:response><d:href>'+collection+'</d:href><d:status>HTTP/1.1 507 Insufficient Storage</d:status>'+
          '<d:error><d:number-of-matches-within-limits/></d:error></d:response>';
        output+='<d:sync-token>'+page.token+'</d:sync-token>';
        db.exec('COMMIT');
      }catch(error){db.exec('ROLLBACK');throw error;}
    }else{
      if(!isCollection||xml.root?.uri!==format.namespace||
        ![format.resource+'-multiget',format.resource+'-query'].includes(xml.root.local))return send(403);
      let bytes=0;
      if(xml.root.local.endsWith('-multiget')){
        const resources=requestedResources(xml.root,collection,format);
        if(!resources)return send(400);
        const read=projection.includeBody?item:metadata;
        db.exec('BEGIN');
        try{
          for(const resource of resources){
            const target=collection+encodeURIComponent(resource);
            const row=read.get(owner,kind,resource);
            if(!row){output+=missing(target);continue;}
            bytes+=row.size;
            if(bytes>reportLimit)break;
            output+=response(target,'item',row);
          }
          db.exec('COMMIT');
        }catch(error){db.exec('ROLLBACK');throw error;}
      }else{
        // Return whole objects for clients that expand recurrence locally.
        const filter=xml.root.children.find(child=>child.uri===format.namespace&&child.local==='filter');
        const rows=filter||projection.includeBody?objects.iterate(owner,kind):inventory();
        try{
          for(const row of rows){
            if(filter){
              row.body=decrypt(row);
              if(!matchesFilter(kind,filter,row.body))continue;
            }
            bytes+=row.size;
            if(bytes>reportLimit)break;
            output+=response(collection+encodeURIComponent(row.name),'item',row);
          }
        }catch(error){
          if(!(error instanceof UnsupportedFilter))throw error;
          return send(403,{'Content-Type':'application/xml; charset=utf-8'},'<d:error xmlns:d="DAV:" xmlns:x="'+format.namespace+'"><x:supported-filter/></d:error>');
        }
      }
      if(bytes>reportLimit)return send(507);
    }
    return send(207,{'Content-Type':'application/xml; charset=utf-8'},
      '<?xml version="1.0" encoding="utf-8"?>'+start+output+'</d:multistatus>');
  }
  function dashboard(owner,kind){
    const cards=[];
    for(const row of objects.iterate(owner,kind)){
      const body=decrypt(row).replace(/\r?\n[ \t]/g,'');
      if(kind==='contacts'){
        // Contact groups (vCard 4 KIND, Apple's X-ADDRESSBOOKSERVER-KIND) are not people.
        if(/^(?:KIND|X-ADDRESSBOOKSERVER-KIND):group\s*$/mi.test(body))continue;
        cards.push({id:row.name,tag:row.tag,...contactSummary(body)});
      }else{
        const event=calendarSummary(body);
        if(event)cards.push({id:row.name,tag:row.tag,...event});
      }
    }
    return cards.sort((a,b)=>(a.start??a.title).localeCompare(b.start??b.title));
  }
  // Delegate through the same parser, encrypted storage, quota and precondition checks.
  // The internal identity comes exclusively from the authenticated route closure.
  async function transport(account,{name,method,headers={},body,limit,stillAllowed}){
    if(!account.owner||!await stillAllowed())return {status:403};
    const req=Readable.from([Buffer.from(body??'')]);
    req.method=method;
    req.headers=Object.fromEntries(Object.entries(headers).map(([k,v])=>[k.toLowerCase(),v]));
    const path='/dav/'+(account.kind==='caldav'?'calendar':'contacts')+'/default/'+encodeURIComponent(name??'');
    const res={writeHead(status,fields){
      const headers=Object.fromEntries(Object.entries(fields).map(([k,v])=>[k.toLowerCase(),v]));
      return {end(value){const body=Buffer.from(value??'');return body.length>limit?{status:507}:{status,headers,body};}};
    }};
    return handle(req,res,path,{owner:account.owner,stillAllowed});
  }
  async function portrait(owner,id){
    const row=item.get(owner,'contacts',id);
    if(!row)return;
    const source=contactPhoto(decrypt(row));
    if(!source)return;
    const photo=await makePortrait(source,true);
    if(row.tag===metadata.get(owner,'contacts',id)?.tag)return {tag:row.tag,photo};
  }
  async function saveDashboard(owner,kind,input,stillAllowed){
    const format=formats[kind];
    const id=input.id??randomUUID()+'.'+format.suffix;
    if(typeof id!=='string'||!['create','update','delete'].includes(input.action))return 422;
    const create=input.action==='create';
    if(create&&input.id!=null)return 422;
    const previous=create?null:item.get(owner,kind,id);
    if(!create&&(!previous||previous.tag!==input.tag))return 412;
    const remove=input.action==='delete';
    let body;
    try{
      if(!remove){
        const photo=kind==='contacts'&&input.photo!=null?await makePortrait(input.photo):input.photo;
        body=editDirectoryBody(kind,input,previous?decrypt(previous):'',photo);
      }
    }
    catch{return 422;}
    const result=await transport({owner,kind:kind==='contacts'?'carddav':'caldav'},{
      name:id,method:remove?'DELETE':'PUT',body,stillAllowed,limit:objectLimit,
      headers:{'content-type':format.media,...(create?{'if-none-match':'*'}:{'if-match':previous.tag})}
    });
    return result.status;
  }
  function removeOwner(owner){
    db.exec('BEGIN IMMEDIATE');
    try{purge.run(owner);sync.purge(owner);db.exec('COMMIT');}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  return {saveDashboard,portrait,handle:(req,res,path)=>handle(req,res,path),transport,dashboard,removeOwner,close(){credentials.close();db.close();}};
}
