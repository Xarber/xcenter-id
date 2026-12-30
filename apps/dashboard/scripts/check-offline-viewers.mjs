// SPDX-License-Identifier: AGPL-3.0-only
// Start a local Expo web dev server on port 8137 before running this check.
// Only serves a loopback fixture in a disposable browser profile.
// Downloads a spreadsheet library or animated GLB (--model) while connected,
// records the viewer output and requires the same interactions offline.
import {spawn} from 'node:child_process';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';

async function animatedModel(){
  const {previewModel}=await import('../../../services/api/model-library.mjs');
  const mesh={
    asset:{version:'2.0'},buffers:[{byteLength:68}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:8},{buffer:0,byteOffset:44,byteLength:24}],
    accessors:[{bufferView:0,componentType:5126,count:3,type:'VEC3'},{bufferView:1,componentType:5126,count:2,type:'SCALAR'},{bufferView:2,componentType:5126,count:2,type:'VEC3'}],
    scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],
    materials:[{pbrMetallicRoughness:{baseColorFactor:[1,0,0,.8]}}],
    animations:[{samplers:[{input:1,output:2}],channels:[{sampler:0,target:{node:0,path:'translation'}}]}],
  };
  const json=JSON.stringify(mesh),data=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4,' '));
  const binary=Buffer.alloc(68),header=Buffer.alloc(20),chunk=Buffer.alloc(8);
  [0,0,0,1,0,0,0,1,0,0,1,0,0,0,1,0,0].forEach((value,i)=>binary.writeFloatLE(value,i*4));
  header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+data.length+binary.length,8);
  header.writeUInt32LE(data.length,12);header.write('JSON',16);
  chunk.writeUInt32LE(binary.length);chunk.write('BIN\0',4);
  const bytes=Buffer.concat([header,data,chunk,binary]);
  return {bytes:[...bytes],geometry:previewModel(bytes,'animation.glb')};
}

const model=process.argv.includes('--model')?await animatedModel():null;

