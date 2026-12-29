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
    reminders:[{id:'card.ics',title:'Post a letter',due:ymd(at(0,12)),tag:'"1"',completed:false},
      {id:'call.ics',title:'Call the studio',tag:'"2"',completed:false}],
    calendar:[{id:'standup.ics',tag:'"1"',title:'Team standup',start:utc(at(0,9)),end:utc(at(0,10)),location:'Room 4'},
      {id:'recurring.ics',title:'Design review',start:utc(at(-35,12)),end:utc(at(-35,13)),
        repeat:{rule:'FREQ=WEEKLY;INTERVAL=5;COUNT=2',added:[],excluded:[],overrides:[],incomplete:false}},
      {id:'trip.ics',tag:'"1"',title:'Trip to Rome',start:ymd(at(shift,0))}],
    contacts:[{id:'ada.vcf',tag:'"1"',title:'Ada Lovelace',email:'ada@example.test',phone:'+1 2345',company:'Analytical Engine',
        attributes:[{id:7,kind:'email',label:'Studio',value:'alternate@example.test'},{id:10,kind:'phone',label:'Field office',value:'+1 3456'},
          {id:12,kind:'custom',label:'Favourite program',value:'Bernoulli'}]},
      {id:'grace.vcf',tag:'"1"',title:'Grace Hopper',phone:'+1 000 0000'}],
    links:{},
  };
  const dense=location.search==='?dense=1';
  if(dense)state.contacts=Array.from({length:2000},(_,i)=>({id:i+'.vcf',title:'Sample '+String(i).padStart(4,'0'),tag:'v'+i,
    email:'local'+i+'@example.test',phone:'+1 000 '+String(i).padStart(4,'0'),hasPhoto:true}));
  const uid=name=>'u-'+name;
  let failNextLinks=false;
  const transport=window.fetch.bind(window);
  window.fetch=async(url,options={})=>{
    const target=new URL(url.url||url,location.origin);
    if(!target.pathname.startsWith('/account/'))return transport(url,options);
    const path=target.pathname.slice(9),method=options.method??'GET';
    const body=typeof options.body==='string'?JSON.parse(options.body):undefined;
    log.push({method,path,body});
    if(path==='switcher'&&method==='GET')return Response.json({accounts:[
      {...account.profile,current:true,slot:0},
      {slot:1,current:false,givenName:'A very long example',surname:'Contact',username:'sample',hasPicture:false}
    ]});
    if(dense&&path.startsWith('contacts/photo/')){
      const id=parseInt(path.split('/').pop(),10);
      return Response.json({tag:'v'+id,photo:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='});
    }
    if(path==='me')return Response.json({account,sessionExpiresAt:Date.now()+180000});
    if(path==='file-container-preferences')return Response.json({showAll:true,developerRecords:false});
    if(path==='friends/contact-links'){
      if(failNextLinks){failNextLinks=false;return Response.json({error:'Unavailable'},{status:503});}
      const editor=language==='de'&&target.searchParams.get('view')==='contacts';
      return Response.json({collection:book,links:Object.entries(state.links).map(([id,value])=>
        ({id,uid:value,...editor&&{name:state.contacts.find(c=>uid(c.id)===value)?.id}})),
        ...editor&&{matchByTag:true,friends:[{id:alice,username:'alice'},{id:bob,username:'bob'}]}});
    }
    if(path==='friends')return Response.json({friends:[{id:alice,username:'alice'},{id:bob,username:'bob'}],requests:[]});
    if(['calendar','reminders','contacts'].includes(path)&&method==='GET')return Response.json({items:state[path]});
    if(['calendar','reminders','contacts'].includes(path)&&method==='POST'){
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
        const choice=state.contacts.find(row=>row.id===body.name);
        if(!choice||(!body.uid&&choice.tag!==body.tag))return Response.json({error:'Stale card'},{status:409});
        const identifier=body.uid??uid(choice.id);
        const other=Object.keys(state.links).find(f=>f!==friend&&state.links[f]===identifier);
        if(other)return Response.json({error:'This contact is already linked to another friend.',friend:other},{status:409});
        state.links[friend]=identifier;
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
    const input=await wait('input '+name,()=>main()?.querySelector('input[aria-label="'+name+'"],textarea[aria-label="'+name+'"]'));
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value').set.call(input,value);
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
    const dot=el=>[...el.querySelectorAll('div')].some(child=>getComputedStyle(child.parentElement).position==='absolute'&&child.offsetWidth===5);
    const today=new Date().getDate(),trip=at(shift,0).getDate(),plain=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28].find(n=>n!==today&&n!==trip);
    expect('the month grid selects today and dots event days',day(today)?.getAttribute('aria-pressed')==='true'&&day(plain)?.getAttribute('aria-pressed')==='false'&&dot(day(today))&&dot(day(trip))&&!dot(day(plain)));
    expect('calendar strings follow the language',!!findControl(t('Today','Heute'))&&!!findControl(t('+ Event','+ Termin')));
    fits('calendar');
    const toggle=title=>main().querySelector('[role="checkbox"][aria-label="'+title+'"]');
    await wait('reminders loaded',()=>toggle('Post a letter'));
    const headings=[...main().querySelectorAll('[role="heading"],h1,h2,h3,h4,h5,h6')];
    const section=label=>headings.find(node=>node.textContent.trim()===label);
    const tasks=section(t('Reminders','Erinnerungen')),events=section(t('Events','Termine'));
    expect('day view groups checkable reminders above appointments',tasks&&events&&
      tasks.getBoundingClientRect().top<toggle('Post a letter').getBoundingClientRect().top&&
      toggle('Post a letter').getBoundingClientRect().bottom<=events.getBoundingClientRect().top&&
      text().indexOf('Post a letter')<text().indexOf('Team standup')&&!toggle('Team standup'));
    const reminderPosts=()=>log.filter(r=>r.path==='reminders'&&r.method==='POST');
    await wait('enabled reminder',()=>enabled(toggle('Post a letter')));
    expect('web checkboxes support keyboard activation',toggle('Post a letter') instanceof HTMLButtonElement&&toggle('Post a letter').tabIndex===0);
    toggle('Post a letter').click();
    await wait('task completed',()=>toggle('Post a letter')?.getAttribute('aria-checked')==='true');
    expect('complete sends a conditional patch',reminderPosts().at(-1)?.body.completed===true&&reminderPosts().at(-1).body.tag==='"1"');
    toggle('Post a letter').click();
    await wait('task reopened',()=>toggle('Post a letter')?.getAttribute('aria-checked')==='false');
    expect('reopening uses a fresh tag',reminderPosts().at(-1).body.tag==='"2"'&&reminderPosts().at(-1).body.completed===false);
    await open(t('No date','Ohne Datum'));
    expect('undated reminders have their own disclosure',!!toggle('Call the studio'));
    await press(t('+ Reminder','+ Erinnerung'));
    await type(t('Reminder title','Titel der Erinnerung'),'Bring tickets');
    await type(t('Notes','Notizen'),'Remember the seats');
    fits('reminder editor');
    await press(t('Save','Speichern'));
    await wait('reminder created',()=>toggle('Bring tickets'));
    expect('create uses selected date',reminderPosts().at(-1).body.due===ymd(at(0,0)));
    await open('Bring tickets');
    await type(t('Reminder title','Titel der Erinnerung'),'Bring passes');
    await press(t('Save','Speichern'));
    await wait('reminder edited',()=>toggle('Bring passes'));
    await open('Bring passes');
    await press(t('Delete','Löschen'));
    expect('confirm removing a reminder',text().includes(t('Delete this reminder','Diese Erinnerung auf')));
    await press(t('Delete','Löschen'));
    await wait('reminder deleted',()=>!toggle('Bring passes')&&toggle('Post a letter'));
    fits('reminders list');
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
    const allDay=()=>main()?.querySelector('input[aria-label="'+t('All day','Ganztägig')+'"]');
    expect('an imported one-day event shows two equal dates',allDay()?.checked&&main().querySelectorAll('input[type=date]').length===2&&new Set([...main().querySelectorAll('input[type=date]')].map(el=>el.value)).size===1);
    allDay().click();await settle();
    expect('turning off all-day reveals both time fields',main().querySelectorAll('input[type=datetime-local]').length===2);
    allDay().click();await settle();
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
    await press(t('More details','Weitere Details'));
    await type(t('Website','Website'),'https://example.test/meetings');
    await press(t('Custom field','Eigenes Feld'));
    await type(t('Label','Beschriftung'),'Guest pass');
    await type(t('Value','Wert'),'South building');
    await press(t('Alert','Erinnerung'));
    const alert=await wait('alert option',()=>[...document.querySelectorAll('dialog button')].find(el=>el.textContent.trim()===t('15 min before','15 Min. vorher')));
    alert.click();await settle();
    fits('extended event editor');
    await press(t('Save','Speichern'));
    await wait('created',()=>text().includes('Lunch'));
    const created=posts().at(-1)?.body,start=new Date(created.start.replace(/^(....)(..)(..)T(..)(..)(..)Z$/,'$1-$2-$3T$4:$5:$6Z'));
    expect('event reminder, URL and named details saved',created.url==='https://example.test/meetings'&&created.reminderMinutes===15&&created.attributeChanges[0].label==='Guest pass');
    expect('a new event starts at 09:00 local and lasts an hour',created.action==='create'&&start.getHours()===9&&created.end>created.start,JSON.stringify(created));
    await press(t('+ Event','+ Termin'));
    await type(t('Event title','Titel des Termins'),'Community day');
    allDay().click();await settle();
    await type(t('Notes','Notizen'),'An example, with notes.');
    await open(t('Repeat','Wiederholen'));
    const weekly=await wait('weekly option',()=>[...document.querySelectorAll('dialog button')].find(el=>el.textContent.trim()===t('Weekly','Wöchentlich')));
    weekly.click();await settle();
    await press(t('Save','Speichern'));
    await wait('new all-day event',()=>text().includes('Community day'));
    const additional=posts().at(-1).body;
    expect('one day on screen encodes an exclusive next day and a weekly rule',additional.start===ymd(at(shift,0))&&additional.end===ymd(at(shift+1,0))&&additional.frequency==='WEEKLY'&&additional.notes==='An example, with notes.',JSON.stringify(additional));
    await open('Lunch');
    const remote=state.calendar.find(entry=>entry.title==='Lunch');
    remote.title='Lunch changed elsewhere';remote.tag='"5"';
    await type(t('Event title','Titel des Termins'),'My edit');
    await press(t('Save','Speichern'));
    expect('a concurrent change cannot be overwritten',text().includes(t('Discard changes and reload','Änderungen verwerfen und neu laden'))&&remote.title==='Lunch changed elsewhere');
    await press(t('Discard changes and reload','Änderungen verwerfen und neu laden'));
    await wait('newer entry',()=>text().includes('Lunch changed elsewhere'));
    if(errors.length)throw Error(errors.join(' '));
    sessionStorage.setItem('steps',JSON.stringify(steps));
    location.href='/contacts';
    return null;
  }

  if(dense){
    await wait('large address book',()=>text().includes('Sample 0000'));
    const drawer=document.querySelector('.xc-side');
    const mobile=matchMedia('(max-width:900px)').matches;
    const switches=()=>log.filter(r=>r.path==='switcher').length;
    const profile=drawer.querySelector('.xc-sidebar-profile');
    const escape=()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
    expect('normal navigation skips account discovery',switches()===0);
    if(mobile){document.querySelector('.xc-menu-toggle').click();await settle(250);}
    profile.click();
    const panel=await wait('saved accounts',()=>drawer.querySelector('#xc-other-accounts .xc-switcher-list'));
    expect('account menu fetches once and fits',switches()===1&&panel.textContent.includes('@sample')&&
      panel.getBoundingClientRect().right<=innerWidth&&panel.scrollWidth<=panel.clientWidth+1);
    escape();await settle();
    expect('Escape closes the menu and restores focus',document.activeElement===profile&&!drawer.querySelector('#xc-other-accounts'));
    profile.click();
    await wait('fresh account options',()=>switches()===2&&drawer.querySelector('#xc-other-accounts .xc-switcher-list'));
    drawer.querySelector('nav').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));
    await settle();
    expect('tapping outside closes only the popover',!drawer.querySelector('#xc-other-accounts')&&(!mobile||drawer.dataset.open==='true'));
    if(mobile){escape();await settle(250);}
    const portraits=()=>log.filter(r=>r.path.startsWith('contacts/photo/'));
    await wait('first page portraits',()=>portraits().length>=25);
    await settle();
    expect('only the first page loads portraits',portraits().length===25&&text().includes('Sample 0024')&&!text().includes('Sample 0025'));
    const arrows=main().querySelectorAll('.xc-list-page-stepper button');
    expect('the page controls fit on one row',arrows.length===2&&Math.abs(arrows[0].getBoundingClientRect().top-arrows[1].getBoundingClientRect().top)<2);
    fits('large address book');
    arrows[1].click();
    await wait('second page',()=>text().includes('Sample 0025')&&portraits().length>=50);
    expect('the second page replaces the first',!text().includes('Sample 0024')&&portraits().length===50);
    await type(t('Search','Suchen'),'local1999@');
    await wait('distant match',()=>text().includes('Sample 1999'));
    expect('search spans unloaded pages',!text().includes('Sample 0025')&&!main().querySelector('.xc-list-pages'));
    await type(t('Search','Suchen'),'');
    await wait('return to the address book',()=>!!main().querySelector('.xc-list-pages'));
    await settle();
    expect('loaded portraits can be reused',portraits().length===51);
    if(errors.length)throw Error(errors.join(' '));
    return steps;
  }
  const editContact=()=>press(t('Edit','Bearbeiten'));
  const closeCard=async()=>{history.back();await wait('contacts directory',()=>!!findControl(t('+ Contact','+ Kontakt')));await settle();};
  await wait('contacts loaded',()=>text().includes('Grace Hopper'));
  fits('contacts');
  expect('one number and email with +2 and no extended fields',text().includes('+2')&&text().includes('ada@example.test')&&text().includes('+1 2345')&&
    !text().includes('Field office')&&!text().includes('alternate@example.test')&&!text().includes('Analytical Engine'));
  await type(t('Search','Suchen'),'Bernoulli');
  await open('Ada Lovelace');
  expect('a read-only card appears first with labelled methods',!main().querySelector('input,textarea')&&text().includes('Field office')&&text().includes('alternate@example.test')&&text().includes('Analytical Engine'));
  fits('contact card');
  expect('the card replaces the address book heading',!main().querySelector('.xc-page-title').getClientRects().length);
  window.scrollTo(0,document.documentElement.scrollHeight);
  await settle();
  const navTop=document.querySelector('.xc-bottom')?.getBoundingClientRect().top??innerHeight;
  expect('last contact detail clears the bottom navigation',document.getElementById('xc-contact-card').getBoundingClientRect().bottom<=navTop+1);
  window.scrollTo(0,0);
  await editContact();
  await press(t('More details','Weitere Details'));
  await type(t('Phone label','Telefonbeschriftung'),'Laboratory');
  await type(t('Job title','Berufsbezeichnung'),'Writer');
  fits('expanded contact editor');
  await press(t('Save','Speichern'));
  await wait('contact preview returns',()=>text().includes('Writer')&&text().includes('Laboratory'));
  expect('partial edit preserves additional fields',!('attributeChanges' in posts().at(-1).body)&&text().includes('alternate@example.test'));
  await closeCard();
  expect('Back restores the previous filtered list',text().includes('Ada Lovelace')&&!text().includes('Grace Hopper'));
  expect('Back restores the address book heading',!!main().querySelector('.xc-page-title').getClientRects().length);
  await type(t('Search','Suchen'),'');
  await press(t('+ Contact','+ Kontakt'));
  await type(t('Full name','Vollständiger Name'),'Sofía Example');
  await type(t('Company','Firma'),'Studio');
  await type(t('Notes','Notizen'),'Call on Monday');
  await type(t('Email','E-Mail'),'sofia@example.test');
  await press(t('Save','Speichern'));
  await wait('contact created',()=>text().includes('Sofía Example'));
  expect('company, email and notes saved on the new card',posts().at(-1).body.notes==='Call on Monday'&&posts().at(-1).body.company==='Studio'&&!text().includes('Studio'));
  await type(t('Search','Suchen'),'sofia');
  expect('search ignores diacritics',text().includes('Sofía Example')&&!text().includes('Grace Hopper'));
  failNextLinks=true;
  await open('Sofía Example');
  await editContact();
  await press(t('Try again','Erneut versuchen'));
  await wait('link recovery',()=>findControl(t('Link to friend','Mit Freund verknüpfen')));
  expect('link errors recover without one request per friend',log.some(r=>r.path==='friends/contact-links')&&!log.some(r=>r.path.endsWith('/contact-link')));
  await type(t('Company','Firma'),'New Studio');
  await press(t('Save','Speichern'));
  await wait('updated',()=>text().includes('New Studio'));
  expect('updates leave unedited notes untouched',posts().at(-1).body.company==='New Studio'&&!('notes' in posts().at(-1).body));
  await editContact();
  await press(t('Delete','Löschen'));
  expect('contact deletion requires confirmation',text().includes(t('Delete this contact from all synced devices?','Diesen Kontakt von allen synchronisierten Geräten löschen?')));
  await press(t('Delete','Löschen'));
  await wait('deleted',()=>!text().includes('Sofía Example')&&!!findControl(t('+ Contact','+ Kontakt')));
  await type(t('Search','Suchen'),'');
  await open('Grace Hopper');
  await editContact();
  await press(t('Link to friend','Mit Freund verknüpfen'));
  expect('the picker explains itself',text().includes(t('Choose the friend this contact belongs to.','Wähle den Freund, zu dem dieser Kontakt gehört.')));
  await press('@alice');
  await wait('linked',()=>text().includes(t('Linked to friend @alice','Mit Freund @alice verknüpft')));
  const put=log.find(r=>r.method==='PUT');
  expect('link includes the selected card and applies only if available',put?.path===`friends/${alice}/contact-link/${book}`&&
    put.body.onlyIfAvailable&&put.body.name==='grace.vcf'&&(de?put.body.tag==='"1"':put.body.uid==='u-grace.vcf'),JSON.stringify(put));
  if(de)expect('hosted editor avoids loading the contact choices',
    !log.some(r=>r.method==='GET'&&r.path.endsWith('/contact-link/'+book)));
  fits('linked contact');
  await press(t('Cancel','Abbrechen'));
  await closeCard();
  await open('Grace Hopper');
  await editContact();
  await wait('reopened shows link',()=>text().includes(t('Linked to friend @alice','Mit Freund @alice verknüpft')));
  expect('reopening the contact shows its friend',!findControl(t('Link to friend','Mit Freund verknüpfen')));
  await press(t('Cancel','Abbrechen'));
  await closeCard();
  await open('Ada Lovelace');
  await editContact();
  await press(t('Link to friend','Mit Freund verknüpfen'));
  const taken=await wait('taken marker',()=>controls().find(el=>el.textContent.trim().startsWith('@alice ·')));
  expect('friends linked elsewhere are marked',taken.textContent.includes(t('linked elsewhere','anderswo verknüpft')));
  const puts=log.filter(r=>r.method==='PUT').length;
  taken.click();
  await wait('taken refusal',()=>text().includes(t('@alice is linked to another contact.','@alice ist mit einem anderen Kontakt verknüpft.')));
  expect('a friend’s link never moves silently',log.filter(r=>r.method==='PUT').length===puts&&state.links[alice]==='u-grace.vcf');
  await press(t('Cancel','Abbrechen'));
  await press(t('Cancel','Abbrechen'));
  await closeCard();
  await open('Grace Hopper');
  await editContact();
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
  sessionStorage.setItem('steps',JSON.stringify(steps));
  location.href='/contacts?dense=1';
  return null;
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
    // The scenario reloads into a second injected page. A production worker would
    // replace that fixture with the unmodified public shell on navigation.
    if(url.pathname==='/service-worker.js')return res.writeHead(404).end();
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
