// SPDX-License-Identifier: AGPL-3.0-only

async function bounded(operation,timeoutMs,stage){
  let timer;

  try{
    return await Promise.race([
      Promise.resolve().then(operation),

      new Promise((_resolve,reject)=>{
        timer=setTimeout(()=>{
          reject(new Error(
            'Dashboard startup timed out: '+stage
          ));
        },timeoutMs);
      })
    ]);
  }finally{
    clearTimeout(timer);
  }
}

export async function startPreparedDashboardWindow({
  candidate,
  hidden=false,
  url,
  createWindow,
  install,
  isQuitting,
  canReplace,
  onRecoveryState,
  onDiagnostic=()=>{},
  beforeShow=null,
  timeoutMs=15000
}){
  if(!Number.isSafeInteger(timeoutMs)||
     timeoutMs<1)
    throw new Error('Invalid startup timeout');

  let target;
  let expectedClose=false;
  let recovered=false;
  let replacementHidden=hidden;
  let stage='create-window';

  function diagnostic(event,error){
    try{
      onDiagnostic({
        stage,
        event,
        ...(error?{
          error:String(error.message??error)
        }:{})
      });
    }catch{}
  }

  function recover(reason){
    if(expectedClose||recovered)return;

    recovered=true;

    diagnostic(
      'recover',
      typeof reason==='string'
        ?reason
        :undefined
    );

    const replace=
      !isQuitting()&&canReplace(target);

    if(replace)
      onRecoveryState(true);

    try{
      if(target&&!target.isDestroyed())
        target.destroy();

      if(replace&&!isQuitting())
        createWindow({
          hidden:replacementHidden
        });
    }finally{
      if(replace)
        onRecoveryState(false);
    }
  }

  function interrupted(){
    return recovered||
      expectedClose||
      isQuitting()||
      target.isDestroyed();
  }

  if(isQuitting())return null;

  try{
    diagnostic('begin');

    target=createWindow({
      hidden,
      deferLoad:true,
      onLocalFailure:()=>recover('navigation-failed'),

      onExpectedClose(){
        expectedClose=true;
      }
    });

    target.on('show',()=>{
      replacementHidden=false;
    });

    target.on('hide',()=>{
      replacementHidden=true;
    });

    // A cold BrowserWindow may not yet have an
    // initialized Chromium page target.
    //
    // Initialize a neutral document before attaching
    // interception. No hosted account document runs.
    stage='initialize-neutral-document';

    diagnostic('begin');

    await bounded(
      ()=>target.loadURL('about:blank'),
      timeoutMs,
      stage
    );

    diagnostic('complete');

    if(interrupted())return null;

    stage='install-interception';

    diagnostic('begin');

    const adapter=await bounded(
      ()=>install({
        contents:target.webContents,
        candidate,
        destroy:recover
      }),
      timeoutMs,
      stage
    );

    diagnostic('complete');

    if(interrupted())return null;

    stage='navigate-dashboard';

    diagnostic('begin');

    await bounded(
      ()=>target.loadURL(url),
      timeoutMs,
      stage
    );

    diagnostic('complete');

    if(interrupted())return null;

    if(beforeShow){
      stage='validate-dashboard';

      diagnostic('begin');

      await bounded(
        ()=>beforeShow({
          target,
          adapter,
          isCurrent:()=>!interrupted()
        }),
        30000,
        stage
      );

      diagnostic('complete');

      if(interrupted())return null;
    }

    // Do not display the neutral initialization
    // document as the application's initial page.
    if(!hidden)
      target.show();

    stage='active';

    diagnostic('complete');

    return target;
  }catch(error){
    diagnostic('failed',error);

    recover('startup-failed');

    return null;
  }
}
