// SPDX-License-Identifier: AGPL-3.0-only
// Filters for calendar-query (RFC 4791 §9.7) and addressbook-query (RFC 6352 §10.5).
//
// Matching errs toward inclusion where an exact answer needs data the server does
// not model (recurrence expansion, floating and TZID times): an extra object in a
// client's sync window is harmless, a missing one looks like data loss.

export class UnsupportedFilter extends Error {}

const CALDAV='urn:ietf:params:xml:ns:caldav';
const CARDDAV='urn:ietf:params:xml:ns:carddav';
const DAY=86400000;
// Widest UTC offsets in use (UTC−12 to UTC+14), applied to times with no fixed offset.
const SLACK=14*3600000;

const children=(node,ns,local)=>node.children.filter(child=>child.uri===ns&&(!local||child.local===local));
const attribute=(node,name,fallback)=>node.attributes[name]??fallback;

// iCalendar and vCard share the content-line syntax (RFC 5545 §3.1, RFC 6350 §3.3).
export function parseContent(text){
  const root={name:'',props:[],comps:[]};
  const stack=[root];
  for(const line of text.replace(/\r?\n[ \t]/g,'').split(/\r?\n/)){
    if(!line)continue;
    const property=contentLine(line);
    if(!property)continue;
    const top=stack.at(-1);
    if(property.name==='BEGIN'){
      if(stack.length>32)throw new UnsupportedFilter('Components nest too deeply');
      const comp={name:property.value.toUpperCase(),props:[],comps:[]};
      top.comps.push(comp);stack.push(comp);
    }else if(property.name==='END'){
      if(stack.length>1)stack.pop();
    }else top.props.push(property);
  }
  return root;
}

function contentLine(line){
  let quoted=false,colon=-1;
  for(let i=0;i<line.length;i++){
    if(line[i]==='"')quoted=!quoted;
    else if(line[i]===':'&&!quoted){colon=i;break;}
  }
  if(colon<1)return null;
  const head=[];
  let part='';quoted=false;
  for(const char of line.slice(0,colon)){
    if(char==='"')quoted=!quoted;
    if(char===';'&&!quoted){head.push(part);part='';}else part+=char;
  }
  head.push(part);
  const params={};
  for(const param of head.slice(1)){
    const equals=param.indexOf('=');
    if(equals<1)continue;
    const values=[];
    let value='';quoted=false;
    for(const char of param.slice(equals+1)){
      if(char==='"'){quoted=!quoted;continue;}
      if(char===','&&!quoted){values.push(value);value='';}else value+=char;
    }
    values.push(value);
    (params[param.slice(0,equals).toUpperCase()]??=[]).push(...values);
  }
  // vCard groups ("item1.EMAIL") match by property name alone.
  return {name:head[0].replace(/^[^.]*\./,'').toUpperCase(),params,value:line.slice(colon+1)};
}

const unescape=value=>value.replace(/\\([\\;,nN])/g,(_,char)=>char.toLowerCase()==='n'?'\n':char);

function textMatches(node,value,defaultCollation){
  const collation=attribute(node,'collation',defaultCollation);
  const type=attribute(node,'match-type','contains');
  let wanted=node.text,actual=unescape(value);
  if(collation==='i;ascii-casemap'){
    const fold=text=>text.replace(/[A-Z]/g,char=>char.toLowerCase());
    wanted=fold(wanted);actual=fold(actual);
  }else if(collation==='i;unicode-casemap'){
    wanted=wanted.normalize('NFKC').toLowerCase();actual=actual.normalize('NFKC').toLowerCase();
  }else if(collation!=='i;octet')throw new UnsupportedFilter('Unsupported collation');
  const found=type==='equals'?actual===wanted:type==='starts-with'?actual.startsWith(wanted):
    type==='ends-with'?actual.endsWith(wanted):type==='contains'?actual.includes(wanted):null;
  if(found===null)throw new UnsupportedFilter('Unsupported match type');
  return attribute(node,'negate-condition','no')==='yes'?!found:found;
}

function paramMatches(node,property,defaultCollation){
  const values=property.params[attribute(node,'name','').toUpperCase()];
  if(children(node,node.uri,'is-not-defined').length)return !values;
  const text=children(node,node.uri,'text-match')[0];
  if(!values)return false;
  return !text||values.some(value=>textMatches(text,value,defaultCollation));
}

// Returns [start, end] in milliseconds, or null when the value has no fixed offset
// (all-day dates, floating and TZID times). Those are widened by SLACK instead.
function instant(property){
  const match=/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(property?.value?.trim()??'');
  if(!match)return null;
  const [,y,mo,d,h='00',mi='00',s='00',utc]=match;
  const time=Date.UTC(+y,+mo-1,+d,+h,+mi,+s);
  if(Number.isNaN(time))return null;
  const exact=!!utc&&!property.params.TZID;
  return {time,exact,date:match[4]===undefined};
}

function duration(text){
  const match=/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(text?.trim()??'');
  if(!match)return null;
  const [,sign,w=0,d=0,h=0,m=0,s=0]=match;
  return (sign==='-'?-1:1)*((+w*7+ +d)*DAY+(+h*3600+ +m*60+ +s)*1000);
}

function range(node){
  const read=name=>{
    const value=node.attributes[name];
    if(value===undefined)return undefined;
    const parsed=instant({value,params:{}});
    if(!parsed?.exact)throw new UnsupportedFilter('time-range needs UTC date-times');
    return parsed.time;
  };
  const start=read('start'),end=read('end');
  if(start===undefined&&end===undefined)throw new UnsupportedFilter('time-range needs start or end');
  return {start:start??-Infinity,end:end??Infinity};
}

