// SPDX-License-Identifier: AGPL-3.0-only
// Only the main process can resolve a release identity. A renderer may
// approve one previously offered digest but cannot supply a URL or key.
export function createDesktopUpdates({getRuntime,preferences,requestRestart,now=Date.now}){
  let pending=null, checkedAt=0, result=null, owner=null;
  function reset(){
    owner=getRuntime();checkedAt=0;result=null;
  }
  async function run(automatic,digest){
    const target=getRuntime();
    if(owner!==target)reset();
    if(!target)return {action:'unavailable'};
    if(digest!==null&&(typeof digest!=='string'||result?.action!=='available'||result.digest!==digest))
      throw new Error('Review the current update first.');
    const signal=AbortSignal.timeout(120000);
    const execute=expectedDigest=>target.checkForUpdate({signal,download:!!expectedDigest,expectedDigest});
    try{
      let current=await execute(digest);
      if(automatic&&current.action==='available'&&preferences().autoCheck&&preferences().autoDownload&&target===getRuntime())
        current=await execute(current.digest);
      if(target!==getRuntime())return {action:'unavailable'};
      if(current.action==='staged'&&!automatic){
        if(current.digest!==digest)throw new Error('Dashboard update changed.');
        await requestRestart(current.digest);
      }
      result=current;
      if(current.action!=='unavailable')checkedAt=now();
      return current;
    }catch{
      result={action:'failed'};
      return result;
    }
  }
  return {
    snapshot(){
      if(owner!==getRuntime())reset();
      return {checkedAt,result,working:pending!==null};
    },
    check({automatic=false,digest=null}={}){
      if(owner!==getRuntime())reset();
      if(pending)return digest===null?pending:Promise.reject(new Error('An update is in progress.'));
      if(automatic&&(!preferences().autoCheck||preferences().requestedUpdate||
        (checkedAt&&now()-checkedAt<30*60*1000)))return Promise.resolve(result);
      pending=run(automatic,digest).finally(()=>{pending=null;});
      return pending;
    }
  };
}
