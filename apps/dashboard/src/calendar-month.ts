// SPDX-License-Identifier: AGPL-3.0-only
import * as recurrence from 'rrule';

// Metro uses the ESM entry, Node uses the CommonJS namespace.
const RRule=recurrence.RRule??(recurrence as unknown as {default:typeof recurrence}).default.RRule;
const dayMs=86_400_000;
type Occurrence={title:string;start?:string;end?:string;timeZone?:string;location?:string;duration?:string};
type Repeat={rule:string;added:string[];excluded:string[];overrides:Occurrence[];incomplete:boolean;readOnly?:boolean};
export type CalendarEntry=Occurrence&{id:string;repeat?:Repeat};
const two=(n:number)=>String(n).padStart(2,'0');
export const localDay=(date:Date)=>date.getFullYear()+two(date.getMonth()+1)+two(date.getDate());
const compact=(ms:number)=>new Date(ms).toISOString().replace(/[-:]|\.\d{3}Z/g,'');
function wall(raw?:string){
  if(!raw||!/^\d{8}(?:T\d{6}Z?)?$/.test(raw))return NaN;
  const padded=raw.length===8?raw+'T000000':raw.replace(/Z$/,'');
  const ms=Date.parse(padded.replace(/^(....)(..)(..)T(..)(..)(..)$/,'$1-$2-$3T$4:$5:$6Z'));
  return Number.isFinite(ms)&&compact(ms)===padded?ms:NaN;
}

// rrule operates on wall-clock components in UTC containers. Convert a
// particular occurrence only after expanding so local start hours survive DST.
function convertWall(ms:number,utc:boolean,zone?:string){
  if(utc)return ms;
  if(!zone){
    const text=compact(ms);
    return Date.parse(text.replace(/^(....)(..)(..)T(..)(..)(..)$/,'$1-$2-$3T$4:$5:$6'));
  }
  let formatter=zones.get(zone);
  if(!formatter){
    formatter=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
      hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    if(zones.size>=32)zones.clear();
    zones.set(zone,formatter);
  }
  let guess=ms;
  for(let i=0;i<3;i++){
    const parts=Object.fromEntries(formatter.formatToParts(guess).map(p=>[p.type,Number(p.value)]));
    const offset=ms-Date.UTC(parts.year,parts.month-1,parts.day,parts.hour,parts.minute,parts.second);
    if(!offset)return guess;
    guess+=offset;
  }
  return NaN; // A skipped wall time in a daylight-saving transition.
}
const zones=new Map<string,Intl.DateTimeFormat>();

// Resolve a task's due day in the viewing device's time zone, preserving
// floating dates even when the device is on the other side of midnight.
export function calendarDate(value?:string,zone?:string){
  const ms=wall(value);
  if(!Number.isFinite(ms)||!value)return;
  if(value.length===8)return new Date(+value.slice(0,4),+value.slice(4,6)-1,+value.slice(6),12);
  try{
    const converted=convertWall(ms,value.endsWith('Z'),zone);
    return Number.isFinite(converted)?new Date(converted):undefined;
  }catch{return;}
}

