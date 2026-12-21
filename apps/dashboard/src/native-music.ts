import {getNetworkStateAsync} from 'expo-network';
import {activeOfflineOwner,getNativeOfflineSource,readNativeAudioDetails,nativeOfflineTracks,type DeviceOfflineTrack} from './native-offline-music';
import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import {AppState,Platform} from 'react-native';
import {Directory,File,Paths} from 'expo-file-system';
import {randomUUID} from 'expo-crypto';
import {
  createAudioPlaylist,
  setAudioModeAsync,
  type AudioPlaylist,
  type AudioPlaylistStatus,
  type AudioMetadata
} from 'expo-audio';
import {accountHost,nativeOffline,nativeRequest} from './native-account';
import {authorizedPlaybackQueue,playableCopies,shufflePlaybackQueue} from './audio-queue';

export type MusicTrack={
  id:string;
  name:string;
  size:number;
  favorite?:boolean;
  sha256?:string;
};

export type MusicDetails={
  title?:string;
  artist?:string;
  album?:string;
  artwork?:string;
};

export type MusicSessionState={
  libraryId:string;
  queueFavoritesOnly:boolean;
  shuffle:boolean;
  tracks:readonly MusicTrack[];
  track:MusicTrack;
  status:AudioPlaylistStatus;
  details:MusicDetails|null;
};

type Session={
  libraryId:string;
  queueFavoritesOnly:boolean;
  shuffle:boolean;
  kind:'music'|'recordings';
  systemControlsActive:boolean;
  pausedSince:number|null;
  pausedTimer:ReturnType<typeof setTimeout>|null;
  tracks:MusicTrack[];
  offline:Map<string,DeviceOfflineTrack>;
  originalOrder:string[];
  playlist:AudioPlaylist;
  listeners:{remove():void}[];
  metadataRequest:AbortController|null;
  metadataTrack:string|null;
  details:MusicDetails|null;
  artworkFile:File|null;
  systemFavoriteKey:string|null;
  favoriteRequestSequence:number;
  favoriteRequestPending:boolean;
};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const systemAudioPauseTimeout=5*60_000;

const lockScreenOptions={
  showNextTrack:true,
  showPreviousTrack:true,
  showSeekForward:false,
  showSeekBackward:false
};

export type MusicReturnRequest={
  libraryId:string;
  trackId:string;
  nonce:number;
};

export async function readMusicLibrary(
  token:string,
  libraryId:string,
  signal?:AbortSignal
):Promise<{
  breadcrumbs:{
    id:string;
    name:string;
    kind?:string;
    secure?:boolean;
    hidden?:boolean;
  }[];
  files:MusicTrack[];
}>{
  if(!uuid.test(libraryId))
    throw new Error('Invalid music library.');

  const result=await nativeRequest(
    'files?folder='+encodeURIComponent(libraryId),
    token,
    undefined,
    'GET',
    signal
  );

  const trail=result.breadcrumbs;
  const files=result.files;

  if(
    !Array.isArray(trail)||
    !trail.length||
    trail.at(-1)?.id!==libraryId||
    (
      trail.at(-1)?.kind!=='music'&&
      trail.at(-1)?.kind!=='recordings'
    )||
    trail.some(item=>
      !uuid.test(item.id)||
      typeof item.name!=='string'||
      item.secure||
      item.hidden
    )||
    !Array.isArray(files)
  ){
    throw new Error(
      'This audio library is unavailable for persistent playback.'
    );
  }

  if(
    files.some(item=>
      !uuid.test(item.id)||
      typeof item.name!=='string'||
      !Number.isSafeInteger(item.size)||
      item.size<0
    )||
    new Set(files.map(item=>item.id)).size!==files.length
  ){
    throw new Error('Invalid music library contents.');
  }

  return {
    breadcrumbs:trail,
    files:files.map(item=>({
      id:item.id,
      name:item.name,
      size:item.size,
      sha256:item.sha256,
      favorite:!!item.favorite
    }))
  };
}

function fallbackTitle(track:MusicTrack){
  return track.name.replace(/\.[^.]+$/,'');
}

function cleanTag(value:unknown){
  return typeof value==='string'
    ?value.slice(0,300)
    :undefined;
}

function readDetails(value:any):MusicDetails{
  return {
    title:cleanTag(value?.title),
    artist:cleanTag(value?.artist),
    album:cleanTag(value?.album),
    artwork:
      typeof value?.artwork==='string'&&
      value.artwork.length<=1400000&&
      /^[A-Za-z0-9+/]+={0,2}$/.test(value.artwork)
        ?value.artwork
        :undefined
  };
}

