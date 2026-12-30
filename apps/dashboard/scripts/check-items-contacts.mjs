// SPDX-License-Identifier: AGPL-3.0-only
// Start a local Expo web dev server on port 8137 before running this check.
// Exercises /items (Mark as here, history, offline read-only) and friend
// contact linking with one address book. Loopback fixture, disposable profile,
// external hosts unresolvable.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

async function exercise(){
  const owner='12345678-1234-4234-8234-123456789019';
  const alice='22345678-1234-4234-8234-123456789011';
  const bob='22345678-1234-4234-8234-123456789012';
  const personal='32345678-1234-4234-8234-123456789011';
  const work='32345678-1234-4234-8234-123456789012';
  const keys='42345678-1234-4234-8234-123456789011';
  const bike='42345678-1234-4234-8234-123456789012';
  const here=[45.4642,9.19];
  const errors=[],log=[],steps=[];
  let firstShares=true;
  window.addEventListener('error',event=>errors.push(String(event.error?.stack||event.message).slice(0,600)));
  window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason?.stack||event.reason).slice(0,600)));
  const expires=Date.now()+180000;
  const account={id:owner,profile:{username:'synthetic',givenName:'Sample',surname:'Account',hasPicture:false},passkeys:[],emails:[]};
  const now=Date.now();
  const items=[
    {id:keys,client:'@dashboard',revision:3,updated:now-60000,actor:'@dashboard',
      data:{name:'Keys',icon:'key',battery:80,location:{latitude:41.9,longitude:12.5},fields:[{label:'Locked',icon:'key',value:true}]}},
    {id:'52345678-1234-4234-8234-123456789011',client:'@dashboard',revision:1,updated:now-120000,actor:'@dashboard',from:'alice',
      data:{name:'Alice umbrella',icon:'bag',battery:null,location:{latitude:48.85,longitude:2.35},fields:[]}},
  ];
  const history={[bike]:[]};
  let emptyBook=false,failOnce=false,link=null,geo=0,geoMode='allow',online=true,blocked=0;
  const contacts=[{name:'ada.vcf',uid:'u-ada',label:'Ada Lovelace',ambiguous:false},{name:'grace.vcf',uid:'u-grace',label:'Grace Hopper',ambiguous:false},
    {name:'dup-1.vcf',uid:'u-dup',label:'Duplicate Person',ambiguous:true},{name:'dup-2.vcf',uid:'u-dup',label:'Duplicate Twin',ambiguous:true}];
  Object.defineProperty(navigator,'onLine',{get:()=>online});
  Object.defineProperty(navigator,'geolocation',{value:{getCurrentPosition(ok,fail){
    geo++;
    setTimeout(()=>geoMode==='deny'?fail({code:1,message:'denied'}):ok({coords:{latitude:here[0],longitude:here[1]}}),30);
  }}});
  Object.defineProperty(window,'Notification',{value:{permission:'granted',requestPermission:async()=>'granted'}});
  const transport=window.fetch.bind(window);
  window.fetch=async (url,options={})=>{
    const target=new URL(url.url||url,location.origin);
    if(!target.pathname.startsWith('/account/'))return transport(url,options);
    if(!online){blocked++;throw Error('offline');}
    const path=target.pathname.slice(9),method=options.method??'GET';
    const body=options.body?JSON.parse(options.body):undefined;
    log.push({method,path,search:target.search,body});
    if(path==='file-container-preferences')return Response.json({showAll:true,developerRecords:false});
    if(path==='me')return Response.json({account,sessionExpiresAt:expires});
    if(path==='tracked-items'){
      if(method==='GET'&&target.searchParams.has('id'))return Response.json({history:history[target.searchParams.get('id')]??[]});
      if(method==='GET')return Response.json({events:[],pushKey:'',items,apps:[],friends:[{id:alice,name:'alice'}],grants:[]});
      const row=items.find(item=>item.id===body?.id);
      if(body?.action==='alerts')row.alerts={mode:body.mode,low:+body.low,left_count:body.mode==='once'?1:-1,until_ms:0,seen:row.revision};
      if(body?.action==='share')row.sharedWith=body.enabled?[body.friend]:[];
      if(body?.action==='remove'){
        if(!row||row.from||row.revision!==body.revision)return Response.json({error:'Item changed'},{status:409});
        items.splice(items.indexOf(row),1);
        return Response.json({removed:row.id});
      }
      if(body?.action==='save'){
        const existing=items.find(item=>item.id===body.id);
        if(existing){
          if(existing.revision!==body.revision)return Response.json({error:'Stale revision'},{status:409});
          history[existing.id].unshift(structuredClone(existing));
          Object.assign(existing,{revision:existing.revision+1,updated:Date.now(),data:{...existing.data,...body.data}});
          return Response.json({id:existing.id,revision:existing.revision});
        }
        items.push({id:bike,photo:body.photo,client:'@dashboard',revision:1,updated:Date.now(),actor:'@dashboard',data:body.data});
        return Response.json({id:bike,revision:1},{status:201});
      }
      return Response.json({ok:true});
    }
    if(path==='friends')return Response.json({friends:[{id:alice,username:'alice'},{id:bob,username:'bob'},
      ...Array.from({length:198},(_,n)=>({id:'person-'+n,username:'sample.'+(n+3)}))],requests:[]});
    if(path==='files/shared'&&firstShares){firstShares=false;return Response.json({error:'Unavailable'},{status:503});}
    const contact=/^friends\/([0-9a-f-]{36})\/contact-link(?:\/([0-9a-f-]{36}))?$/.exec(path);
    if(contact){
      const [,friend,book]=contact;
      if(!book&&method==='GET')return Response.json({collections:[{id:personal,label:'Personal'},{id:work,label:'Work'}],
        link:link?.friend===friend?{collection:link.collection,uid:link.uid}:null});
      if(!book&&method==='DELETE'){if(link?.friend===friend)link=null;return Response.json({ok:true});}
      if(book!==personal)return Response.json({error:'Address book unavailable.'},{status:404});
      if(method==='GET'){
        if(failOnce){failOnce=false;return Response.json({error:'Unavailable'},{status:503});}
        return Response.json({contacts:emptyBook?[]:contacts,truncated:false});
      }
      if(method==='PUT'){
        const chosen=contacts.find(c=>c.uid===body.uid&&c.name===body.name&&!c.ambiguous);
        if(!chosen)return Response.json({error:'Choose an unambiguous contact from the current address book.'},{status:409});
        link={friend,collection:book,uid:chosen.uid};
        return Response.json({ok:true});
      }
    }
    return Response.json({accounts:[],entries:[],sources:[],friends:[],apps:[],events:[],items:[],ok:true,devices:[],requests:[],contacts:[],messages:[],folders:[],grants:[],collections:[],linked:[],sessions:[],outgoing:[],incoming:[],aliases:[],clients:[],total:0});
  };
  localStorage.setItem('authnjs.dashboard.onboarding.v1','complete');
  localStorage.setItem('authnjs.dashboard.lastRelease','99.0.0');

  const get=selector=>document.querySelector(selector);
  const main=()=>get('.xc-main');
  const text=()=>main()?.innerText??'';
  const wait=async(name,fn,tries=120)=>{
    for(let i=0;i<tries;i++){
      if(errors.length)throw Error(name+' · '+errors.join(' '));
      const value=fn();
      if(value)return value;
      await new Promise(resolve=>setTimeout(resolve,80));
    }
    throw Error(name+' | '+text().slice(0,600));
  };
  const settle=(ms=250)=>new Promise(resolve=>setTimeout(resolve,ms));
  const controls=()=>[...(main()?.querySelectorAll('button,[role="button"]')??[])];
  const label=el=>el.textContent.replace(/[\uE000-\uF8FF\u{F0000}-\u{FFFFD}]/gu,'').trim();
  const findControl=name=>controls().find(el=>label(el)===name||el.getAttribute('aria-label')===name);
  const enabled=el=>el&&!el.disabled&&el.getAttribute('aria-disabled')!=='true';
  const press=async label=>{const el=await wait('control '+label,()=>{const c=findControl(label);return enabled(c)&&c;});el.click();await settle();};
  const type=async(label,value)=>{
    const input=await wait('input '+label,()=>main()?.querySelector('input[aria-label="'+label+'"]'));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
    input.dispatchEvent(new Event('input',{bubbles:true}));
    await settle(60);
  };
  const expect=(name,condition,detail='')=>{if(!condition)throw Error('FAILED '+name+(detail?' · '+detail:''));steps.push(name);};
  const map=()=>main()?.querySelector('[data-testid="item-map"]');
  const located=()=>map()?.querySelector('[data-testid="item-pin-draft"]');
  const pin=id=>map()?.querySelector('[data-testid="item-pin-'+id+'"]');
  const dialog=async name=>{
    const button=await wait('dialog '+name,()=>[...document.querySelectorAll('dialog button')].find(el=>el.textContent.trim()===name));
    button.click();await settle();
  };
  const toggle=async name=>{
    const el=await wait('switch '+name,()=>main()?.querySelector('input[aria-label="'+name+'"],[role="switch"][aria-label="'+name+'"]'));
    el.click();await settle();
  };
  const lastWrite=()=>log.filter(r=>r.method!=='GET').at(-1);

  // Items page, online.
  await wait('items heading',()=>location.pathname==='/items'&&/Tracked items/.test(get('.xc-main h1')?.textContent??''));
  await wait('item list',()=>text().includes('Keys'));
  expect('own and shared items listed',text().includes('Keys')&&text().includes('Shared by @alice'));
  const cards=()=>[...main().querySelectorAll('[role="heading"],h2,h3')].map(el=>el.textContent.trim());
  expect('items page uses separate sections',!cards().includes('Account notifications')&&['Your items','Shared with you'].every(name=>cards().includes(name))&&
    cards().filter(name=>name==='Tracked items').length<=1,cards().join(' | '));
  const yours=[...main().querySelectorAll('[role="heading"],h2,h3')].find(el=>el.textContent.trim()==='Shared with you');
  expect('friend items sit under Shared with you',yours?.parentElement?.parentElement?.innerText.includes('Alice umbrella')&&!yours.parentElement.parentElement.innerText.includes('Keys'));
  expect('battery shows as a labelled badge',!!main().querySelector('[aria-label="Battery · 80%"]'));
  const shared=controls().find(el=>el.textContent.includes('Alice umbrella'));
  shared?.click();await settle();
  expect('shared item has no edit controls',!!findControl('All items')&&!findControl('Item options')&&!findControl('Mark as here'));
  await press('All items');
  await wait('map pins',()=>pin(keys)&&pin(items[1].id));
  expect('one shared map',main().querySelectorAll('[data-testid="item-map"]').length===1);
  pin(keys).click();await settle();
  expect('pin opens details without duplicate rows',text().includes('Locked')&&!!findControl('Item options')&&!text().includes('Your items'));
  const detail=get('[data-testid="item-details"]').innerText;
  await press('All items');
  controls().find(el=>el.textContent.includes('Keys'))?.click();await settle();
  expect('row and pin open identical details',detail===get('[data-testid="item-details"]').innerText);
  await press('Sharing');
  await toggle('@alice');
  expect('sharing uses the selected item and friend',lastWrite().body.id===keys&&lastWrite().body.friend===alice);
  expect('alerts start compact',!text().includes('Item updates'));
  await toggle('Notifications');
  await wait('picker visible',()=>text().includes('Item updates'));
  controls().find(el=>el.textContent.includes('Item updates')).click();await settle();
  await dialog('3 hours');
  expect('picker saves the requested time',lastWrite().body.mode==='hours3');
  await toggle('Notifications');
  expect('disabling notifications collapses controls',!text().includes('Item updates'));
  await press('All items');

  await press('Add item');
  await type('Item name','Bike');
  await press('bicycle');
  const canvas=document.createElement('canvas');
  canvas.width=48;canvas.height=48;
  const context=canvas.getContext('2d');
  context.fillStyle='#386adb';context.fillRect(0,0,48,48);
  const jpeg=await new Promise(r=>canvas.toBlob(r,'image/jpeg'));
  const realClick=HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click=function(){
    if(this.type!=='file')return realClick.call(this);
    const files=new DataTransfer();
    files.items.add(new File([jpeg],'bike.jpg',{type:'image/jpeg'}));
    this.files=files.files;this.dispatchEvent(new Event('change'));
  };
  await press('Choose item photo');
  HTMLInputElement.prototype.click=realClick;
  await wait('photo preview',()=>findControl('Use icon instead'));
  expect('battery is reported by apps',!main().querySelector('input[aria-label="Battery (%)"]'));
  await press('Mark as here');
  await wait('location prompt',()=>text().includes('Use your current location?'));
  expect('Mark as here asks before locating',geo===0);
  await press('Cancel');
  expect('cancel closes prompt without locating',!text().includes('Use your current location?')&&geo===0&&!located());
  await press('Mark as here');
  await press('Use current location');
  await wait('point after locating',()=>located());
  expect('one foreground location request',geo===1,'calls '+geo);
  expect('map appears immediately',!!map());
  expect('map shows located point',!!located());
  await press('Save');
  await wait('bike saved',()=>!findControl('Save')&&text().includes('Bike'));
  const created=log.find(r=>r.method==='POST'&&r.body?.action==='save');
  expect('save publishes name, icon and point without a manual battery',created&&!created.body.id&&created.body.data.name==='Bike'&&created.body.data.icon==='bicycle'&&
    created.body.data.battery==null&&created.body.data.location?.latitude===here[0]&&created.body.data.location?.longitude===here[1],JSON.stringify(created?.body));

  // Update: denied location keeps the old point, then clear it.
  await wait('bike expanded',()=>findControl('Item options')&&pin(bike));
  expect('new photo appears on map',created.body.photo.startsWith('/9j/')&&!!pin(bike).querySelector('img'));
  await press('Item options');
  await dialog('Edit item');
  geoMode='deny';
  await press('Mark as here');
  await press('Use current location');
  await wait('denied message',()=>text().includes('Could not get your location'));
  expect('denied location keeps previous point',geo===2&&!!located());
  await press('Clear location');
  expect('clear removes point from draft',!located()&&!findControl('Clear location'));
  await press('Save');
  await wait('update saved',()=>!findControl('Save'));
  const updated=lastWrite();
  expect('update sends id, revision and null location',updated.body.action==='save'&&updated.body.id===bike&&updated.body.revision===1&&updated.body.data.location===null,JSON.stringify(updated.body));
  await press('History');
  await wait('history entry',()=>log.some(r=>r.path==='tracked-items'&&r.search.includes('id='+bike))&&!pin(bike)&&!!pin(keys)&&text().split('Bike').length>2);
  expect('history keeps earlier located revision',history[bike][0].data.location?.latitude===here[0]);

  await press('Item options');await dialog('Remove item');await dialog('Cancel');
  expect('cancel does not remove',items.some(item=>item.id===bike)&&!log.some(req=>req.body?.action==='remove'));
  await press('Item options');await dialog('Remove item');await dialog('Remove item');
  await wait('removed',()=>findControl('Add item')&&!text().includes('Bike'));
  expect('remove includes current revision',lastWrite().body.id===bike&&lastWrite().body.revision===2&&!!pin(keys));
  // Offline: cached own items, read-only, no friend locations, no map requests.
  const before=log.length;
  online=false;
  window.dispatchEvent(new Event('offline'));
  await wait('offline banner',()=>document.body.innerText.includes('Offline ·'));
  await wait('offline items',()=>text().includes('Keys'));
  expect('offline hides Add item',!findControl('Add item'));
  expect('offline omits shared friend item',!text().includes('Alice umbrella'));
  controls().find(el=>el.textContent.includes('Keys'))?.click();await settle();
  expect('offline shows coordinates as text only',text().includes('41.9,12.5')&&!map()&&!text().includes('Open in Maps')&&!findControl('Item options'));
  expect('offline made no account requests',blocked===0&&log.length===before,'blocked '+blocked);
  online=true;
  window.dispatchEvent(new Event('online'));
  await wait('back online',()=>!document.body.innerText.includes('Offline ·')&&findControl('Item options'));
  expect('reconnection keeps selected item open',get('[data-testid="item-details"]').innerText.includes('Keys')&&!!pin(keys));
  await press('All items');
  expect('list actions restored',!!findControl('Add item'));

  // Friends: contact linking uses one address book only.
  get('.xc-side nav a[href="/friends"]').click();
  await wait('friends page',()=>location.pathname==='/friends'&&text().includes('@alice'));
  const linkButtons=()=>controls().filter(el=>label(el)==='Link to X-Center contact');
  await wait('link buttons',()=>linkButtons().length===25);
  expect('first page bounds visible controls even if a different list fails',!!findControl('Try again')&&!text().includes('@sample.200'));
  await press('Try again');
  await wait('shares recovered',()=>!findControl('Try again')&&text().includes('No files have been shared with you.'));
  await type('Search friends','@Sample.200');
  await wait('last friend',()=>linkButtons().length===1&&text().includes('@sample.200'));
  const search=main().querySelector('.xc-contact-search');
  expect('friends filter searches every page with one inline search field',getComputedStyle(search).flexDirection==='row'&&search.scrollWidth<=search.clientWidth+1);
  await type('Search friends','');
  await wait('first friend page',()=>linkButtons().length===25);
  linkButtons()[0].click();
  await wait('contacts listed',()=>findControl('Ada Lovelace'));
  expect('only the first address book is read',log.some(r=>r.path.endsWith('/contact-link/'+personal))&&!log.some(r=>r.path.endsWith('/contact-link/'+work)));
  expect('names the address book in use',text().includes('Choosing from your “Personal” address book. Other address books aren’t used for friend links.'));
  const dup=controls().find(el=>el.textContent.startsWith('Duplicate Person'));
  expect('duplicate identifiers are disabled and labeled',dup?.disabled&&dup.textContent.includes('Duplicate identifier'));
  await press('Grace Hopper');
  await wait('linked',()=>text().includes('Contact linked'));
  const put=log.find(r=>r.method==='PUT');
  expect('link sends the chosen contact to the first book',put?.path===`friends/${alice}/contact-link/${personal}`&&put.body.uid==='u-grace'&&put.body.name==='grace.vcf',JSON.stringify(put));
  expect('linked contact marked pressed',findControl('Grace Hopper')?.getAttribute('aria-pressed')==='true');
  await press('Unlink contact');
  await wait('unlinked',()=>!text().includes('Contact linked'));
  expect('unlink deletes the link',log.some(r=>r.method==='DELETE'&&r.path===`friends/${alice}/contact-link`));
  await press('Close contacts');
  emptyBook=true;
  await wait('bob link',()=>linkButtons().length===25);
  linkButtons()[1].click();
  await wait('empty book message',()=>text().includes('No contacts available. Sync a contact through Internet Accounts first.'));
  expect('empty address book explains Internet Accounts',true);
  await press('Close contacts');
  emptyBook=false;
  contacts.push(...Array.from({length:1995},(_,i)=>({name:i+'.vcf',label:'Example '+i,uid:String(i)})),
    {name:'final.vcf',uid:'last',label:'Zoë Example'});
  failOnce=true;
  linkButtons()[1].click();
  await press('Try again');
  const sheet=await wait('contact sheet with search',()=>main().querySelector('dialog[open]:has(input[type="search"])'));
  expect('2,000 contacts have bounded rows',sheet.querySelectorAll('.xc-contact-choice').length===25&&
    sheet.scrollWidth<=sheet.clientWidth+1&&sheet.getBoundingClientRect().bottom<=innerHeight+1);
  await type('Search','zoe');
  await press('Zoë Example');
  await wait('last choice selected',()=>findControl('Zoë Example')?.getAttribute('aria-pressed')==='true');
  expect('retry and accent-insensitive search reach last contact',link?.uid==='last'&&
    log.some(r=>r.search==='?view=picker'&&r.path.endsWith('/contact-link/'+personal)));
  await press('Close contacts');
  expect('private choices removed after closing',!main().querySelector('.xc-contact-choice'));
  if(errors.length)throw Error(errors.join(' '));
  return steps;
}

