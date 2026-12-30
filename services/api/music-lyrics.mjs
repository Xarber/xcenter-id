// SPDX-License-Identifier: AGPL-3.0-only
import {createCipheriv,createDecipheriv,createHmac,hkdfSync,randomBytes} from 'node:crypto';
import {SaxesParser} from 'saxes';

export const lyricsLimit=128*1024;
const maximumTime=24*60*60;
const lineLimit=800;
const tokenLimit=4000;
const clockPattern=/^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?:\.(\d{1,6}))?$/;
const lrcLine=/^\[(\d{1,3}:\d{2}(?:\.\d{1,6})?)\]/;
const lrcToken=/<(\d{1,3}:\d{2}(?:\.\d{1,6})?)>/g;
function timestamp(value){
  if(typeof value!=='string')return null;
  const clock=clockPattern.exec(value);
  let result;
  if(clock){
    if(Number(clock[3])>=60||(clock[1]&&Number(clock[2])>=60))return null;
    result=Number(clock[1]??0)*3600+Number(clock[2])*60+Number(clock[3])+Number('0.'+(clock[4]??'0'));
  }else if(/^\d+(?:\.\d+)?m?s$/.test(value)){
    result=value.endsWith('ms')?Number(value.slice(0,-2))/1000:Number(value.slice(0,-1));
  }else return null;
  return result>=0&&result<=maximumTime?result:null;
}

const clean=text=>text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g,'').slice(0,2000);
function parseLrc(value){
  const offsetText=/^\[offset:([+-]?\d{1,6})\]$/im.exec(value)?.[1];
  const offset=Number(offsetText??0)/1000;
  const lines=[];
  for(const raw of value.split(/\r?\n/)){
    let rest=raw.trim();
    const starts=[];
    let stamp;
    while((stamp=lrcLine.exec(rest))&&starts.length<20){
      const seconds=timestamp(stamp[1]);
      if(seconds!==null)starts.push(Math.max(0,seconds+offset));
      rest=rest.slice(stamp[0].length);
    }
    const tokens=[...rest.matchAll(lrcToken)].flatMap((marker,index,markers)=>{
      const start=timestamp(marker[1]);
      const text=rest.slice(marker.index+marker[0].length,markers[index+1]?.index??rest.length);
      return start===null||!text?[]:[{start:Math.max(0,start+offset),text:clean(text)}];
    });
    const text=clean(rest.replace(lrcToken,''));
    if(!text.trim())continue;
    for(const start of starts)lines.push({start,text,...(tokens.length&&starts.length===1?{tokens}:{})});
    if(lines.length>=lineLimit)break;
  }
  return lines;
}

function parseTtml(value){
  const parser=new SaxesParser({xmlns:false});
  const lines=[];
  const stack=[];
  const supplementalRoles=new Map([
    ['x-bg','background'],['background','background'],['x-translation','translation'],
    ['translation','translation'],['x-roman','romanization'],['romanization','romanization'],
  ]);
  let line,token,aside;
  parser.on('doctype',()=>{throw new Error('Unsupported TTML document type.');});
  parser.on('opentag',tag=>{
    if(stack.length>=32)throw new Error('TTML is nested too deeply.');
    const name=tag.name.split(':').at(-1);
    stack.push(name);
    if(name==='p'&&!line&&lines.length<lineLimit){
      line={start:timestamp(tag.attributes.begin),text:'',depth:stack.length};
      const end=timestamp(tag.attributes.end);
      if(end!==null&&end>line.start)line.end=end;
      const speaker=tag.attributes['ttm:agent'];
      if(speaker)line.speaker=clean(speaker).slice(0,100);
    }else if(line&&name==='span'&&!aside){
      const kind=supplementalRoles.get(tag.attributes['ttm:role']??tag.attributes.role);
      const start=timestamp(tag.attributes.begin),end=timestamp(tag.attributes.end);
      if(kind){
        const language=tag.attributes['xml:lang'];
        aside={kind,text:'',depth:stack.length};
        if(language&&/^[a-z0-9-]{1,35}$/i.test(language))aside.language=language;
        if(start!==null)aside.start=start;
        if(end!==null&&start!==null&&end>start)aside.end=end;
      }else if(!token&&start!==null){
        token={start,text:'',depth:stack.length};
        if(end!==null&&end>start)token.end=end;
      }
    }else if(line&&name==='br'){
      append('\n');
    }
  });
  const append=text=>{
    if(!line)return;
    if(aside)aside.text+=text;
    else{
      line.text+=text;
      if(token)token.text+=text;
    }
  };
  parser.on('text',append);
  parser.on('cdata',append);
  parser.on('closetag',()=>{
    if(aside&&stack.length===aside.depth){
      const {depth:_depth,...part}=aside;
      if(part.text.trim()&&(line.supplemental?.length??0)<8){
        line.supplemental??=[];
        line.supplemental.push({...part,text:clean(part.text).trim()});
      }
      aside=undefined;
    }
    if(token&&stack.length===token.depth){
      const {depth:_depth,...part}=token;
      if(part.text.trim()){
        line.tokens??=[];
        line.tokens.push({...part,text:clean(part.text)});
      }
      token=undefined;
    }
    if(line&&stack.length===line.depth){
      const {depth:_depth,...entry}=line;
      if(entry.text.trim())lines.push({...entry,text:clean(entry.text)});
      line=undefined;
    }
    stack.pop();
  });
  parser.write(value).close();
  return lines;
}

