import {accountMessage} from './account-locale.ts';
import type {SavedPreview} from './saved-preview';
import {scheduleOfflineExpiry} from './offline-file-index.ts';
import {playbackStep,shufflePlaybackQueue,type PlaybackRepeat} from './audio-queue.ts';

export type WebAudioTrack={
  id:string;
  name:string;
  size:number;
  favorite?:boolean;
  sha256?:string;
};

export type WebAudioDetails={
  id:string;
  title?:string;
  artist?:string;
  album?:string;
  artwork?:string;
};

export type WebAudioQueue={
  libraryId:string;
  kind:'music'|'recordings';
  favoritesOnly:boolean;
  tracks:readonly WebAudioTrack[];
  offlineIds?:readonly string[];
};

export type WebAudioState={
  libraryId:string|null;
  track:WebAudioTrack|null;
  details:WebAudioDetails|null;
  kind:'music'|'recordings'|null;
  favoritesOnly:boolean;
  shuffle:boolean;
  repeat:PlaybackRepeat;
  playing:boolean;
  time:number;
  duration:number;
  volume:number;
  muted:boolean;
  error:string;
  returnRevision:number;
};

type Dependencies={
  request:(
    path:string,
    body?:object,
    method?:string,
    signal?:AbortSignal
  )=>Promise<any>;

  createAudio:()=>HTMLAudioElement;
  mediaSession:()=>MediaSession|undefined;
  createMetadata:(details:MediaMetadataInit)=>MediaMetadata;
  online?:()=>boolean;
  offlineSource?:(owner:string,folder:string,file:string,kind:'music'|'recordings')=>Promise<{url:string;preview?:SavedPreview;expires:number;sha256:string;dispose:()=>void}|null>;
  offlineQueue?:(owner:string,folder:string,kind:'music'|'recordings')=>Promise<readonly WebAudioTrack[]>;

};

const empty:WebAudioState={
  libraryId:null,
  track:null,
  details:null,
  kind:null,
  favoritesOnly:false,
  shuffle:false,
  repeat:'none',
  playing:false,
  time:0,
  duration:0,
  volume:1,
  muted:false,
  error:'',
  returnRevision:0
};

export const emptyWebAudioState=Object.freeze(empty);

const pauseLimit=300_000;

const actions:MediaSessionAction[]=[
  'play','pause','stop','nexttrack','previoustrack',
  'seekto','seekforward','seekbackward'
];

const validId=(id:string)=>
  /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id);

const tag=(value:unknown)=>
  typeof value==='string'?value.slice(0,300):undefined;

function clamp(value:number,min:number,max:number){
  return Math.min(max,Math.max(min,value));
}

/**
 * Owned by the signed-in dashboard, not by a preview.
 * Never stores media, artwork or credentials persistently.
 */
export class WebAudioSession{
  private readonly dependencies:Dependencies;

  private scope:string|null=null;
  private state:WebAudioState={...empty};
  private listeners=new Set<()=>void>();

  private queue:WebAudioTrack[]=[];
  private offlineIds=new Set<string>();
  private localSource:Awaited<ReturnType<NonNullable<Dependencies['offlineSource']>>>=null;
  private cancelExpiry:(()=>void)|null=null;

  private originalQueue:WebAudioTrack[]=[];
  private audio:HTMLAudioElement|null=null;

  private epoch=0;
  private metadataRequest:AbortController|null=null;

  private checkTimer:ReturnType<typeof setInterval>|null=null;
  private pauseTimer:ReturnType<typeof setTimeout>|null=null;
  private pausedSince:number|null=null;

  private ownsSystemControls=false;
  private artworkUrl:string|null=null;
  private artworkValue:string|null=null;
  private pendingReturn=false;

  private previewMedia:{
    stop:()=>void
  }|null=null;

  constructor(dependencies:Dependencies){
    this.dependencies=dependencies;
  }

  getSnapshot=()=>this.state;

  subscribe=(listener:()=>void)=>{
    this.listeners.add(listener);

    return ()=>{
      this.listeners.delete(listener);
    };
  };

  private publish(update:Partial<WebAudioState>){
    this.state={...this.state,...update};

    for(const listener of this.listeners)
      listener();
  }

  setScope(scope:string|null){
    if(scope===this.scope)return;

    this.stop();
    this.scope=scope;

    this.publish({
      volume:1,
      muted:false
    });
  }

