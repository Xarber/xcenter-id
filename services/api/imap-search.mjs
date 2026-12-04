import {simpleParser} from 'mailparser';

const flagKeys={SEEN:'Seen',ANSWERED:'Answered',FLAGGED:'Flagged',DELETED:'Deleted',DRAFT:'Draft'};
export const systemFlags=Object.values(flagKeys).map(flag=>'\\'+flag);
export function mailFlags(values){
  return [...new Set(values.flatMap(value=>{
    const standard=flagKeys[value.slice(1).toUpperCase()];
    return value.startsWith('\\')?(standard?['\\'+standard]:[]):/^[a-z0-9_$.-]{1,48}$/i.test(value)?[value.toLowerCase()]:[];
  }))];
}
export function sequenceContains(set,number,max){
  return /^(?:[1-9]\d*|\*)(?::(?:[1-9]\d*|\*))?(?:,(?:[1-9]\d*|\*)(?::(?:[1-9]\d*|\*))?)*$/.test(set)&&set.split(',').some(range=>{
    const [a,b=a]=range.split(':').map(value=>value==='*'?max:Number(value));
    return Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&a>0&&b>0&&number>=Math.min(a,b)&&number<=Math.max(a,b);
  });
}
const stamp=value=>/^\d{1,2}-[a-z]{3}-\d{4}$/i.test(value??'')?Date.parse(value+' UTC'):NaN;
const day=value=>Math.floor(value/86400000);
export async function searchMail(rows,query,read,uid,sort){
  const words=[...query.matchAll(/"((?:\\.|[^"\\])*)"|([()]|[^\s()"]+)/g)].map(match=>({value:match[1]?.replace(/\\(.)/g,'$1')??match[2],quoted:match[1]!==undefined}));
  let cursor=0;
  const take=()=>{if(cursor>=words.length)throw new Error('Missing search value');return words[cursor++].value;};
  const group=(depth,closing=false)=>{
    if(depth>16)throw new Error('Search too deeply nested');
    const parts=[];
    while(cursor<words.length&&(words[cursor].value!==')'||words[cursor].quoted))parts.push(parse(depth+1));
    if(closing&&take()!==')')throw new Error('Unclosed group');
    if(!parts.length)throw new Error('Empty search');
    return async ctx=>{for(const part of parts)if(!await part(ctx))return false;return true;};
  };
  function parse(depth){
    if(depth>16)throw new Error('Search too deeply nested');
    const key=take().toUpperCase();
    if(key==='(')return group(depth,true);
    if(key==='ALL'||key==='OLD')return ()=>true;
    if(key==='RECENT'||key==='NEW')return ()=>false;
    if(key==='NOT'){const next=parse(depth+1);return async ctx=>!await next(ctx);}
    if(key==='OR'){const left=parse(depth+1),right=parse(depth+1);return async ctx=>await left(ctx)||await right(ctx);}
    const flag=flagKeys[key.replace(/^UN/,'')];
    if(flag)return ({row})=>row.flags.includes('\\'+flag)!==key.startsWith('UN');
    if(key==='KEYWORD'||key==='UNKEYWORD'){
      const value=take().toLowerCase();return ({row})=>row.flags.includes(value)===(key==='KEYWORD');
    }
    if(key==='UID'||/^[\d*:,]+$/.test(key)){
      const range=key==='UID'?take():key;
      return ({row,index})=>sequenceContains(range,key==='UID'?row.uid:index+1,key==='UID'?rows.at(-1)?.uid??0:rows.length);
    }
    if(key==='LARGER'||key==='SMALLER'){
      const size=Number(take());if(!Number.isSafeInteger(size)||size<0)throw new Error('Invalid size');
      return ({row})=>key==='LARGER'?row.size>size:row.size<size;
    }
    if(/^(SENT)?(BEFORE|ON|SINCE)$/.test(key)){
      const date=stamp(take());if(!Number.isFinite(date))throw new Error('Invalid search date');
      return async ({row,message})=>{
        const actual=day(key.startsWith('SENT')?(await message())?.date?.getTime():row.received),wanted=day(date);
        return key.endsWith('BEFORE')?actual<wanted:key.endsWith('SINCE')?actual>=wanted:actual===wanted;
      };
    }
    if(['SUBJECT','FROM','TO','CC','BCC','BODY','TEXT','HEADER'].includes(key)){
      const header=(key==='HEADER'?take():key).toLowerCase(),needle=take().toLowerCase();
      return async ({message,raw})=>{
        const parsed=await message();
        const value=key==='BODY'?[parsed?.text,parsed?.html].join(' '):key==='TEXT'?[raw()?.toString('utf8'),parsed?.text,parsed?.html].join(' '):parsed?.headers.get(header);
        return (Array.isArray(value)?value.join(' '):typeof value==='object'&&value?.text?value.text:String(value??'')).toLowerCase().includes(needle);
      };
    }
    throw new Error('Unknown search key');
  }
  if(words.length>256)throw new Error('Too many search keys');
  const matches=group(0);
  if(cursor!==words.length)throw new Error('Invalid search');
  const result=[];
  for(const [index,row] of rows.entries()){
    let bytes,parsed;
    const raw=()=>bytes??=read(row.id);
    const message=async()=>parsed??=await simpleParser(raw()??Buffer.alloc(0),{skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true});
    if(!await matches({row,index,message,raw}))continue;
    const keys=[];
    if(sort)for(const {key} of sort){
      if(key==='ARRIVAL'){keys.push(row.received);continue;}
      if(key==='SIZE'){keys.push(row.size);continue;}
      const p=await message();
      if(key==='DATE')keys.push(p.date?.getTime()??row.received);
      else if(key==='SUBJECT')keys.push((p.subject??'').replace(/^(?:(?:re|fwd?)\s*(?:\[\d+\])?:\s*)+/i,'').toLowerCase());
      else keys.push((p[key.toLowerCase()]?.value?.[0]?.address?.split('@')[0]??'').toLowerCase());
    }
    result.push({number:uid?row.uid:index+1,keys});
  }
  if(sort)result.sort((a,b)=>{
    for(let i=0;i<sort.length;i++){
      const delta=a.keys[i]<b.keys[i]?-1:a.keys[i]>b.keys[i]?1:0;
      if(delta)return sort[i].reverse?-delta:delta;
    }
    return a.number-b.number;
  });
  return result.map(item=>item.number);
}
