// SPDX-License-Identifier: AGPL-3.0-only
type Copy={owner:string;folder:string|null;id:string;leaseExpiresAt:number};

// Keep only the active folder in the index. Check expiry even when a suspended
// app's timer hasn't run yet. The caller still verifies the size and digest.
export function downloadIndex<T extends Copy>(tracks:readonly T[],owner:string,folder:string|null){
  const byId=new Map<string,T>();
  let expires=Infinity;
  for(const copy of tracks){
    if(copy.owner!==owner||copy.folder!==folder)continue;
    byId.set(copy.id,copy);
    expires=Math.min(expires,copy.leaseExpiresAt);
  }
  return {
    byId,
    expires,
    find(id:string,now=Date.now()){
      const copy=byId.get(id);
      if(copy&&copy.leaseExpiresAt>now)return copy;
    },
  };
}

// One reader per mounted folder. A foreground write owns the visible list
// until it finishes. If a change arrives during a write or an older scan,
// request one fresh scan afterwards instead of replaying the old snapshot.
export function catalogReader<T>(read:()=>Promise<T>,publish:(rows:T)=>void){
  let requested=false,reading=false,closed=false,writes=0;
  async function refresh(){
    if(closed)return;
    requested=true;
    if(reading||writes)return;
    reading=true;
    try{
      while(requested&&!writes&&!closed){
        requested=false;
        let rows:T;
        try{rows=await read();}catch{continue;} // Keep the last good view on a storage failure.
        if(!closed&&!requested&&!writes)publish(rows);
      }
    }finally{reading=false;}
  }
  return {
    refresh,
    hold(){
      writes++;
      if(reading)requested=true;
      let held=true;
      return ()=>{
        if(!held)return;
        held=false;
        writes--;
        if(!writes&&requested)void refresh();
      };
    },
    close(){closed=true;},
  };
}