  /**
   * Preview-scoped media takes exclusive ownership.
   * Releasing an old lease cannot affect a newer session.
   */
  claimPreviewMedia(stop:()=>void):(()=>void)|null{
    if(!this.scope)return null;

    this.stop();

    const lease={stop};

    this.previewMedia=lease;

    return ()=>{
      if(this.previewMedia!==lease)return;

      this.releasePreviewMedia();
    };
  }

  private releasePreviewMedia(){
    const lease=this.previewMedia;

    this.previewMedia=null;

    if(lease){
      try{lease.stop();}catch{}
    }
  }

  async verifyPreviewVideo(
    libraryId:string,
    id:string,
    signal?:AbortSignal
  ){
    const scope=this.scope;

    if(
      !scope||
      !validId(libraryId)||
      !validId(id)||
      signal?.aborted
    )return false;

    const current=()=>
      this.scope===scope&&!signal?.aborted;

    try{
      const identity=await this.dependencies.request(
        'me',undefined,'GET',signal
      );

      if(!current())return false;

      const owner=
        identity?.account?.id??
        identity?.account?.profile?.username;

      if(
        identity?.locked||
        !identity?.account?.profile||
        owner!==scope
      )return false;

      const listing=await this.dependencies.request(
        'files?folder='+encodeURIComponent(libraryId),
        undefined,'GET',signal
      );

      return !!(
        current()&&
        Array.isArray(listing?.breadcrumbs)&&
        Array.isArray(listing?.files)&&
        listing.breadcrumbs.at(-1)?.id===libraryId&&
        listing.breadcrumbs.at(-1)?.kind==='photos'&&
        !listing.breadcrumbs.some(
          (entry:any)=>entry.secure||entry.hidden
        )&&
        listing.files.some(
          (entry:any)=>entry.id===id
        )
      );
    }catch{
      return false;
    }
  }

  canPickAudioRoute(){
    const audio=this.audio as (
      HTMLAudioElement&{
        webkitShowPlaybackTargetPicker?:()=>void;
        remote?:{
          prompt:()=>Promise<void>
        };
      }
    )|null;

    return !!(
      audio&&(
        typeof audio.webkitShowPlaybackTargetPicker==='function'||
        typeof audio.remote?.prompt==='function'
      )
    );
  }

  async pickAudioRoute(){
    const audio=this.audio as (
      HTMLAudioElement&{
        webkitShowPlaybackTargetPicker?:()=>void;
        remote?:{
          prompt:()=>Promise<void>
        };
      }
    )|null;

    if(!audio||!this.scope)return;

    try{
      // The receiver selection belongs to the actual
      // HTMLAudioElement, never to a video surrogate.
      if(audio.webkitShowPlaybackTargetPicker){
        audio.webkitShowPlaybackTargetPicker();
      }else if(audio.remote?.prompt){
        await audio.remote.prompt();
      }
    }catch(error){
      if(
        this.audio===audio&&
        !(error instanceof DOMException&&error.name==='NotAllowedError')
      ){
        this.publish({
          error:accountMessage('uiDestinationAudioError','The selected audio destination is unavailable.')
        });
      }
    }
  }

  private clearPauseTimer(){
    if(this.pauseTimer!==null)
      clearTimeout(this.pauseTimer);

    this.pauseTimer=null;
  }

  private releaseArtwork(){
    if(this.artworkUrl)
      URL.revokeObjectURL(this.artworkUrl);

    this.artworkUrl=null;
    this.artworkValue=null;
  }

  private clearSystemControls(){
    const session=this.dependencies.mediaSession();

    if(this.ownsSystemControls&&session){
      for(const action of actions){
        try{
          session.setActionHandler(action,null);
        }catch{}
      }

      try{session.metadata=null;}catch{}
      try{session.playbackState='none';}catch{}
      try{session.setPositionState();}catch{}
    }

    this.ownsSystemControls=false;

    this.releaseArtwork();
  }