async function exercise(model){
  const folder='12345678-1234-4234-8234-123456789012';
  const owner='12345678-1234-4234-8234-123456789019';
  const errors=[];
  window.addEventListener('error',event=>errors.push(String(event.error?.stack||event.message).slice(0,600)));
  window.addEventListener('unhandledrejection',event=>errors.push(String(event.reason)));
  const encode=text=>new TextEncoder().encode(text);
  const digest=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const csv='name,note\n"Ann","said ""hi"", left"\nBob\n';
  const kind=model?'models':'spreadsheets';
  const fixtures=model?[{id:folder.slice(0,-1)+'5',name:'animation.glb',bytes:new Uint8Array(model.bytes)}]:[
    {id:folder.slice(0,-1)+'3',name:'book.xlsx',bytes:encode('synthetic workbook bytes')},
    {id:folder.slice(0,-1)+'4',name:'people.csv',bytes:encode(csv)},
  ];
  for(const item of fixtures)Object.assign(item,{size:item.bytes.length,sha256:await digest(item.bytes),libraryKind:kind,created:Date.now()});
  const files=fixtures.map(({bytes,...file})=>file);
  const pages=model?{'animation.glb':[model.geometry]}:{
    'book.xlsx':[{sheets:['Budget','Totals'],sheet:0,rows:[['Item','Cost'],['Tea','4']],truncated:false},
      {sheets:['Budget','Totals'],sheet:1,rows:[['Total','4']],truncated:false,formulas:{'0,1':'=SUM(Budget!B2)'}}],
    'people.csv':[{sheets:['people.csv'],sheet:0,rows:[['name','note'],['Ann','said "hi", left'],['Bob']],truncated:false}],
  };
  const expires=Date.now()+180000;
  const account={id:owner,profile:{username:'synthetic',givenName:'Sample',surname:'Account',hasPicture:false},passkeys:[],emails:[]};
  const library={id:folder,name:model?'Models':'Sheets',size:fixtures.reduce((sum,f)=>sum+f.size,0),kind};
  let online=true,blocked=0,downloads=0;
  const patches=[],copies=[];
  let upload;
  Object.defineProperty(navigator,'onLine',{get:()=>online});
  const transport=window.fetch.bind(window);
  window.fetch=async (url,options)=>{
    const target=new URL(url.url||url,location.origin);
    if(!target.pathname.startsWith('/account/'))return transport(url,options);
    if(!online){blocked++;throw Error('offline');}
    const path=target.pathname.slice(9);
    if(path==='file-container-preferences')return Response.json({showAll:true,developerRecords:false});
    if(path==='me')return Response.json({account,sessionExpiresAt:expires});
    if(path==='files/uploads'&&options?.method==='POST'){
      const body=JSON.parse(options.body);
      if(body.queuedOwner!==owner||body.folder!==folder||body.name!=='book copy.ods'||upload)throw Error('Incorrect upload');
      upload={id:'copy-id',size:body.size,received:0,chunkSize:512*1024};
      return Response.json(upload);
    }
    if(path==='files/uploads/copy-id'){
      if(options?.method==='PUT'){
        const {position,content}=JSON.parse(options.body);
        if(position!==upload.received)throw Error('Offset');
        const binary=atob(content);
        upload.bytes=(upload.bytes??'')+binary;
        upload.received+=binary.length;
      }else if(options?.method==='POST'){
        if(upload.size!==upload.received)throw Error('Upload incomplete');
        copies.push(upload.bytes);
      }
      return Response.json(upload);
    }
    if(path==='files'){
      const child=target.searchParams.get('folder')===folder;
      return Response.json({indexOwner:owner,files:child?files:[],folders:child?[]:[library],breadcrumbs:child?[library]:[],
        categories:{},total:fixtures.length,limit:100000,used:library.size,secureFolders:true});
    }
    const file=fixtures.find(f=>path==='files/'+f.id);
    if(file&&options?.method==='PATCH'){
      const body=JSON.parse(options.body);
      patches.push(body);
      if(body.baseSha256!==file.sha256)return Response.json({error:'The file changed.'},{status:409});
      // Apply the edit like the API does, so later reads see the new version.
      file.bytes=encode(body.text);
      Object.assign(file,{size:file.bytes.length,sha256:await digest(file.bytes)});
      Object.assign(files.find(f=>f.id===file.id),{size:file.size,sha256:file.sha256});
      pages[file.name][0]={...pages[file.name][0],rows:body.text.trim().split('\n').map(line=>line.split(','))};
      return Response.json({sha256:file.sha256});
    }
    if(file){
      const query=target.searchParams;
      if(query.has('offlineDescriptor'))return Response.json({...files.find(f=>f.id===file.id),owner,folder,previewKind:kind,leaseExpiresAt:expires});
      if(query.has('document')){
        const page=pages[file.name][Number(query.get('page'))];
        return page?Response.json(page):Response.json({error:'Worksheet unavailable.'},{status:400});
      }
      if(query.has('text'))return Response.json({content:new TextDecoder().decode(file.bytes),sha256:file.sha256});
      if(query.has('thumbnail'))return Response.json({error:'No thumbnail.'},{status:404});
      if(!target.search){downloads++;return new Response(file.bytes);}
    }
    return Response.json({accounts:[],entries:[],sources:[],friends:[],apps:[],events:[],items:[],ok:true,devices:[],requests:[],contacts:[],messages:[],folders:[],grants:[],collections:[],linked:[],sessions:[],outgoing:[],incoming:[],aliases:[],clients:[],total:0});
  };
  localStorage.setItem('authnjs.dashboard.onboarding.v1','complete');
  localStorage.setItem('authnjs.dashboard.lastRelease','99.0.0');
  const get=selector=>document.querySelector(selector);
  const wait=async(name,fn)=>{
    for(let i=0;i<150;i++){
      if(errors.length)throw Error(name+' '+errors.join(' '));
      const value=fn();
      if(value)return value;
      await new Promise(resolve=>setTimeout(resolve,80));
    }
    throw Error(name+' | '+(get('.xc-main')??document.body)?.innerText.slice(0,900));
  };
  const button=text=>wait(text,()=>[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===text&&!el.disabled));
  const row=name=>wait('row '+name,()=>[...document.querySelectorAll('.xc-library-list button')].find(el=>el.querySelector('strong')?.textContent===name));
  const table=()=>get('.xc-library-viewer .xc-file-table');
  async function capture(name,sheet){
    (await row(name)).click();
    const select=()=>get('.xc-library-viewer select');
    if(sheet){
      await wait(name+' sheets',()=>select()?.options.length===2);
      const element=select();
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(element,String(sheet));
      element.dispatchEvent(new Event('change',{bubbles:true}));
    }
    const expected=pages[name][sheet].rows[0][0];
    await wait(name+' table',()=>table()?.querySelector('td')?.textContent===expected&&table().getAttribute('aria-label')===pages[name][sheet].sheets[sheet]);
    return JSON.stringify({table:table().innerText,label:table().getAttribute('aria-label'),
      sheets:[...(select()?.options??[])].map(option=>option.textContent),formulas:!!get('.xc-library-viewer input[type="checkbox"]')});
  }
  const views=[['people.csv',0],['book.xlsx',0],['book.xlsx',1]];
  await row(model?'animation.glb':'people.csv');
  (await button('Select')).click();
  (await button('Select All')).click();
  (await wait('bulk keep',()=>get('.xc-file-selection-bar button[aria-label="Keep downloaded"]:not([disabled])'))).click();
  await wait('all downloads',()=>document.querySelectorAll('.xc-library-list [aria-label="Downloaded"]').length===fixtures.length);
  if(model){
    const source=()=>[...document.querySelectorAll('.xc-library-viewer img')].find(i=>i.complete&&i.naturalWidth&&i.src.startsWith('data:image/svg+xml'))?.src;
    const control=label=>wait(label,()=>[...document.querySelectorAll('.xc-library-viewer [role=button]')].find(b=>b.textContent===label));
    async function checkGeometry(){
      (await row('animation.glb')).click();
      const surface=await wait('orbit control',()=>get('.xc-library-viewer [aria-label="3D model"]'));
      (await control('Reset view')).click();
      const original=await wait('rendered GLB',source);
      if(!atob(original.split(',')[1]).includes('opacity="0.8"'))throw Error('missing material');
      for(const [type,x] of [['pointerdown',60],['pointermove',140],['pointerup',140]]){
        surface.dispatchEvent(new PointerEvent(type,{bubbles:true,clientX:x,clientY:100,pointerId:1,buttons:1}));
      }
      const rotated=await wait('drag rotates GLB',()=>source()!==original&&source());
      const scroll=new WheelEvent('wheel',{deltaY:-90,cancelable:true});
      surface.dispatchEvent(scroll);
      if(!scroll.defaultPrevented)throw Error('model wheel scrolled page');
      const zoomed=await wait('wheel zooms GLB',()=>source()!==rotated&&source());
      (await control('Reset view')).click();
      await wait('reset restored original',()=>source()===original);
      (await control('Play animation')).click();
      await wait('keyframes render',()=>source()!==original&&source());
      await control('Play animation');
      const end=source();
      if(!end||end===original)throw Error('animation did not advance');
      (await control('Reset view')).click();
      await wait('reset animation',()=>source()===original);
      return [original,rotated,zoomed,end].join('|');
    }
    const before=await checkGeometry();
    online=false;
    window.dispatchEvent(new Event('offline'));
    await wait('model offline banner',()=>document.body?.innerText.includes('Offline ·'));
    const initial=blocked;
    if(await checkGeometry()!==before||blocked!==initial)throw Error('offline model rendering differs or uses network');
    return;
  }
  const before=[];
  for(const [name,sheet] of views)before.push(await capture(name,sheet));
  online=false;
  window.dispatchEvent(new Event('offline'));
  await wait('offline banner',()=>document.body?.innerText.includes('Offline ·'));
  for(const [index,[name,sheet]] of views.entries()){
    const after=await capture(name,sheet);
    if(after!==before[index])throw Error('offline view differs for '+name+' '+sheet+': '+after+' vs '+before[index]);
  }
  if([...document.querySelectorAll('.xc-library-viewer button')].some(el=>/^(Move|Delete|Rename|Share)\b/.test(el.getAttribute('aria-label')??'')))
    throw Error('account write controls offline');
  // The actual offline grid editor must preserve edits across sheet changes and queue a copy.
  const tool=label=>wait(label,()=>[...document.querySelectorAll('.xc-library-viewer [role="button"]')]
    .find(el=>el.getAttribute('aria-label')===label||el.textContent.trim()===label));
  (await tool('Edit a copy')).click();
  const cell=()=>get('.xc-library-viewer textarea[aria-label="B1"]');
  const input=await wait('worksheet editor',cell);
  if(input.value!=='4')throw Error('wrong initial sheet');
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'Updated budget');
  input.dispatchEvent(new Event('input',{bubbles:true}));
  (await tool('Budget')).click();
  await wait('first sheet',()=>cell()?.value==='Cost');
  (await tool('Totals')).click();
  await wait('return to edited sheet',()=>cell()?.value==='Updated budget');
  (await tool('Save copy')).click();
  await wait('saved local copy',()=>!cell()&&get('.xc-library-viewer')?.textContent.includes('Waiting for connection'));
  // Offline text edits are saved on the device and sync after reconnecting.
  (await row('people.csv')).click();
  (await button('Edit file')).click();
  const editor=await wait('csv editor',()=>get('.xc-library-viewer textarea[aria-label="people.csv editor"]'));
  const edited=csv+'Cleo,new\n';
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(editor,edited);
  editor.dispatchEvent(new Event('input',{bubbles:true}));
  (await button('Save')).click();
  await wait('queued status',()=>get('.xc-library-viewer [role="status"]')?.textContent.includes('Saved on this device'));
  await wait('edited table',()=>[...(table()?.querySelectorAll('td')??[])].some(cell=>cell.textContent==='Cleo'));
  if(blocked)throw Error('Offline viewer made '+blocked+' account requests');
  online=true;
  window.dispatchEvent(new Event('online'));
  const original=fixtures.find(f=>f.name==='people.csv').sha256;
  const downloadsBefore=downloads;
  await wait('edit synced',()=>patches.length===1);
  await wait('copy uploaded',()=>copies.length===1);
  if(!copies[0].startsWith('PK')||!copies[0].includes('Updated budget')||!copies[0].includes('Tea'))throw Error('Workbook data loss');
  if(patches[0].text!==edited||patches[0].baseSha256!==original)throw Error('unexpected sync '+JSON.stringify(patches[0]));
  // The kept download is fetched again so a later offline visit shows the synced text.
  await wait('kept copy refreshed',()=>downloads>downloadsBefore);
  await new Promise(resolve=>setTimeout(resolve,1500));
  if(patches.length!==1)throw Error('edit synced more than once');
  // The viewer stayed open across the reconnect: its next save starts from the synced version.
  const synced=fixtures.find(f=>f.name==='people.csv').sha256;
  (await button('Edit file')).click();
  const again=await wait('csv editor again',()=>get('.xc-library-viewer textarea[aria-label="people.csv editor"]'));
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(again,edited+'Dee,online\n');
  again.dispatchEvent(new Event('input',{bubbles:true}));
  (await button('Save')).click();
  await wait('online save',()=>patches.length===2);
  if(patches[1].baseSha256!==synced)throw Error('second save used a stale checksum '+patches[1].baseSha256);
  await wait('saved online',()=>!get('.xc-library-viewer textarea'));
  // Offline again: the refreshed copy (not the old download) is what opens.
  await new Promise(resolve=>setTimeout(resolve,500));
  online=false;
  window.dispatchEvent(new Event('offline'));
  await wait('offline banner again',()=>document.body?.innerText.includes('Offline ·'));
  (await row('book.xlsx')).click();
  (await row('people.csv')).click();
  await wait('latest online edit saved offline',()=>[...(table()?.querySelectorAll('td')??[])].some(cell=>cell.textContent==='Dee'));
}

