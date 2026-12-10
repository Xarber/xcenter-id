import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createNativeTabState,
  selectNativeTab,
  replaceNativeTabStack,
  pushActiveTabRoute,
  dismissActiveTabRoute,
  nativeRoute,
  nativeRouteKey,
  retainOrdinaryFileRoutes
} from '../src/native-navigation.ts';

const initial=()=>createNativeTabState(tab=>tab);

test('all five primary tabs own separate roots',()=>{
  const state=initial();

  assert.deepEqual(
    Object.keys(state.stacks),
    ['dashboard','devices','apps','files','mail']
  );

  assert.notEqual(
    state.stacks.dashboard,state.stacks.devices
  );

  for(const [tab,routes] of Object.entries(state.stacks)){
    assert.equal(routes.length,1);
    assert.equal(routes[0].page,tab);
  }
});

test('switching tabs restores independent detail stacks',()=>{
  let state=initial();

  state=selectNativeTab(state,'mail');

  const message={
    ...nativeRoute('mail'),
    detail:{
      kind:'mail-message',
      id:'test-message'
    }
  };

  state=pushActiveTabRoute(state,'mail',message);

  state=selectNativeTab(state,'apps');

  const permission=nativeRoute('permissions','fixture');

  state=pushActiveTabRoute(
    state,'apps',permission
  );

  state=selectNativeTab(state,'mail');

  assert.equal(state.stacks.mail.length,2);

  assert.equal(
    state.stacks.mail.at(-1).detail.id,
    'test-message'
  );

  state=selectNativeTab(state,'apps');

  assert.equal(
    state.stacks.apps.at(-1).permissionClient,
    'fixture'
  );
});

test('inactive callbacks cannot modify another stack',()=>{
  let state=selectNativeTab(initial(),'mail');

  const message={
    ...nativeRoute('mail'),
    detail:{kind:'mail-message',id:'fixture'}
  };

  state=pushActiveTabRoute(state,'mail',message);

  state=selectNativeTab(state,'devices');

  assert.equal(
    dismissActiveTabRoute(
      state,'mail',nativeRouteKey(message),1
    ),
    state
  );

  assert.equal(
    pushActiveTabRoute(
      state,'mail',nativeRoute('settings')
    ),
    state
  );

  assert.equal(state.stacks.mail.length,2);
  assert.equal(state.stacks.devices.length,1);
});

test('back dismisses only the current tab detail',()=>{
  let state=selectNativeTab(initial(),'apps');

  const detail=nativeRoute('permissions','fixture');

  state=pushActiveTabRoute(state,'apps',detail);

  state=dismissActiveTabRoute(
    state,'apps',nativeRouteKey(detail),1
  );

  assert.equal(state.selected,'apps');
  assert.equal(state.stacks.apps.length,1);
  assert.equal(state.stacks.mail.length,1);
});

test('explicit sidebar routes preserve unrelated tabs',()=>{
  let state=selectNativeTab(initial(),'mail');

  state=pushActiveTabRoute(
    state,'mail',{
      ...nativeRoute('mail'),
      detail:{kind:'mail-message',id:'fixture'}
    }
  );

  state=replaceNativeTabStack(state,[
    nativeRoute('dashboard'),
    nativeRoute('settings')
  ]);

  assert.equal(state.selected,'dashboard');
  assert.equal(state.stacks.dashboard.length,2);
  assert.equal(state.stacks.mail.length,2);
});

test('device review is discarded when switching away',()=>{
  let state=selectNativeTab(initial(),'devices');

  state=pushActiveTabRoute(
    state,'devices',nativeRoute('device-signin')
  );

  state=pushActiveTabRoute(
    state,'devices',{
      ...nativeRoute('device-signin'),
      detail:{kind:'device-review',review:{}}
    }
  );

  state=selectNativeTab(state,'mail');

  assert.equal(state.stacks.devices.length,2);

  assert.equal(
    state.stacks.devices.at(-1).page,
    'device-signin'
  );
});

test('new account navigation contains no previous history',()=>{
  let old=selectNativeTab(initial(),'mail');

  old=pushActiveTabRoute(
    old,'mail',{
      ...nativeRoute('mail'),
      detail:{kind:'mail-message',id:'private'}
    }
  );

  const fresh=initial();

  assert.equal(fresh.selected,'dashboard');
  assert.equal(fresh.stacks.mail.length,1);
  assert.equal(old.stacks.mail.length,2);
});

const root={
  key:'files',
  folder:null
};

const ordinary={
  key:'folder:a',
  folder:'a',
  ordinary:true
};

test('ordinary folder depth is retained',()=>{
  const nested={
    key:'folder:b',
    folder:'b',
    ordinary:true
  };

  assert.deepEqual(
    retainOrdinaryFileRoutes([root,ordinary,nested]),
    [root,ordinary,nested]
  );
});

test('protected and unknown folder paths are discarded',()=>{
  for(const unknown of [
    {key:'secure',folder:'s',ordinary:false},
    {key:'unknown',folder:'u'}
  ]){
    const child={
      key:'child',
      folder:'child',
      ordinary:true
    };

    assert.deepEqual(
      retainOrdinaryFileRoutes([
        root,ordinary,unknown,child
      ]),
      [root,ordinary]
    );
  }
});

test('preview and app-container state is not restored blindly',()=>{
  assert.deepEqual(
    retainOrdinaryFileRoutes([
      root,ordinary,
      {
        key:'preview',
        folder:'a',
        ordinary:true,
        preview:{private:true}
      }
    ]),
    [root,ordinary]
  );

  assert.deepEqual(
    retainOrdinaryFileRoutes([
      root,
      {
        key:'app',
        folder:null,
        app:{client:'fixture'}
      }
    ]),
    [root]
  );
});