function length(entry:Occurrence){
  const duration=entry.duration?.match(/^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if(duration){
    const [w,d,h,m,s]=duration.slice(1).map(n=>Number(n||0));
    return ((w*7+d)*86400+h*3600+m*60+s)*1000;
  }
  return entry.end?Math.max(0,wall(entry.end)-wall(entry.start)):entry.start?.length===8?dayMs:0;
}

const allowed=new Set(['FREQ','INTERVAL','COUNT','UNTIL','BYDAY','BYMONTHDAY','BYMONTH','BYSETPOS','WKST','BYYEARDAY','BYWEEKNO']);
function parseRule(rule:string){
  if(rule.length>512)throw Error('rule');
  const fields=new Map<string,string>();
  for(const field of rule.split(';')){
    const [key,value,extra]=field.split('=');
    if(!allowed.has(key)||!value||extra!==undefined||fields.has(key))throw Error('field');
    fields.set(key,value);
    if(key==='FREQ'){
      if(!['DAILY','WEEKLY','MONTHLY','YEARLY'].includes(value))throw Error('frequency');
    }else if(key==='COUNT'||key==='INTERVAL'){
      if(!/^[1-9]\d{0,5}$/.test(value)||key==='INTERVAL'&&Number(value)>1000)throw Error('interval');
    }else if(key==='UNTIL'){
      if(!Number.isFinite(wall(value)))throw Error('until');
    }else{
      const items=value.split(',');
      if(items.length>31||key==='WKST'&&items.length!==1)throw Error('list');
      for(const token of items){
        if(key==='WKST'||key==='BYDAY'){
          if(!/^(?:[+-]?[1-5])?(?:MO|TU|WE|TH|FR|SA|SU)$/.test(token)||key==='WKST'&&token.length!==2)throw Error('weekday');
        }else{
          const n=Number(token);
          if(!/^[+-]?\d{1,3}$/.test(token)||!n||Math.abs(n)>(key==='BYMONTH'?12:key==='BYMONTHDAY'?31:key==='BYWEEKNO'?53:366)
            ||key==='BYMONTH'&&n<1)throw Error('date');
        }
      }
    }
  }
  if(!fields.has('FREQ')||fields.has('COUNT')&&fields.has('UNTIL'))throw Error('range');
  return RRule.parseString(rule);
}

export function calendarMonth<T extends CalendarEntry>(entries:T[],year:number,month:number){
  const days=new Map<string,T[]>(),partial=new Set<string>();
  const low=Date.UTC(year,month,1)-2*dayMs,high=Date.UTC(year,month+1,1)+2*dayMs;
  const lo=new Date(year,month,1),hi=new Date(year,month+1,1);
  let budget=250000,instances=0;
  for(const source of entries){
    const root=wall(source.start);
    if(!Number.isFinite(root))continue;
    const repeat=source.repeat;
    const seen=new Set<number>();
    function place(entry:Occurrence,start:number){
      if(!Number.isFinite(start))return;
      const duration=length(entry);
      if(!Number.isFinite(duration)||duration>3660*dayMs){partial.add(source.id);return;}
      if(start>high||start+duration<low)return;
      const allDay=entry.start?.length===8,utc=entry.start?.endsWith('Z')===true;
      const zone=allDay?undefined:entry.timeZone;
      const from=convertWall(start,utc,zone);
      const to=duration?convertWall(start+duration,utc,zone):from+1;
      if(!Number.isFinite(from)||!Number.isFinite(to)||seen.has(from)||from>=+hi||to<=+lo)return;
      seen.add(from);
      const value={...source,...entry,start:allDay?compact(start).slice(0,8):compact(from)+'Z',
        end:allDay?compact(start+duration).slice(0,8):compact(to)+'Z'};
      const date=new Date(Math.max(from,+lo));
      date.setHours(0,0,0,0);
      while(date<hi&&+date<to){
        if(++instances>32000)throw Error('month limit');
        const key=localDay(date);
        const row=days.get(key)??[];
        row.push(value);
        days.set(key,row);
        date.setDate(date.getDate()+1);
      }
    }
    try{
      if(!repeat){place(source,root);continue;}
      if(repeat.incomplete)partial.add(source.id);
      for(const override of repeat.overrides)place(override,wall(override.start));
      const excluded=new Set(repeat.excluded.map(wall));
      if(!excluded.has(root))place(source,root);
      for(const date of repeat.added){
        const start=wall(date);
        if(!excluded.has(start))place(source,start);
      }
      if(!repeat.rule||root>high)continue;
      const opts=parseRule(repeat.rule);
      const floor=low-length(source);
      const until=Math.min(opts.until?.getTime()??high,high);
      if(until<floor)continue;
      let first=root;
      // Preserve the interval phase for long-running daily and weekly series.
      if(!opts.count&&(opts.freq===RRule.DAILY||opts.freq===RRule.WEEKLY)){
        const stride=(opts.interval||1)*(opts.freq===RRule.DAILY?1:7)*dayMs;
        first+=Math.max(0,Math.floor((floor-root)/stride)-1)*stride;
      }
      const span=(until-first)/dayMs;
      const cost=Math.ceil(span/(opts.freq===RRule.YEARLY?365:opts.freq===RRule.MONTHLY?28:opts.freq===RRule.WEEKLY?7:1))+2;
      if(span<0)continue;
      if(cost>50000||cost>budget)throw Error('calendar limit');
      budget-=cost;
      const series=new RRule({...opts,dtstart:new Date(first),until:new Date(until)},true);
      for(const date of series.between(new Date(floor),new Date(until),true)){
        if(!excluded.has(+date))place(source,+date);
      }
    }catch{partial.add(source.id);}
    if(instances>32000)break;
  }
  for(const events of days.values())events.sort((a,b)=>(a.start??'').localeCompare(b.start??''));
  return {days,partial};
}
