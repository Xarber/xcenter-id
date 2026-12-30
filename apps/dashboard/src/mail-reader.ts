// SPDX-License-Identifier: AGPL-3.0-only
import {identityDomain} from './service-domains.ts';
import type {MailMessage,MailSummary} from './mail-message.ts';

export type MailSender={name:string;service?:'security'|'support';picture?:string};
export type MailRun={text:string;bold?:boolean;italic?:boolean;underline?:boolean;strike?:boolean;code?:boolean;href?:string};
export type MailBlock={kind:'paragraph'|'heading'|'quote'|'bullet'|'pre'|'action'|'rule';runs:MailRun[]};
export type MailDocument={version:1;blocks:MailBlock[]};

export const mailTrustFlag=(value:unknown)=>value===true||value===1;
const clean=(value:string)=>value.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'').trim();
const quoted=(value:string)=>clean(value).replace(/^"(.*)"$/,'$1').replace(/\\(["\\])/g,'$1');

// Older offline messages contain numeric trust flags and a formatted From header.
export function mailPerson(item:Pick<MailSummary,'from'|'badges'>&Partial<Pick<MailMessage,'sender'>>&{address?:string}){
  const from=clean(item.from||'');
  const match=/^([^<>]*)<([^<>\s]+@[^<>\s]+)>$/.exec(from);
  const address=clean(item.address||match?.[2]||(from.includes('@')?from:''));
  const name=clean(item.sender?.name||'')||quoted(match?.[1]??'')||(!address?from:'');
  const verified=mailTrustFlag(item.badges?.verified),admin=mailTrustFlag(item.badges?.admin);
  const service=(verified&&address.toLowerCase()==='security@'+identityDomain||
    admin&&address.toLowerCase()==='support@'+identityDomain)&&(!item.sender||!!item.sender.service);
  const image=item.sender?.picture;
  const picture=(verified||admin)&&image&&image.length<270000&&/^data:image\/jpeg;base64,\/9j\/[a-z0-9+/]+=*$/i.test(image)?image:undefined;
  const letters=(name||address.split('@')[0]||'').split(/[ ._-]+/).filter(Boolean);
  const initials=[letters[0],letters.length>1?letters.at(-1):''].map(s=>Array.from(s||'')[0]||'').join('').toLocaleUpperCase();
  return {name:name||address,address,initials,verified,admin,service,picture};
}

export function mailLink(raw:unknown) {
  if(typeof raw!=='string'||raw.length>2048||!/^https:\/\//i.test(raw)||/[\s\\\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(raw))return;
  try{
    const url=new URL(raw);
    if(url.protocol==='https:'&&url.host&&!url.username&&!url.password&&url.href.length<=2048){
      return {url:url.href,host:url.host,local:url.host===identityDomain};
    }
  }catch{/* Unsupported destinations remain visible as text. */}
}

function validatedBlocks(item:Pick<MailMessage,'formattedBody'>):MailBlock[]{
  const doc=item.formattedBody;
  if(doc?.version!==1||!Array.isArray(doc.blocks)||doc.blocks.length>450)return [];
  let runs=0;
  if(!doc.blocks.every(b=>b&&Array.isArray(b.runs)&&(runs+=b.runs.length)<=1600&&
    (b.kind==='rule'||b.runs.length>0)&&b.runs.every((run:MailRun)=>typeof run?.text==='string')))return [];
  return doc.blocks;
}

type MailContent={blocks:MailBlock[];notice?:{brand:string;title:string;footer:string}};

// Match the complete account-mail.mjs envelope only after checking sender provenance.
// The template supplies text, never style declarations, images or markup.
export function mailContent(item:Pick<MailMessage,'formattedBody'|'subject'>,service:boolean):MailContent{
  const source=validatedBlocks(item);
  if(!service||!source.length)return {blocks:source};
  const label=(block:MailBlock,kind:MailBlock['kind'])=>
    block.kind===kind&&block.runs.length===1&&!block.runs[0].href?block.runs[0].text.trim():'';
  if(source.length>=4){
    const brand=label(source[0],'paragraph');
    const title=label(source[1],'heading');
    const footer=label(source[source.length-1],'paragraph');
    if(brand==='X-Center ID'&&title&&title===item.subject.trim()&&footer==='X-Center ID · Account services'){
      return {blocks:source.slice(2,-1),notice:{brand,title,footer}};
    }
  }
  // Older cached notices may only have a heading and a link.
  const blocks=source.slice();
  const content=()=>blocks[0]?.runs.map(r=>r.text).join('').trim();
  if(label(blocks[0],'paragraph')==='X-Center ID'&&blocks[1]?.kind==='heading')blocks.shift();
  if(blocks[0]?.kind==='heading'&&content()===item.subject.trim()&&!blocks[0].runs.some(r=>r.href))blocks.shift();
  return {blocks};
}

export function plainMail(item:Pick<MailMessage,'text'|'subject'>,service:boolean) {
  const subject=item.subject.trim(),body=item.text||'';
  if(service&&subject&&body.startsWith(subject)&&/^\r?\n/.test(body.slice(subject.length)))return body.slice(subject.length).trimStart()||body;
  return body;
}
