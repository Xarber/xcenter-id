// SPDX-License-Identifier: AGPL-3.0-only

const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;

const capability=/^[A-Za-z0-9_-]{43}$/;

export function validAirPlayRequest(value){
  if(
    !value||
    typeof value!=='object'||
    Object.keys(value).length!==5||
    typeof value.lease!=='string'||
    !uuid.test(value.lease)||
    typeof value.fileId!=='string'||
    !uuid.test(value.fileId)||
    typeof value.position!=='number'||
    !Number.isFinite(value.position)||
    value.position<0||
    value.position>10000000||
    typeof value.playing!=='boolean'||
    typeof value.muted!=='boolean'
  )return null;

  return {
    lease:value.lease,
    fileId:value.fileId,
    position:value.position,
    playing:value.playing,
    muted:value.muted
  };
}

export function validAirPlayGrant(value,now=Date.now()){
  if(
    !value||
    typeof value.grant!=='string'||
    !capability.test(value.grant)||
    value.path!=='/airplay-media/'+value.grant||
    typeof value.expires!=='number'||
    !Number.isFinite(value.expires)||
    value.expires<=now||
    value.expires>now+7210000
  )return null;

  return {
    grant:value.grant,
    expires:value.expires
  };
}

export function createDesktopAirPlay({
  issue,
  revoke,
  launch,
  now=Date.now,
  startupTimeout=10000
}){
  let current=null;

  function release(entry){
    const grant=entry.grant;

    entry.grant=null;

    if(!grant)return;

    void Promise.resolve()
      .then(()=>revoke(
        entry.request.fileId,
        grant.grant
      ))
      .catch(()=>{});
  }

  function close(entry){
    if(!entry||entry.closed)return;

    entry.closed=true;

    if(current===entry)
      current=null;

    clearTimeout(entry.startupTimer);
    clearTimeout(entry.expirationTimer);

    entry.complete?.(false);
    entry.complete=null;

    if(entry.child){
      try{entry.child.stdin.end();}catch{}
      try{entry.child.kill();}catch{}
    }

    release(entry);
  }

  async function start(owner,input){
    const request=validAirPlayRequest(input);

    if(!owner||!request||current)
      return false;

    const entry={
      owner,
      request,
      closed:false,
      ready:false,
      child:null,
      grant:null,
      complete:null,
      startupTimer:null,
      expirationTimer:null
    };

    current=entry;

    try{
      const response=await issue(request.fileId);

      const grant=validAirPlayGrant(
        response,now()
      );

      if(!grant){
        close(entry);
        return false;
      }

      entry.grant=grant;

      if(entry.closed||current!==entry){
        // Authorization may finish after the
        // originating preview has been dismissed.

        release(entry);
        return false;
      }

      entry.expirationTimer=setTimeout(
        ()=>close(entry),
        Math.max(0,grant.expires-now())
      );

      entry.expirationTimer.unref?.();

      const child=launch();

      entry.child=child;

      return await new Promise(resolve=>{
        entry.complete=resolve;

        let acknowledgement='';

        child.once('error',()=>close(entry));

        child.once('exit',()=>close(entry));

        child.stdin.on(
          'error',()=>close(entry)
        );

        child.stdout.setEncoding('utf8');

        child.stdout.on('data',data=>{
          if(entry.closed)return;

          acknowledgement+=data;

          if(
            acknowledgement.length>6||
            !'READY\n'.startsWith(
              acknowledgement
            )
          ){
            close(entry);
            return;
          }

          if(acknowledgement==='READY\n'){
            clearTimeout(entry.startupTimer);

            entry.ready=true;

            entry.complete?.(true);
            entry.complete=null;
          }
        });

        entry.startupTimer=setTimeout(
          ()=>close(entry),
          startupTimeout
        );

        // The helper receives no account cookie,
        // bearer token, pathname or arbitrary URL.

        child.stdin.write(
          JSON.stringify({
            grant:grant.grant,
            expires:grant.expires,
            position:request.position,
            playing:request.playing,
            muted:request.muted
          })+'\n',
          error=>{
            if(error)close(entry);
          }
        );
      });

    }catch{
      close(entry);
      return false;
    }
  }

  return {
    start,

    status(owner,lease){
      return !!(
        current&&
        current.owner===owner&&
        current.request.lease===lease&&
        current.ready&&
        !current.closed
      );
    },

    stop(owner,lease){
      if(
        !current||
        current.owner!==owner||
        current.request.lease!==lease
      )return false;

      close(current);
      return true;
    },

    stopOwner(owner){
      if(current?.owner===owner)
        close(current);
    },

    stopAll(){
      close(current);
    }
  };
}
