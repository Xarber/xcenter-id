// SPDX-License-Identifier: AGPL-3.0-only
import {patchLabeledFields,patchContactFields,patchEventFields,propertyColon} from './directory-attributes.mjs';
import {patchReminder} from './calendar-reminders.mjs';
import {randomUUID} from 'node:crypto';

const escapeText=value=>value.replace(/[\\,;]/g,c=>'\\'+c);
// Fold at 75 octets without splitting a UTF-8 sequence (RFC 5545 §3.1, RFC 6350 §3.2).
function fold(line){
  const bytes=Buffer.from(line);
  if(bytes.length<=75)return line;
  const parts=[];
  let at=0,limit=75;
  while(bytes.length-at>limit){
    let cut=at+limit;
    while((bytes[cut]&0xc0)===0x80)cut--;
    parts.push(bytes.subarray(at,cut).toString());
    at=cut;limit=74;
  }
  parts.push(bytes.subarray(at).toString());
  return parts.join('\r\n ');
}
const stamp=date=>date.toISOString().replace(/[-:]|\.\d{3}/g,'');
function validDay(value){
  return typeof value==='string'&&/^\d{8}$/.test(value)&&validTime(value+'T000000Z');
}
function validTime(value){
  if(typeof value!=='string'||!/^\d{8}T\d{6}Z$/.test(value))return false;
  const time=new Date(value.replace(/^(....)(..)(..)T(..)(..)(..)Z$/,'$1-$2-$3T$4:$5:$6Z'));
  return Number.isFinite(+time)&&stamp(time)===value;
}

// Only patch exposed properties. Preserve UIDs, extra numbers, photos and alarms.
export function editDirectoryBody(kind,input,original='',photo){
  const contact=kind==='contacts',task=kind==='reminders',section=contact?'VCARD':task?'VTODO':'VEVENT';
  const uid=randomUUID(),now=stamp(new Date());
  const source=original||(contact?'BEGIN:VCARD\r\nVERSION:3.0\r\nUID:'+uid+'\r\nEND:VCARD\r\n':
    'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//X-Center ID//Calendar//EN\r\nBEGIN:'+section+'\r\nUID:'+uid+'\r\nEND:'+section+'\r\nEND:VCALENDAR\r\n');
  const lines=source.replace(/\r?\n[ \t]/g,'').trimEnd().split(/\r?\n/);
  const start=lines.findIndex(line=>line.toUpperCase()==='BEGIN:'+section);
  const end=lines.findIndex(line=>line.toUpperCase()==='END:'+section);
  if(start<0||end<=start||lines.filter(line=>line.toUpperCase()==='BEGIN:'+section).length!==1)throw Error('Edit this collection in a DAV client.');
  const fields=lines.slice(start+1,end);
  if(!task)patchLabeledFields(fields,input,contact);
  const oldName=fields.find(line=>/^FN:/i.test(line))?.slice(3);
  function put(key,value,replaceParams=false,newKey=key){
    // vCard groups ("item1.EMAIL", as Apple Contacts writes) name the same property.
    const pattern=new RegExp('^(?:[A-Za-z0-9-]+\\.)?'+key+'(?:;|:)','i');
    let level=0;
    const index=fields.findIndex(line=>{
      if(/^BEGIN:/i.test(line))level++;
      if(/^END:/i.test(line))level--;
      return level===0&&pattern.test(line);
    });
    const nested=fields.findIndex(line=>/^BEGIN:/i.test(line));
    if(index>=0){
      const prefix=replaceParams?newKey:fields[index].slice(0,propertyColon(fields[index]));
      if(value)fields[index]=prefix+':'+value;
      else{
        const group=/^([A-Za-z0-9-]+)\./.exec(fields[index])?.[1];
        fields.splice(index,1);
        // Drop the removed property's label too; other members of the group stay.
        if(group){
          const label=fields.findIndex(line=>line.toUpperCase().startsWith(group.toUpperCase()+'.X-ABLABEL'));
          if(label>=0&&!fields.some((line,i)=>i!==label&&line.toUpperCase().startsWith(group.toUpperCase()+'.')))fields.splice(label,1);
        }
      }
    }else if(value)fields.splice(nested<0?fields.length:nested,0,newKey+':'+value);
  }
  for(const [name,key] of Object.entries(contact?{title:'FN'}:{title:'SUMMARY',location:'LOCATION'})){
    if(original&&input[name]===undefined)continue;
    const value=input[name]??'';
    if(typeof value!=='string'||value.length>256||/[\x00-\x1f\x7f]/.test(value)||name==='title'&&!value.trim())throw Error('Invalid field');
    put(key,escapeText(value.trim()));
  }
  if(input.notes!==undefined){
    const value=input.notes;
    if(typeof value!=='string'||value.length>2048||/[\x00-\x09\x0b-\x1f\x7f]/.test(value))throw Error('Invalid notes');
    put(contact?'NOTE':'DESCRIPTION',escapeText(value).replace(/\n/g,'\\n'));
  }
  if(contact){
    const defaultName=!original||(input.title&&oldName&&fields.includes('N:'+oldName+';;;;'))?escapeText(input.title.trim()):undefined;
    patchContactFields(fields,input,put,fields.some(line=>/^VERSION:4\.0$/i.test(line)),photo,defaultName);
    put('REV',now);
  }else if(task){
    patchReminder(fields,input,original,put,now,validDay,validTime);
  }else{
    const editTime=!original||input.start!==undefined||input.end!==undefined;
    const rules=fields.filter(line=>/^RRULE[;:]/i.test(line));
    if(editTime||input.frequency!==undefined){
      // Do not collapse a complex series, an exception or an external time zone
      // when the dashboard can only edit a simple recurrence.
      if(rules.length>1||rules.some(line=>!/^RRULE:FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)$/i.test(line))||
        fields.some(line=>/^(RDATE|EXDATE|EXRULE|DURATION|RECURRENCE-ID)[:;]|^DT(?:START|END);[^:]*TZID=/i.test(line)))
        throw Error('Unsupported calendar structure');
    }
    if(editTime){
      const allDay=validDay(input.start)&&validDay(input.end);
      if(!(allDay||validTime(input.start)&&validTime(input.end))||input.end<=input.start)throw Error('Invalid event time');
      // DATE end values in iCalendar are exclusive.
      put('DTSTART',input.start,true,allDay?'DTSTART;VALUE=DATE':'DTSTART');
      put('DTEND',input.end,true,allDay?'DTEND;VALUE=DATE':'DTEND');
    }
    if(input.frequency!==undefined){
      if(!['','DAILY','WEEKLY','MONTHLY','YEARLY'].includes(input.frequency))throw Error('Invalid frequency');
      put('RRULE',input.frequency?'FREQ='+input.frequency:'',true);
    }
    patchEventFields(fields,input,put);
    put('DTSTAMP',now);
  }
  return [...lines.slice(0,start+1),...fields,...lines.slice(end)].map(fold).join('\r\n')+'\r\n';
}
