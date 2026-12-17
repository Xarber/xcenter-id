// SPDX-License-Identifier: AGPL-3.0-only
// Never let an unresponsive native transport block cached navigation. A
// superseded probe must not revoke the account that replaced its session.
export async function sessionProbe<T>(
  read:(signal:AbortSignal)=>Promise<T>,
  invalidate:()=>Promise<void>,
  parent?:AbortSignal,timeout=12000
):Promise<T>{
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  const timer=setTimeout(cancel,timeout);
  parent?.addEventListener('abort',cancel,{once:true});
  try{
    const aborted=new Promise<never>((_,reject)=>{
      controller.signal.addEventListener('abort',()=>reject(Object.assign(
        new Error('Session check interrupted.'),{name:'AbortError'})),{once:true});
    });
    if(parent?.aborted){cancel();return await aborted;}
    return await Promise.race([read(controller.signal),aborted]);
  }catch(error){
    if(!controller.signal.aborted&&error instanceof Error&&'status' in error&&
      (error.status===401||error.status===403))await invalidate();
    throw error;
  }finally{
    clearTimeout(timer);
    parent?.removeEventListener('abort',cancel);
  }
}
