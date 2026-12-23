// SPDX-License-Identifier: AGPL-3.0-only
// Project only fields used by the dashboard. Never pass attendees, alarm
// payloads, attachments or an arbitrary ICS property bag to the offline cache.
import {eventAttributes,propertyColon} from './directory-attributes.mjs';
const stamp=/^\d{8}(?:T\d{6}Z?)?$/;
function parseEvent(source){
  const values=new Map();
  let nested=0;
  for(const line of source.split(/\r?\n/)){
    if(/^BEGIN:/i.test(line)){nested++;continue;}
    if(/^END:/i.test(line)){nested--;continue;}
    if(nested)continue;
    const colon=propertyColon(line);
    if(colon<1||colon===line.length)continue;
    const [key,...params]=line.slice(0,colon).split(';');
    const name=key.toUpperCase();
    if(!['DTSTART','DTEND','SUMMARY','LOCATION','DESCRIPTION','DURATION','RRULE','RDATE','EXDATE','RECURRENCE-ID','STATUS','UID','EXRULE'].includes(name))continue;
    const fields=values.get(name)??[];
    fields.push({value:line.slice(colon+1).trim(),params});
    values.set(name,fields);
  }
  const get=key=>values.get(key)?.[0]?.value??'';
  const date=key=>stamp.test(get(key))?get(key):'';
  const text=key=>get(key).replace(/\\n/gi,' ').replace(/\\([,;\\])/g,'$1').slice(0,256);
  const zone=key=>values.get(key)?.[0].params.find(p=>/^TZID=/i.test(p))?.slice(5).replace(/^"|"$/g,'')??'';
  const start=date('DTSTART'),timeZone=zone('DTSTART');
  const event={...eventAttributes(source.split(/\r?\n/)),title:text('SUMMARY'),location:text('LOCATION'),start,end:date('DTEND')};
  if(get('DESCRIPTION')){
    const note=get('DESCRIPTION').replace(/\\([nN,;\\])/g,(_,v)=>v.toLowerCase()==='n'?'\n':v);
    event.notes=note.slice(0,2048);
    if(note.length>2048)event.notesTruncated=true;
  }
  if(timeZone&&/^[\w+./-]{1,100}$/.test(timeZone))event.timeZone=timeZone;
  const duration=get('DURATION');
  if(/^P[0-9WDTHMS]{1,30}$/.test(duration))event.duration=duration;
  let incomplete=values.has('EXRULE')||values.get('RRULE')?.length>1||!!timeZone&&!event.timeZone||
    !!zone('DTEND')&&zone('DTEND')!==timeZone;
  const rule=get('RRULE').toUpperCase();
  if(rule&&!/^[A-Z0-9=;,+-]{1,512}$/.test(rule))incomplete=true;
  function dates(key){
    const dates=[];
    for(const entry of values.get(key)??[]){
      for(const token of entry.value.split(',')){
        if(dates.length>=256){incomplete=true;return dates;}
        if(stamp.test(token))dates.push(token);
        else incomplete=true;
      }
    }
    return dates;
  }
  const excluded=dates('EXDATE'),added=dates('RDATE');
  return {event,uid:get('UID'),id:date('RECURRENCE-ID'),cancelled:get('STATUS').toUpperCase()==='CANCELLED',
    rule:incomplete?'':rule,excluded,added,incomplete};
}

export function calendarSummary(body){
  const parts=[];
  let truncated=false;
  for(const result of body.matchAll(/^BEGIN:VEVENT\r?\n([\s\S]*?)^END:VEVENT\s*$/gim)){
    if(parts.length>=65){truncated=true;break;}
    parts.push(parseEvent(result[1]));
  }
  const primary=parts.find(p=>!p.id);
  if(!primary||primary.cancelled)return null;
  const {event,uid,rule,added,excluded}=primary;
  const overrides=[];
  for(const part of parts){
    if(part===primary)continue;
    if(!part.id||part.uid!==uid){truncated=true;continue;}
    excluded.push(part.id);
    if(!part.cancelled&&part.event.start)overrides.push({...part.event,title:part.event.title||event.title});
  }
  const incomplete=truncated||primary.incomplete;
  if(rule||excluded.length||added.length||incomplete)event.repeat={rule,excluded,added,overrides,incomplete,readOnly:parts.length>1||incomplete};
  return event;
}
