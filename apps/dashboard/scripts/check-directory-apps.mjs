// SPDX-License-Identifier: AGPL-3.0-only
// Start a local Expo web dev server on port 8137 before running this check.
// Exercises the Calendar and Contacts mini-apps (month grid, edit, delete, create,
// all-day events, friend links in both directions) at desktop width in English and
// at 375 px in German. Loopback fixture, disposable profile, external hosts unresolvable.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

async function exercise(language){
  const owner='12345678-1234-4234-8234-123456789019';
  const alice='22345678-1234-4234-8234-123456789011',bob='22345678-1234-4234-8234-123456789012';
  const book='32345678-1234-4234-8234-123456789011';
  const errors=[],log=[];
  const steps=JSON.parse(sessionStorage.getItem('steps')??'[]');
  window.addEventListener('error',event=>errors.push(String(event.error?.stack||event.message).slice(0,600)));
  window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason?.stack||event.reason).slice(0,600)));
  const account={id:owner,profile:{username:'synthetic',givenName:'Sample',surname:'Account',hasPicture:false},passkeys:[],emails:[]};
  const pad=n=>String(n).padStart(2,'0');
  const at=(days,hour)=>{const d=new Date();d.setDate(d.getDate()+days);d.setHours(hour,0,0,0);return d;};
  const utc=date=>date.toISOString().replace(/[-:]|\.\d{3}/g,'');
  const ymd=date=>date.getFullYear()+pad(date.getMonth()+1)+pad(date.getDate());
  // Keep fixtures inside the current month so the grid shows them.
  const shift=new Date().getDate()>25?-3:2;
  const state={
    calendar:[{id:'standup.ics',tag:'"1"',title:'Team standup',start:utc(at(0,9)),end:utc(at(0,10)),location:'Room 4'},
      {id:'recurring.ics',title:'Design review',start:utc(at(-35,12)),end:utc(at(-35,13)),
        repeat:{rule:'FREQ=WEEKLY;INTERVAL=5;COUNT=2',added:[],excluded:[],overrides:[],incomplete:false}},
      {id:'trip.ics',tag:'"1"',title:'Trip to Rome',start:ymd(at(shift,0))}],
    contacts:[{id:'ada.vcf',tag:'"1"',title:'Ada Lovelace',email:'ada@example.test'},
      {id:'grace.vcf',tag:'"1"',title:'Grace Hopper',phone:'+1 000 0000'}],
    links:{},
  };
  const uid=name=>'u-'+name;
  const transport=window.fetch.bind(window);
  window.fetch=async(url,options={})=>{
    const target=new URL(url.url||url,location.origin);
    if(!target.pathname.startsWith('/account/'))return transport(url,options);
    const path=target.pathname.slice(9),method=options.method??'GET';
    const body=typeof options.body==='string'?JSON.parse(options.body):undefined;
    log.push({method,path,body});
    if(path==='me')return Response.json({account,sessionExpiresAt:Date.now()+180000});
    if(path==='file-container-preferences')return Response.json({showAll:true,developerRecords:false});
    if(path==='friends')return Response.json({friends:[{id:alice,username:'alice'},{id:bob,username:'bob'}],requests:[]});
    if((path==='calendar'||path==='contacts')&&method==='GET')return Response.json({items:state[path]});
    if((path==='calendar'||path==='contacts')&&method==='POST'){
      const list=state[path],{action,...fields}=body;
      if(action==='create')list.push({...fields,id:'new-'+list.length,tag:'"1"'});
      else{
        const index=list.findIndex(item=>item.id===body.id);
        if(index<0||list[index].tag!==body.tag)return Response.json({error:'Changed elsewhere. Refresh before editing.'},{status:412});
        if(action==='delete')list.splice(index,1);else list[index]={...list[index],...fields,tag:'"2"'};
      }
      return Response.json({items:list});
    }
    const link=/^friends\/([0-9a-f-]{36})\/contact-link(?:\/([0-9a-f-]{36}))?$/.exec(path);
    if(link){
      const [,friend,collection]=link;
      if(!collection&&method==='GET')return Response.json({collections:[{id:book,label:'Contacts'}],
        link:state.links[friend]?{collection:book,uid:state.links[friend]}:null});
      if(!collection&&method==='DELETE'){delete state.links[friend];return Response.json({ok:true});}
      if(method==='GET')return Response.json({contacts:state.contacts.map(c=>({name:c.id,uid:uid(c.id),label:c.title,ambiguous:false})),truncated:false});
      if(method==='PUT'){
        const other=Object.keys(state.links).find(f=>f!==friend&&state.links[f]===body.uid);
        if(other)return Response.json({error:'This contact is already linked to another friend.',friend:other},{status:409});
        state.links[friend]=body.uid;
        return Response.json({ok:true});
      }
    }
    return Response.json({accounts:[],entries:[],sources:[],friends:[],apps:[],events:[],items:[],ok:true,devices:[],requests:[],contacts:[],
      messages:[],folders:[],grants:[],collections:[],linked:[],sessions:[],outgoing:[],incoming:[],aliases:[],clients:[],records:[]});
  };
  localStorage.setItem('authnjs.dashboard.onboarding.v1','complete');
  localStorage.setItem('authnjs.dashboard.lastRelease','99.0.0');
  localStorage.setItem('xcenter.preferences.v1',JSON.stringify({language,theme:'system'}));

  const de=language==='de';
  const t=(en,german)=>de?german:en;
  const main=()=>document.querySelector('.xc-main');
  const text=()=>main()?.innerText??'';
  const wait=async(name,fn,tries=120)=>{
    for(let i=0;i<tries;i++){
      if(errors.length)throw Error(name+' · '+errors.join(' '));
      const value=fn();
      if(value)return value;
      await new Promise(resolve=>setTimeout(resolve,80));
    }
    throw Error(name+' | '+text().slice(-600));
  };
  const settle=(ms=250)=>new Promise(resolve=>setTimeout(resolve,ms));
  const controls=()=>[...(main()?.querySelectorAll('button,[role="button"]')??[])];
  const findControl=name=>controls().find(el=>el.textContent.trim()===name||el.getAttribute('aria-label')===name);
  const enabled=el=>el&&!el.disabled&&el.getAttribute('aria-disabled')!=='true';
  const press=async name=>{const el=await wait('control '+name,()=>{const c=findControl(name);return enabled(c)&&c;});el.click();await settle();};
  const open=async name=>{(await wait('row '+name,()=>controls().find(el=>el.textContent.includes(name)))).click();await settle(400);};
  const type=async(name,value)=>{
    const input=await wait('input '+name,()=>main()?.querySelector('input[aria-label="'+name+'"]'));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    await settle(100);
  };
  const expect=(name,ok,detail='')=>{if(!ok)throw Error(name+(detail?' · '+detail:'')+' | '+text().slice(-400));steps.push(language+' · '+name);};
  const fits=name=>expect(name+' fits the width',document.documentElement.scrollWidth<=innerWidth+1,document.documentElement.scrollWidth+'>'+innerWidth);
  const posts=()=>log.filter(r=>r.method==='POST'&&(r.path==='calendar'||r.path==='contacts'));

  if(location.pathname==='/calendar'){
    await wait('calendar loaded',()=>text().includes('Team standup'));
    expect('today shows its timed event',!text().includes('Trip to Rome'));
    const day=n=>controls().find(el=>el.textContent.trim()===String(n));
    const dot=el=>[...el.querySelectorAll('div')].some(child=>getComputedStyle(child).position==='absolute'&&child.offsetWidth===5);
    const today=new Date().getDate(),trip=at(shift,0).getDate(),plain=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28].find(n=>n!==today&&n!==trip);
    expect('the month grid selects today and dots event days',day(today)?.getAttribute('aria-pressed')==='true'&&day(plain)?.getAttribute('aria-pressed')==='false'&&dot(day(today))&&dot(day(trip))&&!dot(day(plain)));
    expect('calendar strings follow the language',!!findControl(t('Today','Heute'))&&!!findControl(t('+ Event','+ Termin')));
    fits('calendar');
    await open('Design review');
    expect('a later occurrence opens the series, with a scope warning',text().includes(t('Changes apply to the entire series.', 'Änderungen gelten für die gesamte Serie.')));
    await press(t('Delete','Löschen'));
    expect('delete identifies a whole series',text().includes(t('Delete every occurrence','Alle Wiederholungen')));
    await press(t('Cancel','Abbrechen'));
    await press(t('Cancel','Abbrechen'));
    await open('Team standup');
    await type(t('Event title','Titel des Termins'),'Team standup (moved)');
    await press(t('Save','Speichern'));
    await wait('saved',()=>text().includes('Team standup (moved)'));
    const update=posts().at(-1)?.body;
    expect('save sends only the changed field with the current tag',update?.action==='update'&&update.id==='standup.ics'&&update.tag==='"1"'&&update.title==='Team standup (moved)'&&!('start' in update),JSON.stringify(update));
    await press(String(at(shift,0).getDate()));
    await open('Trip to Rome');
    expect('all-day events point to a calendar client',text().includes(t('Edit all-day or zoned times in your calendar client.','Bearbeite ganztägige Termine oder Zeiten mit Zeitzone in deiner Kalender-App.')));
    fits('calendar editor');
    await press(t('Delete','Löschen'));
    expect('delete asks first',text().includes(t('Delete this event from all synced devices?','Diesen Termin von allen synchronisierten Geräten löschen?')));
    await press(t('Delete','Löschen'));
    await wait('deleted',()=>!text().includes('Trip to Rome'));
    expect('delete sends the tag',posts().at(-1)?.body.action==='delete'&&posts().at(-1).body.tag==='"1"');
    await press(t('+ Event','+ Termin'));
    await press(t('Save','Speichern'));
    expect('an empty title is refused',text().includes(t('Enter an event title.','Gib einen Titel für den Termin ein.'))&&posts().at(-1)?.body.action==='delete');
    await type(t('Event title','Titel des Termins'),'Lunch');
    await press(t('Save','Speichern'));
    await wait('created',()=>text().includes('Lunch'));
    const created=posts().at(-1)?.body,start=new Date(created.start.replace(/^(....)(..)(..)T(..)(..)(..)Z$/,'$1-$2-$3T$4:$5:$6Z'));
    expect('a new event starts at 09:00 local and lasts an hour',created.action==='create'&&start.getHours()===9&&created.end>created.start,JSON.stringify(created));
    if(errors.length)throw Error(errors.join(' '));
    sessionStorage.setItem('steps',JSON.stringify(steps));
    location.href='/contacts';
    return null;
  }

  await wait('contacts loaded',()=>text().includes('Grace Hopper'));
  fits('contacts');
  await open('Grace Hopper');
  await press(t('Link to friend','Mit Freund verknüpfen'));
  expect('the picker explains itself',text().includes(t('Choose the friend this contact belongs to.','Wähle den Freund, zu dem dieser Kontakt gehört.')));
  await press('@alice');
  await wait('linked',()=>text().includes(t('Linked to friend @alice','Mit Freund @alice verknüpft')));
  const put=log.find(r=>r.method==='PUT');
  expect('link sends the contact’s uid to the address book',put?.path===`friends/${alice}/contact-link/${book}`&&put.body.uid==='u-grace.vcf'&&put.body.name==='grace.vcf',JSON.stringify(put));
  fits('linked contact');
  await press(t('Cancel','Abbrechen'));
  await open('Grace Hopper');
  await wait('reopened shows link',()=>text().includes(t('Linked to friend @alice','Mit Freund @alice verknüpft')));
  expect('reopening the contact shows its friend',!findControl(t('Link to friend','Mit Freund verknüpfen')));
  await press(t('Cancel','Abbrechen'));
  await open('Ada Lovelace');
  await press(t('Link to friend','Mit Freund verknüpfen'));
  const taken=await wait('taken marker',()=>controls().find(el=>el.textContent.trim().startsWith('@alice ·')));
  expect('friends linked elsewhere are marked',taken.textContent.includes(t('linked elsewhere','anderswo verknüpft')));
  const puts=log.filter(r=>r.method==='PUT').length;
  taken.click();
  await wait('taken refusal',()=>text().includes(t('@alice is linked to another contact.','@alice ist mit einem anderen Kontakt verknüpft.')));
  expect('a friend’s link never moves silently',log.filter(r=>r.method==='PUT').length===puts&&state.links[alice]==='u-grace.vcf');
  await press(t('Cancel','Abbrechen'));
  await press(t('Cancel','Abbrechen'));
  await open('Grace Hopper');
  await wait('grace still linked',()=>text().includes(t('Linked to friend @alice','Mit Freund @alice verknüpft')));
  await press(t('Unlink','Verknüpfung lösen'));
  await wait('unlinked',()=>text().includes(t('Unlinked from @alice.','Verknüpfung mit @alice gelöst.')));
  expect('unlink deletes the friend’s link',log.some(r=>r.method==='DELETE'&&r.path===`friends/${alice}/contact-link`)&&!state.links[alice]);
  await press(t('Link to friend','Mit Freund verknüpfen'));
  await wait('picker',()=>findControl('@bob'));
  // Another device links Grace to alice after this editor loaded: the server refuses bob and names alice.
  state.links[alice]='u-grace.vcf';
  await press('@bob');
  await wait('server refusal',()=>text().includes(t('Already linked to @alice.','Bereits mit @alice verknüpft.')));
  expect('a contact links to one friend, as the server enforces',!state.links[bob]);
  if(errors.length)throw Error(errors.join(' '));
  return steps;
}

