import {setImmediate as yieldToRequests} from 'node:timers/promises';

const sections=['users','apps','developers','support','usernames','storage'];
const allowedSizes=new Set([10,25,50,100]);

export const matchAdminQuery=(query,...values)=>values.some(value=>typeof value==='string'&&value.toLowerCase().includes(query));

// Clamp oversized page numbers to the last page, without collecting the entire
// directory. Never hold an SQLite iterator or a write transaction over a yield.
export function pageBuffer(page,size){
  let total=0,current=1,items=[],requested;
  function add(entry){
    if(items.length===size){items=[];current++;}
    items.push(entry);
    if(current===page)requested=items;
    total++;
  }
  return {add,result:()=>({total,page:Math.min(page,current),items:requested??items})};
}

export async function collectPage(entries,page,size){
  const buffer=pageBuffer(page,size);
  for await(const entry of entries)buffer.add(entry);
  return buffer.result();
}

export async function nextSearchBatch(aborted){
  await yieldToRequests();
  return !aborted();
}

export function createAdminSearch({accounts,registry,mail,volumes}){
  const pending=new Set();
  return async function search(req,res,url){
    const headers={'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    const answer=(status,value)=>res.writeHead(status,headers).end(JSON.stringify(value));
    if(req.method!=='GET')return answer(405,{error:'Method unavailable.'});
    if(accounts.adminStatus(req)!==200)return answer(403,{error:'Confirm administrator access.'});
    const session=accounts.current(req);
    const query=(url.searchParams.get('q')??'').trim().toLowerCase();
    const section=url.searchParams.get('section');
    const page=Number(url.searchParams.get('page')??1);
    const size=Number(url.searchParams.get('size')??10);
    if(query.length<2||query.length>120||section&&!sections.includes(section)||!Number.isSafeInteger(page)||page<1||!allowedSizes.has(size)){
      return answer(422,{error:'Enter a search of 2–120 characters or select a valid page.'});
    }
    if(!session||pending.has(session.hash))return answer(429,{error:'A search is already running.'});
    pending.add(session.hash);
    try{
      let lostAccess=false;
      const aborted=()=>{
        if(res.destroyed||lostAccess)return true;
        lostAccess=accounts.adminStatus(req)!==200||accounts.current(req)?.hash!==session.hash;
        return lostAccess;
      };
      const sources={
        apps:()=>registry.searchAdminApps(query,owner=>accounts.username(owner),aborted),
        developers:()=>registry.searchAdminDevelopers(query,owner=>accounts.username(owner),aborted),
        support:()=>mail?.searchSupport(query,aborted)??[],
        usernames:()=>accounts.searchAdminUsernameChanges(query,aborted),
        storage:()=>volumes().filter(item=>matchAdminQuery(query,item.id,item.label,item.status))
          .map(item=>({id:item.id,title:item.label,description:item.status})),
      };
      const groups=Object.create(null);
      for(const key of section?[section]:sections){
        if(aborted())break;
        groups[key]=key==='users'?await accounts.searchAdminUserPage(query,aborted,page,size):
          await collectPage(await sources[key](),page,size);
      }
      if(res.destroyed)return;
      if(aborted()){
        return answer(403,{error:'The administrator session changed.'});
      }
      return answer(200,{groups});
    }finally{
      pending.delete(session.hash);
    }
  };
}
