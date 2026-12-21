import {
  createContext,
  useContext,
  useSyncExternalStore
} from 'react';

import {
  WebAudioSession,
  emptyWebAudioState
} from './web-audio-session';

import {offlineMusicQueue,offlineMusicSource,offlineFileSource} from './offline-music.web';
import {api,webOffline} from './web-account';

export const WebAudioContext=
  createContext<WebAudioSession|null>(null);

export function createWebAudioSession(){
  return new WebAudioSession({
    request:api,
    online:()=>!webOffline(),
    offlineSource:(owner,folder,id,kind)=>kind==='recordings'?offlineFileSource(owner,folder,id):offlineMusicSource(owner,folder,id),
    offlineQueue:offlineMusicQueue,

    createAudio:()=>{
      const audio=document.createElement('audio');

      audio.hidden=true;

      audio.setAttribute('aria-hidden','true');

      document.body.append(audio);

      return audio;
    },

    mediaSession:()=>navigator.mediaSession,

    createMetadata:details=>
      new MediaMetadata(details)
  });
}

export function useWebAudio(){
  return useContext(WebAudioContext);
}

const emptySnapshot=()=>emptyWebAudioState;
const noopSubscribe=()=>()=>{};

export function useWebAudioState(
  controller:WebAudioSession|null
){
  return useSyncExternalStore(
    controller?.subscribe??noopSubscribe,
    controller?.getSnapshot??emptySnapshot,
    emptySnapshot
  );
}
