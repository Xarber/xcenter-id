// SPDX-License-Identifier: AGPL-3.0-only
import {localDay,type CalendarEntry} from './calendar-month.ts';

export const stamp=(date:Date)=>date.toISOString().replace(/[-:]|\.\d{3}/g,'');
export function parseDate(value?:string){
  // Noon keeps a floating date on the same local day on either side of UTC.
  if(value?.length===8)return new Date(value.replace(/^(....)(..)(..)$/,'$1-$2-$3T12:00:00'));
  return new Date(value?.replace(/^(....)(..)(..)T(..)(..)(..)(Z?)$/,'$1-$2-$3T$4:$5:$6$7')??'');
}
function shift(date:Date,days:number){
  const next=new Date(date);
  next.setDate(date.getDate()+days);
  return next;
}
function dayNumber(date:Date){
  return Date.UTC(date.getFullYear(),date.getMonth(),date.getDate())/86400000;
}

export function canSchedule(entry:CalendarEntry){
  const {start,end,repeat}=entry;
  if(entry.timeZone||entry.duration||!start||!Number.isFinite(+parseDate(start)))return false;
  if(repeat&&(repeat.incomplete||repeat.readOnly||repeat.added.length||repeat.excluded.length||repeat.overrides.length||
    !/^FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)$/.test(repeat.rule)))return false;
  return start.length===8?(!end||end.length===8&&Number.isFinite(+parseDate(end))):start.endsWith('Z')&&!!end?.endsWith('Z')&&Number.isFinite(+parseDate(end));
}

// The editor shows the last included day. iCalendar stores the next day as DTEND.
export function lastDay(entry:CalendarEntry){
  const end=parseDate(entry.end);
  return entry.end?shift(end,-1):parseDate(entry.start);
}
export function eventDates(entry:CalendarEntry,key:'start'|'end',date:Date){
  const start=parseDate(entry.start);
  if(entry.start?.length===8){
    if(key==='end')return {end:localDay(shift(date,1))};
    const span=dayNumber(lastDay(entry))-dayNumber(start)+1;
    return {start:localDay(date),end:localDay(shift(date,Math.max(span,1)))};
  }
  if(key==='end')return {end:stamp(date)};
  const duration=+parseDate(entry.end)-+start;
  return {start:stamp(date),end:stamp(new Date(+date+(duration>0?duration:3600000)))};
}
export function toggleAllDay(entry:CalendarEntry,prior?:CalendarEntry){
  const date=parseDate(entry.start);
  if(entry.start?.length!==8){
    const end=parseDate(entry.end);
    // A timed event that ends at midnight doesn't occupy the following day.
    return {start:localDay(date),end:localDay(shift(+end>+date?new Date(+end-1):date,1))};
  }
  const end=lastDay(entry);
  if(prior?.start?.endsWith('Z')&&prior.end?.endsWith('Z')){
    const first=parseDate(prior.start),last=parseDate(prior.end);
    date.setHours(first.getHours(),first.getMinutes(),first.getSeconds(),0);
    end.setHours(last.getHours(),last.getMinutes(),last.getSeconds(),0);
    if(+end<=+date||last.getHours()+last.getMinutes()+last.getSeconds()===0)end.setDate(end.getDate()+1);
  }else{
    date.setHours(9,0,0,0);
    end.setHours(10,0,0,0);
  }
  return {start:stamp(date),end:stamp(end)};
}
