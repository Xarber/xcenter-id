import assert from 'node:assert/strict';
import test from 'node:test';

import {
  WebAudioSession
} from '../src/web-audio-session.ts';

const libraryId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const tracks=[
  {
    id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    name:'First.mp3',
    size:100,
    favorite:true
  },
  {
    id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    name:'Second.mp3',
    size:100,
    favorite:false
  },
  {
    id:'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
    name:'Third.mp3',
    size:100,
    favorite:true
  }
];

class FakeAudio extends EventTarget{
  paused=true;
  currentTime=0;
  duration=120;
  playbackRate=1;
  volume=1;
  muted=false;
  src='';
  title='';
  removed=false;

  play(){
    this.paused=false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  }

  pause(){
    if(this.paused)return;

    this.paused=true;
    this.dispatchEvent(new Event('pause'));
  }

  load(){
    this.currentTime=0;
    this.dispatchEvent(new Event('loadedmetadata'));
  }

  removeAttribute(name){
    if(name==='src')this.src='';
  }

  remove(){
    this.removed=true;
  }
}

function fixture(t){
  let owner='owner';
  let locked=false;
  let protectedFolder=false;

  let files=tracks.map(track=>({...track}));

  const players=[];
  const handlers=new Map();

  const media={
    metadata:null,
    playbackState:'none',

    setActionHandler(action,handler){
      handlers.set(action,handler);
    },

    setPositionState(){}
  };

  const controller=new WebAudioSession({
    createAudio(){
      const player=new FakeAudio();
      players.push(player);

      return player;
    },

    mediaSession:()=>media,

    createMetadata:value=>value,

    request:async path=>{
      if(path==='me'){
        return {
          account:{
            id:owner,
            profile:{username:owner}
          },
          locked
        };
      }

      if(path==='files?folder='+libraryId){
        return {
          breadcrumbs:[{
            id:libraryId,
            kind:'music',
            secure:protectedFolder
          }],
          files
        };
      }

      if(path.endsWith('?audioMetadata=1')){
        return {
          title:'Embedded title',
          artist:'Embedded artist',
          artwork:'/9j/2Q=='
        };
      }

      throw new Error('Unexpected request: '+path);
    }
  });

  controller.setScope('owner');

  t.after(()=>controller.setScope(null));

  function open(favoritesOnly=false,id=tracks[0].id){
    controller.open({
      libraryId,
      kind:'music',
      favoritesOnly,
      tracks:files
    },id,true);
  }

  return {
    controller,
    players,
    handlers,
    media,
    open,

    setFiles(value){
      files=value;
    },

    setOwner(value){
      owner=value;
    },

    setLocked(value){
      locked=value;
    },

    setProtected(value){
      protectedFolder=value;
    }
  };
}

test('audio survives preview subscription changes',async t=>{
  const f=fixture(t);

  f.open();

  assert.equal(await f.controller.verify(),true);

  const unsubscribe=f.controller.subscribe(()=>{});

  unsubscribe();

  assert.equal(f.controller.getSnapshot().playing,true);
  assert.equal(f.players.length,1);
  assert.equal(f.players[0].removed,false);

  f.controller.seek(47);

  assert.equal(f.controller.getSnapshot().time,47);

  f.controller.requestReturn();

  assert.equal(
    f.controller.consumeReturn(libraryId),
    true
  );

  assert.equal(
    f.controller.consumeReturn(libraryId),
    false
  );

  assert.equal(f.controller.getSnapshot().time,47);
});

