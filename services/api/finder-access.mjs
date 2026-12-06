import {createHash,randomBytes} from 'node:crypto';

const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const folderPattern=/^[0-9a-f]{8}-[0-9a-f-]{27}$/;
const lifetime=3*60_000;
const idle=24*60*60_000;
const problem=(status,message)=>Object.assign(new Error(message),{status});
const digest=value=>createHash('sha256').update(value).digest('hex');
const random=()=>randomBytes(32).toString('base64url');
const lockVersion=lock=>JSON.stringify([lock.method,lock.credential_id,lock.salt,lock.hidden_key]);

export function createFinderAccess({secure,accounts,trail,folderName,now=Date.now}){
  const mounts=new Map(), approvals=new Map();
  function clean(){
    for(const [key,mount] of mounts)if(!live(mount))close(key,mount);
    for(const [key,approval] of approvals)if(approval.expires<=now())approvals.delete(key);
  }
  function close(key,mount){
    secure.endScope(mount.identity);
    mounts.delete(key);
    for(const [ticket,approval] of approvals)if(approval.mount===mount)approvals.delete(ticket);
  }
  function get(req,identity){
    const token=req.headers['x-xid-finder-mount'];
    if(typeof token!=='string'||!tokenPattern.test(token)||!secure.web(req,identity))return null;
    clean();
    const mount=mounts.get(digest(token));
    if(!mount||mount.source!==identity.hash||mount.identity.owner!==identity.owner)return null;
    mount.expires=now()+idle;
    return mount;
  }
  function live(mount){return mounts.get(mount.key)===mount&&mount.expires>now()&&(accounts.sessionActive?.(mount.identity.owner,mount.source)??true);}
  function authorizeMutation(mount,req,folder,operation,destination){
    if(!secure.lock(mount.identity.owner,folder))return true;
    const ticket=req.headers['x-xid-finder-confirmation'];
    const approval=typeof ticket==='string'&&approvals.get(digest(ticket));
    if(!approval||approval.mount!==mount||!approval.approved||approval.expires<=now()||
      approval.folder!==folder||approval.lockVersion!==lockVersion(secure.lock(mount.identity.owner,folder))||approval.operation!==operation||approval.destination!==destination)return false;
    approvals.delete(digest(ticket));
    return true;
  }
  function destinationLabel(owner,value){
    const [parent,name]=JSON.parse(value);
    const ids=parent?trail(owner,parent):[];
    return ids?'/'+[...ids.map(id=>folderName(owner,id)),name].join('/'):'Unavailable folder';
  }
  async function handle(req,identity,input){
    clean();
    if(!secure.web(req,identity))throw problem(403,'Use the account manager to connect Finder.');
    const action=input?.action;
    if(action==='start'){
      if(mounts.size>=1000)throw problem(429,'Too many active connections.');
      const token=random(),key=digest(token);
      const mount={key,source:identity.hash,identity:{owner:identity.owner,hash:'finder-'+key},expires:now()+idle};
      mounts.set(key,mount);
      return {token};
    }
    const mount=get(req,identity);
    if(action==='ping'&&mount)return {ok:true};
    if(action==='close'&&mount){close(mount.key,mount);return {ok:true};}
    if(action==='lock'&&mount){secure.endScope(mount.identity);for(const [ticket,approval] of approvals)if(approval.mount===mount)approvals.delete(ticket);return {ok:true};}
    if(action==='reveal'&&mount){
      return secure.handle(req,mount.identity,'reveal',{phrase:input.phrase,parent:input.parent??null},id=>trail(identity.owner,id));
    }
    if(action==='request'&&mount){
      const {folder,operation,destination}=input;
      if(!folderPattern.test(folder??'')||!['open','rename','delete'].includes(operation)||
        (operation==='rename'?(typeof destination!=='string'||destination.length>300):destination!==undefined))
        throw problem(422,'Invalid folder approval.');
      if(operation==='rename'){
        let parts;
        try{parts=JSON.parse(destination);}catch{throw problem(422,'Invalid folder destination.');}
        if(!Array.isArray(parts)||parts.length!==2||parts[0]!==null&&!folderPattern.test(parts[0])||typeof parts[1]!=='string')
          throw problem(422,'Invalid folder destination.');
        const parents=parts[0]?trail(identity.owner,parts[0]):[];
        if(!parents||secure.access(req,mount.identity,parents))throw problem(404,'Destination unavailable.');
      }
      const ids=trail(identity.owner,folder), lock=secure.lock(identity.owner,folder);
      if(!ids||!lock||lock.hidden_key&&!secure.canReveal(mount.identity,folder)||
        secure.access(req,mount.identity,ids.slice(0,-1)))throw problem(404,'Folder unavailable.');
      if(approvals.size>=1000)throw problem(429,'Too many pending approvals.');
      const ticket=random();
      approvals.set(digest(ticket),{mount,folder,operation,destination,method:lock.method,lockVersion:lockVersion(lock),expires:now()+lifetime});
      return {ticket,method:lock.method};
    }
    const approval=typeof input?.ticket==='string'&&tokenPattern.test(input.ticket)&&approvals.get(digest(input.ticket));
    if(!approval||!live(approval.mount)||approval.mount.identity.owner!==identity.owner)throw problem(404,'Folder approval expired.');
    if(action==='status'){
      if(mount!==approval.mount)throw problem(404,'Folder approval expired.');
      if(approval.approved&&approval.operation==='open')approvals.delete(digest(input.ticket));
      return {approved:!!approval.approved};
    }
    const lock=secure.lock(identity.owner,approval.folder);
    if(!lock||lockVersion(lock)!==approval.lockVersion||approval.approved)throw problem(409,'Folder approval expired.');
    if(action==='info'){
      if(approval.destination){
        const [parent]=JSON.parse(approval.destination);
        const ids=parent?trail(identity.owner,parent):[];
        if(!ids||secure.access(req,approval.mount.identity,ids))throw problem(404,'Destination unavailable.');
      }
      return {method:approval.method,operation:approval.operation,name:folderName(identity.owner,approval.folder),...(approval.destination?{destination:destinationLabel(identity.owner,approval.destination)}:{})};
    }
    if(action==='cancel'){approvals.delete(digest(input.ticket));return {ok:true};}
    if(action==='options'&&approval.method==='passkey'){
      return secure.handle(req,approval.mount.identity,'options',{folder:approval.folder},id=>trail(identity.owner,id));
    }
    if(action==='confirm'){
      if(approval.method==='pin'&&identity.hash!==approval.mount.source)throw problem(403,'Confirm the PIN in the desktop app.');
      await secure.handle(req,{...approval.mount.identity,sourceHash:identity.hash},'unlock',
        {folder:approval.folder,pin:input.pin,ticket:input.challenge,response:input.response},id=>trail(identity.owner,id));
      if(!live(approval.mount)||approvals.get(digest(input.ticket))!==approval)throw problem(409,'Folder approval expired.');
      approval.approved=true;
      return {ok:true};
    }
    throw problem(405,'Folder approval unavailable.');
  }
  return {get,handle,live,authorizeMutation};
}