  private updateMetadata(){
    const track=this.state.track;

    if(!track||!this.audio)return;

    const details=this.state.details;

    const title=details?.title||
      track.name.replace(/\.[^.]+$/,'');

    // Safari can also use the HTML media element title.
    this.audio.title=title;

    if(!this.ownsSystemControls)return;

    const session=this.dependencies.mediaSession();

    if(!session)return;

    const artwork:MediaImage[]=[];

    if(details?.artwork){
      if(this.artworkValue!==details.artwork){
        this.releaseArtwork();

        this.artworkValue=details.artwork;

        try{
          const decoded=atob(details.artwork);
          const bytes=Uint8Array.from(
            decoded,char=>char.charCodeAt(0)
          );

          this.artworkUrl=URL.createObjectURL(
            new Blob([bytes],{type:'image/jpeg'})
          );
        }catch{}
      }

      // Only already-authorized image bytes are supplied.
      // No public artwork endpoint or credential-bearing URL.
      artwork.push({
        src:'data:image/jpeg;base64,'+details.artwork,
        type:'image/jpeg'
      });

      if(this.artworkUrl){
        artwork.push({
          src:this.artworkUrl,
          type:'image/jpeg'
        });
      }
    }else{
      this.releaseArtwork();
    }

    try{
      session.metadata=this.dependencies.createMetadata({
        title,
        artist:details?.artist??'',
        album:details?.album??'',
        artwork
      });
    }catch{}
  }

  private updatePosition(){
    const audio=this.audio;
    const session=this.dependencies.mediaSession();

    if(!audio||!session||!this.ownsSystemControls)
      return;

    try{
      session.playbackState=audio.paused
        ?'paused':'playing';

      if(
        Number.isFinite(audio.duration)&&
        audio.duration>0
      ){
        session.setPositionState({
          duration:audio.duration,
          position:clamp(
            audio.currentTime||0,
            0,audio.duration
          ),
          playbackRate:audio.playbackRate||1
        });
      }
    }catch{}
  }

  private activateSystemControls(){
    const session=this.dependencies.mediaSession();

    if(!session)return;

    if(!this.ownsSystemControls){
      const handlers:Partial<
        Record<
          MediaSessionAction,
          MediaSessionActionHandler
        >
      >={
        play:()=>this.resume(),
        pause:()=>this.pause(),
        stop:()=>this.stop(),

        nexttrack:()=>{void this.step(1);},
        previoustrack:()=>{void this.step(-1);},

        seekto:details=>{
          if(typeof details.seekTime==='number')
            this.seek(details.seekTime);
        },

        seekforward:details=>{
          this.seek(
            this.state.time+(details.seekOffset??10)
          );
        },

        seekbackward:details=>{
          this.seek(
            this.state.time-(details.seekOffset??10)
          );
        }
      };

      this.ownsSystemControls=true;

      for(const action of actions){
        try{
          session.setActionHandler(
            action,handlers[action]??null
          );
        }catch{}
      }
    }

    this.updateMetadata();
    this.updatePosition();
  }

  private markPaused(){
    if(!this.state.track)return;

    this.publish({playing:false});

    if(!this.ownsSystemControls)return;

    this.pausedSince??=Date.now();

    this.updatePosition();
    this.reconcilePause();
  }

  reconcilePause(){
    this.clearPauseTimer();

    if(
      this.pausedSince===null||
      this.state.playing||
      !this.ownsSystemControls
    )return;

    const remaining=
      pauseLimit-(Date.now()-this.pausedSince);

    if(remaining<=0){
      this.clearSystemControls();
      return;
    }

    this.pauseTimer=setTimeout(
      ()=>this.reconcilePause(),
      remaining
    );
  }

  private createPlayer(){
    const audio=this.dependencies.createAudio();

    this.audio=audio;

    audio.preload='metadata';
    audio.volume=this.state.volume;
    audio.muted=this.state.muted;

    const current=()=>this.audio===audio;

    audio.addEventListener('play',()=>{
      if(!current()||audio.paused)return;

      this.pausedSince=null;
      this.clearPauseTimer();

      this.publish({
        playing:true,
        error:''
      });

      this.activateSystemControls();
    });

    audio.addEventListener('pause',()=>{
      if(current()&&audio.paused)
        this.markPaused();
    });

    audio.addEventListener('timeupdate',()=>{
      if(!current())return;

      this.publish({
        time:audio.currentTime||0
      });

      this.updatePosition();
    });

    const durationChanged=()=>{
      if(!current())return;

      this.publish({
        duration:Number.isFinite(audio.duration)
          ?audio.duration:0
      });

      this.updatePosition();
    };

    audio.addEventListener(
      'loadedmetadata',durationChanged
    );

    audio.addEventListener(
      'durationchange',durationChanged
    );

    audio.addEventListener('ended',()=>{
      if(current())void this.step(1,true,true);
    });

    audio.addEventListener('error',()=>{
      if(!current())return;

      this.stop(
        'This audio file is unavailable or cannot be played.'
      );
    });

    return audio;
  }