test('offline playback uses authorized local audio and releases it on account switch',async t=>{
  const audio=new FakeAudio();
  const requests=[];
  let releases=0;
  const controller=new WebAudioSession({
    createAudio:()=>audio,
    mediaSession:()=>null,
    createMetadata:value=>value,
    online:()=>false,
    request:async path=>{requests.push(path);throw new Error('Offline');},
    offlineQueue:async (owner,folder)=>{
      assert.equal(owner,'owner');
      assert.equal(folder,libraryId);
      return [tracks[0]];
    },
    offlineSource:async (owner,folder,id)=>{
      assert.deepEqual([owner,folder,id],['owner',libraryId,tracks[0].id]);
      return {url:'blob:downloaded-track',preview:{type:'music',details:{title:'Saved title'}},expires:Date.now()+60_000,sha256:'verified',dispose:()=>{releases++;}};
    }
  });
  t.after(()=>controller.setScope(null));
  controller.setScope('owner');
  controller.open({libraryId,kind:'music',tracks},tracks[0].id,true);
  assert.equal(await controller.verify(),true);
  assert.equal(audio.src,'blob:downloaded-track');
  assert.equal(controller.getSnapshot().details.title,'Saved title');
  assert.deepEqual(requests,[]);

  controller.setScope('another-owner');
  assert.equal(releases,1);
  assert.equal(audio.src,'');
});

test('favorites queue advances without adding nonfavorites',async t=>{
  const f=fixture(t);

  f.open(true);

  await f.controller.step(1);

  assert.equal(
    f.controller.getSnapshot().track.id,
    tracks[2].id
  );

  await f.controller.step(-1);

  assert.equal(
    f.controller.getSnapshot().track.id,
    tracks[0].id
  );

  assert.equal(f.players.length,1);

  // Reopen the current track from the full library.
  f.controller.seek(30);

  f.open(false);

  assert.equal(f.controller.getSnapshot().time,30);

  await f.controller.step(1);

  assert.equal(
    f.controller.getSnapshot().track.id,
    tracks[1].id
  );
});

test('system artwork and controls clear on account switch',async t=>{
  const f=fixture(t);

  f.open();

  await new Promise(resolve=>setImmediate(resolve));

  assert.equal(f.media.metadata.title,'Embedded title');
  assert.equal(f.media.metadata.artist,'Embedded artist');

  assert.ok(
    f.media.metadata.artwork.some(
      item=>item.src.startsWith('data:image/jpeg;base64,')
    )
  );

  assert.equal(typeof f.handlers.get('pause'),'function');

  f.handlers.get('pause')();

  assert.equal(f.controller.getSnapshot().playing,false);
  assert.equal(f.media.playbackState,'paused');

  f.handlers.get('play')();

  assert.equal(f.controller.getSnapshot().playing,true);

  f.controller.setScope('another-account');

  assert.equal(f.media.metadata,null);
  assert.equal(f.media.playbackState,'none');
  assert.equal(f.handlers.get('play'),null);
  assert.equal(f.controller.getSnapshot().track,null);
  assert.equal(f.players[0].removed,true);
  assert.equal(f.players[0].src,'');
});

test('revoked or replaced accounts clear playback',async t=>{
  const f=fixture(t);

  f.open();

  f.setOwner('different-owner');

  assert.equal(await f.controller.verify(),false);

  assert.equal(f.controller.getSnapshot().track,null);

  f.setOwner('owner');

  f.open();

  f.setLocked(true);

  assert.equal(await f.controller.verify(),false);

  assert.equal(f.controller.getSnapshot().track,null);
});

test('protected folder transition clears playback',async t=>{
  const f=fixture(t);

  f.open();

  f.setProtected(true);

  assert.equal(await f.controller.verify(),false);

  assert.equal(f.controller.getSnapshot().track,null);
});

test('renaming updates track metadata without replacing player',async t=>{
  const f=fixture(t);

  f.open();

  f.controller.seek(12);

  f.setFiles([
    {...tracks[0],name:'Renamed.mp3'},
    tracks[1],tracks[2]
  ]);

  assert.equal(await f.controller.verify(),true);

  assert.equal(
    f.controller.getSnapshot().track.name,
    'Renamed.mp3'
  );

  assert.equal(f.players.length,1);
  assert.equal(f.controller.getSnapshot().time,12);
});

test('removing the playing file stops playback',async t=>{
  const f=fixture(t);

  f.open();

  f.setFiles(tracks.slice(1));

  assert.equal(await f.controller.verify(),false);

  assert.equal(f.controller.getSnapshot().track,null);
});

