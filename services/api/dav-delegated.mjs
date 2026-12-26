// SPDX-License-Identifier: AGPL-3.0-only
import {SaxesParser} from 'saxes';
import {davScope,parseDavEndpoint,requestDav} from './dav-accounts.mjs';
import {readFileInput} from './file-input.mjs';

const pathPattern=/^\/v1\/dav\/collections(?:\/([0-9a-f-]{36})\/resources(?:\/([^/]{1,2048}))?)?$/;
const clientToken=header=>/^Bearer ([A-Za-z0-9_.-]{16,2048})$/.exec(header??'')?.[1];
const limit=512*1024;
const etag=value=>typeof value==='string'&&/^"[!#-~]{0,180}"$/.test(value)?value:null;
const documentKind=account=>account.kind==='caldav'?{suffix:'.ics',root:'VCALENDAR',type:'text/calendar'}:
  {suffix:'.vcf',root:'VCARD',type:'text/vcard'};
function resourceName(value,account){
  if(typeof value!=='string')return null;
  let name;
  try{name=decodeURIComponent(value);}catch{return null;}
  return /^[\p{L}\p{N} _.-]{1,160}$/u.test(name)&&name.toLowerCase().endsWith(documentKind(account).suffix)?name:null;
}

export function davChildName(account,href){
  const endpoint=parseDavEndpoint(account.endpoint);
  const directory=endpoint.pathname.replace(/\/$/,'')+'/';
  try{
    const url=new URL(href,new URL(directory,endpoint));
    return url.origin===endpoint.origin&&!url.username&&!url.password&&!url.search&&!url.hash&&url.pathname.startsWith(directory)
      ?resourceName(url.pathname.slice(directory.length),account):null;
  }catch{return null;}
}

function readListing(account,body){
  const parser=new SaxesParser({xmlns:true});
  const stack=[],results=new Map();
  let item,prop;
  parser.on('doctype',()=>{throw new Error('Unsupported DAV response.');});
  parser.on('opentag',tag=>{
    if(stack.length>=32)throw new Error('Invalid DAV response.');
    stack.push(tag);
    if(tag.uri!=='DAV:')return;
    if(tag.local==='response')item={href:''};
    if(tag.local==='propstat')prop={status:'',tag:''};
  });
  parser.on('text',text=>{
    const current=stack.at(-1);
    if(current?.uri!=='DAV:')return;
    if(item&&current.local==='href'&&stack.at(-2)?.local==='response')item.href+=text;
    if(prop&&current.local==='status')prop.status+=text;
    if(prop&&current.local==='getetag')prop.tag+=text;
  });
  parser.on('closetag',tag=>{
    if(tag.uri==='DAV:'&&tag.local==='propstat'){
      if(item&&prop&&/^HTTP\/\d(?:\.\d)? 200(?: |$)/.test(prop.status.trim()))item.etag=etag(prop.tag.trim());
      prop=null;
    }
    if(tag.uri==='DAV:'&&tag.local==='response'&&item){
      const name=davChildName(account,item.href.trim());
      if(name&&results.size<501)results.set(name,{name,etag:item.etag??null});
      item=null;
    }
    stack.pop();
  });
  parser.write(new TextDecoder('utf-8',{fatal:true}).decode(body)).close();
  return {resources:[...results.values()].slice(0,500),truncated:results.size>500};
}

function document(content,account){
  if(typeof content!=='string'||Buffer.byteLength(content)>limit||content.includes('\x00'))return null;
  const {root}=documentKind(account);
  const trimmed=content.trim();
  return trimmed.startsWith('BEGIN:'+root+'\n')||trimmed.startsWith('BEGIN:'+root+'\r\n')
    ?trimmed.endsWith('\nEND:'+root)?content:null:null;
}