const first=(comp,name)=>comp.props.find(property=>property.name===name);

function eventOverlaps(comp,{start,end}){
  const begin=instant(first(comp,'DTSTART'));
  // Recurring and undated events are kept unless they start after the window.
  if(!begin)return true;
  const slack=begin.exact?0:SLACK;
  if(comp.props.some(property=>property.name==='RRULE'||property.name==='RDATE'))return begin.time-slack<end;
  const until=instant(first(comp,'DTEND'));
  const length=duration(first(comp,'DURATION')?.value);
  let finish=until?until.time:length!==null?begin.time+length:begin.date?begin.time+DAY:begin.time;
  const finishSlack=until&&!until.exact||!until&&slack?SLACK:0;
  if(finish===begin.time&&!slack)return start<=begin.time&&begin.time<end;
  return begin.time-slack<end&&finish+finishSlack>start;
}

// RFC 4791 §9.9 uses different inclusive boundaries for due dates and starts.
function taskOverlaps(comp,{start,end}){
  if(comp.props.some(p=>p.name==='RRULE'||p.name==='RDATE'))return true;
  const [begin,due,done,created]=['DTSTART','DUE','COMPLETED','CREATED'].map(key=>instant(first(comp,key)));
  const length=duration(first(comp,'DURATION')?.value);
  if([begin,due,done,created].some(value=>value&&!value.exact)){start-=SLACK;end+=SLACK;}
  if(begin){
    if(length!==null)return start<=begin.time+length&&(end>begin.time||end>=begin.time+length);
    if(due)return (start<due.time||start<=begin.time)&&(end>begin.time||end>=due.time);
    return start<=begin.time&&end>begin.time;
  }
  if(due)return start<due.time&&end>=due.time;
  if(done&&created)return start<=Math.max(done.time,created.time)&&end>=Math.min(done.time,created.time);
  if(done)return start<=done.time&&end>=done.time;
  return !created||end>created.time;
}

function compMatches(node,candidates){
  const name=attribute(node,'name','').toUpperCase();
  const comps=candidates.filter(comp=>comp.name===name);
  if(children(node,CALDAV,'is-not-defined').length)return comps.length===0;
  const window=children(node,CALDAV,'time-range')[0];
  const props=children(node,CALDAV,'prop-filter');
  const nested=children(node,CALDAV,'comp-filter');
  const known=new Set(['is-not-defined','time-range','prop-filter','comp-filter']);
  if(node.children.some(child=>child.uri!==CALDAV||!known.has(child.local)))throw new UnsupportedFilter('Unknown filter element');
  const limits=window&&range(window);
  return comps.some(comp=>
    (!limits||name!=='VEVENT'||eventOverlaps(comp,limits))&&
    (!limits||name!=='VTODO'||taskOverlaps(comp,limits))&&
    props.every(prop=>calendarPropMatches(prop,comp))&&
    nested.every(child=>compMatches(child,comp.comps)));
}

function calendarPropMatches(node,comp){
  const properties=comp.props.filter(property=>property.name===attribute(node,'name','').toUpperCase());
  if(children(node,CALDAV,'is-not-defined').length)return properties.length===0;
  const window=children(node,CALDAV,'time-range')[0];
  const text=children(node,CALDAV,'text-match')[0];
  const params=children(node,CALDAV,'param-filter');
  const limits=window&&range(window);
  return properties.some(property=>{
    if(limits){
      const at=instant(property);
      const slack=at?.exact?0:SLACK;
      if(at&&!(at.time+slack>=limits.start&&at.time-slack<limits.end))return false;
    }
    return (!text||textMatches(text,property.value,'i;ascii-casemap'))&&
      params.every(param=>paramMatches(param,property,'i;ascii-casemap'));
  });
}

function cardPropMatches(node,card){
  const properties=card.props.filter(property=>property.name===attribute(node,'name','').toUpperCase());
  if(children(node,CARDDAV,'is-not-defined').length)return properties.length===0;
  const tests=[...children(node,CARDDAV,'text-match'),...children(node,CARDDAV,'param-filter')];
  if(!tests.length)return properties.length>0;
  const all=attribute(node,'test','anyof')==='allof';
  return properties.some(property=>{
    const check=test=>test.local==='text-match'?textMatches(test,property.value,'i;unicode-casemap'):
      paramMatches(test,property,'i;unicode-casemap');
    return all?tests.every(check):tests.some(check);
  });
}

// filter is the parsed CALDAV:filter or CARDDAV:filter element, or undefined for none.
export function matchesFilter(kind,filter,body){
  if(!filter)return true;
  const root=parseContent(body);
  if(kind==='calendar'||kind==='reminders'){
    const top=children(filter,CALDAV,'comp-filter');
    // An empty filter is not valid CalDAV, but it was accepted before filters were evaluated.
    if(!filter.children.length)return true;
    if(top.length!==1)throw new UnsupportedFilter('calendar-query needs one comp-filter');
    return compMatches(top[0],root.comps);
  }
  const props=children(filter,CARDDAV,'prop-filter');
  if(!props.length)return true;
  const all=attribute(filter,'test','anyof')==='allof';
  return root.comps.filter(comp=>comp.name==='VCARD').some(card=>
    all?props.every(prop=>cardPropMatches(prop,card)):props.some(prop=>cardPropMatches(prop,card)));
}
