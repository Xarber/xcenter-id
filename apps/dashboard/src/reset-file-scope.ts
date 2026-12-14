// SPDX-License-Identifier: AGPL-3.0-only
export async function resetFileScope(request:(signal:AbortSignal)=>Promise<{ok?:boolean}|null>,timeout=8000){
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),timeout);
  try{
    const reply=await request(controller.signal);
    if(reply?.ok!==true)throw new Error('Missing secure folder reset confirmation.');
  }finally{
    clearTimeout(timer);
  }
}
