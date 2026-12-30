// SPDX-License-Identifier: AGPL-3.0-only
// Start a local Expo web dev server on port 8137 before running this check.
// Only serves a loopback fixture in a disposable browser profile.
import {spawn,execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

async function exercise(windowless,version){
  const folder='12345678-1234-4234-8234-123456789012';
  const owner='12345678-1234-4234-8234-123456789019';
  const errors=[];
  window.addEventListener('error',event=>errors.push(String(event.error?.stack||event.message).slice(0,600)));
  window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason)));
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=42;
  const jpeg=canvas.toDataURL('image/jpeg').split(',')[1];
  const bytes=Uint8Array.from(atob(jpeg),x=>x.charCodeAt(0));
  const sha256=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const files=[0,1,2].map(n=>({id:folder.slice(0,-1)+(n+3),name:'Example '+n+'.jpg',size:bytes.length,sha256,libraryKind:'photos',created:Date.now()}));
  const expires=Date.now()+180000;
  const account={id:owner,profile:{username:'synthetic',givenName:'Sample',surname:'Account',hasPicture:false},passkeys:[],emails:[],canReceiveMail:true,canSendMail:true,mailbox:'test@example.invalid'};
  const mailId='98765432-5678-4123-8123-456789012345';
  const message={id:mailId,subject:'Synthetic delivery',preview:'A message preview',size:10,
    flags:['\\Seen'],from:'test@example.invalid',to:account.mailbox,received:1,folder:'Saved items',hasAttachments:false};
  const album={id:folder,name:'Album',size:bytes.length*3,kind:'photos'};
  const now=new Date(),date=[now.getFullYear(),now.getMonth()+1,now.getDate()].map(x=>String(x).padStart(2,'0')).join('');
  const tasks=['Pick up prints','Reserve a seat'].map((title,i)=>({title,completed:false,due:date,id:i+'.ics',tag:'"draft"'}));
  const applied=new Set(),posts=[],drafts=[];
  const draftId=crypto.randomUUID(),editedId=crypto.randomUUID();
  const book={calendar:[{id:'one.ics',title:'Dinner',start:date,tag:'"event"'}],contacts:[]};
  const changes=[];
  const iconUrl='/public/app-icons/'+folder+'?v=1234567890abcdef';
  const group={id:folder,name:'Sample group',enabled:true,developer:'Studio',
    apps:[{name:'Compass',iconUrl},{name:'Map',iconUrl:null}]};
  let groupChanges=0;
  let releasePreferences,preferenceChanges=0,preferenceLoads=0;
  let notificationChanges=0,notificationReads=0;
  let online=!sessionStorage.getItem('cold'),blocked=0,probes=0;
  Object.defineProperty(navigator,'onLine',{get:()=>online});
  const transport=window.fetch.bind(window);
  // A windowless WKWebView can throttle even 80 ms fixture polls to seconds.
  // Time the harness waits on the loopback host, leaving app timers alone.
  const delay=ms=>windowless?transport('/pause/'+ms,{cache:'no-store'}).then(response=>{
    if(response.status!==204)throw Error('Fixture delay failed');
  }):new Promise(resolve=>setTimeout(resolve,ms));
  window.fetch=async (url,options)=>{
    const target=new URL(url.url||url,location.origin);
    if(target.pathname+target.search===iconUrl){
      if(!online){blocked++;throw Error('offline artwork request');}
      return new Response(await new Promise(resolve=>canvas.toBlob(resolve)),{headers:{'content-type':'image/png'}});
    }
    if(!target.pathname.startsWith('/account/'))return transport(url,options);
    if(target.pathname==='/account/mail/send'){errors.push('Unexpected delivery attempt');throw Error('Delivery disabled');}
    if(!online){blocked++;throw Error('offline');}
    const path=target.pathname.slice(9);
    if(path==='tracked-items'&&target.search==='?view=notifications'){
      if(options.method==='POST'){
        const change=JSON.parse(options.body);
        if(change.owner!==owner||change.kind!=='friends'||change.enabled!==false||
          change.action!=='account-alert'||++notificationChanges!==1)throw Error('Incorrect notification preference');
      }else notificationReads++;
      return Response.json({owner,preferences:{friends:!notificationChanges,apps:true}});
    }
    if(path==='dav-accounts')return Response.json({entries:[{
      id:owner,kind:'caldav',component:'VTODO',label:'Reminders',enabled:true
    }]});
    if(path==='dav-accounts/'+owner+'/grants')return Response.json({apps:[{
      client:'sample',name:'Workshop',read:true,canRead:true,write:false,canWrite:false
    }]});
    if(path==='sign-in-groups'){
      if(options.method==='POST'){
        const change=JSON.parse(options.body);
        if(change.owner!==owner||change.id!==group.id||change.enabled!==false||++groupChanges!==1)
          throw Error('Incorrect group preference');
        group.enabled=false;
      }
      return Response.json({owner,groups:[group]});
    }
    if(path==='inbox/draft-sync'){
      const value=JSON.parse(options.body);drafts.push(value);
      const creating=drafts.length===1&&value.action==='create'&&!value.id&&value.text==='Unsent text';
      const replacing=drafts.length===2&&value.action==='update'&&value.id===draftId&&value.text==='Offline edit'&&value.operation!==drafts[0].operation;
      if(options.method!=='POST'||value.owner!==owner||!value.operation||(!creating&&!replacing)){
        errors.push('Incorrect mail replay');throw Error('Invalid draft');
      }
      return Response.json({owner,id:creating?draftId:editedId,operation:value.operation},{status:201});
    }
    const saved={...message,id:drafts.length>1?editedId:draftId,folder:'Drafts',subject:'Re: Synthetic delivery',preview:drafts.at(-1)?.text};
    if(path==='inbox'){
      const folder=target.searchParams.get('folder');
      const messages=folder==='Saved items'?[message]:folder==='Drafts'&&drafts.length?[saved]:[];
      return Response.json({folders:[{name:'INBOX',total:0,unread:0},{name:'Saved items',total:1,unread:0},{name:'Drafts',total:drafts.length?1:0,unread:0}],
        messages,total:messages.length,nextOffset:null});
    }
    if(path==='inbox/'+saved.id+'/view')return Response.json({...saved,text:saved.preview,attachments:[]});
    if(path==='inbox/'+mailId+'/view')return Response.json({...message,text:'Saved letter',attachments:[],
      address:'test@example.invalid',sender:{name:'Example sender'},badges:{verified:0,admin:0},
      formattedBody:{version:1,blocks:[
        {kind:'paragraph',runs:[{text:'Saved letter',bold:true}]},
        {kind:'action',runs:[{text:'Open invitation',href:'https://example.invalid/invite'}]},
      ]}});
    if(path==='calendar'||path==='contacts'){
      const items=book[path];
      if(options?.method==='POST'){
        const data=JSON.parse(options.body);
        if(data.owner!==owner||!data.operation||changes.some(e=>e.operation===data.operation))throw Error('Repeated change');
        changes.push(data);
        if(path==='contacts'){
          if(data.action!=='create'||data.title!=='Riley Offline'||data.phone!=='5550000')throw Error('Bad contact');
          items.push({id:data.operation+'.vcf',title:data.title,phone:data.phone,tag:'"created"'});
        }else{
          if(data.action!=='update'||data.id!==items[0].id||data.tag!=='"event"'||data.title!=='Family dinner')throw Error('Bad event');
          items[0]={...items[0],title:data.title,tag:'"updated"'};
        }
      }
      return Response.json({owner,items});
    }
    if(path==='reminders'){
      if(options?.method==='POST'){
        const data=JSON.parse(options.body),entry=tasks.find(t=>t.id===data.id);
        if(data.owner!==owner||!entry||data.action!=='update'||data.tag!=='"draft"'||
          !data.completed||!data.operation||applied.has(data.operation))return Response.json({error:'Invalid task.'},{status:412});
        applied.add(data.operation);
        entry.completed=true;
        entry.tag='"confirmed"';
        posts.push(data);
        if(data.receiptOnly)return Response.json({owner,operation:data.operation});
      }
      return Response.json({owner,items:tasks});
    }
    if(path==='support')return Response.json({requests:[{id:mailId,subject:'My ticket',reply:'Saved answer'}]});
    if(path==='mail/aliases')return Response.json({aliases:[],premium:false});
    if(path==='file-container-preferences'){
      if(options.method==='POST'){
        const change=JSON.parse(options.body);
        if(change.showAll!==false||++preferenceChanges!==1)throw Error('Incorrect preference change');
      }else if(++preferenceLoads===1){
        await new Promise(resolve=>{releasePreferences=resolve;});
        return Response.json({error:'Retry the test preference'},{status:503});
      }
      return Response.json({showAll:preferenceChanges===0,developerRecords:false});
    }
    if(path==='me'){probes++;return Response.json({account,sessionExpiresAt:expires});}
    if(path==='files'){
      const child=target.searchParams.get('folder')===folder;
      return Response.json({indexOwner:owner,files:child?files:[],folders:child?[]:[album],breadcrumbs:child?[album]:[],
        categories:{},total:3,limit:100000,used:bytes.length*3,secureFolders:true});
    }
    const file=files.find(f=>path==='files/'+f.id);
    if(file){
      if(target.searchParams.has('offlineDescriptor'))return Response.json({...file,owner,folder,previewKind:'photos',leaseExpiresAt:expires});
      if(target.search)return Response.json({preview:jpeg});
      return new Response(bytes);
    }
    return Response.json({accounts:[],entries:[],sources:[],friends:[],apps:[],events:[],items:[],ok:true,devices:[],requests:[],contacts:[],messages:[],folders:[],grants:[],collections:[],linked:[],sessions:[],outgoing:[],incoming:[],aliases:[],clients:[],total:0});
  };
  localStorage.setItem('authnjs.dashboard.onboarding.v1','complete');
  localStorage.setItem('authnjs.dashboard.lastRelease',version);
  const get=selector=>document.querySelector(selector);
  const wait=async(name,fn)=>{
    // On a cold development server the first bundle can take longer than a
    // screen update. Retain tight bounds for every subsequent interaction.
    for(let i=0;i<(name==='online grid'?375:120);i++){
      if(errors.length)throw Error(name+' '+errors.join(' '));
      const value=fn();
      if(value)return value;
      await delay(80);
    }
    throw Error(name+' | '+(get('.xc-main')?.innerText||document.body?.innerText).slice(0,950));
  };
  const button=text=>wait(text,()=>[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===text&&!el.disabled));
  async function visitSidebar(){
    const links=[...document.querySelectorAll('.xc-side nav a')].map(a=>a.pathname);
    if(links.length<14)throw Error('Missing sidebar entries');
    for(const path of links){
      const link=()=>get('.xc-side nav a[href="'+path+'"]');
      link().click();
      await wait(path,()=>link()?.matches('[aria-current="page"]')&&location.pathname===path&&get('.xc-main h1'));
      await delay(200);
      if(errors.length||!get('.xc-main h1'))throw Error(path+' '+errors.join(' '));
      if(path==='/calendar'){
        const reminder=await wait('first reminder while browsing',()=>checkbox(tasks[0].title));
        if(online&&navigator.locks&&!reminder.disabled)
          throw Error('A reminder was editable before its draft journal was available');
        if(!online)await wait('cached reminder ready',()=>checkbox(tasks[0].title)?.disabled===false);
      }
      if(path==='/mail'){
        const folderLink=()=>[...document.querySelectorAll('.xc-mail-folders button')].find(item=>item.textContent.includes('Saved items'));
        (await wait('saved folder',folderLink)).click();
        const open=await wait('custom folder message',()=>get('.xc-mail-row .xc-mail-open'));
        if(!open.textContent.includes(message.subject))throw Error('wrong mail summary');
        if(online){
          const selected=get('.xc-mail-selection input');
          selected.click();
          const move=await wait('selected mail action',()=>get('.xc-message-tools button[data-action="move"]'));
          if(move.getBoundingClientRect().width<44||get('.xc-message-tools [data-action="read"]')||
            !get('.xc-message-tools [data-action="unread"]'))throw Error('Incorrect mail action state');
          move.click();
          const options=await wait('folder picker',()=>get('dialog.xc-mail-options[open]'));
          if(!options.textContent.includes('Inbox')||options.textContent.includes('Drafts')||
             options.textContent.includes('Saved items'))throw Error('Invalid move destination');
          options.querySelector('button').click();
          await wait('folder picker dismissed',()=>!get('dialog.xc-mail-options[open]'));
          selected.click();
          await wait('selection cleared',()=>!get('.xc-message-tools'));
        }else if(get('.xc-mail-tick,.xc-mail-selection,.xc-message-tools'))throw Error('Offline mailbox is writable');
        open.click();
        await wait('formatted saved message',()=>get('.xc-mail-document strong')?.textContent==='Saved letter');
        const action=get('.xc-mail-document .xc-mail-link-row a');
        if(get('.xc-mail-byline')?.textContent!=='Example sender'||get('.xc-mail-byline [role="img"]')||
            action?.href!=='https://example.invalid/invite'||action.rel!=='noreferrer noopener'||
            !action.parentElement.textContent.includes('example.invalid'))
          throw Error('Wrong saved sender, badge or destination');
        (await button('Show plain text')).click();
        await wait('saved message',()=>get('.xc-mail-body')?.textContent==='Saved letter');
        if(!online){
          if(get('a[href^="/account/inbox/"]')||[...document.querySelectorAll('.xc-mail-reader-actions button')].some(b=>!['Reply','Forward'].includes(b.innerText.trim())))
            throw Error('offline message action');
          (await button('Reply')).click();
          const body=await wait('draft text',()=>get('.xc-compose-dialog[open] textarea'));
          if(!body.value.includes('Saved letter')||get('.xc-compose-dialog[open] button:not([type="button"])'))throw Error('Offline reply controls');
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(body),'value').set.call(body,'Unsent text');
          body.dispatchEvent(new Event('input',{bubbles:true}));
          await delay(80);
          (await button('Save draft')).click();
          await wait('saved reply',()=>has('Drafts on this device')&&!get('.xc-compose-dialog[open]'));
          if(blocked)throw Error('attempted to post offline mail');
        }
      }
      if(path==='/support'){
        await wait('support reply',()=>get('.xc-main').textContent.includes('Saved answer'));
        if(!online&&get('.xc-main textarea'))throw Error('offline support mutation');
      }
      if(path==='/settings'){
        const channel=label=>get('input[aria-label="'+label+'"]')||get('[aria-label="'+label+'"] input');
        const friend=()=>channel('Friend requests');
        const apps=()=>channel('Connected app changes');
        const control=await wait('notification settings',()=>friend()?.disabled===!online&&apps()&&friend());
        if(control.checked!==online||!apps().checked||apps().disabled!==!online||notificationReads!==1)
          throw Error('Incorrect notification state');
        if(online){
          control.click();
          await wait('saved notification preference',()=>notificationChanges===1&&friend()?.disabled===false&&!friend().checked);
        }
        const disclosure=await wait('collection access row',()=>[...document.querySelectorAll('.xc-main button')].find(el=>el.textContent==='App access'));
        if(online){
          disclosure.click();
          await wait('reminder access',()=>get('.xc-main fieldset legend')?.textContent==='Workshop');
          const [read,write]=document.querySelectorAll('.xc-main fieldset input');
          if(!read.checked||write.checked||!write.disabled||disclosure.getAttribute('aria-expanded')!=='true')
            throw Error('Wrong reminder permissions');
          disclosure.click();
        }else if(!disclosure.disabled||get('.xc-main fieldset legend'))throw Error('Live grants visible offline');
        const row=()=>get('.xc-container-setting-copy')?.parentElement;
        const preference=()=>row()?.querySelector('input');
        if(online){
          await wait('container preference pending',()=>releasePreferences&&row()?.getAttribute('aria-busy')==='true');
          if(preference())throw Error('An unknown preference must not display an off switch');
          releasePreferences();
          const retry=await wait('preference retry',()=>row()?.nextElementSibling?.querySelector('button'));
          if(preference())throw Error('A failed preference must not enable changes');
          retry.click();
          const ready=await wait('live container preference',()=>preference()?.disabled===false&&preference());
          if(!ready.checked)throw Error('Expected enabled container preference');
          ready.click();
          await wait('saved container preference',()=>preferenceChanges===1&&preference()?.disabled===false&&!preference().checked);
        }else{
          const saved=await wait('offline container preference',preference);
          if(saved.checked||!saved.disabled||preferenceChanges!==1||preferenceLoads!==2||blocked)
            throw Error('Incorrect saved container preference');
        }
        const groupToggle=()=>get('.xc-signin-groups input[role="switch"]');
        const members=()=>document.querySelectorAll('.xc-sg-icons button');
        const toggle=await wait('saved sign-in group',()=>groupToggle());
        await wait('saved group artwork',()=>get('.xc-sg-icons img[src^="data:"]')?.naturalWidth===42);
        if(toggle.checked!==online||toggle.disabled===online||members().length!==2)throw Error('Incorrect group selection state');
        const left=members()[1].getBoundingClientRect().left;
        const switchOffset=toggle.offsetTop;
        members()[0].click();
        await wait('member name',()=>get('.xc-sg-caption:not([hidden])')?.textContent==='Compass');
        if(members()[1].getBoundingClientRect().left!==left||toggle.offsetTop!==switchOffset)
          throw Error('Member icons or switch moved on selection');
        if(online){
          toggle.click();
          await wait('sign-in preference saved',()=>groupChanges===1&&!groupToggle().checked&&!groupToggle().disabled);
        }else if(groupChanges!==1||blocked)throw Error('Group change replayed or requested offline');
      }
      const body=get('.xc-main').innerText;
      if(/could not load|open this page while connected|something went wrong|unexpected error/i.test(body))throw Error(path+' '+body.slice(-440));
    }
  }
  const press=async name=>{
    (await wait(name,()=>[...document.querySelectorAll('.xc-main button,.xc-main [role="button"]')].find(el=>
      !el.disabled&&el.getAttribute('aria-disabled')!=='true'&&(el.getAttribute('aria-label')===name||el.textContent.trim()===name||['Dinner','Riley Offline'].includes(name)&&el.textContent.includes(name))))).click();
    await delay(130);
  };
  const write=async(label,text)=>{
    const el=await wait(label,()=>get('.xc-main input[aria-label="'+label+'"]'));
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,text);
    el.dispatchEvent(new Event('input',{bubbles:true}));
    await delay(100);
  };
  const has=text=>get('.xc-main')?.innerText.includes(text);
  const checkbox=title=>get('.xc-main [role="checkbox"][aria-label="'+title+'"]');
  const checked=title=>checkbox(title)?.getAttribute('aria-checked')==='true';
  const synced=()=>!get('.xc-main')?.textContent.includes('Waiting to sync');
  if(location.pathname==='/calendar'&&sessionStorage.getItem('drafts')){
    await wait('offline restart',()=>document.body?.innerText.includes('Offline ·'));
    await wait('restored reminders',()=>tasks.every(t=>checked(t.title))&&has('Family dinner')&&!synced());
    get('.xc-side nav a[href="/mail"]').click();
    await wait('local draft on restart',()=>has('Drafts on this device')&&has('Re: Synthetic delivery'));
    get('.xc-side nav a[href="/calendar"]').click();
    await wait('restored day after draft lookup',()=>tasks.every(t=>checked(t.title)));
    if(blocked)throw Error('Network attempt on cold start with offline reminders.');
    online=true;
    window.dispatchEvent(new Event('online'));
    await wait('replayed directory and task edits',()=>drafts.length===1&&posts.length===2&&changes.length===2&&synced()&&has('Family dinner')&&tasks.every(t=>checked(t.title)));
    if(!posts[0].receiptOnly||posts[1].receiptOnly)throw Error('Missing grouped reminder replay');
    if(location.pathname!=='/calendar'||applied.size!==2||posts[0].id===posts[1].id)throw Error('Lost selection or duplicate replay');
    online=false;
    window.dispatchEvent(new Event('offline'));
    await wait('checked state persists',()=>document.body?.innerText.includes('Offline ·')&&tasks.every(t=>checked(t.title))&&synced());
    get('.xc-side nav a[href="/contacts"]').click();
    await wait('restored contact',()=>has('Riley Offline')&&has('5550000')&&synced());
    get('.xc-side nav a[href="/mail"]').click();
    await wait('mailbox after sync',()=>has('Saved items'));
    await delay(220);
    if(has('Drafts on this device')||drafts.length!==1)throw Error('Acknowledged draft did not clear');
    (await button('Drafts')).click();
    (await wait('draft in saved mailbox',()=>get('.xc-mail-row .xc-mail-open'))).click();
    await wait('saved draft body available offline',()=>get('.xc-mail-body')?.textContent==='Unsent text');
    (await button('Edit draft')).click();
    const body=await wait('reopened draft text',()=>get('.xc-compose-dialog[open] textarea'));
    if(body.value!=='Unsent text')throw Error('Missing saved draft body');
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(body),'value').set.call(body,'Offline edit');
    body.dispatchEvent(new Event('input',{bubbles:true}));
    await delay(80);
    (await button('Save draft')).click();
    await wait('saved offline edit',()=>has('Drafts on this device')&&!get('.xc-compose-dialog[open]'));
    await wait('draft list refreshed',()=>get('.xc-mail-list')?.getAttribute('aria-busy')==='false');
    if(get('.xc-mail-row')||get('.xc-mail-list')?.parentElement?.querySelector('.xc-empty')||drafts.length!==1)
      throw Error('Edited draft still offered its stale copy, empty state or unintended replay');
    // Test only key presence in this disposable browser. The index may
    // already hide the old ID while its separate reader copy still exists.
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('xcenter-i-d-offline-music');
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    const cached=id=>new Promise((resolve,reject)=>{
      const key=owner+'/screen/inbox/'+id+'/view';
      const req=db.transaction('listings').objectStore('listings').count(key);
      req.onsuccess=()=>resolve(req.result===1);req.onerror=()=>reject(req.error);
    });
    try{
      if(!await cached(draftId))throw Error('Pending edit removed the last saved copy');
      online=true;
      window.dispatchEvent(new Event('online'));
      await wait('draft edit replayed',()=>drafts.length===2&&!has('Drafts on this device'));
      for(let i=0;i<80&&!await cached(editedId);i++)await delay(80);
      if(!await cached(editedId))throw Error('Replacement draft was not saved offline');
      if(await cached(draftId))throw Error('Superseded draft still available by its old ID');
      if(!await cached(mailId))throw Error('Unrelated message was removed');
    }finally{db.close();}
    if(blocked||errors.length)throw Error('Offline reminder errors '+blocked+' '+errors.join(' '));
    return;
  }
  if(online){
    await wait('online grid',()=>get('.xc-photo-tile img'));
    (await button('Select')).click();
    (await button('Select All')).click();
    (await wait('bulk keep',()=>get('button[aria-label="Keep downloaded"]:not([disabled])'))).click();
    await wait('all downloads',()=>document.querySelectorAll('.xc-photo-tile [aria-label="Downloaded"]').length===3);
    online=false;
    window.dispatchEvent(new Event('offline'));
  }
  await wait('offline banner',()=>document.body?.innerText.includes('Offline ·'));
  const tiles=()=>document.querySelectorAll('.xc-photo-tile');
  await wait('local grid',()=>tiles().length===3&&!tiles()[1].disabled);
  tiles()[1].click();
  await wait('offline slide',()=>get('.xc-photo-viewer img[src^="blob:"]')?.naturalWidth===42);
  get('.xc-photo-right').click();
  await wait('slide change',()=>get('.xc-photo-heading strong')?.textContent===files[2].name);
  if(get('.xc-photo-danger')||blocked)throw Error('offline requests or write controls '+blocked);
  if(!sessionStorage.getItem('cold')){
    sessionStorage.setItem('cold','1');
    location.reload();
    return new Promise(()=>{});
  }
  const before=probes;
  online=true;
  window.dispatchEvent(new Event('online'));
  await wait('reconnect',()=>probes>before&&!document.body?.innerText.includes('Offline ·'));
  await delay(450);
  if(!location.href.endsWith('/files?folder='+folder)||get('.xc-photo-heading strong')?.textContent!==files[2].name)throw Error('lost route or selection');
  get('.xc-photo-viewer button[aria-label="Back"]').click();
  // A tab persisting a draft must not prevent the Calendar from loading
  // reminders for the next offline visit, even after the user moves on.
  if(navigator.locks)await navigator.locks.request('pending-reminders-v1'+owner,visitSidebar);
  else await visitSidebar();
  online=false;
  window.dispatchEvent(new Event('offline'));
  await wait('offline again',()=>document.body?.innerText.includes('Offline ·'));
  await visitSidebar();
  get('.xc-side nav a[href="/contacts"]').click();
  await press('+ Contact');
  await write('Full name','Riley Offline');
  await write('Phone','5550000');
  await press('Save');
  await wait('saved contact',()=>has('Riley Offline')&&!synced());
  await press('Riley Offline');
  await press('Edit');
  if(has('Link to friend'))throw Error('Offline access to online links');
  await press('Cancel');
  await wait('contact details',()=>!!get('#xc-contact-card'));
  history.back();
  await wait('contacts',()=>!get('#xc-contact-card'));
  // Open the cached event before its local mutations are known. A concurrent
  // tab can hold this lock while persisting a draft or replaying an edit.
  const openDinner=async()=>{
    get('.xc-side nav a[href="/calendar"]').click();
    await press('Dinner');
    if(navigator.locks&&get('.xc-main input[aria-label="Event title"]'))
      throw Error('Event was editable before its draft journal was available');
  };
  if(navigator.locks)await navigator.locks.request('pending-calendar-v1'+owner,openDinner);
  else await openDinner();
  await write('Event title','Family dinner');
  await press('Save');
  await wait('saved event',()=>has('Family dinner')&&!synced());
  for(const {title} of tasks){
    const toggle=await wait('cached checkbox '+title,()=>{
      const el=checkbox(title);
      return el&&!el.disabled&&el.getAttribute('aria-disabled')!=='true'&&el;
    });
    toggle.click();
    await wait('offline check '+title,()=>checked(title)&&!synced());
  }
  if(blocked||posts.length||changes.length)throw Error('Uncached account requests '+blocked);
  sessionStorage.setItem('drafts','1');
  location.reload();
  return new Promise(()=>{});
}

