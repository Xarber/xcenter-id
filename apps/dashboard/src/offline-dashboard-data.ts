import {notificationPath,savedNotifications} from './account-alerts.ts';
import {accountMessage} from './account-locale.ts';
import {mailQuery} from './offline-mail-index.ts';
import {isPublicIcon} from './public-artwork.ts';
const replaceableSections=['calendar','reminders','contacts','file-container-preferences','sign-in-groups',notificationPath];
const readableSections=new Set([
  ...replaceableSections,'me','activity','support','tracked-items','devices','connected-apps','apps','data-grants','friends','friends/records',
  'files/shared','profile/visibility','username-change','mail/clients','mail/aliases','dav-accounts'
]);

const contactPhoto=/^contacts\/photo\/[A-Za-z0-9][A-Za-z0-9_.-]{0,180}$/;
const permissionPage=/^(?:connected-apps\/[a-zA-Z0-9_-]{1,100}\/permissions|app-data-permissions\?client=[a-zA-Z0-9_-]{1,100})$/;
export function canCacheDashboardRead(path:string){
  if(contactPhoto.test(path)||permissionPage.test(path)||readableSections.has(path)||/^app-backups\/[a-zA-Z0-9_-]{1,100}$/.test(path))return true;
  if(/^inbox\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\/view$/.test(path))return true;
  return mailQuery(path)?.q==='';
}

export function cacheDashboardResponse(path:string,method:string){
  return method==='POST'?replaceableSections.includes(path):
    (method==='GET'||method==='PUT'&&path.startsWith('connected-apps/'))&&canCacheDashboardRead(path);
}

// Account preferences are a display projection. Never retain app IDs, consent
// proofs, developer drafts or any material usable for a sign-in exchange.
export function accountGroupSnapshot(result:unknown){
  const {owner,groups}=(result??{}) as {owner?:string;groups?:unknown[]};
  if(typeof owner!=='string'||!owner||!Array.isArray(groups))return null;
  const rows=[];
  for(const group of groups){
    const {id,name,developer,enabled,apps}=(group??{}) as Record<string,unknown>;
    if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||typeof name!=='string'||
      typeof developer!=='string'||typeof enabled!=='boolean'||!Array.isArray(apps)||apps.length>30)return null;
    const members=[];
    for(const entry of apps){
      const {name,iconUrl}=(entry??{}) as Record<string,unknown>;
      if(typeof name!=='string')return null;
      members.push({name,iconUrl:isPublicIcon(iconUrl)?iconUrl:null});
    }
    rows.push({id,name,developer,enabled,apps:members});
  }
  return {owner,groups:rows};
}

export function sanitizeDashboardRead(path:string,result:unknown){
  if(path===notificationPath)return savedNotifications(result);
  if(path==='sign-in-groups')return accountGroupSnapshot(result);
  if(path==='calendar'||path==='reminders'||path==='contacts'){
    const {items}=(result??{}) as {items?:unknown[]};
    return Array.isArray(items)?{items}:null;
  }
  if(path==='support'){
    const rows=(result as {requests?:unknown[]})?.requests;
    if(!Array.isArray(rows))return null;
    return {requests:rows.slice(0,30).flatMap(row=>{
      const {id,subject,reply}=(row??{}) as Record<string,unknown>;
      return typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id)&&typeof subject==='string'&&
        (reply===null||typeof reply==='string')?[{id,subject:subject.slice(0,500),reply:reply?.slice(0,10000)??null}]:[];
    })};
  }
  if(contactPhoto.test(path)){
    const {tag,photo}=(result??{}) as {tag?:unknown;photo?:unknown};
    return typeof tag==='string'&&/^"[0-9a-f]{64}"$/.test(tag)&&typeof photo==='string'&&photo.length<=45000&&
      /^\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(photo)?{tag,photo}:null;
  }
  if(permissionPage.test(path)){
    const response=result as {permissions?:unknown[]};
    if(!Array.isArray(response?.permissions))return null;
    const allowed=new Set(path.startsWith('connected-apps/')
      ?['scope','required','enabled','canEnable','address']
      :['source','destination','sourceName','destinationName','sourceIcon','destinationIcon','label','collection','unsecure','tracked','enabled','blocked','global']);
    return {permissions:response.permissions.flatMap(row=>row&&typeof row==='object'
      ?[Object.fromEntries(Object.entries(row).filter(([key,value])=>allowed.has(key)&&
        (typeof value==='boolean'||typeof value==='string'||value===null)))]:[])};
  }
  if(path==='file-container-preferences'){
    const prefs=result as {showAll?:unknown;developerRecords?:unknown};
    if(typeof prefs?.showAll!=='boolean'||typeof prefs.developerRecords!=='boolean')return null;
    return {showAll:prefs.showAll,developerRecords:prefs.developerRecords};
  }
  if(path==='tracked-items'){
    const listing=result as {items?:Array<Record<string,unknown>>;apps?:unknown[]};
    if(!Array.isArray(listing?.items)||!Array.isArray(listing.apps))return null;
    // Do not retain friends' locations, notification state or grants.
    const items=listing.items.filter(item=>!('from' in item)&&typeof item.client==='string'&&typeof item.actor==='string')
      .map(({id,client,revision,updated,actor,data,photo})=>({id,client,revision,updated,actor,data,
        ...typeof photo==='string'&&photo.length<=45000?{photo}:{}}));
    return {items,apps:listing.apps,events:[],pushKey:'',friends:[],grants:[]};
  }
  if(path!=='me')return result;
  const response=result as {account?:Record<string,unknown>;sessionExpiresAt?:number;locked?:boolean};
  if(!response?.account||response.locked||!Number.isSafeInteger(response.sessionExpiresAt))return null;
  const account={...response.account};
  // This account snapshot is for UI presentation. Never persist credentials
  // or server-side management sessions with the offline profile.
  delete account.picture;
  return {account,sessionExpiresAt:response.sessionExpiresAt};
}

