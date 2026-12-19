type ReceiverGrant={
  grant:string;
  path:string;
  expires:number;
};

export function validReceiverGrant(
  value:unknown
):ReceiverGrant|null{
  if(!value||typeof value!=='object')
    return null;

  const grant=value as Partial<ReceiverGrant>;

  if(
    typeof grant.grant!=='string'||
    !/^[A-Za-z0-9_-]{43}$/.test(grant.grant)||
    grant.path!=='/airplay-media/'+grant.grant||
    typeof grant.expires!=='number'||
    !Number.isFinite(grant.expires)||
    grant.expires<=Date.now()
  )return null;

  return {
    grant:grant.grant,
    path:grant.path,
    expires:grant.expires
  };
}

export function createVideoReceiver({
  issue,
  revoke,
  timeoutMs=3000
}:{
  issue:()=>Promise<unknown>;
  revoke:(grant:string)=>Promise<unknown>;
  timeoutMs?:number;
}){
  let disposed=false;
  let settled=false;
  let active:ReceiverGrant|null=null;

  let timer:ReturnType<typeof setTimeout>|undefined;

  let complete:
    ((grant:ReceiverGrant|null)=>void)|undefined;

  let pending:Promise<ReceiverGrant|null>|undefined;

  function release(grant:ReceiverGrant){
    try{
      void Promise.resolve(
        revoke(grant.grant)
      ).catch(()=>{});
    }catch{}
  }

  function finish(grant:ReceiverGrant|null){
    if(settled)return;

    settled=true;

    if(timer!==undefined){
      clearTimeout(timer);
      timer=undefined;
    }

    complete?.(grant);
    complete=undefined;
  }

  return {
    prepare(){
      if(disposed)
        return Promise.resolve(null);

      if(pending)
        return pending;

      pending=new Promise(resolve=>{
        complete=resolve;
      });

      timer=setTimeout(()=>{
        // Playback must remain available if receiver
        // preparation is slow or unavailable.
        finish(null);
      },timeoutMs);

      void Promise.resolve()
        .then(()=>disposed?null:issue())
        .then(value=>{
          const grant=validReceiverGrant(value);

          if(!grant){
            finish(null);
            return;
          }

          if(disposed||settled){
            // A response arriving after dismissal or
            // timeout must not leave an unused grant.
            release(grant);
            return;
          }

          active=grant;
          finish(grant);

        })
        .catch(()=>{
          finish(null);
        });

      return pending;
    },

    dispose(){
      if(disposed)return;

      disposed=true;

      finish(null);

      if(active){
        release(active);
        active=null;
      }
    }
  };
}
