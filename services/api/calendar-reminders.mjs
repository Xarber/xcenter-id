// SPDX-License-Identifier: AGPL-3.0-only
// Accept one task UID per resource, including recurrence overrides for the
// same task. Never treat a VALARM description as the owner's own notes.
import {propertyColon} from './directory-attributes.mjs';

const allowedFields=new Set(['UID','SUMMARY','DESCRIPTION','DUE','DTSTART','STATUS','COMPLETED',
  'PERCENT-COMPLETE','RRULE','RDATE','EXDATE','RECURRENCE-ID','EXRULE','DURATION']);
const stamp=/^\d{8}(?:T\d{6}Z?)?$/;
const unescape=value=>value.replace(/\\([\\,;Nn])/g,(_,v)=>v.toLowerCase()==='n'?'\n':v);
function readTask(body){
  const stack=[],tasks=[];
  let current,root=false;
  for(const line of body.trim().replace(/\r?\n[ \t]/g,'').split(/\r?\n/)){
    if(!line)continue;
    if(/^BEGIN:/i.test(line)){
      const name=line.slice(6).toUpperCase();
      if(stack.length>16||!/^[A-Z0-9-]+$/.test(name))return;
      if(!stack.length){
        if(root||name!=='VCALENDAR')return;
        root=true;
      }else if(stack.length===1){
        if(name==='VTODO'){
          if(tasks.length>=512)return;
          current=new Map();
          tasks.push(current);
        }else if(name!=='VTIMEZONE')return;
      }else if(['VEVENT','VCALENDAR','VTODO','VJOURNAL','VFREEBUSY'].includes(name))return;
      stack.push(name);
      continue;
    }
    if(/^END:/i.test(line)){
      if(line.slice(4).toUpperCase()!==stack.pop())return;
      continue;
    }
    if(!stack.length)return;
    if(stack.length!==2||stack[1]!=='VTODO')continue;
    const colon=propertyColon(line);
    if(colon<1)return;
    const header=line.slice(0,colon);
    const key=header.split(';',1)[0].toUpperCase();
    if(!allowedFields.has(key))continue;
    if(current.has(key)){
      if(key==='EXDATE'||key==='RDATE'||key==='RRULE')continue;
      return;
    }
    current.set(key,{value:line.slice(colon+1),header});
  }
  const uid=tasks[0]?.get('UID')?.value;
  if(stack.length||!uid?.trim()||tasks.some(t=>t.get('UID')?.value!==uid))return;
  return {master:tasks.find(t=>!t.has('RECURRENCE-ID'))??tasks[0],series:tasks.length>1};
}
export function isTaskCalendar(body){return !!readTask(body);}

export function reminderSummary(body){
  const task=readTask(body);
  if(!task)return;
  const {master,series}=task;
  const read=key=>master.get(key)?.value??'';
  const date=master.get('DUE')??master.get('DTSTART');
  const due=date?.value??'';
  const timeZone=date?.header.match(/;TZID=(?:"([^"]+)"|([^;:]+))/i);
  const title=unescape(read('SUMMARY')).trim(),notes=unescape(read('DESCRIPTION'));
  const status=read('STATUS').trim().toUpperCase();
  const completed=status==='COMPLETED'||!status&&(!!read('COMPLETED')||read('PERCENT-COMPLETE')==='100');
  const readOnly=series||['RRULE','EXRULE','RECURRENCE-ID','EXDATE','RDATE'].some(key=>master.has(key))||
    status==='CANCELLED'||!!status&&!['COMPLETED','IN-PROCESS','NEEDS-ACTION'].includes(status);
  return {
    title:title.slice(0,256),completed,
    ...(stamp.test(due)?{due}:{}),
    ...(timeZone?{timeZone:(timeZone[1]??timeZone[2]).slice(0,128)}:{}),
    ...(notes?{notes:notes.slice(0,2048)}:{}),
    ...(notes.length>2048?{notesTruncated:true}:{}),
    ...(title.length>256||/[\r\n]/.test(title)?{titleTruncated:true}:{}),
    ...(master.has('DTSTART')||master.has('DURATION')||timeZone||due&&!stamp.test(due)?{scheduleLocked:true}:{}),
    ...(readOnly?{readOnly:true}:{}),
    ...(status==='CANCELLED'?{cancelled:true}:{}),
  };
}

export function patchReminder(fields,input,original,put,now,validDay,validTime){
  const before=original?reminderSummary(original):undefined;
  if(original&&(!before||before.readOnly)||input.location!==undefined)throw Error('Use a CalDAV client to edit this task');
  if(input.due!==undefined){
    const value=input.due;
    if(before?.scheduleLocked||!(value===''||validDay(value)||validTime(value)))throw Error('Invalid due date');
    put('DUE',value,true,validDay(value)?'DUE;VALUE=DATE':'DUE');
  }
  if(!original||input.completed!==undefined){
    if(input.completed!==undefined&&typeof input.completed!=='boolean')throw Error('Invalid completion');
    put('STATUS',input.completed?'COMPLETED':'NEEDS-ACTION',true);
    put('PERCENT-COMPLETE',input.completed?'100':'0',true);
    put('COMPLETED',input.completed?now:'',true);
  }
  if(!original)put('CREATED',now,true);
  put('LAST-MODIFIED',now,true);
  put('DTSTAMP',now,true);
}