type SystemFavoriteRequest={
  index:number;
  favorite:boolean;
  sequence:number;
};

type FeedbackPlaylist=AudioPlaylist&{
  xidSetFavoriteState?:(
    index:number,
    favorite:boolean
  )=>void;
};

function setSystemFavoriteState(
  current:Session,
  force=false
){
  if(Platform.OS!=='ios'&&Platform.OS!=='android')return;
  if(!current.systemControlsActive)return;
  if(current.favoriteRequestPending&&!force)return;

  const playlist=current.playlist as FeedbackPlaylist;
  const index=playlist.currentIndex;
  const track=current.tracks[index];

  if(
    !track||
    playlist.trackCount!==current.tracks.length||
    typeof playlist.xidSetFavoriteState!=='function'
  )return;

  const key=index+':'+track.id+':'+!!track.favorite;

  if(!force&&current.systemFavoriteKey===key)return;

  playlist.xidSetFavoriteState(index,!!track.favorite);
  current.systemFavoriteKey=key;
}

function artworkDirectory(){
  return new Directory(
    Paths.cache,'xid-now-playing-artwork'
  );
}

function removeArtwork(current:Session){
  const file=current.artworkFile;
  current.artworkFile=null;

  try{
    if(file?.exists)file.delete();
  }catch{
    // A purged cache file needs no further cleanup.
  }
}

function clearArtworkDirectory(){
  try{
    const directory=artworkDirectory();
    if(directory.exists)directory.delete();
  }catch{}
}

function storeArtwork(
  current:Session,
  encoded:string|undefined
):string|undefined{
  if(!encoded||encoded.length>1400000)return;

  let file:File|undefined;

  try{
    const binary=atob(encoded);

    if(
      binary.length<4||
      binary.length>1024*1024||
      binary.charCodeAt(0)!==0xff||
      binary.charCodeAt(1)!==0xd8||
      binary.charCodeAt(2)!==0xff
    )return;

    const bytes=Uint8Array.from(
      binary,character=>character.charCodeAt(0)
    );

    const directory=artworkDirectory();

    directory.create({
      intermediates:true,
      idempotent:true
    });

    file=new File(
      directory,randomUUID()+'.jpg'
    );

    file.create();
    file.writeSync(bytes);

    current.artworkFile=file;

    return file.uri;
  }catch{
    try{
      if(file?.exists)file.delete();
    }catch{}

    return undefined;
  }
}

function systemMetadata(
  track:MusicTrack,
  details:MusicDetails|null,
  artworkUrl?:string
):AudioMetadata{
  return {
    title:details?.title||fallbackTitle(track),
    artist:details?.artist,
    albumTitle:details?.album,
    artworkUrl
  };
}

/**
 * Account-scoped native playlist controller.
 *
 * Mount once above file navigation. The caller must pass
 * null whenever the account is signed out or locked.
 *
 * start() must only receive freshly authorized tracks from
 * one ordinary, unprotected personal Music library.
 *
 * Do not mount this controller in an individual preview.
 * Secure, hidden, delegated and app-container playback
 * must remain screen-scoped until their lifecycle has
 * been reviewed.
 */
