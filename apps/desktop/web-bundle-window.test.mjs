// SPDX-License-Identifier: AGPL-3.0-only

import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';

import {
  startPreparedDashboardWindow
} from './web-bundle-window.mjs';

function fixture(overrides={}){
  const events=[];
  const windows=[];

  let current=null;
  let quitting=false;
  let fatal;

  const candidate={
    digest:'a'.repeat(64)
  };

  function createWindow(options){
    const target=new EventEmitter();

    target.options=options;
    target.destroyed=false;
    target.webContents={};

    target.isDestroyed=()=>target.destroyed;

    target.show=()=>{
      target.emit('show');
    };

    target.destroy=()=>{
      if(target.destroyed)return;

      target.destroyed=true;

      events.push('destroy');

      if(current===target)
        current=null;
    };

    target.loadURL=async url=>{
      events.push('load:'+url);
    };

    windows.push(target);
    current=target;

    events.push(
      options.deferLoad
        ?'create-local'
        :'create-hosted'
    );

    return target;
  }

  const options={
    candidate,
    url:'https://id.xcenter.it/',
    createWindow,

    async install(config){
      events.push('install');

      assert.equal(
        config.candidate,
        candidate
      );

      fatal=config.destroy;
    },

    isQuitting:()=>quitting,

    canReplace:target=>
      !current||current===target,

    onRecoveryState:active=>{
      events.push('recovery:'+active);
    },

    ...overrides
  };

  return {
    options,
    events,
    windows,
    createWindow,
    fail:()=>fatal(),
    quit:()=>{quitting=true;}
  };
}

test('adapter installation completes before initial navigation',async()=>{
  const f=fixture();

  const target=await startPreparedDashboardWindow(
    f.options
  );

  assert.equal(target,f.windows[0]);

  assert.deepEqual(f.events,[
    'create-local',
    'load:about:blank',
    'install',
    'load:https://id.xcenter.it/'
  ]);
});

test('fatal interception destroys local window before hosted recovery',async()=>{
  const f=fixture();

  await startPreparedDashboardWindow(f.options);

  f.fail();

  assert.equal(f.windows.length,2);
  assert.equal(f.windows[0].isDestroyed(),true);
  assert.equal(f.windows[1].isDestroyed(),false);

  assert.deepEqual(
    f.events.slice(-4),
    [
      'recovery:true',
      'destroy',
      'create-hosted',
      'recovery:false'
    ]
  );
});

test('repeated failure notifications cannot create duplicate windows',async()=>{
  const f=fixture();

  await startPreparedDashboardWindow(f.options);

  f.fail();
  f.fail();

  f.windows[0].options.onLocalFailure();

  assert.equal(f.windows.length,2);
});

test('adapter installation failure falls back without local navigation',async()=>{
  const f=fixture({
    async install(){
      throw new Error('Fixture installation failure');
    }
  });

  assert.equal(
    await startPreparedDashboardWindow(f.options),
    null
  );

  assert.equal(f.windows.length,2);
  assert.equal(f.windows[0].destroyed,true);

  assert.equal(
    f.events.some(event=>event.startsWith('load:https:')),
    false
  );
});

test('initial navigation failure creates a fresh hosted renderer',async()=>{
  const f=fixture();

  const original=f.options.createWindow;

  f.options.createWindow=options=>{
    const target=original(options);

    if(options.deferLoad){
      target.loadURL=async()=>{
        throw new Error('Fixture navigation failure');
      };
    }

    return target;
  };

  assert.equal(
    await startPreparedDashboardWindow(f.options),
    null
  );

  assert.equal(f.windows.length,2);
  assert.equal(f.windows[0].destroyed,true);
});

test('failure during pending adapter installation prevents navigation',async()=>{
  const f=fixture();

  f.options.install=async config=>{
    config.destroy();
  };

  await startPreparedDashboardWindow(f.options);

  assert.equal(f.windows.length,2);

  assert.equal(
    f.events.some(event=>event.startsWith('load:https:')),
    false
  );
});

