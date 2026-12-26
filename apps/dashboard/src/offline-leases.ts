// SPDX-License-Identifier: AGPL-3.0-only
// Only an authenticated, complete per-account answer may extend a saved
// copy or mark it for removal. A transport failure is never a revocation.
export type CopyIdentity={owner:string;id:string;folder:string|null;sha256:string;size:number;storage?:'file';leaseExpiresAt:number};
type Request=(path:string,data:{owner:string;ids:string[]})=>Promise<any>;
type Decision<T>={
  copy:T;result:'unavailable'|'changed'|'unknown'|'current';expires:number
};
const idPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hashPattern=/^[a-f0-9]{64}$/;
function invalid():never {throw Error('Refresh this download while connected.');}

export function unchangedCopy(a:CopyIdentity,b:CopyIdentity){
  return a.id===b.id&&a.owner===b.owner&&a.folder===b.folder&&a.sha256===b.sha256&&a.storage===b.storage&&
    a.size===b.size&&a.leaseExpiresAt===b.leaseExpiresAt;
}

export async function checkLeases<T extends CopyIdentity>(
  owner:string,copies:readonly T[],request:Request,live:()=>boolean,
  now:()=>number=Date.now
):Promise<Decision<T>[]>{
  if(!idPattern.test(owner)||copies.some(row=>row.owner!==owner||!idPattern.test(row.id))||
      new Set(copies.map(row=>row.id)).size!==copies.length)invalid();
  const results:Decision<T>[]=[];
  for(let offset=0;offset<copies.length;offset+=64){
    if(!live())invalid();
    const batch=copies.slice(offset,offset+64);
    const data=await request('files/offline-leases',{owner,ids:batch.map(row=>row.id)});
    const expires=data?.leaseExpiresAt;
    if(!live()||data?.owner!==owner||!Number.isSafeInteger(expires)||expires<=now()||
      expires>now()+31*24*60*60*1000||!Array.isArray(data.items)||data.items.length!==batch.length)invalid();
    batch.forEach((copy,i)=>{
      const row=data.items[i];
      if(row?.id!==copy.id||typeof row.available!=='boolean')invalid();
      if(!row.available){
        if(['size','folder','sha256','storage'].some(field=>field in row))invalid();
        results.push({copy,expires,result:'unavailable'});
        return;
      }
      if(row.folder!==null&&(typeof row.folder!=='string'||!idPattern.test(row.folder))||
        row.storage!=='file'&&row.storage!=='music'||!Number.isSafeInteger(row.size)||row.size<0||
        row.sha256!==null&&(typeof row.sha256!=='string'||!hashPattern.test(row.sha256)))invalid();
      const result=row.folder!==copy.folder||row.storage!==(copy.storage??'music')?'unavailable':
        row.sha256===null?'unknown':row.size!==copy.size||row.sha256!==copy.sha256?'changed':'current';
      results.push({copy,result,expires});
    });
  }
  if(!live()||results.some(entry=>entry.expires<=now()))invalid();
  return results;
}
