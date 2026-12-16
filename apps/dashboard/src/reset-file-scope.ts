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