test('hidden windows recover without unexpectedly showing',async()=>{
  const f=fixture({
    hidden:true
  });

  await startPreparedDashboardWindow(f.options);

  f.fail();

  assert.equal(
    f.windows[1].options.hidden,
    true
  );
});

test('visible windows recover visibly',async()=>{
  const f=fixture({
    hidden:true
  });

  await startPreparedDashboardWindow(f.options);

  f.windows[0].emit('show');

  f.fail();

  assert.equal(
    f.windows[1].options.hidden,
    false
  );
});

test('later background hiding is preserved during recovery',async()=>{
  const f=fixture();

  await startPreparedDashboardWindow(f.options);

  f.windows[0].emit('hide');

  f.fail();

  assert.equal(
    f.windows[1].options.hidden,
    true
  );
});

test('intentional close does not recreate a window',async()=>{
  const f=fixture();

  await startPreparedDashboardWindow(f.options);

  f.windows[0].options.onExpectedClose();

  f.windows[0].destroy();

  f.fail();

  assert.equal(f.windows.length,1);
});

test('shutdown never creates a replacement renderer',async()=>{
  const f=fixture();

  await startPreparedDashboardWindow(f.options);

  f.quit();

  f.fail();

  assert.equal(f.windows.length,1);
  assert.equal(f.windows[0].destroyed,true);
});

test('startup does nothing if application is already quitting',async()=>{
  const f=fixture();

  f.quit();

  await startPreparedDashboardWindow(f.options);

  assert.equal(f.windows.length,0);
});

test('stale failure cannot replace a newer current window',async()=>{
  const f=fixture();

  await startPreparedDashboardWindow(f.options);

  const newer=f.createWindow({
    hidden:false
  });

  f.fail();

  assert.equal(f.windows.length,2);
  assert.equal(f.windows[0].destroyed,true);
  assert.equal(newer.destroyed,false);
});


test('neutral initialization failure never installs interception',async()=>{
  const f=fixture();

  const original=f.options.createWindow;

  f.options.createWindow=options=>{
    const target=original(options);

    if(options.deferLoad){
      target.loadURL=async url=>{
        assert.equal(url,'about:blank');

        throw new Error(
          'Neutral initialization failed'
        );
      };
    }

    return target;
  };

  assert.equal(
    await startPreparedDashboardWindow(f.options),
    null
  );

  assert.equal(f.windows.length,2);
  assert.equal(f.windows[0].destroyed,true);
  assert.equal(f.events.includes('install'),false);
});

test('stalled adapter installation has bounded recovery',async()=>{
  const diagnostics=[];

  const f=fixture({
    timeoutMs:20,

    install(){
      return new Promise(()=>{});
    },

    onDiagnostic:event=>{
      diagnostics.push(event);
    }
  });

  assert.equal(
    await startPreparedDashboardWindow(f.options),
    null
  );

  assert.equal(f.windows.length,2);
  assert.equal(f.windows[0].destroyed,true);

  assert.ok(
    diagnostics.some(event=>
      event.stage==='install-interception'&&
      event.event==='failed'&&
      event.error.includes('timed out')
    )
  );

  assert.equal(
    f.events.some(event=>
      event.startsWith('load:https:')
    ),
    false
  );
});

test('visible local window is shown only after dashboard navigation',async()=>{
  const f=fixture();

  const original=f.options.createWindow;

  f.options.createWindow=options=>{
    const target=original(options);

    target.show=()=>{
      f.events.push('show');

      target.emit('show');
    };

    return target;
  };

  await startPreparedDashboardWindow(f.options);

  assert.deepEqual(f.events,[
    'create-local',
    'load:about:blank',
    'install',
    'load:https://id.xcenter.it/',
    'show'
  ]);
});