const result=Promise.withResolvers();
const server=createServer(async(req,res)=>{
  try{
    if(req.url==='/result'){
      let message='';
      for await(const part of req)message+=part;
      if(message==='ok')result.resolve();else result.reject(Error(message));
      return res.end();
    }
    const url=new URL(req.url,'http://127.0.0.1:8137');
    if(url.origin!=='http://127.0.0.1:8137')return res.writeHead(400).end();
    const page=url.pathname==='/files';
    const upstream=await fetch(page?url.origin:url,{redirect:'error'});
    res.setHeader('content-type',upstream.headers.get('content-type')||'application/octet-stream');
    if(!page)return res.end(Buffer.from(await upstream.arrayBuffer()));
    const script='<script>const post=body=>fetch("/result",{method:"POST",body});('+exercise+')('+JSON.stringify(model)+').then(()=>post("ok"),error=>post(String(error)))</script>';
    res.end((await upstream.text()).replace('</head>',()=>script+'</head>'));
  }catch{res.writeHead(502).end();}
});
server.listen(0,'127.0.0.1');
await once(server,'listening');
const profile=await mkdtemp(join(tmpdir(),'xid-offline-viewers-'));
const chrome=spawn(process.env.CHROME_BIN??(process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome'),
  ['--headless','--no-first-run','--window-size=1400,1000',...(process.getuid?.()===0?['--no-sandbox']:[]),
    ...(process.platform==='darwin'?['--use-mock-keychain']:[]),'--disable-background-networking','--user-data-dir='+profile,
    'http://127.0.0.1:'+server.address().port+'/files?folder=12345678-1234-4234-8234-123456789012'],{stdio:'ignore'});
chrome.once('error',result.reject);
chrome.once('exit',code=>result.reject(Error('Chrome quit before returning a result ('+code+')')));
const timer=setTimeout(()=>result.reject(Error('Browser timeout')),55000);
try{
  await result.promise;
  if(model)console.log('Chrome passed GLB material rendering, drag rotation, wheel zoom, animation and reset online and offline.');
  else console.log('Chrome passed offline viewers: worksheets and CSV render the same tables offline without requests, and an edited workbook copy and CSV edit sync once with its base checksum after reconnecting, the open viewer saves again from the synced version, and the kept copy is refreshed for the next offline visit.');
}finally{
  clearTimeout(timer);
  chrome.kill();
  server.close();
  server.closeAllConnections();
  if(chrome.exitCode===null&&chrome.pid)await once(chrome,'exit');
  await rm(profile,{recursive:true,force:true,maxRetries:3});
}