export function createDelegatedDavRoutes({accounts,store,authorize,transport=requestDav}){
  let active=0;
  return async(req,res,path)=>{
    const cors={'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'};
    const reply=(status,value)=>res.writeHead(status,{...cors,'Content-Type':'application/json'}).end(JSON.stringify(value));
    const route=pathPattern.exec(path);
    if(!route)return reply(404,{error:'DAV resource unavailable.'});
    const [,id,rawName]=route;
    if(req.method==='OPTIONS'){
      return res.writeHead(204,{...cors,'Access-Control-Allow-Methods':'GET, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers':'Authorization, Content-Type, If-Match, If-None-Match','Access-Control-Max-Age':'300'}).end();
    }
    if(req.method!=='GET'&&(!rawName||!['PUT','DELETE'].includes(req.method)))return reply(405,{error:'Method unavailable.'});
    const token=clientToken(req.headers.authorization);
    const principal=token?await authorize(token):null;
    if(!principal)return reply(403,{error:'DAV access is unavailable.'});
    const {owner,client,grant}=principal;
    function allowed(account,scopes){
      if(!account?.enabled||accounts.linkedGrant(owner,client)!==grant)return {read:false,write:false};
      const share=store.grants(owner,account.id).find(entry=>entry.client===client&&entry.linkage===grant);
      return {
        read:!!share?.read&&scopes.has(davScope(account.kind,false)),
        write:!!share?.write&&scopes.has(davScope(account.kind,true)),
      };
    }
    if(!id)return reply(200,{collections:store.list(owner).flatMap(account=>{
      const permission=allowed(account,principal.scopes);
      return permission.read||permission.write?[{id:account.id,label:account.label,kind:account.kind,component:account.component,...permission}]:[];
    })});
    const account=store.get(owner,id);
    const write=req.method!=='GET';
    if(!allowed(account,principal.scopes)[write?'write':'read'])return reply(404,{error:'DAV resource unavailable.'});
    const name=rawName?resourceName(rawName,account):undefined;
    if(rawName&&!name)return reply(404,{error:'DAV resource unavailable.'});
    const stillAllowed=async()=>{
      const current=await authorize(token);
      const saved=store.get(owner,id);
      return current?.owner===owner&&current.client===client&&current.grant===grant&&
        JSON.stringify(saved)===JSON.stringify(account)&&allowed(saved,current.scopes)[write?'write':'read'];
    };
    let method=req.method,body='',headers={};
    if(!name){
      method='PROPFIND';
      headers={Depth:'1','Content-Type':'application/xml; charset=utf-8'};
      body='<d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>';
    }else if(write){
      const match=etag(req.headers['if-match']);
      const create=req.method==='PUT'&&req.headers['if-none-match']==='*';
      if((!match&&!create)||(match&&create))return reply(428,{error:'Specify the current ETag or use If-None-Match to create.'});
      headers=match?{'If-Match':match}:{'If-None-Match':'*'};
      if(req.method==='PUT'){
        if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']??''))return reply(415,{error:'JSON required.'});
        let input;
        try{input=await readFileInput(req,limit*2);}catch{return reply(422,{error:'Invalid DAV document.'});}
        body=document(input?.content,account);
        if(!body)return reply(422,{error:'Provide a valid calendar or contact document.'});
        headers['Content-Type']=documentKind(account).type+'; charset=utf-8';
      }
    }
    if(active>=12)return reply(429,{error:'DAV is temporarily busy.'});
    active++;
    try{
      const result=await transport(account,{name,method,headers,body,limit,stillAllowed});
      if(!write&&!await stillAllowed())return reply(403,{error:'DAV access changed.'});
      if(result.status===403||result.status===401)return reply(403,{error:'DAV access is unavailable.'});
      if(result.status===404)return reply(404,{error:'DAV resource unavailable.'});
      if(result.status===409||result.status===412)return reply(409,{error:'The DAV resource changed. Refresh and retry.'});
      if(!name&&result.status===207)return reply(200,readListing(account,result.body));
      if(write&&result.status>=200&&result.status<300)return reply(200,{ok:true,etag:etag(result.headers.etag)});
      if(name&&!write&&result.status===200){
        const content=document(new TextDecoder('utf-8',{fatal:true}).decode(result.body),account);
        if(content)return reply(200,{name,content,etag:etag(result.headers.etag)});
      }
      return reply(502,{error:'The DAV server returned an unexpected response.'});
    }catch{return reply(502,{error:'The DAV server could not complete the request.'});}
    finally{active--;}
  };
}