export const requiresConnection=()=>accountMessage('offlineNeedsConnection','This action needs an internet connection.');
export const unavailableOffline=()=>accountMessage('offlinePageUnsaved','Open this page while connected to see its saved information offline.');

// Evict the old thumbnail only once the server has committed the change.
export function changedPortrait(path:string,method:string,payload:unknown){
  if(path!=='contacts'||method!=='POST'||!payload||typeof payload!=='object'||
     !('id' in payload)||typeof payload.id!=='string'||!('action' in payload)||
     !(payload.action==='delete'||payload.action==='update'&&'photo' in payload))return [];
  const key='contacts/photo/'+payload.id;
  return contactPhoto.test(key)?[key]:[];
}
export function deletedMessageViews(path:string,method:string,payload:unknown,status?:number){
  if(method==='GET'&&status===404&&path.endsWith('/view')&&canCacheDashboardRead(path))return [path];
  if(method!=='DELETE'||path!=='inbox'||!payload||typeof payload!=='object'||!('ids' in payload)||!Array.isArray(payload.ids))return [];
  return [...new Set(payload.ids.filter((id):id is string=>typeof id==='string')
    .map(id=>'inbox/'+id+'/view').filter(canCacheDashboardRead))];
}

// Draft edits create a different message ID. A refreshed folder list can
// hide the earlier one without deleting the encrypted body at its old URL.
// Capture the owner before the request, then retire only confirmed changes.
export function changesStoredMail(path:string,method:string){
  if(method==='POST')return path==='inbox/drafts'||path==='inbox/draft-sync'||path==='mail/send';
  return (method==='DELETE'||method==='PATCH')&&(path==='inbox'||path.startsWith('inbox/'));
}

export function retiredMessageViews(path:string,method:string,payload:object|undefined,status:number,receipt:unknown,owner:string){
  if(method==='GET')return deletedMessageViews(path,method,payload,status);
  if(!changesStoredMail(path,method)||status<200||status>=300||!receipt||typeof receipt!=='object')return [];
  const saved=receipt as Record<string,unknown>;
  if(method==='DELETE'){
    if(path==='inbox')return saved.deleted?deletedMessageViews(path,method,payload):[];
    return saved.ok===true&&canCacheDashboardRead(path+'/view')?[path+'/view']:[];
  }
  if(method!=='POST'||!payload)return [];
  const input=payload as Record<string,unknown>;
  const prior=path==='mail/send'?input.draftId:input.id;
  if(typeof prior!=='string'||!canCacheDashboardRead('inbox/'+prior+'/view'))return [];
  if(path==='mail/send'){
    if(saved.ok!==true||saved.sentCopy!==true)return [];
  }else{
    if(status!==201||saved.id===prior||typeof saved.id!=='string'||!canCacheDashboardRead('inbox/'+saved.id+'/view'))return [];
    if(path==='inbox/draft-sync'&&(input.action!=='update'||input.owner!==owner||saved.owner!==owner||
      typeof input.operation!=='string'||!input.operation||saved.operation!==input.operation))return [];
  }
  return ['inbox/'+prior+'/view'];
}

// Each projection owns a separate queue. Replacing a snapshot invalidates
// reads started before it and waits for writes already in the storage bridge.
export function directoryCache(){
  const pages=new Map(replaceableSections.map(path=>[path,messageCacheQueue()]));
  return (path:string,method:string)=>{
    const queue=pages.get(path);
    if(!queue)return;
    const generation=queue.revision();
    return (write:()=>Promise<unknown>)=>method==='POST'?queue.remove(write):queue.save(generation,write);
  };
}
export function messageCacheQueue(){
  let generation=0;
  let pending=Promise.resolve();
  function enqueue(action:()=>Promise<unknown>){
    pending=pending.then(action).then(()=>{},()=>{});
    return pending;
  }
  return {
    revision:()=>generation,
    save(revision:number,write:()=>Promise<unknown>){
      return enqueue(async()=>{if(revision===generation)await write();});
    },
    remove(erase:()=>Promise<unknown>){
      generation++;
      return enqueue(erase);
    },
  };
}

// Message flags and folder membership affect the mailbox listing. The message
// body is immutable, but permanent deletion must retire both copies.
export function mailboxCache(){
  const index=messageCacheQueue();
  const bodies=messageCacheQueue();
  return {
    beginRead(path:string){
      const target=path.startsWith('inbox?')?index:
        path.startsWith('inbox/')&&path.endsWith('/view')?bodies:undefined;
      if(!target)return;
      const revision=target.revision();
      return (write:()=>Promise<unknown>)=>target.save(revision,write);
    },
    change:index.remove,
    remove:(dropBodies:()=>Promise<unknown>,dropRows:()=>Promise<unknown>)=>
      Promise.all([bodies.remove(dropBodies),index.remove(dropRows)]),
  };
}