const result=Promise.withResolvers();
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
    const page=url.pathname==='/items';
    const upstream=await fetch(page?url.origin:url,{redirect:'error'});
    res.setHeader('content-type',upstream.headers.get('content-type')||'application/octet-stream');
    if(!page)return res.end(Buffer.from(await upstream.arrayBuffer()));
    const script='<script>const post=body=>fetch("/result",{method:"POST",body});('+exercise+')().then(steps=>post("ok "+JSON.stringify(steps)),error=>post(String(error)))</script>';
    res.end((await upstream.text()).replace('</head>',()=>script+'</head>'));
  }catch{res.writeHead(502).end();}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const profile=await mkdtemp(join(tmpdir(),'xid-items-'));
const chrome=spawn(process.env.CHROME_BIN??(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),
  ['--headless','--no-first-run','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--user-data-dir='+profile,'http://127.0.0.1:'+server.address().port+'/items'],{stdio:'ignore'});
chrome.once('error',result.reject);
const timer=setTimeout(()=>result.reject(Error('Browser timeout')),90000);
try{
  const steps=await result.promise;
  for(const step of steps)console.log('ok · '+step);
  console.log('Chrome passed /items location capture, history, offline read-only view and single-address-book contact linking.');
}finally{
  clearTimeout(timer);
  chrome.kill();
  server.close();
  server.closeAllConnections();
  if(chrome.exitCode===null&&chrome.pid)await once(chrome,'exit');
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}
