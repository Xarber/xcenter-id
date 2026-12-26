import {createServer} from 'node:tls';
import {simpleParser} from 'mailparser';
import {mailFlags,searchMail,sequenceContains,systemFlags} from './imap-search.mjs';
const special={INBOX:'',Sent:'Sent',Trash:'Trash',Archive:'Archive',Drafts:'Drafts',Junk:'Junk'};
const quote=value=>value==null?'NIL':'"'+String(value).replace(/[\r\n\0]/g,' ').replace(/["\\]/g,'\\$&')+'"';
const tokens=line=>[...line.matchAll(/"((?:\\.|[^"\\])*)"|([^\s]+)/g)].map(m=>m[1]!==undefined?m[1].replace(/\\(.)/g,'$1'):m[2]);
const validFolder=name=>typeof name==='string'&&name.length<=120&&/^[a-z0-9 &+_.-]+(?:\/[a-z0-9 &+_.-]+)*$/i.test(name);
const canonical=name=>Object.keys(special).find(value=>value.toLowerCase()===name?.toLowerCase())??name;
function folderPattern(pattern,name){
  // Match IMAP wildcards with bounded dynamic programming instead of regexp backtracking.
  const text=name.toLowerCase();
  let previous=new Uint8Array(text.length+1);
  previous[0]=1;
  for(const char of pattern.toLowerCase()){
    const next=new Uint8Array(text.length+1);
    if(char==='*'||char==='%'){
      next[0]=previous[0];
      for(let i=1;i<next.length;i++)next[i]=previous[i]||(next[i-1]&&(char==='*'||text[i-1]!=='/'));
    }else{
      for(let i=1;i<next.length;i++)next[i]=previous[i-1]&&text[i-1]===char;
    }
    previous=next;
  }
  return !!previous[text.length];
}
function mime(raw,depth=0){
 const index=raw.indexOf('\r\n\r\n'),header=index<0?raw:raw.subarray(0,index+4),body=index<0?Buffer.alloc(0):raw.subarray(index+4);
 const text=header.toString('latin1').replace(/\r\n[ \t]+/g,' ');const get=name=>new RegExp('^'+name+':([^\\r\\n]*)','im').exec(text)?.[1].trim();
 const content=get('content-type')??'text/plain',parts=content.split(';')[0].trim().toUpperCase().split('/');
 const boundary=/boundary=(?:"([^"]+)"|([^;\s]+))/i.exec(content),children=[];
 if(parts[0]==='MULTIPART'&&boundary&&depth<10){const chunks=body.toString('latin1').split('--'+(boundary[1]??boundary[2]));for(const chunk of chunks.slice(1,101)){if(chunk.startsWith('--'))break;children.push(mime(Buffer.from(chunk.replace(/^\r\n/,'').replace(/\r\n$/,''),'latin1'),depth+1));}}
 const charset=/charset=(?:"([^"]+)"|([^;\s]+))/i.exec(content);
 const structure=children.length?'('+children.map(c=>c.structure).join(' ')+' '+quote(parts[1]??'MIXED')+')':
  '('+quote(parts[0]??'APPLICATION')+' '+quote(parts[1]??'OCTET-STREAM')+' '+(charset?'("CHARSET" '+quote(charset[1]??charset[2])+')':'NIL')+' '+quote(get('content-id'))+' '+quote(get('content-description'))+' '+quote((get('content-transfer-encoding')??'7BIT').toUpperCase())+' '+body.length+(parts[0]==='TEXT'?' '+body.toString('latin1').split('\r\n').length:'')+')';
 return {raw,header,body,children,structure};
}
function section(tree,name){
 if(!name)return tree.raw;
 let node=tree;const segments=name.split('.');
 while(/^\d+$/.test(segments[0]??'')){const n=Number(segments.shift());if(node.children.length)node=node.children[n-1];else if(n!==1)return Buffer.alloc(0);if(!node)return Buffer.alloc(0);}
 const suffix=segments.join('.');if(!suffix||suffix==='TEXT')return node.body;if(suffix==='HEADER'||suffix==='MIME')return node.header;
 const fields=/^HEADER\.FIELDS(?:\.NOT)?\s*\(([^)]+)\)$/i.exec(suffix);
 if(fields){const wanted=new Set(fields[1].toLowerCase().split(/\s+/)),invert=/\.NOT/i.test(suffix);const lines=node.header.toString('latin1').replace(/\r\n\r\n$/,'').split(/\r\n(?![ \t])/).filter(line=>wanted.has(line.split(':')[0].toLowerCase())!==invert);return Buffer.from(lines.join('\r\n')+'\r\n\r\n','latin1');}
 return Buffer.alloc(0);
}
export function createImapServer({tls,credentials,store}){
 let connections=0;
 const server=createServer({...tls,minVersion:'TLSv1.2'},socket=>{
  if(++connections>30){connections--;socket.end('* BYE Server busy\r\n');return;}
  let identity=null,folder=null,readOnly=false,buffer=Buffer.alloc(0),chain=Promise.resolve(),idle=null,append=null,pendingAuth=null;
  const send=text=>socket.write(text+'\r\n');let snapshot=[];
  socket.setTimeout(30*60000,()=>socket.end('* BYE Inactive\r\n'));socket.on('error',()=>{});
  socket.once('close',()=>{connections--;if(idle)clearInterval(idle.timer);});
  send('* OK X-Center ID mail ready');
  const valid=()=>identity&&credentials.valid(identity.owner,identity.id);
  const rows=()=>store.imapList(identity.owner,folder);
  function expunge(range){const current=rows();let removed=0;for(let index=0;index<current.length;index++)if(current[index].flags.includes('\\Deleted')&&(!range||sequenceContains(range,current[index].uid,current.at(-1)?.uid??0))){store.remove(identity.owner,current[index].id);send('* '+(index+1-removed++)+' EXPUNGE');}snapshot=rows();}
  function updates(){
   const current=rows(),byUid=new Map(current.map(row=>[row.uid,row]));
   let removed=0;
   for(const [index,row] of snapshot.entries())if(!byUid.has(row.uid))send('* '+(index+1-removed++)+' EXPUNGE');
   if(current.length!==snapshot.length-removed)send('* '+current.length+' EXISTS');
   const previous=new Map(snapshot.map(row=>[row.uid,row.flags.join(' ')]));
   for(const [index,row] of current.entries()){
    if(previous.has(row.uid)&&previous.get(row.uid)!==row.flags.join(' '))send('* '+(index+1)+' FETCH (UID '+row.uid+' FLAGS ('+row.flags.join(' ')+'))');
   }
   snapshot=current;
  }
  async function command(line){
   const authenticate=async(tag,username,password)=>{
    folder=null;identity=null;
    try{identity=await credentials.authenticateAsync(username,password,socket.remoteAddress);}
    catch{return send(tag+' NO [UNAVAILABLE] Authentication temporarily unavailable');}
    send(tag+(identity?' OK Authenticated':' NO Authentication failed'));
   };
   if(pendingAuth){
    const exchange=pendingAuth;
    pendingAuth=null;
    if(line==='*'){send(exchange.tag+' BAD Authentication cancelled');return;}
    if(!/^[A-Za-z0-9+/]*={0,2}$/.test(line)){send(exchange.tag+' BAD Invalid authentication response');return;}
    const decoded=Buffer.from(line,'base64').toString('utf8');
    if(exchange.stage==='login-username'){
     pendingAuth={tag:exchange.tag,stage:'login-password',username:decoded};
     send('+ UGFzc3dvcmQ6');return;
    }
    if(exchange.stage==='login-password')return authenticate(exchange.tag,exchange.username,decoded);
    const fields=decoded.split('\0');
    if(fields.length!==3){send(exchange.tag+' NO Authentication failed');return;}
    return authenticate(exchange.tag,fields[1],fields[2]);
   }

   if(idle){if(line.toUpperCase()==='DONE'){clearInterval(idle.timer);send(idle.tag+' OK IDLE completed');idle=null;return;}socket.end('* BYE Expected DONE\r\n');return;}
   const match=/^([A-Za-z0-9._-]{1,50})\s+(\S+)(?:\s+(.*))?$/.exec(line);if(!match)return socket.end('* BYE Malformed command\r\n');
   const [,tag,rawCommand,rest='']=match;let cmd=rawCommand.toUpperCase(),args=rest,uid=false;
   if(cmd==='UID'){const n=/^(\S+)\s*(.*)$/.exec(args);if(!n)return send(tag+' BAD Invalid UID command');cmd=n[1].toUpperCase();args=n[2];uid=true;if(!['FETCH','STORE','COPY','MOVE','SEARCH','SORT','EXPUNGE'].includes(cmd))return send(tag+' BAD Unsupported UID command');}
   const done=(result='OK',detail=cmd+' completed')=>send(tag+' '+result+' '+detail);
   if(cmd==='CAPABILITY'){send('* CAPABILITY IMAP4rev1 AUTH=PLAIN AUTH=LOGIN SASL-IR IDLE ID MOVE NAMESPACE SPECIAL-USE UIDPLUS SORT UNSELECT');return done();}
   if(cmd==='ID'){send('* ID ("name" "X-Center ID Mail")');return done();}
   if(cmd==='LOGOUT'){send('* BYE Signed out');done();return socket.end();}
   if(cmd==='LOGIN'){
    const [username,password]=tokens(args);
    return authenticate(tag,username,password);
   }
   if(cmd==='AUTHENTICATE'){
    const [method,initial]=tokens(args);
    if(method?.toUpperCase()==='LOGIN'){
     if(initial){
      if(!/^[A-Za-z0-9+/]+={0,2}$/.test(initial))return done('BAD','Invalid authentication response');
      pendingAuth={tag,stage:'login-password',username:Buffer.from(initial,'base64').toString('utf8')};
      send('+ UGFzc3dvcmQ6');
     }else{
      pendingAuth={tag,stage:'login-username'};send('+ VXNlcm5hbWU6');
     }
     return;
    }
    if(method?.toUpperCase()!=='PLAIN')return done('NO','Use LOGIN or AUTHENTICATE PLAIN');
    if(!initial){pendingAuth={tag,stage:'plain'};send('+ ');return;}
    const fields=Buffer.from(initial,'base64').toString('utf8').split('\0');
    if(fields.length!==3)return done('NO','Authentication failed');
    return authenticate(tag,fields[1],fields[2]);
   }
   if(!valid()){identity=null;return done('NO','Authenticate with a mail-client credential');}
   if(cmd==='NOOP'||cmd==='CHECK'){if(folder)updates();return done();}
   if(cmd==='NAMESPACE'){send('* NAMESPACE (("" "/")) NIL NIL');return done();}
   const folders=[...Object.keys(special),...store.imapFolders(identity.owner)];
   if(cmd==='LIST'||cmd==='LSUB'){
    const list=/^\s*\(SPECIAL-USE\)\s*/i.test(args),[reference='',pattern='']=tokens(args.replace(/^\s*\(SPECIAL-USE\)\s*/i,''));
    if(!pattern){send('* '+cmd+' (\\Noselect) "/" ""');return done();}
    if(reference.length+pattern.length>240)return done('BAD','Folder pattern too long');
    const subs=cmd==='LSUB'?store.imapSubscriptions(identity.owner):null;
    for(const name of folders){
      if(!folderPattern(reference+pattern,name)||list&&!(Object.hasOwn(special,name)&&special[name])||subs&&!(subs[name]??Object.hasOwn(special,name)))continue;
      const attributes=[folders.some(child=>child.startsWith(name+'/'))?'\\HasChildren':'\\HasNoChildren'];
      if(Object.hasOwn(special,name)&&special[name])attributes.push('\\'+special[name]);
      send('* '+cmd+' ('+attributes.join(' ')+') "/" '+quote(name));
    }return done();
   }
   if(['CREATE','DELETE','RENAME','SUBSCRIBE','UNSUBSCRIBE'].includes(cmd)){
    const [name,next]=tokens(args).map(canonical);
    if(!validFolder(name))return done('BAD','Invalid folder name');
    if(cmd==='CREATE')return !folders.includes(name)&&store.imapCreate(identity.owner,name)?done():done('NO','Folder already exists or limit reached');
    if(!folders.includes(name))return done('NO','Unknown folder');
    if(cmd==='SUBSCRIBE'||cmd==='UNSUBSCRIBE'){store.imapSubscription(identity.owner,name,cmd==='SUBSCRIBE');return done();}
    if(Object.hasOwn(special,name)||cmd==='RENAME'&&(!validFolder(next)||folders.includes(next)))return done('NO','Folder cannot be changed');
    if(folder===name)return done('NO','Unselect this folder first');
    return store.imapFolderChange(identity.owner,name,next)?done():done('NO','Folder is not empty or has children');
   }
   if(cmd==='STATUS'){
    const name=canonical(tokens(args)[0]);if(!folders.includes(name))return done('NO','Unknown folder');
    const requested=/\(([^()]+)\)\s*$/.exec(args)?.[1].toUpperCase().split(/\s+/);
    const items=store.imapList(identity.owner,name),status={
      MESSAGES:items.length,RECENT:0,UNSEEN:items.filter(row=>!row.flags.includes('\\Seen')).length,
      UIDNEXT:store.imapNext(),UIDVALIDITY:store.imapValidity(),
    };
    if(!requested?.every(key=>Object.hasOwn(status,key)))return done('BAD','Unsupported status item');
    send('* STATUS '+quote(name)+' ('+requested.map(key=>key+' '+status[key]).join(' ')+')');return done();
   }
   if(cmd==='SELECT'||cmd==='EXAMINE'){folder=canonical(tokens(args)[0]);if(!folders.includes(folder)){folder=null;return done('NO','Unknown folder');}readOnly=cmd==='EXAMINE';snapshot=rows();send('* FLAGS ('+systemFlags.join(' ')+')');if(!readOnly)send('* OK [PERMANENTFLAGS ('+systemFlags.join(' ')+' \\*)] Flags saved');send('* '+snapshot.length+' EXISTS');send('* 0 RECENT');send('* OK [UIDVALIDITY '+store.imapValidity()+'] Stable UIDs');send('* OK [UIDNEXT '+store.imapNext()+'] Next UID');return done('OK',readOnly?'[READ-ONLY] Selected':'[READ-WRITE] Selected');}
   if(cmd==='APPEND'){
    const length=/\{(\d+)\}$/.exec(args),target=canonical(tokens(args)[0]);if(!folders.includes(target)||!length||Number(length[1])>512*1024)return done('NO','APPEND requires a standard folder and a literal up to 512 KB');
    const options=args.slice(0,length.index),flagList=/\(([^)]*)\)/.exec(options),date=/"(\d{1,2}-[a-z]{3}-\d{4} \d\d:\d\d:\d\d [+-]\d{4})"/i.exec(options);
    const received=date?Date.parse(date[1]):undefined;
    if(date&&!Number.isFinite(received))return done('BAD','Invalid internal date');
    append={tag,folder:target,length:Number(length[1]),flags:mailFlags(tokens(flagList?.[1]??'')).slice(0,64),received};send('+ Send message');return;
   }
   if(!folder)return done('NO','Select a mailbox first');
   if(cmd==='IDLE'){idle={tag,timer:setInterval(()=>{if(!valid()){clearInterval(idle.timer);idle=null;socket.end('* BYE Access revoked\r\n');return;}updates();},5000)};send('+ Waiting for mailbox updates');return;}
   if(cmd==='CLOSE'||cmd==='UNSELECT'){if(cmd==='CLOSE'&&!readOnly)expunge();folder=null;return done();}
   if(cmd==='EXPUNGE'){if(readOnly)return done('NO','Read-only mailbox');if(uid&&!/^[0-9*:,]+$/.test(args))return done('BAD','Invalid UID set');expunge(uid?args:undefined);return done();}
   const current=rows(),maximum=uid?(current.at(-1)?.uid??0):current.length;
   if(cmd==='SEARCH'||cmd==='SORT'){
    let criteria=args,sort;
    if(cmd==='SORT'){
      const input=/^\(([^()]+)\)\s+(UTF-8|US-ASCII)\s+(.+)$/i.exec(args);
      if(!input)return done('BAD','Invalid sorting arguments');
      const keys=input[1].toUpperCase().match(/(?:REVERSE\s+)?\w+/g)??[];
      sort=keys.map(value=>({key:value.replace(/^REVERSE\s+/,''),reverse:value.startsWith('REVERSE')}));
      if(sort.some(({key})=>!['ARRIVAL','CC','DATE','FROM','SIZE','SUBJECT','TO'].includes(key)))return done('BAD','Unknown sort key');
      criteria=input[3];
    }else if(/^CHARSET /i.test(criteria)){
      if(!/^CHARSET (UTF-8|US-ASCII) /i.test(criteria))return done('NO','[BADCHARSET (UTF-8 US-ASCII)] Unsupported encoding');
      criteria=criteria.replace(/^CHARSET \S+ /i,'');
    }
    let found;
    try{found=await searchMail(current,criteria,id=>store.retrieve(identity.owner,id),uid,sort);}
    catch{return done('BAD','Unsupported search arguments');}
    if(!valid())return done('NO','Access revoked');
    send('* '+cmd+' '+found.join(' '));return done();
   }
   const set=/^([0-9*:,]+)\s+(.*)$/.exec(args);if(!set||set[1].length>4096)return done('BAD','Invalid sequence set');
   const selectedRows=current.filter((row,index)=>sequenceContains(set[1],uid?row.uid:index+1,maximum));
   if(['STORE','MOVE','COPY'].includes(cmd)){
    if(readOnly)return done('NO','Read-only mailbox');
    const stored=/^([+-]?)FLAGS(\.SILENT)?\s+(?:\(([^()]*)\)|([^()\s]+))$/i.exec(set[2]);
    const target=canonical(tokens(set[2])[0]);
    if(cmd==='STORE'&&!stored)return done('BAD','Invalid flags');
    if(cmd!=='STORE'&&!folders.includes(target))return done('NO','Unknown folder');
    const changed=[],originals=[];
    for(const row of selectedRows){
     if(cmd==='STORE'){
      const list=mailFlags(tokens(stored[3]??stored[4])),operator=stored[1];
      const updated=operator==='+'?[...new Set([...row.flags,...list])]:operator==='-'?row.flags.filter(f=>!list.includes(f)):list;
      if(updated.length>64)return done('NO','Too many flags on this message');
      store.imapFlags(identity.owner,row.id,updated);
      if(!stored[2])send('* '+(current.indexOf(row)+1)+' FETCH (UID '+row.uid+' FLAGS ('+updated.join(' ')+'))');
     }else{
      const changedUid=cmd==='COPY'?store.imapAppend(identity.owner,target,store.retrieve(identity.owner,row.id),row.flags,row.received,row.id):store.imapMove(identity.owner,row.id,target);
      if(!changedUid)return done('NO','Mailbox full or message unavailable');
      if(cmd==='MOVE')send('* '+(current.indexOf(row)+1-changed.length)+' EXPUNGE');
      changed.push(changedUid);originals.push(row.uid);
     }
    }
    if(cmd==='MOVE'||cmd==='STORE')snapshot=rows();
    return done('OK',(changed.length?'[COPYUID '+store.imapValidity()+' '+originals.join(',')+' '+changed.join(',')+'] ':'')+cmd+' completed');
   }
   if(cmd!=='FETCH')return done('BAD','Unsupported command');
   set[2]=set[2].replace(/^FAST$/i,'(FLAGS INTERNALDATE RFC822.SIZE)').replace(/^ALL$/i,'(FLAGS INTERNALDATE RFC822.SIZE ENVELOPE)').replace(/^FULL$/i,'(FLAGS INTERNALDATE RFC822.SIZE ENVELOPE BODYSTRUCTURE)');
   for(const row of selectedRows){
    if(!valid())return done('NO','Access revoked');
    const raw=store.retrieve(identity.owner,row.id);if(!raw)continue;const tree=mime(raw);const fields=['UID '+row.uid];
    if(/\bFLAGS\b/i.test(set[2]))fields.push('FLAGS ('+row.flags.join(' ')+')');
    if(/RFC822\.SIZE/i.test(set[2]))fields.push('RFC822.SIZE '+raw.length);
    if(/INTERNALDATE/i.test(set[2]))fields.push('INTERNALDATE '+quote(new Date(row.received).toUTCString().replace(/^[A-Za-z]+, (\d{2}) ([A-Za-z]+) (\d{4}) (.*) GMT$/,'$1-$2-$3 $4 +0000')));
    if(/BODYSTRUCTURE/i.test(set[2]))fields.push('BODYSTRUCTURE '+tree.structure);
    if(/(?:^|[ (])BODY(?=[ )]|$)/i.test(set[2]))fields.push('BODY '+tree.structure);
    if(/\bENVELOPE\b/i.test(set[2])){const p=await simpleParser(raw,{skipImageLinks:true,skipTextToHtml:true,skipHtmlToText:true});const address=value=>value?.value?.length?'('+value.value.map(a=>'('+quote(a.name)+' NIL '+quote(a.address?.split('@')[0])+' '+quote(a.address?.split('@')[1])+')').join(' ')+')':'NIL';fields.push('ENVELOPE ('+[quote(p.date?.toUTCString()),quote(p.subject),address(p.from),address(p.sender??p.from),address(p.replyTo??p.from),address(p.to),address(p.cc),address(p.bcc),quote(p.inReplyTo),quote(p.messageId)].join(' ')+')');}
    const bodies=[...set[2].matchAll(/BODY(?:\.PEEK)?\[([^\]]*)\](?:<(\d+)\.(\d+)>)?/gi)];
    for(const legacy of set[2].matchAll(/(?:^|[ (])(RFC822(?:\.HEADER|\.TEXT)?)(?=[ )]|$)/gi)){
      const name=legacy[1].toUpperCase();
      bodies.push({0:name==='RFC822.HEADER'?'BODY.PEEK[]':'BODY[]',1:name==='RFC822.HEADER'?'HEADER':name==='RFC822.TEXT'?'TEXT':'',label:name});
    }
    if(!valid())return done('NO','Access revoked');
    socket.write('* '+(current.indexOf(row)+1)+' FETCH ('+fields.join(' '));
    for(const part of bodies){let bytes=section(tree,part[1].toUpperCase());if(part[2]!==undefined)bytes=bytes.subarray(Number(part[2]),Number(part[2])+Math.min(Number(part[3]),512*1024));socket.write(' '+(part.label??'BODY['+part[1]+']')+(part[2]!==undefined?'<'+part[2]+'>':'')+' {'+bytes.length+'}\r\n');socket.write(bytes);if(!readOnly&&!/PEEK/i.test(part[0]))store.imapFlags(identity.owner,row.id,[...new Set([...row.flags,'\\Seen'])]);}
    send(')');
   }done();
  }
  async function consume(){
   while(buffer.length){
    if(append){if(buffer.length<append.length+2)return;const raw=buffer.subarray(0,append.length);buffer=buffer.subarray(append.length+2);const request=append;append=null;const uid=valid()&&store.imapAppend(identity.owner,request.folder,raw,request.flags,request.received);send(request.tag+' '+(uid?'OK [APPENDUID '+store.imapValidity()+' '+uid+'] APPEND completed':'NO APPEND failed'));continue;}
    const at=buffer.indexOf('\r\n');if(at<0){if(buffer.length>16384)socket.end('* BYE Command too large\r\n');return;}
    const line=buffer.subarray(0,at).toString('utf8');buffer=buffer.subarray(at+2);if(line.length>16384){socket.end('* BYE Command too large\r\n');return;}await command(line);
   }
  }
  socket.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);if(buffer.length>600*1024)return socket.destroy();chain=chain.then(consume).catch(()=>socket.end('* BYE Mailbox temporarily unavailable\r\n'));});
 });
 return server;
}