  private loadDetails(track:WebAudioTrack){
    this.metadataRequest?.abort();

    const controller=new AbortController();
    const epoch=this.epoch;

    this.metadataRequest=controller;

    void this.dependencies.request(
      'files/'+track.id+'?audioMetadata=1',
      undefined,'GET',controller.signal
    ).then(result=>{
      if(
        controller.signal.aborted||
        this.epoch!==epoch||
        this.state.track?.id!==track.id
      )return;

      this.publish({
        details:{
          id:track.id,
          title:tag(result?.title),
          artist:tag(result?.artist),
          album:tag(result?.album),

          artwork:
            typeof result?.artwork==='string'&&
            result.artwork.length<=1_400_000&&
            /^[A-Za-z0-9+/]+={0,2}$/.test(result.artwork)
              ?result.artwork:undefined
        }
      });

      this.updateMetadata();
    }).catch(()=>{
      // Metadata is optional; the authenticated media
      // stream itself remains the source of playback.
    });
  }

  private loadTrack(
    track:WebAudioTrack,
    autoplay:boolean
  ){
    this.epoch++;

    this.metadataRequest?.abort();

    this.clearPauseTimer();
    this.pausedSince=null;

    const audio=this.audio??this.createPlayer();

    // Reuse the same element across tracks. This also
    // preserves browser audio-routing behavior.
    audio.pause();

    this.releaseArtwork();

    this.publish({
      track,
      details:null,
      playing:false,
      time:0,
      duration:0,
      error:''
    });

    this.releaseLocalSource();
    const epoch=this.epoch;
    const start=(source:string)=>{
      audio.src=source;
      this.updateMetadata();
      audio.load();
      if(this.dependencies.online?.()!==false)this.loadDetails(track);
      if(autoplay)this.resume();
      else if(this.ownsSystemControls)this.markPaused();
    };
    const streaming=()=>start('/account/files/'+track.id+'?media=1');
    const offline=this.dependencies.online?.()===false;
    const scope=this.scope,folder=this.state.libraryId;
    const kind=this.state.kind;
    if(kind&&scope&&folder&&this.dependencies.offlineSource&&(offline||this.offlineIds.has(track.id))){
      audio.removeAttribute('src');
      audio.load();
      void this.dependencies.offlineSource(scope,folder,track.id,kind).catch(()=>null).then(source=>{
        if(this.epoch!==epoch||this.audio!==audio){source?.dispose();return;}
        if(!source||source.expires<=Date.now()||track.sha256&&source.sha256!==track.sha256){
          source?.dispose();
          if(!offline)streaming();
          else this.stop('This track is not available offline.');
          return;
        }
        this.localSource=source;
        if(source.preview?.type==='music')this.publish({details:{...source.preview.details,id:track.id}});
        this.cancelExpiry=scheduleOfflineExpiry(source.expires,()=>{
          if(this.localSource===source)this.stop('The offline download expired. Refresh it while connected.');
        });
        start(source.url);
      });
    }else if(offline)this.stop('This track is not available offline.');
    else streaming();
  }

  private releaseLocalSource(){
    this.localSource?.dispose();
    this.localSource=null;
    this.cancelExpiry?.();
    this.cancelExpiry=null;
  }