export function parseLyrics(value,format){
  if(typeof value!=='string'||!value.trim()||Buffer.byteLength(value)>lyricsLimit)throw new Error('Invalid lyrics document.');
  const source=value.replace(/^\ufeff/,'');
  let lines;
  if(format==='ttml'||format==='auto'&&/<(?:\w+:)?tt(?:\s|>)/.test(source.slice(0,4096)))lines=parseTtml(source);
  else if(format==='lrc'||format==='auto'&&/^\[\d+:\d{2}/m.test(source))lines=parseLrc(source);
  else if(format==='text'||format==='auto')lines=source.split(/\r?\n/).slice(0,lineLimit)
    .map(clean).filter(text=>text.trim()).map(text=>({text,start:null}));
  else throw new Error('Unsupported lyrics format.');
  if(!lines.length)throw new Error('No lyrics found in this document.');
  let count=0;
  lines=lines.slice(0,lineLimit).map(line=>{
    if(!line.tokens)return line;
    const tokens=line.tokens.filter(token=>line.start!==null&&token.start>=line.start&&
      (line.end===undefined||token.start<=line.end)).slice(0,Math.max(0,tokenLimit-count));
    count+=tokens.length;
    return {...line,tokens};
  }).sort((first,second)=>(first.start??Infinity)-(second.start??Infinity));
  return {lines,timing:lines.some(line=>line.tokens?.length)?'word':lines.some(line=>line.start!==null)?'line':'plain'};
}

const context=(owner,file,digest)=>Buffer.from(JSON.stringify(['xcenter.lyrics.v1',owner,file,digest]));

// The offline copy tool and live writes must derive exactly the same lookup.
export function lyricLookup(key){
  const indexKey=hkdfSync('sha256',key,'','xcenter.lyrics.index.v1',32);
  return (owner,file,digest)=>'v1:'+createHmac('sha256',indexKey).update(context(owner,file,digest)).digest('base64url');
}

export function openLyrics(db,key){
  db.exec(`CREATE TABLE IF NOT EXISTS imported_lyrics(
    owner TEXT NOT NULL,file TEXT NOT NULL REFERENCES user_files(id) ON DELETE CASCADE,
    digest TEXT NOT NULL,envelope BLOB NOT NULL,PRIMARY KEY(owner,file)
  ) STRICT;`);
  const select=db.prepare('SELECT digest,envelope FROM imported_lyrics WHERE owner=? AND file=?');
  const save=db.prepare(`INSERT INTO imported_lyrics VALUES(?,?,?,?)
    ON CONFLICT(owner,file) DO UPDATE SET digest=excluded.digest,envelope=excluded.envelope`);
  const drop=db.prepare('DELETE FROM imported_lyrics WHERE owner=? AND file=?');
  // Avoid linking recordings across accounts by a plaintext audio fingerprint.
  // Keep the original digest in the authenticated context, never in the index.
  const index=lyricLookup(key);
  return {
    read(owner,file,digest){
      const row=select.get(owner,file);
      if(!row||row.digest!==digest&&row.digest!==index(owner,file,digest))return null;
      const cipher=createDecipheriv('aes-256-gcm',key,row.envelope.subarray(0,12));
      cipher.setAAD(context(owner,file,digest));
      cipher.setAuthTag(row.envelope.subarray(12,28));
      return JSON.parse(Buffer.concat([cipher.update(row.envelope.subarray(28)),cipher.final()]));
    },
    write(owner,file,digest,value){
      const nonce=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',key,nonce);
      cipher.setAAD(context(owner,file,digest));
      const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
      save.run(owner,file,index(owner,file,digest),Buffer.concat([nonce,cipher.getAuthTag(),data]));
    },
    remove:(owner,file)=>drop.run(owner,file),
  };
}
