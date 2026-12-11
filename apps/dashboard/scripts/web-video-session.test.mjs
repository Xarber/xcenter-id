import assert from 'node:assert/strict';
import test from 'node:test';

import {
  attachVideoControls
} from '../src/web-video-session.ts';

class FakeVideo extends EventTarget{
  paused=true;
  currentTime=0;
  duration=100;
  playbackRate=1;
  title='';

  play(){
    this.paused=false;
    this.dispatchEvent(new Event('play'));
    return Promise.resolve();
  }

  pause(){
    this.paused=true;
    this.dispatchEvent(new Event('pause'));
  }
}

function fixture(){
  const video=new FakeVideo();
  const handlers=new Map();

  let permitted=true;

  const media={
    metadata:null,
    playbackState:'none',
    position:null,

    setActionHandler(action,handler){
      handlers.set(action,handler);
    },

    setPositionState(state){
      this.position=state??null;
    }
  };

  const controls=attachVideoControls(
    video,
    media,
    value=>value,
    {
      name:'My video.mp4',
      poster:'data:image/jpeg;base64,/9j/2Q=='
    },
    ()=>permitted
  );

  return {
    video,
    handlers,
    media,
    controls,

    setPermitted(value){
      permitted=value;
    }
  };
}

test('video owns play, pause and seeking while preview is open',()=>{
  const f=fixture();

  assert.equal(f.media.metadata.title,'My video');
  assert.equal(f.media.playbackState,'paused');

  f.handlers.get('play')();

  assert.equal(f.video.paused,false);
  assert.equal(f.media.playbackState,'playing');

  f.handlers.get('seekto')({seekTime:60});

  assert.equal(f.video.currentTime,60);

  f.handlers.get('seekforward')({seekOffset:10});

  assert.equal(f.video.currentTime,70);

  f.handlers.get('seekbackward')({seekOffset:20});

  assert.equal(f.video.currentTime,50);

  assert.equal(f.handlers.get('nexttrack'),null);

  f.handlers.get('pause')();

  assert.equal(f.video.paused,true);
  assert.equal(f.media.playbackState,'paused');

  f.controls.dispose();
});

test('closing preview clears handlers and disables stale callbacks',()=>{
  const f=fixture();

  const stalePlay=f.handlers.get('play');

  f.controls.dispose();

  assert.equal(f.media.metadata,null);
  assert.equal(f.media.playbackState,'none');
  assert.equal(f.handlers.get('play'),null);

  stalePlay();

  assert.equal(f.video.paused,true);

  f.media.metadata={title:'New audio session'};

  f.controls.dispose();

  assert.equal(
    f.media.metadata.title,
    'New audio session'
  );
});

test('video menu pause cannot be bypassed through system controls',()=>{
  const f=fixture();

  f.setPermitted(false);

  f.handlers.get('play')();

  assert.equal(f.video.paused,true);

  f.setPermitted(true);

  f.handlers.get('play')();

  assert.equal(f.video.paused,false);

  f.controls.dispose();
});

test('video rename changes metadata without changing playback position',()=>{
  const f=fixture();

  f.video.currentTime=43;

  f.controls.update({
    name:'Renamed video.mp4'
  });

  assert.equal(f.media.metadata.title,'Renamed video');
  assert.equal(f.video.currentTime,43);

  f.controls.dispose();
});