  open(
    selection:WebAudioQueue,
    id:string,
    autoplay=false
  ){
    if(
      !this.scope||
      !validId(selection.libraryId)||
      !['music','recordings'].includes(selection.kind)
    )return;

    const seen=new Set<string>();

    const tracks=selection.tracks.filter(item=>{
      if(
        !validId(item.id)||
        seen.has(item.id)||
        (
          selection.favoritesOnly&&
          item.favorite!==true
        )
      )return false;

      seen.add(item.id);

      return true;
    }).map(item=>({...item}));

    const track=tracks.find(item=>item.id===id);

    if(!track)return;

    const sameLibrary=
      this.state.libraryId===selection.libraryId&&
      this.state.kind===selection.kind;

    const sameTrack=
      sameLibrary&&this.state.track?.id===id&&this.state.track.sha256===track.sha256&&
      (this.dependencies.online?.()!==false||!!this.localSource&&this.localSource.expires>Date.now());

    if(!sameLibrary)this.stop();

    const previousOrder=this.queue.map(item=>item.id);
    this.originalQueue=tracks;
    this.offlineIds=new Set(selection.offlineIds??[]);
    const available=new Map(tracks.map(track=>[track.id,track]));
    const retained=previousOrder.flatMap(key=>{
      const item=available.get(key);
      if(!item)return [];
      available.delete(key);
      return [item];
    });
    this.queue=this.state.shuffle
      ?[...retained,...shufflePlaybackQueue([...available.values()],id)]
      :tracks;

    this.publish({
      libraryId:selection.libraryId,
      kind:selection.kind,
      favoritesOnly:selection.favoritesOnly,
      track
    });

    if(sameTrack){
      // An explicitly reopened queue may change scope,
      // but it must not reset the current playhead.
      this.updateMetadata();

      if(autoplay)this.resume();
    }else{
      this.loadTrack(track,autoplay);
    }

    if(this.checkTimer===null){
      this.checkTimer=setInterval(()=>{
        void this.verify();
        this.reconcilePause();
      },15_000);
    }

    void this.verify();
  }

  resume(){
    const audio=this.audio;

    if(!audio||!this.scope||!this.state.track)
      return;

    const epoch=this.epoch;

    this.pausedSince=null;
    this.clearPauseTimer();

    // Called directly from a user click when possible.
    // Safari may reject playback without user activation.
    this.activateSystemControls();

    void audio.play().catch(()=>{
      if(
        this.audio!==audio||
        this.epoch!==epoch
      )return;

      this.publish({
        error:accountMessage('uiPlaybackStartError','Playback could not start. Press Play again.')
      });

      this.markPaused();
    });
  }

  pause(){
    this.audio?.pause();
    this.markPaused();
  }

  seek(seconds:number){
    const audio=this.audio;

    if(
      !audio||
      !Number.isFinite(audio.duration)||
      !Number.isFinite(seconds)
    )return;

    try{
      audio.currentTime=clamp(
        seconds,0,audio.duration
      );

      this.publish({time:audio.currentTime});

      this.updatePosition();
    }catch{}
  }

  setVolume(volume:number){
    if(!Number.isFinite(volume))return;

    const value=clamp(volume,0,1);

    if(this.audio){
      try{this.audio.volume=value;}catch{}
      this.audio.muted=false;
    }

    this.publish({volume:value,muted:false});
  }

  setMuted(muted:boolean){
    if(this.audio)this.audio.muted=muted;

    this.publish({muted});
  }

  /**
   * Refresh names and permissions without expanding
   * the queue that was established when playback opened.
   */
  syncLibrary(
    libraryId:string,
    files:readonly WebAudioTrack[]
  ){
    if(this.state.libraryId!==libraryId)
      return;

    const available=new Map(
      files.map(item=>[item.id,item])
    );

    const trackId=this.state.track?.id;

    this.queue=this.queue.flatMap(item=>{
      const updated=available.get(item.id);
      return updated?[{...updated}]:[];
    });

    this.originalQueue=this.originalQueue.flatMap(item=>{
      const updated=available.get(item.id);
      return updated?[{...updated}]:[];
    });

    const current=this.queue.find(
      item=>item.id===trackId
    );

    if(!current){
      this.stop('The current audio file is unavailable.');
      return;
    }

    this.publish({track:current});

    this.updateMetadata();
  }