export function usePersistentMusic(token:string|null){
  const [state,setState]=useState<MusicSessionState|null>(null);

  const scope=useRef<string|null>(null);
  const session=useRef<Session|null>(null);
  const generation=useRef(0);

  function dispose(publish=true){
    generation.current++;

    const previous=session.current;

    session.current=null;

    if(previous){
      if(previous.pausedTimer!==null)
        clearTimeout(previous.pausedTimer);

      previous.pausedTimer=null;
      previous.systemControlsActive=false;
      previous.metadataRequest?.abort();

      for(const listener of previous.listeners){
        listener.remove();
      }

      try{previous.playlist.pause();}catch{}
      try{previous.playlist.clearLockScreenControls();}catch{}
      try{previous.playlist.destroy();}catch{}
      removeArtwork(previous);
    }

    if(publish)setState(null);
  }

  useLayoutEffect(()=>{
    scope.current=token;
    clearArtworkDirectory();
    setState(null);

    return ()=>{
      scope.current=null;
      dispose(false);
    };
  },[token]);

  function cancelPausedTimer(current:Session){
    if(current.pausedTimer!==null){
      clearTimeout(current.pausedTimer);
      current.pausedTimer=null;
    }
  }

  function activateSystemControls(current:Session){
    if(
      session.current!==current||
      !scope.current||
      current.systemControlsActive
    )return;

    const track=current.tracks[
      current.playlist.currentIndex
    ];

    if(!track)return;

    const details=current.metadataTrack===track.id
      ?current.details:null;

    cancelPausedTimer(current);
    current.pausedSince=null;
    current.systemControlsActive=true;

    try{
      current.playlist.setActiveForLockScreen(
        true,
        systemMetadata(
          track,
          details,
          details?current.artworkFile?.uri:undefined
        ),
        lockScreenOptions
      );

      current.systemFavoriteKey=null;
      setSystemFavoriteState(current,true);
    }catch{
      current.systemControlsActive=false;

      console.info(
        'Audio system media-session activation failed'
      );
    }
  }

  function syncSystemControls(
    current:Session,
    status:AudioPlaylistStatus
  ){
    if(session.current!==current)return;

    if(status.playing){
      cancelPausedTimer(current);
      current.pausedSince=null;

      activateSystemControls(current);
      return;
    }

    if(!current.systemControlsActive)return;

    if(current.pausedSince===null)
      current.pausedSince=Date.now();

    const remaining=systemAudioPauseTimeout-
      (Date.now()-current.pausedSince);

    if(remaining<=0){
      cancelPausedTimer(current);

      // Read the latest native state before clearing.
      // A stale timer must never clear resumed audio.

      if(
        session.current!==current||
        current.playlist.currentStatus.playing
      ){
        current.pausedSince=null;
        return;
      }

      current.systemControlsActive=false;

      try{
        current.playlist.clearLockScreenControls();

        current.systemFavoriteKey=null;

        console.info(
          'Audio system media session cleared after inactivity'
        );
      }catch{
        current.systemControlsActive=true;
        current.pausedSince=Date.now();
      }

      return;
    }

    if(current.pausedTimer===null){
      current.pausedTimer=setTimeout(()=>{
        current.pausedTimer=null;

        if(session.current!==current)return;

        syncSystemControls(
          current,current.playlist.currentStatus
        );
      },remaining);
    }
  }

  function publish(
    current:Session,
    status:AudioPlaylistStatus
  ){
    if(session.current!==current)return;

    const track=current.tracks[status.currentIndex];

    if(!track)return;

    syncSystemControls(current,status);
    setSystemFavoriteState(current);

    setState({
      libraryId:current.libraryId,
      queueFavoritesOnly:current.queueFavoritesOnly,
      shuffle:current.shuffle,
      tracks:current.tracks,
      track,
      status,
      details:current.metadataTrack===track.id
        ?current.details:null
    });
  }

  function updateMetadata(
    current:Session,
    status:AudioPlaylistStatus
  ){
    if(session.current!==current)return;

    const track=current.tracks[status.currentIndex];

    if(!track||current.metadataTrack===track.id)return;

    current.metadataRequest?.abort();
    current.metadataTrack=track.id;
    current.details=null;
    removeArtwork(current);

    if(current.systemControlsActive){
      current.playlist.updateLockScreenMetadata(
        systemMetadata(track,null)
      );
    }

    publish(current,status);

    const credential=scope.current;

    if(!credential)return;

    const request=new AbortController();

    current.metadataRequest=request;

    const saved=current.offline.get(track.id);
    const metadata=nativeOffline()
      ?saved?readNativeAudioDetails(saved,credential):Promise.resolve(null)
      :nativeRequest(
      'files/'+track.id+'?audioMetadata=1',
      credential,
      undefined,
      'GET',
      request.signal
    );
    void metadata.then(result=>{
      if(
        request.signal.aborted||
        session.current!==current||
        scope.current!==credential||
        current.metadataTrack!==track.id||
        current.tracks[
          current.playlist.currentIndex
        ]?.id!==track.id
      )return;

      current.details=readDetails(result);

      const artworkUrl=storeArtwork(
        current,current.details.artwork
      );

      if(current.systemControlsActive){
        current.playlist.updateLockScreenMetadata(
          systemMetadata(
            track,current.details,artworkUrl
          )
        );
      }

      publish(current,current.playlist.currentStatus);
    }).catch(()=>{
      // Missing optional metadata must not stop audio.
      // Authentication failures still need reconciliation
      // by the account-level integration.
    });
  }

  async function handleSystemFavorite(
    current:Session,
    status:AudioPlaylistStatus
  ){
    if(!current.systemControlsActive)return;

    const request=(
      status as AudioPlaylistStatus&{
        xidFavoriteRequest?:SystemFavoriteRequest
      }
    ).xidFavoriteRequest;

    if(!request)return;

    if(
      session.current!==current||
      !Number.isSafeInteger(request.sequence)||
      request.sequence<=current.favoriteRequestSequence
    )return;

    current.favoriteRequestSequence=request.sequence;

    const credential=scope.current;
    const track=current.tracks[request.index];

    if(
      !credential||
      !track||
      typeof request.favorite!=='boolean'||
      request.index!==status.currentIndex||
      request.index!==current.playlist.currentIndex||
      current.playlist.trackCount!==current.tracks.length||
      current.favoriteRequestPending
    ){
      setSystemFavoriteState(current,true);
      return;
    }

    current.favoriteRequestPending=true;

    try{
      // The server remains the source of truth.
      // Recheck the library and every ancestor before
      // accepting the system media feedback action.
      const listing=await readMusicLibrary(
        credential,current.libraryId
      );

      if(
        session.current!==current||
        scope.current!==credential
      )return;

      const authorized=listing.files.find(
        item=>item.id===track.id
      );

      if(!authorized){
        dispose();
        return;
      }

      await nativeRequest(
        'files/'+track.id,
        credential,
        {favorite:request.favorite},
        'PATCH'
      );

      if(
        session.current!==current||
        scope.current!==credential
      )return;

      current.tracks=current.tracks.map(item=>
        item.id===track.id
          ?{...item,favorite:request.favorite}
          :item
      );

      console.info('Music system favorite committed');
    }catch{
      // Retain the last committed state on failure.
      console.info('Music system favorite failed');
    }finally{
      if(
        session.current===current&&
        scope.current===credential
      ){
        current.favoriteRequestPending=false;

        setSystemFavoriteState(current,true);
        publish(current,current.playlist.currentStatus);

        // Fetch the canonical state even after a
        // potentially ambiguous network failure.
        void revalidate();
      }
    }
  }

  async function start(
    libraryId:string,
    input:readonly MusicTrack[],
    selectedId:string,
    autoplay=true,
    signal?:AbortSignal,
    queueFavoritesOnly=false,
    shuffleChange?:Session
  ){
    const credential=scope.current;

    if(!credential)
      throw new Error('No active account.');

    if(!uuid.test(libraryId)||!input.length)
      throw new Error('Invalid music library.');

    const requestGeneration=++generation.current;

    if(signal?.aborted)return;

    const listing=await readMusicLibrary(
      credential,libraryId,signal
    );

    if(
      scope.current!==credential||
      generation.current!==requestGeneration||
      signal?.aborted
    )return;

    // Only the freshly authorized server listing can
    // supply playback sources. Apply the opening filter
    // without expanding the selected playback scope.
    const existing=session.current;
    const kind=listing.breadcrumbs.at(-1)?.kind==='recordings'
      ?'recordings':'music';
    const sameQueue=existing&&existing.libraryId===libraryId&&
      existing.kind===kind&&existing.queueFavoritesOnly===queueFavoritesOnly
      ?existing:null;

    if(shuffleChange&&sameQueue!==shuffleChange)return;
    const candidates=await activeOfflineOwner(credential).then(owner=>
      owner?nativeOfflineTracks(owner,credential):[]
    ).catch(()=>[]);
    if(scope.current!==credential||generation.current!==requestGeneration||signal?.aborted)return;
    const localOnly=nativeOffline();
    const downloads=new Map(candidates.filter(track=>track.folder===libraryId&&
      (kind==='music'?!track.storage:track.storage==='file')).map(track=>[track.id,track]));
    const authorized=authorizedPlaybackQueue(
      localOnly?playableCopies(listing.files,downloads):listing.files,queueFavoritesOnly
    );
    if(
      authorized.some(item=>!uuid.test(item.id))||
      new Set(authorized.map(item=>item.id)).size!==authorized.length
    )throw new Error('Invalid music queue.');

    const shuffle=shuffleChange?!shuffleChange.shuffle:!!sameQueue?.shuffle;
    const available=new Map(authorized.map(track=>[track.id,track]));
    const retained=sameQueue?.tracks.flatMap(track=>{
      const fresh=available.get(track.id);
      if(!fresh)return [];
      available.delete(track.id);
      return [fresh];
    })??[];
    const authorizedById=new Map(authorized.map(track=>[track.id,track]));
    const original=shuffleChange
      ?shuffleChange.originalOrder.flatMap(id=>{
          const track=authorizedById.get(id);
          return track?[track]:[];
        })
      :authorized;
    const tracks=shuffleChange
      ?shuffle?shufflePlaybackQueue(original,selectedId):original
      :shuffle?[...retained,...shufflePlaybackQueue([...available.values()],selectedId)]:original;
    const index=tracks.findIndex(item=>item.id===selectedId);

    if(index<0)
      throw new Error(
        queueFavoritesOnly
          ?'This track is no longer in the library favorites.'
          :'Track is outside this library.'
      );

    // Reuse the current playlist without restarting the
    // song when returning to the same playing entry.
    if(
      !shuffleChange&&existing&&existing.libraryId===libraryId&&
      existing.kind===kind&&
      existing.queueFavoritesOnly===queueFavoritesOnly&&
      existing.tracks.length===tracks.length&&
      existing.tracks.every(
        (item,i)=>item.id===tracks[i].id&&item.sha256===tracks[i].sha256&&
          (!localOnly||existing.offline.has(item.id)&&
            existing.offline.get(item.id)?.leaseExpiresAt===downloads.get(item.id)?.leaseExpiresAt)
      )
    ){
      existing.tracks=tracks;
      existing.originalOrder=original.map(track=>track.id);

      if(existing.playlist.currentIndex!==index){
        if(!autoplay)existing.playlist.pause();
        existing.playlist.skipTo(index);
      }

      if(autoplay){
        activateSystemControls(existing);
        existing.playlist.play();
      }

      updateMetadata(
        existing,
        existing.playlist.currentStatus
      );

      publish(
        existing,
        existing.playlist.currentStatus
      );

      return;
    }

    await setAudioModeAsync({
      playsInSilentMode:true,
      allowsRecording:false,
      shouldPlayInBackground:true,
      interruptionMode:'doNotMix'
    });

    if(
      scope.current!==credential||
      generation.current!==requestGeneration||
      signal?.aborted
    )return;

    if(shuffleChange&&(
      session.current!==shuffleChange||
      shuffleChange.tracks[shuffleChange.playlist.currentIndex]?.id!==selectedId
    ))return;

    const position=shuffleChange?.playlist.currentTime??0;
    const wasPlaying=shuffleChange?shuffleChange.playlist.playing:autoplay;
    const loop=sameQueue?.playlist.loop??'none';
    const offline=new Map<string,DeviceOfflineTrack>();
    const sources=await Promise.all(tracks.map(async track=>{
      const stored=downloads.get(track.id);
      if(stored&&track.sha256===stored.sha256&&track.size===stored.size){
        const uri=await getNativeOfflineSource(stored,credential,kind).catch(()=>null);
        if(uri){offline.set(track.id,stored);return {uri,name:fallbackTitle(track)};}
      }
      if(localOnly||nativeOffline())throw new Error('Refresh this download while connected.');
      return {uri:accountHost+'/account/files/'+track.id+'?media=1',name:fallbackTitle(track),
        headers:{Authorization:'Bearer '+credential,'X-AuthNJS-Native':'account-manager'}};
    }));
    if(scope.current!==credential||generation.current!==requestGeneration||signal?.aborted)return;
    const playlist=createAudioPlaylist({
      sources,
      updateInterval:250,
      loop
    });
    dispose(false);

    const current:Session={
      libraryId,
      queueFavoritesOnly,
      shuffle,
      kind,
      systemControlsActive:false,
      pausedSince:null,
      pausedTimer:null,
      tracks,
      offline,
      originalOrder:original.map(track=>track.id),
      playlist,
      listeners:[],
      metadataRequest:null,
      metadataTrack:null,
      details:null,
      artworkFile:null,
      systemFavoriteKey:null,
      favoriteRequestSequence:0,
      favoriteRequestPending:false
    };

    session.current=current;

    try{
      current.listeners.push(
        playlist.addListener(
          'playlistStatusUpdate',
          status=>{
            if(session.current!==current)return;

            if(
              status.trackCount!==current.tracks.length
            ){
              dispose();
              return;
            }

            const stored=current.offline.get(current.tracks[status.currentIndex]?.id);
            if(stored&&stored.leaseExpiresAt<=Date.now()){dispose();return;}
            void handleSystemFavorite(current,status);

            updateMetadata(current,status);
            publish(current,status);
          }
        )
      );

      playlist.skipTo(index);
      if(position>0)await playlist.seekTo(position);
      if(session.current!==current)return;

      current.systemControlsActive=true;

      playlist.setActiveForLockScreen(
        true,
        systemMetadata(tracks[index],null),
        lockScreenOptions
      );

      current.systemFavoriteKey=null;
      setSystemFavoriteState(current,true);

      updateMetadata(current,playlist.currentStatus);

      if(wasPlaying)playlist.play();

      publish(current,playlist.currentStatus);
    }catch(error){
      if(session.current===current)dispose();
      throw error;
    }
  }

  async function revalidate(){
    const current=session.current;
    const credential=scope.current;

    if(!current||!credential)return;

    try{
      const latest=await readMusicLibrary(
        credential,current.libraryId
      );

      if(
        session.current!==current||
        scope.current!==credential
      )return;

      if(
        latest.breadcrumbs.at(-1)?.kind!==current.kind
      ){
        dispose();
        return;
      }

      const byId=new Map(
        latest.files.map(item=>[item.id,item])
      );

      // Stop rather than continue through a queue that
      // includes moved, deleted or inaccessible files.
      if(current.tracks.some(item=>{
        const latest=byId.get(item.id);
        const stored=current.offline.get(item.id);
        return !latest||nativeOffline()&&!stored||!!stored&&(stored.leaseExpiresAt<=Date.now()||stored.sha256!==latest.sha256);
      })){
        dispose();
        return;
      }

      current.tracks=current.tracks.map(item=>{
        const latest=byId.get(item.id)!;

        return current.favoriteRequestPending
          ?{...latest,favorite:item.favorite}
          :latest;
      });

      publish(current,current.playlist.currentStatus);
    }catch{
      const network=await getNetworkStateAsync().catch(()=>null);
      const stored=current.offline.get(current.tracks[current.playlist.currentIndex]?.id);
      if((network?.isConnected===false||network?.isInternetReachable===false)&&stored&&stored.leaseExpiresAt>Date.now())return;
      if(session.current===current&&scope.current===credential)dispose();
    }
  }

  useEffect(()=>{
    if(!token)return;

    const interval=setInterval(()=>{
      if(AppState.currentState==='active')
        void revalidate();
    },30_000);

    const subscription=AppState.addEventListener(
      'change',
      next=>{
        if(next==='active'){
          const current=session.current;

          // React Native timers may be suspended while
          // the application is backgrounded.
          // Reconcile against elapsed wall-clock time.

          if(current){
            syncSystemControls(
              current,current.playlist.currentStatus
            );
          }

          void revalidate();
        }
      }
    );

    return ()=>{
      clearInterval(interval);
      subscription.remove();
    };
  },[token]);

  function pause(){
    session.current?.playlist.pause();
  }

  function resume(){
    const current=session.current;

    if(!current)return;

    activateSystemControls(current);
    current.playlist.play();
  }

  async function toggleShuffle(){
    const current=session.current;
    const track=current?.tracks[current.playlist.currentIndex];
    if(!current||!track||current.kind!=='music')return;
    await start(current.libraryId,current.tracks,track.id,
      current.playlist.playing,undefined,current.queueFavoritesOnly,current);
  }

  function cycleRepeat(){
    const current=session.current;
    if(!current||current.kind!=='music')return;

    const {playlist}=current;
    playlist.loop=playlist.loop==='none'?'all'
      :playlist.loop==='all'?'single':'none';
    publish(current,{
      ...playlist.currentStatus,
      loop:playlist.loop
    });
  }

  function next(){
    session.current?.playlist.next();
  }

  function previous(){
    const playlist=session.current?.playlist;

    if(!playlist)return;

    if(playlist.currentTime>3)
      void playlist.seekTo(0).catch(()=>{});
    else
      playlist.previous();
  }

  function seek(seconds:number){
    const playlist=session.current?.playlist;

    if(!playlist||!Number.isFinite(seconds))return;

    void playlist.seekTo(
      Math.max(0,Math.min(playlist.duration,seconds))
    ).catch(()=>{});
  }

  function volume(value:number){
    const playlist=session.current?.playlist;

    if(playlist&&Number.isFinite(value))
      playlist.volume=Math.max(0,Math.min(1,value));
  }

  return {
    state,
    start,
    pause,
    resume,
    next,
    previous,
    cycleRepeat,
    toggleShuffle,
    seek,
    volume,
    revalidate,
    stop:()=>dispose()
  };
}

export type PersistentMusicController=
  ReturnType<typeof usePersistentMusic>;
