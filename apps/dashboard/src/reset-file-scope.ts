// SPDX-License-Identifier: AGPL-3.0-only
export async function resetFileScope(request:(signal:AbortSignal)=>Promise<{ok?:boolean}|null>,timeout=8000){
  const controller=new AbortController();
  // Some native transports don't settle their promise when cancelled.
  let timer:ReturnType<typeof setTimeout>|undefined;
  const deadline=new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>{
      const failure=Object.assign(new Error('Secure folder reset timed out.'),{name:'AbortError'});
      reject(failure);
      controller.abort();
    },timeout);
  });
  try{
    const reply=await Promise.race([request(controller.signal),deadline]);
    if(reply?.ok!==true)throw new Error('Missing secure folder reset confirmation.');
  }finally{
    clearTimeout(timer);
  }
}

// Cache fallback is reserved for transport failures, never revoked authorization
// or a successful HTTP response without an explicit reset acknowledgement.
export function resetUnavailable(error:unknown){
  if(!(error instanceof Error))return false;
  if('status' in error)return [502,503,504].includes(Number(error.status));
  return error.name==='AbortError'||error instanceof TypeError;
}

export function validOfflineSession(token:string,current:string|null,expires:number|undefined,now=Date.now()){
  return token===current&&validOfflineExpiry(expires,now);
}

export function validOfflineExpiry(expires:unknown,now=Date.now()):expires is number{
  return typeof expires==='number'&&Number.isSafeInteger(expires)&&expires>now;
}