  async verify(){
    const epoch=this.epoch;
    const scope=this.scope;
    const libraryId=this.state.libraryId;
    const kind=this.state.kind;

    if(!scope||!libraryId)return false;

    const stillCurrent=()=>
      this.epoch===epoch&&
      this.scope===scope&&
      this.state.libraryId===libraryId;

    try{
      if(kind&&this.dependencies.online?.()===false&&this.dependencies.offlineQueue){
        const tracks=await this.dependencies.offlineQueue(scope,libraryId,kind);
        if(!stillCurrent())return false;
        const saved=new Map(tracks.map(track=>[track.id,track]));
        // A download can only narrow the authorized playlist. It must not
        // override a newer filename, favorite, or checksum from the listing.
        const available=this.queue.filter(track=>{
          const copy=saved.get(track.id);
          return copy&&track.size===copy.size&&(!track.sha256||track.sha256===copy.sha256);
        });
        this.syncLibrary(libraryId,available);
        return stillCurrent()&&!!this.state.track;
      }
      const identity=await this.dependencies.request('me');

      if(!stillCurrent())return false;

      const owner=
        identity?.account?.id??
        identity?.account?.profile?.username;

      if(
        identity?.locked||
        !identity?.account?.profile||
        owner!==scope
      ){
        this.stop('Playback authorization changed.');
        return false;
      }

      const listing=await this.dependencies.request(
        'files?folder='+encodeURIComponent(libraryId)
      );

      if(!stillCurrent())return false;

      if(
        !Array.isArray(listing?.breadcrumbs)||
        !Array.isArray(listing?.files)||
        listing.breadcrumbs.at(-1)?.id!==libraryId||
        listing.breadcrumbs.at(-1)?.kind!==kind||
        listing.breadcrumbs.some(
          (entry:any)=>entry.secure||entry.hidden
        )
      ){
        this.stop('Playback access changed.');
        return false;
      }

      if(this.localSource){
        const current=listing.files.find((entry:WebAudioTrack)=>entry.id===this.state.track?.id);
        if(current?.sha256&&current.sha256!==this.localSource.sha256){
          this.stop('The downloaded track changed. Refresh its offline copy.');
          return false;
        }
      }
      this.syncLibrary(libraryId,listing.files);

      return stillCurrent()&&!!this.state.track;
    }catch{
      if(stillCurrent())
        this.stop('Playback access could not be verified.');

      return false;
    }
  }

  toggleShuffle(){
    if(this.state.kind!=='music'||!this.state.track)return;
    const shuffle=!this.state.shuffle;
    this.queue=shuffle
      ?shufflePlaybackQueue(this.originalQueue,this.state.track.id)
      :[...this.originalQueue];
    this.publish({shuffle});
  }

  cycleRepeat(){
    if(this.state.kind!=='music')return;
    const {repeat}=this.state;
    this.publish({repeat:repeat==='none'?'all':repeat==='all'?'single':'none'});
  }

  async step(
    delta:number,
    autoplay=this.state.playing,
    automatic=false
  ){
    const epoch=this.epoch;

    if(!this.queue.length)return;

    if(!await this.verify())return;

    if(this.epoch!==epoch)return;

    const index=this.queue.findIndex(
      item=>item.id===this.state.track?.id
    );

    if(index<0||!this.queue.length)return;

    const repeat=this.state.kind==='recordings'?'all':this.state.repeat;
    const next=playbackStep(index,this.queue.length,delta,repeat,automatic);
    if(next===null){
      if(automatic)this.markPaused();
      return;
    }
    this.loadTrack(this.queue[next],autoplay);
  }

  requestReturn(){
    const libraryId=this.state.libraryId;

    if(!libraryId||!this.state.track)return null;

    this.pendingReturn=true;

    this.publish({
      returnRevision:this.state.returnRevision+1
    });

    return libraryId;
  }

  consumeReturn(libraryId:string){
    if(
      !this.pendingReturn||
      this.state.libraryId!==libraryId
    )return false;

    this.pendingReturn=false;

    return true;
  }

  stop(error=''){
    this.releasePreviewMedia();

    this.epoch++;

    this.metadataRequest?.abort();
    this.metadataRequest=null;

    if(this.checkTimer!==null)
      clearInterval(this.checkTimer);

    this.checkTimer=null;

    this.clearPauseTimer();
    this.pausedSince=null;

    const audio=this.audio;

    // Ignore any events emitted while clearing the source.
    this.audio=null;

    if(audio){
      try{audio.pause();}catch{}
      try{
        audio.removeAttribute('src');
        audio.load();
      }catch{}

      audio.remove();
    }

    this.clearSystemControls();
    this.releaseLocalSource();
    this.offlineIds.clear();

    this.queue=[];
    this.originalQueue=[];
    this.pendingReturn=false;

    this.publish({
      ...empty,
      volume:this.state.volume,
      muted:this.state.muted,
      returnRevision:this.state.returnRevision,
      error
    });
  }
}