const {version}=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
const result=Promise.withResolvers();
const server=createServer(async(req,res)=>{
  try{
    const pause=/^\/pause\/([0-9]{1,3})$/.exec(req.url);
    if(pause)return setTimeout(()=>res.writeHead(204,{'cache-control':'no-store'}).end(),Number(pause[1]));
    if(req.url==='/result'){
      let message='';
      for await(const part of req)message+=part;
      if(message==='ok')result.resolve();else result.reject(Error(message));
      return res.end();
    }
    const url=new URL(req.url,'http://127.0.0.1:8137');
    if(url.origin!=='http://127.0.0.1:8137')return res.writeHead(400).end();
    if(url.pathname==='/assets/branding/xcenter-id-icon.svg'){
      res.setHeader('content-type','image/svg+xml');
      return res.end(await readFile(new URL('../public/assets/branding/xcenter-id-icon.svg',import.meta.url)));
    }
    // The test injects a second script on reload. Test actual shell caching
    // separately with the unmodified signed export in capture-release-web.py.
    if(url.pathname==='/service-worker.js')return res.writeHead(404).end();
    const page=url.pathname==='/files'||url.pathname==='/calendar';
    const upstream=await fetch(page?url.origin:url,{redirect:'error'});
    res.setHeader('content-type',upstream.headers.get('content-type')||'application/octet-stream');
    if(!page)return res.end(Buffer.from(await upstream.arrayBuffer()));
    const script='<script>const post=body=>fetch("/result",{method:"POST",body});('+exercise+')('+Boolean(store)+','+JSON.stringify(version)+').then(()=>post("ok"),error=>post(String(error)))</script>';
    res.end((await upstream.text()).replace('</head>',()=>script+'</head>'));
  }catch{res.writeHead(502).end();}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const profile=await mkdtemp(join(tmpdir(),'xid-reconnect-'));
const store=process.argv.find(arg=>arg.startsWith('--webkit='))?.slice(9);
if(store!==undefined&&!['isolated','temporary'].includes(store))throw Error('Use --webkit=temporary or --webkit=isolated');
const testID=store==='isolated'?randomUUID():undefined;
const label=store?'WebKit ('+store+')':'Chrome';
const pageURL='http://127.0.0.1:'+server.address().port+'/files?folder=12345678-1234-4234-8234-123456789012';
const swift=['swift','-module-cache-path',process.env.SWIFT_MODULECACHE_PATH||join(profile,'modules'),
    fileURLToPath(new URL('./reconnect-webkit.swift',import.meta.url))];
const browser=store?spawn('xcrun',[...swift,pageURL,testID??'temporary'],
  {stdio:['pipe','inherit','inherit']}):
  spawn(process.env.CHROME_BIN??(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),
    ['--headless','--no-first-run','--disable-background-networking','--use-mock-keychain','--user-data-dir='+profile,pageURL],{stdio:'ignore'});
browser.once('error',result.reject);
browser.once('exit',code=>result.reject(Error(label+' quit before returning a result ('+code+')')));
browser.stdin?.on('error',result.reject);
const timer=setTimeout(()=>result.reject(Error(label+' timeout')),store?190000:55000);
try{
  await result.promise;
}finally{
  clearTimeout(timer);
  if(store)browser.stdin.end('q');
  else browser.kill();
  server.close();
  server.closeAllConnections();
  const exitTimer=setTimeout(()=>browser.kill(),12000);
  try{
    if(browser.exitCode===null&&!browser.signalCode&&browser.pid)await once(browser,'exit');
  }finally{
    clearTimeout(exitTimer);
    try{
      if(testID&&browser.pid)execFileSync('xcrun',[...swift,'--cleanup',testID],{timeout:20000,stdio:'inherit'});
    }finally{
      await rm(profile,{recursive:true,force:true,maxRetries:3});
    }
  }
}
if(store&&browser.exitCode!==0)throw Error('Isolated WebKit session did not shut down cleanly');
console.log(label+' passed mounted dashboard bulk download, offline photo paging, cold start, reconnect, custom mailbox, saved sign-in groups and icons, sidebar navigation and offline calendar, contact, reminder and mail draft replay after restart.');