test('new favorites do not expand an existing filtered queue',async t=>{
  const f=fixture(t);

  f.open(true);

  f.setFiles(
    tracks.map(track=>({...track,favorite:true}))
  );

  await f.controller.step(1);

  assert.equal(
    f.controller.getSnapshot().track.id,
    tracks[2].id
  );
});


test('preview leases cannot clear newer audio sessions',async t=>{
  const f=fixture(t);

  f.open();

  assert.equal(await f.controller.verify(),true);

  let videoStops=0;

  const release=f.controller.claimPreviewMedia(()=>{
    videoStops++;
  });

  assert.ok(release);
  assert.equal(f.controller.getSnapshot().track,null);
  assert.equal(f.players[0].removed,true);

  f.open();

  assert.equal(videoStops,1);
  assert.equal(f.controller.getSnapshot().playing,true);

  release();

  assert.equal(videoStops,1);
  assert.equal(f.controller.getSnapshot().playing,true);
});

test('account changes release preview media exactly once',t=>{
  const f=fixture(t);

  let stops=0;

  const release=f.controller.claimPreviewMedia(()=>{
    stops++;
  });

  assert.ok(release);

  f.controller.setScope('another-account');

  assert.equal(stops,1);

  release();

  assert.equal(stops,1);

  f.controller.setScope(null);

  assert.equal(
    f.controller.claimPreviewMedia(()=>{}),
    null
  );
});

test('new preview ownership releases the old preview',t=>{
  const f=fixture(t);

  let first=0;
  let second=0;

  const oldRelease=f.controller.claimPreviewMedia(()=>{
    first++;
  });

  const newRelease=f.controller.claimPreviewMedia(()=>{
    second++;
  });

  assert.equal(first,1);
  assert.equal(second,0);

  oldRelease();

  assert.equal(second,0);

  newRelease();

  assert.equal(second,1);

  newRelease();

  assert.equal(second,1);
});

test('video authorization checks account, library and file',async t=>{
  let kind='photos';
  let protectedFolder=false;
  let exists=true;
  let owner='owner';

  const controller=new WebAudioSession({
    createAudio:()=>new FakeAudio(),
    mediaSession:()=>undefined,
    createMetadata:value=>value,

    request:async path=>{
      if(path==='me'){
        return {
          account:{
            id:owner,
            profile:{username:owner}
          }
        };
      }

      return {
        breadcrumbs:[{
          id:libraryId,
          kind,
          secure:protectedFolder
        }],
        files:exists?[tracks[0]]:[]
      };
    }
  });

  controller.setScope('owner');

  t.after(()=>controller.setScope(null));

  const verify=()=>controller.verifyPreviewVideo(
    libraryId,tracks[0].id
  );

  assert.equal(await verify(),true);

  exists=false;
  assert.equal(await verify(),false);

  exists=true;
  kind='music';
  assert.equal(await verify(),false);

  kind='photos';
  protectedFolder=true;
  assert.equal(await verify(),false);

  protectedFolder=false;
  owner='another-owner';
  assert.equal(await verify(),false);
});

test('recordings never stream when offline and changed downloads are discarded',async t=>{
  for(const stale of [false,true]){
    const audio=new FakeAudio();
    let calls=0,releases=0;
    const track={...tracks[0],sha256:'current'};
    const controller=new WebAudioSession({
      createAudio:()=>audio,mediaSession:()=>null,createMetadata:value=>value,online:()=>false,
      request:async()=>{calls++;throw Error('offline');},
      offlineQueue:async()=>[track],
      offlineSource:async (owner,folder,id,kind)=>{
        assert.equal(kind,'recordings');
        return {url:'blob:recording',expires:Date.now()+60_000,sha256:stale?'old':'current',dispose:()=>releases++};
      }
    });
    t.after(()=>controller.setScope(null));
    controller.setScope('owner');
    controller.open({libraryId,kind:'recordings',tracks:[track]},track.id,true);
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(audio.src,stale?'':'blob:recording');
    assert.equal(calls,0);
    if(stale)assert.equal(releases,1);
  }
});