const result=Promise.withResolvers();
let mode='en';
const server=createServer(async(req,res)=>{
  try{
    if(req.url==='/result'){
      let message='';
      for await(const part of req)message+=part;
      if(message.startsWith('ok '))result.resolve(JSON.parse(message.slice(3)));else result.reject(Error(message));
      return res.end();
    }
    const url=new URL(req.url,'http://127.0.0.1:8137');
    if(url.origin!=='http://127.0.0.1:8137')return res.writeHead(400).end();
    const page=url.pathname==='/calendar'||url.pathname==='/contacts';
    const upstream=await fetch(page?url.origin:url,{redirect:'error'});
    res.setHeader('content-type',upstream.headers.get('content-type')||'application/octet-stream');
    if(!page)return res.end(Buffer.from(await upstream.arrayBuffer()));
    const script='<script>const post=body=>fetch("/result",{method:"POST",body});('+exercise+')('+JSON.stringify(mode)+
      ').then(steps=>steps&&post("ok "+JSON.stringify(steps)),error=>post(String(error)))</script>';
    res.end((await upstream.text()).replace('</head>',()=>script+'</head>'));
  }catch{res.writeHead(502).end();}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');

async function run(language,size){
  mode=language;
  const done=Promise.withResolvers();
  result.resolve=done.resolve;result.reject=done.reject;
  const profile=await mkdtemp(join(tmpdir(),'xid-directory-'));
  const chrome=spawn(process.env.CHROME_BIN??(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),
    ['--headless','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--window-size='+size,'--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/calendar'],{stdio:'ignore'});
  chrome.once('error',done.reject);
  const timer=setTimeout(()=>done.reject(Error('Browser timeout ('+language+')')),120000);
  try{
    for(const step of await done.promise)console.log('ok · '+step);
  }finally{
    clearTimeout(timer);
    chrome.kill();
    if(chrome.exitCode===null&&chrome.pid)await once(chrome,'exit');
    await rm(profile,{recursive:true,force:true,maxRetries:3});
  }
}
try{
  await run('en','1280,900');
  await run('de','375,812');
  console.log('Chrome passed Calendar and Contacts editing and friend links at desktop width (English) and 375 px (German).');
}finally{
  server.close();
  server.closeAllConnections();
}
