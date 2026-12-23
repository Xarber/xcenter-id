// SPDX-License-Identifier: AGPL-3.0-only
// Only the properties explicitly understood here can be displayed or edited.
// Field IDs are meaningful only within a single card/event ETag.
const fail=()=>{throw Error('Invalid directory attribute');};
const text=(value,max=256)=>{
  if(typeof value!=='string'||value.length>max||/[\x00-\x1f\x7f]/.test(value))fail();
  return value.trim();
};
const escaped=value=>value.replace(/[\\,;]/g,c=>'\\'+c);
const decoded=value=>value.replace(/\\([nN,;\\])/g,(_,c)=>c==='n'||c==='N'?' ':c);
function split(value,delimiter){
  const parts=[''];
  for(let i=0;i<value.length;i++){
    if(value[i]===delimiter)parts.push('');
    else{parts[parts.length-1]+=value[i];if(value[i]==='\\'&&i+1<value.length)parts[parts.length-1]+=value[++i];}
  }
  return parts;
}
// A quoted parameter can contain a colon, e.g. ALTREP="https://…".
export function propertyColon(line){
  let colon=0,quote=false;
  for(;colon<line.length;colon++){
    if(line[colon]==='"')quote=!quote;
    if(!quote&&line[colon]===':')break;
  }
  return colon;
}
function properties(lines){
  const entries=[];
  let nested=0;
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(/^BEGIN:/i.test(line)){nested++;continue;}
    if(/^END:/i.test(line)){nested--;continue;}
    if(nested)continue;
    const colon=propertyColon(line);
    if(colon===line.length)continue;
    const prefix=line.slice(0,colon);
    const match=/^(?:([A-Za-z0-9-]+)\.)?([A-Za-z0-9-]+)(?:;|$)/.exec(prefix);
    if(!match)continue;
    const group=match[1]??'';
    entries.push({i,group,head:prefix.slice(group?group.length+1:0),key:match[2].toUpperCase(),raw:line.slice(colon+1)});
  }
  return entries;
}
const contactFields={phone:'TEL',email:'EMAIL',address:'ADR',url:'URL',related:'X-ABRELATEDNAMES',date:'X-ABDATE',custom:'X-XCENTER-FIELD'};
const addressKeys=['box','extension','street','city','region','postalCode','country'];
const nameKeys=['lastName','firstName','middleName','namePrefix','nameSuffix'];
const attributeKinds=new Map(Object.entries(contactFields).map(([key,value])=>[value,key]));
function groupInfo(entries){
  const groups=new Map();
  for(const entry of entries){
    if(!entry.group)continue;
    const key=entry.group.toUpperCase();
    const group=groups.get(key)??{count:0,addressMetadata:[]};
    if(entry.key==='X-ABLABEL')group.label=entry;
    else if(entry.key==='X-ABADR')group.addressMetadata.push(entry.i);
    else group.count++;
    groups.set(key,group);
  }
  return groups;
}
const friendlyLabel=label=>label.replace(/^_\$!<(.+)>!?\$_$/,'$1');
function getLabel(entry,groups){
  const label=groups.get(entry.group.toUpperCase())?.label;
  if(label)return friendlyLabel(decoded(label.raw));
  if(entry.key==='X-XCENTER-FIELD'){
    const encoded=/;X-LABEL=([a-z0-9_-]{1,344})(?:;|$)/i.exec(entry.head)?.[1];
    if(encoded)return Buffer.from(encoded,'base64url').toString('utf8');
  }
  return [...entry.head.matchAll(/;TYPE="?([a-z0-9,-]+)/ig)].flatMap(m=>m[1].split(','))
    .filter(v=>!/^(pref|internet|voice)$/i.test(v)).join(', ');
}
function project(entries,contact){
  const groups=groupInfo(entries),attributes=[],result={};
  let size=0;
  for(const entry of entries){
    const {key,raw,i}=entry;
    const kind=attributeKinds.get(key);
    if(!kind||!contact&&kind!=='custom')continue;
    const label=getLabel(entry,groups);
    const value=decoded(key==='TEL'?raw.replace(/^tel:/i,''):raw).trim();
    if(contact&&['email','phone'].includes(kind)&&result[kind]===undefined){
      result[kind]=value.slice(0,256);
      if(label)result[kind+'Label']=label.slice(0,64);
      continue;
    }
    if(kind==='email'||kind==='phone')result.additionalMethods=(result.additionalMethods??0)+1;
    const row={id:i,kind,label,value};
    if(kind==='address'){
      const parts=split(raw,';');
      if(parts.length>7)continue;
      row.value='';
      for(const [index,name] of addressKeys.entries())row[name]=decoded(parts[index]??'');
    }
    if(attributes.length>=32||size+raw.length>8192||label.length>64||
      Object.values(row).some(x=>typeof x==='string'&&(x.length>256||/[\x00-\x1f\x7f]/.test(x)))){
      result.moreAttributes=true;continue;
    }
    size+=raw.length;
    attributes.push(row);
  }
  if(attributes.length)result.attributes=attributes;
  return result;
}
const first=(entries,key)=>entries.find(row=>row.key===key)?.raw??'';
const dateLabel=raw=>raw.replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3');
const isoDate=/^\d{4}-\d\d-\d\d$/;
function validDate(value){
  if(!isoDate.test(value)||Number.isNaN(Date.parse(value))||new Date(value).toISOString().slice(0,10)!==value)fail();
  return value;
}
const photoData=entry=>{
  if(!entry)return;
  const value=entry.raw.replace(/^data:image\/(?:jpeg|png);base64,/i,'');
  if(!/^(?:\/9j\/|iVBORw0KGgo)/.test(value)||!/^[a-zA-Z0-9+/]+={0,2}$/.test(value))return;
  return value;
};
export function contactPhoto(body){
  return photoData(properties(body.replace(/\r?\n[ \t]/g,'').trim().split(/\r?\n/).slice(1,-1)).find(entry=>entry.key==='PHOTO'));
}
export async function makePortrait(base64,thumbnail=false){
  if(typeof base64!=='string'||base64.length>(thumbnail?524288:150000)||!photoData({raw:base64})||
     !/^(?:\/9j\/|iVBORw0KGgo)/.test(base64))fail();
  const {default:sharp}=await import('sharp');
  // Never fetch a remote PHOTO, return source EXIF or send arbitrary payloads to a renderer.
  const size=thumbnail?128:256;
  const image=sharp(Buffer.from(base64,'base64'),{limitInputPixels:thumbnail?4096*4096:1024*1024,failOn:'warning'});
  if(!['jpeg','png'].includes((await image.metadata()).format))fail();
  return (await image.autoOrient().resize(size,size,{fit:'cover'}).jpeg({quality:82}).toBuffer()).toString('base64');
}

export function contactSummary(body){
  const entries=properties(body.trim().split(/\r?\n/).slice(1,-1));
  const result={email:'',phone:'',...project(entries,true)};
  const read=key=>decoded(first(entries,key)).trim().slice(0,256);
  const names=split(first(entries,'N'),';').map(decoded);
  const org=split(first(entries,'ORG'),';').map(decoded);
  const notes=first(entries,'NOTE').replace(/\\([nN,;\\])/g,(_,c)=>/^n$/i.test(c)?'\n':c).trim();
  result.title=read('FN')||[names[1],names[0]].filter(Boolean).join(' ').slice(0,256);
  result.company=org[0].slice(0,256);
  if(org[1])result.department=org[1].slice(0,256);
  for(const [n,key] of nameKeys.entries())if(names[n])result[key]=names[n].slice(0,256);
  result.notes=notes.slice(0,2048);
  if(notes.length>2048)result.notesTruncated=true;
  if(read('NICKNAME'))result.nickname=read('NICKNAME');
  if(read('TITLE'))result.jobTitle=read('TITLE');
  if(read('BDAY')){
    const omitted=/;X-APPLE-OMIT-YEAR=([0-9]{4})(?:;|$)/i.exec(entries.find(row=>row.key==='BDAY').head);
    const date=dateLabel(read('BDAY'));
    result.birthday=omitted&&date.startsWith(omitted[1]+'-')?'--'+date.slice(5).replace('-',''):date;
  }
  if(photoData(entries.find(row=>row.key==='PHOTO')))result.hasPhoto=true;
  return result;
}

const eventFields={url:'URL',availability:'TRANSP',status:'STATUS',priority:'PRIORITY',categories:'CATEGORIES',privacy:'CLASS'};
const enums={availability:['TRANSPARENT','OPAQUE'],status:['CONFIRMED','TENTATIVE'],privacy:['PUBLIC','PRIVATE','CONFIDENTIAL']};
function displayAlarm(lines){
  let start=-1;
  for(const [i,line] of lines.entries()){
    if(/^BEGIN:VALARM$/i.test(line))start=i;
    if(start<0||!/^END:VALARM$/i.test(line))continue;
    const alarm=lines.slice(start+1,i);
    const index=alarm.findIndex(line=>/^TRIGGER:/i.test(line));
    const time=/^TRIGGER:-?P(?:(\d{1,2})D)?(?:T(?:(\d{1,3})H)?(?:(\d{1,5})M)?(?:(0)S)?)?$/i.exec(alarm[index]);
    if(time&&/^TRIGGER:(?:-|PT0[MS]$)/i.test(alarm[index])&&alarm.some(line=>/^ACTION:DISPLAY$/i.test(line))&&
      !alarm.some(line=>/^(?:BEGIN|REPEAT|DURATION|ATTACH|ATTENDEE|END)[:;]/i.test(line))){
      const minutes=Number(time[1]??0)*1440+Number(time[2]??0)*60+Number(time[3]??0);
      if(minutes<=40320)return {start,end:i,index:start+index+1,minutes};
    }
    start=-1;
  }
}
export function eventAttributes(lines){
  const entries=properties(lines);
  const result=project(entries,false);
  for(const [name,key] of Object.entries(eventFields)){
    const value=first(entries,key);
    if(!value||value.length>256)continue;
    if(name==='url'&&!/^https?:\/\//i.test(value))continue;
    if(enums[name]&&!enums[name].includes(value.toUpperCase()))continue;
    if(name==='priority'&&!/^[0-9]$/.test(value))continue;
    result[name]=name==='url'?value:name==='categories'?decoded(value):value.toUpperCase();
  }
  const alarm=displayAlarm(lines);
  if(alarm)result.reminderMinutes=alarm.minutes;
  return result;
}
function webLink(value){
  if(!/^https?:\/\/\S+$/i.test(value))fail();
  const url=new URL(value);
  if(url.username||url.password||!url.hostname)fail();
  return value;
}
function insert(lines,line){
  const nested=lines.findIndex(row=>/^BEGIN:/i.test(row));
  lines.splice(nested<0?lines.length:nested,0,line);
}
function attributeValue(kind,change,old){
  if(kind==='address'){
    const previous=split(old?.raw??'',';');
    const parts=addressKeys.map((key,i)=>change[key]===undefined?previous[i]??'':escaped(text(change[key])));
    if(!parts.some(Boolean))fail();
    return parts.join(';');
  }
  const value=text(change.value);
  if(!value)fail();
  if(kind==='url')return webLink(value);
  if(kind==='date')return validDate(dateLabel(value));
  return (kind==='phone'&&/^tel:/i.test(old?.raw)?'tel:':'')+escaped(value);
}
// Change only the selected lines. X-ABLabel names are never treated as headers.
export function patchLabeledFields(lines,input,contact){
  const entries=properties(lines);
  const groups=groupInfo(entries);
  const seen=new Set(),pending=[],removed=new Set();
  let next=1;
  function property(kind,change,entry){
    if(entry){
      if(seen.has(entry.i)||entry.key!==contactFields[kind])fail();
      seen.add(entry.i);
    }
    const oldGroup=groups.get(entry?.group.toUpperCase());
    const drop=()=>{
      if(entry){
        removed.add(entry.i);
        if(oldGroup&&--oldGroup.count===0){
          if(oldGroup.label)removed.add(oldGroup.label.i);
          if(kind==='address')for(const i of oldGroup.addressMetadata)removed.add(i);
        }
      }
    };
    if(change.remove===true){drop();return;}
    const raw=entry&&change.value===undefined&&kind!=='address'?entry.raw:attributeValue(kind,change,entry);
    const oldLabel=entry?getLabel(entry,groups):'';
    const label=change.label===undefined?oldLabel:text(change.label,64);
    let prefix=entry?.head??contactFields[kind],group=entry?.group??'';
    if(kind==='custom'){
      if(!label)fail();
      prefix=contactFields.custom+';X-LABEL='+Buffer.from(label).toString('base64url');
    }else if(label!==oldLabel){
      if(oldGroup?.count>1)fail();
      if(label&&!group){
        while(groups.has(('item'+next).toUpperCase()))next++;
        group='item'+next++;
      }
      if(oldGroup?.label){
        if(label)lines[oldGroup.label.i]=group+'.X-ABLabel:'+escaped(label);
        else removed.add(oldGroup.label.i);
      }else if(label)pending.push(group+'.X-ABLabel:'+escaped(label));
      if(!label&&entry&&!oldGroup?.label)prefix=prefix.replace(/;TYPE=(?:"[^"]*"|[^;]*)/ig,'');
    }
    const line=(group?group+'.':'')+prefix+':'+raw;
    if(entry)lines[entry.i]=line;
    else pending.push(line);
  }
  const primary=new Set();
  if(contact)for(const kind of ['phone','email']){
    const entry=entries.find(row=>row.key===contactFields[kind]);
    if(entry)primary.add(entry.i);
    const value=input[kind],label=input[kind+'Label'];
    if(value===undefined&&label===undefined)continue;
    const remove=value!==undefined&&!text(value);
    if(!entry&&(remove||value===undefined&&!label))continue;
    property(kind,{value,label,remove},entry);
  }
  if(input.attributeChanges!==undefined){
    if(!Array.isArray(input.attributeChanges)||input.attributeChanges.length>64)fail();
    const publicRows=new Map((project(entries,contact).attributes??[]).map(row=>[row.id,row]));
    for(const change of input.attributeChanges){
      if(!change||typeof change.kind!=='string'||!Object.hasOwn(contactFields,change.kind)||!contact&&change.kind!=='custom'||primary.has(change.id))fail();
      const entry=change.id===undefined?undefined:entries.find(row=>row.i===change.id);
      if(change.id!==undefined&&(!entry||publicRows.get(change.id)?.kind!==change.kind))fail();
      if(!entry&&change.remove)fail();
      property(change.kind,change,entry);
    }
  }
  for(const i of [...removed].sort((a,b)=>b-a))lines.splice(i,1);
  for(const line of pending)insert(lines,line);
}

export function patchContactFields(lines,input,put,version4,photo,defaultName){
  const entries=properties(lines);
  if(input.company!==undefined||input.department!==undefined){
    const parts=split(first(entries,'ORG'),';');
    if(input.company!==undefined)parts[0]=escaped(text(input.company));
    if(input.department!==undefined)parts[1]=escaped(text(input.department));
    put('ORG',parts.some(Boolean)?parts.join(';'):'');
  }
  if(nameKeys.some(key=>input[key]!==undefined)){
    const parts=split(first(entries,'N'),';');
    put('N',nameKeys.map((key,n)=>input[key]===undefined?parts[n]??'':escaped(text(input[key]))).join(';'));
  }else if(defaultName)put('N',defaultName+';;;;');
  for(const [name,key] of [['jobTitle','TITLE'],['nickname','NICKNAME']]){
    if(input[name]!==undefined)put(key,escaped(text(input[name])));
  }
  if(input.birthday!==undefined){
    const birthday=text(input.birthday);
    let value=birthday?validDate(birthday):'';
    if(version4)value=value.replaceAll('-','');
    put('BDAY',value,true);
  }
  if(photo!==undefined){
    if(photo!==null&&(typeof photo!=='string'||!/^\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(photo)))fail();
    put('PHOTO',photo?(version4?'data:image/jpeg;base64,':'')+photo:'',true,version4?'PHOTO':'PHOTO;ENCODING=b;TYPE=JPEG');
  }
}
export function patchEventFields(lines,input,put){
  for(const [name,key] of Object.entries(eventFields)){
    if(input[name]===undefined)continue;
    let value=text(input[name]);
    if(value){
      if(name==='url')value=webLink(value);
      if(name==='categories')value=value.split(',').map(str=>escaped(str.trim())).filter(Boolean).join(',');
      if(enums[name]&&!enums[name].includes(value)||name==='priority'&&!/^[0-9]$/.test(value))fail();
    }
    put(key,value);
  }
  if(input.reminderMinutes!==undefined){
    const alarm=displayAlarm(lines),minutes=input.reminderMinutes;
    if(minutes===null){
      if(alarm)lines.splice(alarm.start,alarm.end-alarm.start+1);
    }else{
      if(!Number.isInteger(minutes)||minutes<0||minutes>40320)fail();
      const line='TRIGGER:'+(minutes?'-PT'+minutes+'M':'PT0S');
      if(alarm)lines[alarm.index]=line;
      else lines.push('BEGIN:VALARM','ACTION:DISPLAY',line,'DESCRIPTION:Reminder','END:VALARM');
    }
  }
}
