// SPDX-License-Identifier: AGPL-3.0-only
import {Parser} from 'htmlparser2';
import {identityDomain, primaryAddress} from './service-domains.mjs';

// A small document vocabulary shared by the native and browser readers.
// Never send the sender's markup, attributes, resources or CSS to a renderer.
const hidden=new Set(['head','title','script','style','template','noscript','iframe','frame','frameset',
  'object','embed','applet','svg','math','canvas','video','audio','picture','form','input','select',
  'button','textarea','map','dialog','base','meta','link','source','track']);
const boundary=new Set(['body','section','article','main','header','footer','address','div','p','ul','ol','li',
  'pre','table','thead','tbody','tfoot','tr','th','td','blockquote','hr','h1','h2','h3','h4','h5','h6']);
const flags=new Map([['b','bold'],['strong','bold'],['th','bold'],['i','italic'],['em','italic'],
  ['u','underline'],['s','strike'],['del','strike'],['strike','strike'],['code','code'],['kbd','code']]);
const controls=/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g;
const limit=()=>{throw new RangeError('Mail layout exceeds reader limits');};

function destination(raw){
  if(!raw||raw.length>2048||!/^https:\/\//i.test(raw)||/[\s\\]/u.test(raw)||raw.search(controls)!==-1)return;
  try{
    const url=new URL(raw);
    if(url.protocol==='https:'&&url.hostname&&!url.username&&!url.password&&url.href.length<=2048)return url.href;
  }catch{/* Keep the label as text. */}
}

export function formattedMail(html){
  if(typeof html!=='string'||!html.trim()||html.length>384*1024)return;
  const stack=[],blocks=[];
  let current,seen=0,runs=0,size=0;
  function append(block){
    if(blocks.length>=450)limit();
    blocks.push(block);
  }
  function flush(){
    if(!current)return;
    const last=current.runs.at(-1);
    if(current.kind!=='pre'&&last)last.text=last.text.trimEnd();
    if(current.runs.some(run=>run.text.trim()))append(current);
    current=undefined;
  }
  function text(value){
    const context=stack.at(-1);
    if(context?.hidden||!value)return;
    const kind=context?.kind??'paragraph';
    const style=context?.style??{};
    if(kind!=='pre'){
      value=value.replace(/[\t \r\n\f]+/g,' ');
      if(!current||/[\s]$/.test(current.runs.at(-1)?.text??''))value=value.trimStart();
    }
    value=value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g,'');
    if(!value)return;
    current??={kind,runs:[]};
    const last=current.runs.at(-1);
    if(last&&context?.last===last)last.text+=value;
    else{
      if(++runs>1600)limit();
      const run={text:value,...style};
      current.runs.push(run);
      if(context)context.last=run;
      size+=style.href?.length??0;
    }
    size+=value.length;
    if(size>150000)limit();
  }
  try{
    const parser=new Parser({
      onopentag(name,attrs){
        if(stack.length>=48||++seen>9000)limit();
        const parent=stack.at(-1);
        const css=attrs.style?.slice(0,2000)??'';
        const skip=parent?.hidden||hidden.has(name)||Object.hasOwn(attrs,'hidden')||
          attrs['aria-hidden']==='true'||/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)\b/i.test(css);
        if(skip){stack.push({hidden:true});return;}
        if(name==='br'&&current)current.runs.at(-1).text+='\n';
        if(boundary.has(name))flush();
        if(name==='hr')append({kind:'rule',runs:[]});
        let kind=parent?.kind??'paragraph';
        if(/^h[1-6]$/.test(name))kind='heading';
        if(name==='blockquote')kind='quote';
        if(name==='li')kind='bullet';
        if(name==='pre')kind='pre';
        const style={...parent?.style};
        if(flags.has(name))style[flags.get(name)]=true;
        if(/(?:^|;)\s*font-weight\s*:\s*(?:bold|[6-9]00)\b/i.test(css))style.bold=true;
        if(/(?:^|;)\s*font-style\s*:\s*italic\b/i.test(css))style.italic=true;
        if(name==='a')style.href=destination(attrs.href);
        if(name==='a'&&style.href&&/(?:^|;)\s*(?:background(?:-color)?\s*:|display\s*:\s*inline-block)/i.test(css)){
          flush();kind='action';
        }
        stack.push({kind,style});
        if(name==='img'&&attrs.alt?.trim())text(attrs.alt.slice(0,240));
      },
      ontext:text,
      onclosetag(name){
        const closing=stack.pop();
        if(closing&&!closing.hidden&&(boundary.has(name)||name==='a'&&closing.kind==='action'))flush();
      },
    },{decodeEntities:true,xmlMode:false});
    parser.end(html);
    flush();
    if(!blocks.some(b=>b.runs.length)||Buffer.byteLength(JSON.stringify(blocks))>240*1024)return;
    return {version:1,blocks};
  }catch{
    // Malformed or unusually complex mail still has its plain-text alternative and original.
    return;
  }
}

export function mailPresentation(parsed,trust,accounts){
  const badges={verified:trust?.verified===true||trust?.verified===1,admin:trust?.admin===true||trust?.admin===1};
  const authors=parsed.from?.value??[];
  const single=authors.length===1&&parsed.headerLines?.filter(h=>h.key==='from').length===1;
  const address=single?authors[0].address?.trim().toLowerCase()??'':'';
  const sender={name:single?(authors[0].name??'').replace(controls,'').trim().slice(0,160):''};
  if(single&&address==='security@'+identityDomain&&badges.verified)sender.service='security';
  if(single&&address==='support@'+identityDomain&&badges.admin)sender.service='support';
  // Never look up an external contact or resolve a masked address to its owner.
  const username=primaryAddress.exec(address)?.[1];
  if(username&&(badges.verified||badges.admin)){
    const avatar=accounts.publicProfileAvatar?.(username);
    if(typeof avatar==='string'&&avatar.length<=256*1024&&avatar.startsWith('/9j/'))sender.picture='data:image/jpeg;base64,'+avatar;
  }
  return {badges,sender,formattedBody:formattedMail(parsed.html)};
}
