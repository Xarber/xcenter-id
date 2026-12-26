// SPDX-License-Identifier: AGPL-3.0-only
import {createHash,randomBytes} from 'node:crypto';
import {simpleParser} from 'mailparser';
import {convert} from 'html-to-text';
import {accountMetadata} from './account-metadata.mjs';

const parser={skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true};
async function summarize(raw){
  const parsed=await simpleParser(raw,parser).catch(()=>null);
  if(!parsed)return null;
  const text=parsed.text??(parsed.html?convert(parsed.html,{wordwrap:false,selectors:[
    {selector:'img',format:'skip'},{selector:'a',options:{ignoreHref:true}}
  ]}):'');
  return {
    from:(parsed.from?.text??'').slice(0,500),to:(parsed.to?.text??'').slice(0,500),
    address:parsed.from?.value?.[0]?.address??'',subject:(parsed.subject??'').slice(0,500),
    preview:text.replace(/\s+/g,' ').trim().slice(0,180),hasAttachments:parsed.attachments.length>0,
    text:text.slice(0,150000)
  };
}

// A cache hit skips MIME parsing only. The caller must read and authenticate the
// current message from this owner's mailbox first. Never memoize flags or trust.
export function createMailPreviewCache({parse=summarize,maxBytes=8*1024*1024,maxEntries=4096,now=Date.now}={}){
  const entries=new Map(),pending=new Map();
  let sealed=accountMetadata(randomBytes(32)),bytes=0;
  function drop(key){
    const entry=entries.get(key);
    if(entry){bytes-=entry.envelope.length;entries.delete(key);}
  }
  async function read(owner,id,raw){
    const sha256=createHash('sha256').update(raw).digest('hex');
    const key=createHash('sha256').update(JSON.stringify([owner,id,sha256])).digest('base64url');
    const entry=entries.get(key);
    if(entry&&entry.until>now()){
      entries.delete(key);entries.set(key,entry);
      return {...sealed.readLabel('mail-preview',owner,key,entry.envelope),sha256};
    }
    drop(key);
    let work=pending.get(key);
    if(!work){
      work=(async()=>{
        const fields=await parse(raw);
        if(fields&&sealed&&maxEntries>0){
          const envelope=sealed.label('mail-preview',owner,key,fields);
          if(envelope.length<=Math.min(maxBytes,256*1024)){
            drop(key);
            while(entries.size>=maxEntries||bytes+envelope.length>maxBytes)drop(entries.keys().next().value);
            entries.set(key,{envelope,until:now()+120000});
            bytes+=envelope.length;
          }
        }
        return fields;
      })();
      if(pending.size<128)pending.set(key,work);
    }
    try{
      const fields=await work;
      return fields?{...fields,sha256}:{from:'',to:'',subject:'',preview:'',hasAttachments:false,sha256};
    }finally{
      if(pending.get(key)===work)pending.delete(key);
    }
  }
  return {read,close(){entries.clear();pending.clear();bytes=0;sealed=null;}};
}
