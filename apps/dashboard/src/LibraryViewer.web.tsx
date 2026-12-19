import DownloadMark from './DownloadMark.web';
import SlideEditor from './SlideEditor';
import SpreadsheetGrid from './SpreadsheetGrid';
import type {useOfflineLibrary} from './offline-library.web';
import LyricsPanel from './LyricsPanel.web';
import LibraryDocument from './LibraryDocument.web';
import {nextPlaybackRepeat,playbackStep,reconcilePlaybackOrder,shufflePlaybackQueue,type PlaybackRepeat} from './audio-queue';
import {useEffect,useRef,useState,type CSSProperties,type HTMLAttributes} from 'react';
import {HardDriveDownload} from 'lucide-react';
import {Airplay,Archive,BookOpen,Check,ChevronDown,ChevronLeft,ChevronRight,Code2,Copy,Download,FileText,Folder,FolderInput,Library,Maximize2,Mic,Minimize2,Music,Pause,Pencil,Play,Plus,Share2,Shuffle,Repeat,Repeat1,SkipBack,SkipForward,Square,Star,Trash2,Volume2,VolumeX,WrapText,X} from 'lucide-react';
import {onOfflineEditsSynced} from './offline-edit-events';
import {buildZipTree,durationLabel,encodeWav,highlightCodeLine,hasLibraryTextEditor,libraryLabel,libraryLabelInline,type LibraryKind,type ZipEntry,type ApplicationPackageInfo,type VectorPreview} from './media-library';
import {api} from './web-account';
import {formatBytes} from './storage-summary';
import {accountMessage} from './account-locale';
import {useWebAudio,useWebAudioState} from './web-audio-context.web';

import {offlineDownloadState} from './offline-download-state';
import type {FileViewMemory} from './file-view-memory';

import LibraryThumbnail from './LibraryThumbnail';
import type {OfflineViewerSource} from './offline-viewer.web';
export type LibraryEntry={id:string;name:string;size:number;sha256?:string;favorite?:boolean;writable?:boolean};

export default function LibraryViewer({standalone=false,kind,items,mediaBase,apiPrefix,canEdit,selection,selectionWorking,onToggleSelect,onEntryMenu,onDownload,onDelete,onReplace,onRename,onShare,onMove,onCreateFile,onRefresh,persistentLibraryId,offlineDownloads,draftMemory,draftFolder,offline}:{
  standalone?:boolean;
  // Reads saved copies instead of the network while the device is offline.
  offline?:OfflineViewerSource;
  persistentLibraryId?:string;
  draftMemory?:FileViewMemory;draftFolder?:string;
  offlineDownloads?:ReturnType<typeof useOfflineLibrary>;
  kind:LibraryKind;items:LibraryEntry[];mediaBase:string;apiPrefix:string;canEdit:boolean;
  selection?:ReadonlySet<string>|null;selectionWorking?:boolean;onToggleSelect?:(id:string)=>void;
  onEntryMenu?:(item:LibraryEntry)=>HTMLAttributes<HTMLButtonElement>;
  onDownload:(item:LibraryEntry)=>void;onDelete?:(item:LibraryEntry)=>void;onReplace?:(item:LibraryEntry)=>void;
  onRename?:(item:LibraryEntry,name:string)=>Promise<unknown>;onShare?:(item:LibraryEntry)=>void;onMove?:(item:LibraryEntry)=>void;
  onCreateFile?:(name:string,bytes:Uint8Array)=>Promise<void>;onRefresh:()=>Promise<unknown>;
}){
  const [selected,setSelected]=useState(()=>draftFolder?draftMemory?.lastDraft(draftFolder)??'':'');
  const active=items.find(item=>item.id===selected)??items[0];
  useEffect(()=>{if(items.length&&!items.some(i=>i.id===selected))setSelected(items[0].id);},[items,selected]);

  // The account controller owns ordinary library playback.
  // Protected and app-container previews retain local audio.
  const webAudio=useWebAudio();
  const playback=useWebAudioState(webAudio);

  const audio=kind==='music'||kind==='recordings';
  const viewerRead=offline?.request??api;
  // Offline, text saves are kept on the device and sync later.
  const textEditable=!!active&&(offline?offline.queuesEdits:canEdit||!!active.writable);
  const [offlineMedia,setOfflineMedia]=useState<{id:string;url?:string;error?:string}>();
  useEffect(()=>{
    setOfflineMedia(undefined);
    if(!offline||!active||!(kind==='pdfs'||kind==='recordings'||kind==='music'))return;
    let live=true;
    const id=active.id;
    offline.media(id).then(url=>{if(live)setOfflineMedia({id,url});},
      (error:unknown)=>{if(live)setOfflineMedia({id,error:error instanceof Error?error.message:accountMessage('lvUnavailableOffline','This file is unavailable offline.')});});
    return ()=>{live=false;};
  },[offline,active?.id,kind]);
  const mediaSrc=!active?undefined:offline?offlineMedia?.id===active.id?offlineMedia.url:undefined:mediaBase+'/'+active.id+'?media=1';

  const managed=!!(
    audio&&webAudio&&persistentLibraryId&&
    apiPrefix==='files'&&mediaBase==='/account/files'
  );

  const ownedLibrary=managed&&
    playback.libraryId===persistentLibraryId;

  const ownedTrackId=ownedLibrary
    ?playback.track?.id:undefined;

  const ownedTrack=!!(
    ownedTrackId&&ownedTrackId===active?.id
  );

  const audioRef=useRef<HTMLAudioElement>(null);
  const localMediaLease=useRef<{player:HTMLAudioElement;release:()=>void}|null>(null);

  useEffect(()=>()=>{
    localMediaLease.current?.release();
    localMediaLease.current=null;
  },[managed]);

  function claimLocalAudio(player:HTMLAudioElement){
    if(!webAudio||localMediaLease.current?.player===player)return true;

    localMediaLease.current?.release();
    const release=webAudio.claimPreviewMedia(()=>{
      localMediaLease.current=null;
      player.pause();
      player.removeAttribute('src');
      player.load();
    });

    localMediaLease.current=release?{player,release}:null;

    return !!release;
  }

  const [shuffleOrder,setShuffleOrder]=useState<string[]|null>(null);
  const [lyricsOpen,setLyricsOpen]=useState(false);
  const [localRepeat,setLocalRepeat]=useState<PlaybackRepeat>('none');
  const autoplayTrack=useRef<string|null>(null);
  const [localPlaying,setPlaying]=useState(false);
  const [localTime,setTime]=useState(0);
  const [localDuration,setDuration]=useState(0);
  const [localMuted,setMuted]=useState(false);
  const [localVolume,setVolume]=useState(1);

  const playing=managed
    ?ownedTrack&&playback.playing:localPlaying;

  const time=managed
    ?ownedTrack?playback.time:0:localTime;

  const duration=managed
    ?ownedTrack?playback.duration:0:localDuration;

  const muted=managed?playback.muted:localMuted;
  const volume=managed?playback.volume:localVolume;

  const [audioDetails,setAudioDetails]=useState<{
    id:string;
    title?:string;
    artist?:string;
    album?:string;
    artwork?:string;
  }|null>(null);

  const trackDetails=ownedTrack&&playback.details
    ?playback.details
    :audioDetails?.id===active?.id?audioDetails:null;

  useEffect(()=>{
    setAudioDetails(null);

    if(!active||kind!=='music'||ownedTrack)return;

    // Account files support this authenticated metadata
    // endpoint. Other file-container routes retain fallback.
    if(apiPrefix!=='files')return;

    const controller=new AbortController();
    const id=active.id;

    void viewerRead(
      apiPrefix+'/'+id+'?audioMetadata=1',
      undefined,
      'GET',
      controller.signal
    ).then(result=>{
      if(controller.signal.aborted)return;

      const tag=(value:unknown)=>
        typeof value==='string'
          ?value.slice(0,300):undefined;

      setAudioDetails({
        id,
        title:tag(result.title),
        artist:tag(result.artist),
        album:tag(result.album),
        artwork:typeof result.artwork==='string'&&
          result.artwork.length<=1400000&&
          /^[A-Za-z0-9+/]+={0,2}$/.test(result.artwork)
            ?result.artwork:undefined
      });
    }).catch(()=>{});

    return ()=>controller.abort();
  },[active?.id,kind,apiPrefix,ownedTrack]);

  useEffect(()=>{
    if(audioRef.current)audioRef.current.volume=volume;
  },[volume,active?.id]);
  useEffect(()=>{setPlaying(false);setTime(0);setDuration(0);},[active?.id]);

  // Recorder state (recordings & empty library)
  const [recording,setRecording]=useState(false);
  const [recSeconds,setRecSeconds]=useState(0);
  const [status,setStatus]=useState('');

  const libraryFavorites=!standalone&&
    kind!=='library'&&kind!=='photos'&&apiPrefix==='files';
  const [favoritesOnly,setFavoritesOnly]=useState(false);
  const [favoriteBusy,setFavoriteBusy]=useState(false);

  const [favoriteOverrides,setFavoriteOverrides]=
    useState<Record<string,boolean>>({});

  function isFavorite(item:LibraryEntry){
    return favoriteOverrides[item.id]??!!item.favorite;
  }

  const downloaded=new Map((offlineDownloads?.tracks??[]).map(track=>[track.id,track]));
  const downloadState=(item:LibraryEntry)=>offlineDownloadState(downloaded.get(item.id),item);
  const visibleItems=libraryFavorites&&favoritesOnly&&!selection?items.filter(isFavorite):items;

  useEffect(()=>{
    if(
      !(libraryFavorites&&favoritesOnly)||
      selection||
      !visibleItems.length
    )return;

    if(!visibleItems.some(item=>item.id===selected))
      setSelected(visibleItems[0].id);
  },[libraryFavorites,favoritesOnly,selection,visibleItems,selected]);


  async function toggleFavorite(item:LibraryEntry){
    if(!canEdit||favoriteBusy||!libraryFavorites)return;

    const favorite=!isFavorite(item);

    setFavoriteBusy(true);
    setStatus('');

    try{
      await api(
        apiPrefix+'/'+item.id,
        {favorite},
        'PATCH'
      );

      setFavoriteOverrides(previous=>({
        ...previous,[item.id]:favorite
      }));

      await onRefresh();
    }catch(error){
      setStatus(
        error instanceof Error
          ?error.message:accountMessage('lvFavoriteFailed','Could not update favorite.')
      );
    }finally{
      setFavoriteBusy(false);
    }
  }
  const recorderRef=useRef<{stop:()=>Promise<Uint8Array>} | null>(null);

  // Text / Note / Code editor state
  const [text,setText]=useState('');
  const [textDigest,setTextDigest]=useState<string>();
  const [previewVersion,setPreviewVersion]=useState(0);
  const [loadingText,setLoadingText]=useState(false);
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState('');

  // When an offline edit of the open file syncs, adopt the server's new
  // checksum if it holds exactly the text shown, so the next save is not
  // reported as a conflict. A file that changed some other way keeps the old
  // checksum and the next save asks the user to open the current version.
  const syncedText=useRef({id:'',text:'',request:viewerRead,prefix:apiPrefix});
  syncedText.current={id:active?.id??'',text,request:viewerRead,prefix:apiPrefix};
  useEffect(()=>onOfflineEditsSynced(files=>{
    const {id,request:read,prefix:path}=syncedText.current;
    if(!id||!files.includes(id))return;
    void read(path+'/'+id+'?text=1').then((res:{content?:string;sha256?:string})=>{
      if(syncedText.current.id===id&&(res.content??'')===syncedText.current.text&&res.sha256)setTextDigest(res.sha256);
    }).catch(()=>{});
  }),[]);
  const [saving,setSaving]=useState(false);
  const [creatingNote,setCreatingNote]=useState(false);
  const [noteTitle,setNoteTitle]=useState('');

  const [wrapCode,setWrapCode]=useState(()=>{try{return localStorage.getItem('xc-code-wrap')!=='off';}catch{return true;}});
  const [copied,setCopied]=useState(false);
  const copyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const [fullscreen,setFullscreen]=useState(false);

  // Narrow viewports use list -> fullscreen preview
  // navigation in browsers and the desktop shell.
  // Wide viewports retain their existing split layout.
  const [narrowWeb,setNarrowWeb]=useState(()=>{
    return typeof window!=='undefined'&&
      window.matchMedia('(max-width: 650px)').matches;
  });

  useEffect(()=>{
    const query=window.matchMedia('(max-width: 650px)');

    const update=()=>setNarrowWeb(
      query.matches
    );

    update();

    query.addEventListener('change',update);

    return ()=>query.removeEventListener('change',update);
  },[]);

  const mobileFileButton=useRef<HTMLButtonElement|null>(null);

  function openFilePreview(
    id:string,
    button:HTMLButtonElement
  ){
    chooseTrack(id);

    if(narrowWeb){
      mobileFileButton.current=button;
      setFullscreen(true);
    }
  }

  function closeMobilePreview(){
    setFullscreen(false);

    requestAnimationFrame(()=>{
      mobileFileButton.current?.focus({
        preventScroll:true
      });
    });
  }


  useEffect(()=>{
    if(managed&&persistentLibraryId)
      webAudio?.syncLibrary(persistentLibraryId,items);
  },[webAudio,managed,persistentLibraryId,items]);

  useEffect(()=>{
    if(ownedTrackId)setSelected(ownedTrackId);
  },[ownedTrackId]);

  useEffect(()=>{
    if(
      !managed||
      !persistentLibraryId||
      !webAudio?.consumeReturn(persistentLibraryId)
    )return;

    const current=webAudio.getSnapshot();

    if(!current.track)return;

    setSelected(current.track.id);

    // If a track was unfavorited during an existing
    // favorites session, it can still be reopened.
    // Do not change the stored playback queue.
    const listed=items.find(
      item=>item.id===current.track?.id
    );

    setFavoritesOnly(
      current.favoritesOnly&&
      !!listed&&isFavorite(listed)
    );

    setFullscreen(true);
  },[
    webAudio,managed,persistentLibraryId,
    playback.returnRevision,items
  ]);
  const [renamingInline,setRenamingInline]=useState(false);
  const [renameDraft,setRenameDraft]=useState('');
  const [renamingBusy,setRenamingBusy]=useState(false);
  const [expandedZip,setExpandedZip]=useState<Set<string>>(()=>new Set());
  const [vector,setVector]=useState<{id:string;data?:VectorPreview;error?:string}>();
  const [zoom,setZoom]=useState(1);
  useEffect(()=>{
    if(kind!=='vector'||!active)return;
    const controller=new AbortController();
    const id=active.id;
    setZoom(1);
    void viewerRead(apiPrefix+'/'+active.id+'?vector=1',undefined,'GET',controller.signal).then(data=>{
      if(!controller.signal.aborted)setVector({id,data});
    }).catch(error=>{
      if(!controller.signal.aborted)setVector({id,error:error instanceof Error?error.message:accountMessage('lvVectorUnavailable','Vector preview unavailable.')});
    });
    return ()=>controller.abort();
  },[active?.id,kind,apiPrefix,previewVersion]);

  const [appInfo,setAppInfo]=useState<{id:string;data?:ApplicationPackageInfo}>();
  useEffect(()=>{
    if(kind!=='apps'||!active)return;
    const controller=new AbortController();
    const id=active.id;
    void viewerRead(apiPrefix+'/'+active.id+'?appInfo=1',undefined,'GET',controller.signal).then(data=>{
      if(!controller.signal.aborted)setAppInfo({id,data});
    }).catch(()=>{
      if(!controller.signal.aborted)setAppInfo({id});
    });
    return ()=>controller.abort();
  },[active?.id,kind,apiPrefix]);

  const [zip,setZip]=useState<{entries:ZipEntry[];total:number}|null>(null);
  const [zipError,setZipError]=useState('');
  useEffect(()=>{
    setCopied(false);
    if(copyTimer.current){clearTimeout(copyTimer.current);copyTimer.current=null;}
    setExpandedZip(new Set());
    setRenamingInline(false);
  },[active?.id]);
  useEffect(()=>{
    if(!fullscreen)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setFullscreen(false);};
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[fullscreen]);
  useEffect(()=>()=>{if(copyTimer.current)clearTimeout(copyTimer.current);},[]);
  useEffect(()=>{
    if(kind!=='zip'||!active){setZip(null);setZipError('');return;}
    setZip(null);setZipError('');
    const controller=new AbortController();
    void viewerRead(apiPrefix+'/'+active.id+'?zip=1',undefined,'GET',controller.signal)
      .then((res:{entries?:ZipEntry[];total?:number;error?:string})=>{
        if(controller.signal.aborted)return;
        if(res.error)setZipError(res.error);else setZip({entries:res.entries??[],total:res.total??0});
      })
      .catch(error=>{if(!controller.signal.aborted)setZipError(error instanceof Error?error.message:accountMessage('lvArchiveFailed','Could not read this archive.'));});
    return ()=>controller.abort();
  },[active?.id,kind,apiPrefix]);

  function toggleWrap(){
    setWrapCode(value=>{const next=!value;try{localStorage.setItem('xc-code-wrap',next?'on':'off');}catch{}return next;});
  }

  useEffect(()=>{
    if(!active||!hasLibraryTextEditor(kind,active.name))return;
    setTextDigest(undefined);
    setLoadingText(true);setEditing(false);setStatus('');
    const controller=new AbortController();
    void viewerRead(apiPrefix+'/'+active.id+'?text=1',undefined,'GET',controller.signal)
      .then((res:{content?:string;sha256?:string})=>{
        if(controller.signal.aborted)return;
        const content=res.content??'';
        setTextDigest(res.sha256??'');
        const saved=draftFolder?draftMemory?.restoreDraft(draftFolder,active.id,content):undefined;
        setText(content);setDraft(saved?.text??content);
        setEditing(saved?.text!==undefined);
        if(saved&&'conflict' in saved)setStatus(accountMessage('lvDraftConflict','The file changed after the draft was made. Open the current version to edit it.'));
      })
      .catch(e=>{if(!controller.signal.aborted)setStatus(e instanceof Error?e.message:accountMessage('lvLoadFailed','Could not load file.'));})
      .finally(()=>{if(!controller.signal.aborted)setLoadingText(false);});
    return ()=>controller.abort();
  },[active?.id,kind,apiPrefix,draftFolder,draftMemory]);

  async function startRecording(){
    if(recording||!onCreateFile)return;
    setStatus('');
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const AudioCtx=window.AudioContext||(window as unknown as {webkitAudioContext:typeof AudioContext}).webkitAudioContext;
      const ctx=new AudioCtx();
      const src=ctx.createMediaStreamSource(stream);
      const processor=ctx.createScriptProcessor(4096,1,1);
      const chunks:Float32Array[]=[];
      processor.onaudioprocess=event=>{chunks.push(new Float32Array(event.inputBuffer.getChannelData(0)));};
      src.connect(processor);processor.connect(ctx.destination);
      const timer=setInterval(()=>setRecSeconds(s=>s+1),1000);
      setRecSeconds(0);setRecording(true);
      recorderRef.current={
        async stop(){
          clearInterval(timer);
          processor.disconnect();src.disconnect();
          for(const track of stream.getTracks())track.stop();
          const rate=ctx.sampleRate;await ctx.close();
          const total=chunks.reduce((sum,c)=>sum+c.length,0);
          const merged=new Float32Array(total);
          let pos=0;for(const c of chunks){merged.set(c,pos);pos+=c.length;}
          return encodeWav(merged,rate);
        }
      };
    }catch{setStatus(accountMessage('lvMicUnavailable','Microphone access is unavailable.'));}
  }

  async function finishRecording(){
    const rec=recorderRef.current;if(!rec||!onCreateFile)return;
    recorderRef.current=null;setRecording(false);
    try{
      const bytes=await rec.stop();
      const stamp=new Date().toISOString().replace(/[:T]/g,'-').slice(0,19);
      await onCreateFile('Recording '+stamp+'.wav',bytes);
    }catch(e){setStatus(e instanceof Error?e.message:accountMessage('lvRecordingFailed','Could not save recording.'));}
  }

  async function createNewNote(){
    if(!onCreateFile)return;
    const raw=(noteTitle.trim()||'Untitled note');
    const name=/\.(txt|md|markdown)$/i.test(raw)?raw:raw+'.md';
    setSaving(true);setStatus('');
    try{
      await onCreateFile(name,new TextEncoder().encode('# '+raw.replace(/\.(txt|md|markdown)$/i,'')+'\n\n'));
      setCreatingNote(false);setNoteTitle('');
    }catch(e){setStatus(e instanceof Error?e.message:accountMessage('lvNoteFailed','Could not create note.'));}
    finally{setSaving(false);}
  }

  async function saveNote(){
    if(!active||saving||textDigest===undefined||!textEditable)return;
    setSaving(true);setStatus('');
    try{
      const result=await viewerRead(apiPrefix+'/'+active.id,{text:draft,...(textDigest?{baseSha256:textDigest}:{})},'PATCH');
      if(draftFolder)draftMemory?.forgetDraft(draftFolder,active.id);
      setText(draft);setTextDigest(result.sha256??'');setEditing(false);
      setPreviewVersion(value=>value+1);
      if(result.queued)setStatus(accountMessage('offlineEditQueued','Saved on this device. It will sync when you’re back online.'));
      await onRefresh();
    }catch(e){setStatus(e instanceof Error?e.message:accountMessage('lvSaveChangesFailed','Could not save changes.'));}
    finally{setSaving(false);}
  }

  function openAudio(id:string,autoplay:boolean){
    if(
      !managed||
      !webAudio||
      !persistentLibraryId||
      (kind!=='music'&&kind!=='recordings')
    )return;

    webAudio.open({
      libraryId:persistentLibraryId,
      kind,
      favoritesOnly:libraryFavorites&&favoritesOnly&&!selection,
      offlineIds:items.filter(item=>downloadState(item)==='downloaded').map(item=>item.id),
      tracks:visibleItems.map(item=>({
        ...item,favorite:isFavorite(item)
      }))
    },id,autoplay);
  }

  function chooseTrack(id:string,autoplay=false){
    autoplayTrack.current=autoplay?id:null;
    setSelected(id);

    if(ownedLibrary)
      openAudio(id,false);
  }

  function toggleAudio(){
    if(!active)return;

    if(managed){
      if(ownedTrack){
        if(playback.playing)webAudio?.pause();
        else webAudio?.resume();
      }else{
        openAudio(active.id,true);
      }

      return;
    }

    const player=audioRef.current;

    if(!player)return;

    if(player.paused){
      if(!claimLocalAudio(player))return;

      if(!player.getAttribute('src')){
        if(!mediaSrc)return;
        player.src=mediaSrc;
        player.load();
      }

      void player.play().catch(()=>{
        setStatus(accountMessage('lvPlaybackFailed','Unable to start audio playback.'));
      });
    }else player.pause();
  }

  function toggleShuffle(){
    if(!active)return;
    if(managed){
      if(ownedTrack)webAudio?.toggleShuffle();
      return;
    }
    setShuffleOrder(current=>current?null:shufflePlaybackQueue(visibleItems,active.id).map(item=>item.id));
  }

  function stepTrack(delta:number,automatic=false){
    if(managed&&ownedTrack){
      void webAudio?.step(delta);
      return;
    }

    if(!active)return;
    const queue=reconcilePlaybackOrder(visibleItems,shuffleOrder??[]);
    const index=queue.findIndex(item=>item.id===active.id);
    const nextIndex=playbackStep(index,queue.length,delta,kind==='music'?localRepeat:'all',automatic);
    if(nextIndex===null)return;
    const next=queue[nextIndex];
    const continuePlaying=kind==='music'&&(automatic||audioRef.current?.paused===false);
    if(next.id===active.id){
      const player=audioRef.current;
      if(player&&continuePlaying){
        player.currentTime=0;
        void player.play().catch(()=>setStatus(accountMessage('lvPlaybackFailed','Unable to start audio playback.')));
      }
      return;
    }
    chooseTrack(next.id,!managed&&continuePlaying);
  }

  const repeat=managed?playback.repeat:localRepeat;
  const shuffled=managed?playback.shuffle:!!shuffleOrder;

  if(kind==='library'){
    return <div className="xc-library-empty-banner" role="region" aria-label={accountMessage('lvEmpty','Empty library')}>
      <Library size={22} aria-hidden="true"/>
      <div className="xc-stack" style={{gap:4,flex:1}}>
        <strong>{accountMessage('lvEmpty','Empty library')}</strong>
        <p style={{margin:0}}>{accountMessage('lvEmptyHelp','Add any file (photo, video, music, voice recording, note, PDF, code, or ZIP archive) with the upload control. The library adapts automatically to your first file\'s type until it is emptied.')}</p>
        {!!status&&<p role="alert" style={{margin:0}}>{status}</p>}
      </div>
    </div>;
  }

  const fill=duration>0?Math.min(100,Math.max(0,(time/duration)*100)):0;

  return <section className="xc-library-viewer" aria-label={libraryLabel(kind)}>
    <div className="xc-library-bar">
      <span>{kind==='music'?<Music size={17}/>:kind==='recordings'?<Mic size={17}/>:kind==='pdfs'?<BookOpen size={17}/>:kind==='code'?<Code2 size={17}/>:kind==='zip'?<Archive size={17}/>:<FileText size={17}/>} {libraryLabel(kind)} · {(items.length===1?accountMessage('lvItemsOne','{count} item'):accountMessage('lvItemsOther','{count} items')).replace('{count}',String(items.length))}</span>
      <div className="xc-actions">
        {libraryFavorites&&<button
          type="button"
          className="xc-button xc-secondary"
          aria-pressed={favoritesOnly}
          onClick={()=>setFavoritesOnly(value=>!value)}
        >
          <Star size={16} fill={favoritesOnly?'currentColor':'none'}/>
          {favoritesOnly?accountMessage('lvAllFiles','All files'):accountMessage('lvFavoritesOnly','Favorites only')}
        </button>}
        {canEdit&&onCreateFile&&kind==='notes'&&<button type="button" className="xc-button xc-secondary" onClick={()=>setCreatingNote(v=>!v)}><Plus size={16}/> {accountMessage('lvNewNote','New note')}</button>}
        {canEdit&&onCreateFile&&kind==='recordings'&&<button type="button" className={'xc-button '+(recording?'xc-primary':'xc-secondary')} onClick={recording?()=>void finishRecording():()=>void startRecording()}>
          {recording?<><Square size={16}/> {accountMessage('lvStopSave','Stop & save ({time})').replace('{time}',durationLabel(recSeconds))}</>:<><Mic size={16}/> {accountMessage('lvRecord','Record audio')}</>}
        </button>}
      </div>
    </div>
    {creatingNote&&<form className="xc-inline-form" onSubmit={e=>{e.preventDefault();void createNewNote();}}>
      <input aria-label={accountMessage('lvNoteName','Note name')} placeholder="note.md" value={noteTitle} onChange={e=>setNoteTitle(e.currentTarget.value)} maxLength={120} required/>
      <button className="xc-button xc-primary" disabled={saving}>{accountMessage('lvCreateNote','Create note')}</button>
      <button type="button" className="xc-button xc-secondary" onClick={()=>setCreatingNote(false)}>{accountMessage('cancel','Cancel')}</button>
    </form>}

    {!items.length?<p>{accountMessage('lvNoFiles','No files in this {library}.').replace('{library}',libraryLabelInline(kind))}</p>:<div className={
      'xc-library-split'+
      (narrowWeb?' xc-narrow-library':'')
    }>
      {!standalone&&<ul className={
        narrowWeb
          ?'xc-library-list xc-mobile-file-list'
          :'xc-library-list'
      } aria-label={accountMessage('lvLibraryFiles','{library} files').replace('{library}',libraryLabel(kind))}>
        {libraryFavorites&&favoritesOnly&&!visibleItems.length&&
          <li><small>{accountMessage('lvNoFavorites','No favorites in this library.')}</small></li>}
        {visibleItems.map(item=><li key={item.id}>
          {selection?<button type="button" className="xc-file-selection-choice" aria-pressed={selection.has(item.id)} disabled={selectionWorking} onClick={()=>onToggleSelect?.(item.id)}>
            <span className={selection.has(item.id)?'xc-file-selection-mark selected':'xc-file-selection-mark'} aria-hidden="true">{selection.has(item.id)&&<Check size={13}/>}</span>
            <span className="xc-stack" style={{gap:2,minWidth:0,flex:1}}>
              <strong>{item.name}</strong><DownloadMark downloads={offlineDownloads} file={item}/>
              <small>{formatBytes(item.size)}</small>
            </span>
          </button>:<button
            type="button"
            {...onEntryMenu?.(item)}
            className={narrowWeb?'xc-narrow-file-row':undefined}
            aria-current={
              (!narrowWeb||fullscreen)&&active?.id===item.id
                ?'true':undefined
            }
            onClick={event=>openFilePreview(item.id,event.currentTarget)}
          >
            {narrowWeb?<>

              <LibraryThumbnail path={!standalone?apiPrefix+'/'+item.id:''} request={viewerRead}><span className="xc-narrow-file-symbol">
                {kind==='music'?<Music size={20}/>:
                 kind==='recordings'?<Mic size={20}/>:
                 kind==='pdfs'?<BookOpen size={20}/>:
                 kind==='code'?<Code2 size={20}/>:
                 kind==='zip'?<Archive size={20}/>:
                 <FileText size={20}/>}
              </span></LibraryThumbnail>

              <span className="xc-narrow-file-name">
                <strong>{item.name}</strong><DownloadMark downloads={offlineDownloads} file={item}/>
                <small>{formatBytes(item.size)}</small>
              </span>

              {libraryFavorites&&isFavorite(item)&&
                <Star
                  size={16}
                  fill="currentColor"
                  aria-label={accountMessage('lvFavoriteFile','Favorite file')}
                />
              }

              <ChevronRight size={18} aria-hidden="true"/>

            </>:<>
              <LibraryThumbnail path={!standalone?apiPrefix+'/'+item.id:''} request={viewerRead}/>
              <strong>{item.name}</strong><DownloadMark downloads={offlineDownloads} file={item}/>
              <small>{formatBytes(item.size)}
                {libraryFavorites&&isFavorite(item)?' · '+accountMessage('lvFavorite','Favorite'):''}
              </small>
            </>}
          </button>}
        </li>)}
      </ul>}

      {active&&(!libraryFavorites||!favoritesOnly||!!selection||visibleItems.length>0)&&<div className={
        'xc-library-stage'+
        (fullscreen?' xc-fullscreen':'')+
        (narrowWeb&&!standalone
          ?fullscreen
            ?' xc-phone-preview'
            :' xc-phone-list-only'
          :'')
      } role={fullscreen?'dialog':undefined} aria-modal={fullscreen||undefined} aria-label={fullscreen?active.name:undefined}>
        <header className="xc-library-stage-head">
          {renamingInline?<form className="xc-inline-rename" onSubmit={event=>{
            event.preventDefault();
            const next=renameDraft.trim();
            if(!next||!onRename||renamingBusy)return;
            setRenamingBusy(true);
            void Promise.resolve().then(()=>onRename(active,next))
              .then(()=>setRenamingInline(false))
              .catch(error=>setStatus(error instanceof Error?error.message:accountMessage('lvRenameFailed','Could not rename file.')))
              .finally(()=>setRenamingBusy(false));
          }}>
            <input autoFocus aria-label={accountMessage('lvFileName','File name')} maxLength={160} required value={renameDraft} onChange={e=>setRenameDraft(e.currentTarget.value)} onKeyDown={e=>{if(e.key==='Escape')setRenamingInline(false);}}/>
            <button type="submit" className="xc-file-icon" aria-label={accountMessage('lvConfirmRename','Confirm rename')} title={accountMessage('lvConfirm','Confirm')} disabled={renamingBusy||!renameDraft.trim()}><Check size={16}/></button>
            <button type="button" className="xc-file-icon" aria-label={accountMessage('lvCancelRename','Cancel rename')} title={accountMessage('cancel','Cancel')} disabled={renamingBusy} onClick={()=>setRenamingInline(false)}><X size={16}/></button>
          </form>:<>
            {narrowWeb&&fullscreen&&<button
              type="button"
              className="xc-file-icon"
              aria-label={accountMessage('lvBackToFiles','Back to files')}
              title={accountMessage('lvBackToFiles','Back to files')}
              onClick={closeMobilePreview}
            ><ChevronLeft size={22}/></button>}
            <strong title={active.name}>{active.name}</strong>
            <div className="xc-actions">
              {libraryFavorites&&<button
                type="button"
                className="xc-file-icon"
                aria-label={isFavorite(active)
                  ?accountMessage('lvRemoveFavorite','Remove from favorites'):accountMessage('lvAddFavorite','Add to favorites')}
                aria-pressed={isFavorite(active)}
                title={isFavorite(active)
                  ?accountMessage('lvRemoveFavorite','Remove from favorites'):accountMessage('lvAddFavorite','Add to favorites')}
                disabled={!canEdit||favoriteBusy}
                onClick={()=>void toggleFavorite(active)}
              >
                <Star size={17} fill={isFavorite(active)
                  ?'currentColor':'none'}/>
              </button>}
              {kind==='code'&&<button type="button" className="xc-file-icon" aria-label={wrapCode?accountMessage('lvUseScroll','Use horizontal scrolling'):accountMessage('lvWrapLong','Wrap long lines')} title={wrapCode?accountMessage('lvScroll','Horizontal scrolling'):accountMessage('lvWrap','Wrap lines')} aria-pressed={wrapCode} onClick={toggleWrap}><WrapText size={16}/></button>}
              {onRename&&<button type="button" className="xc-file-icon" aria-label={accountMessage('lvRenameName','Rename {name}').replace('{name}',active.name)} title={accountMessage('lvRename','Rename')} onClick={()=>{setRenameDraft(active.name);setRenamingInline(true);}}><Pencil size={16}/></button>}
              {onShare&&<button type="button" className="xc-file-icon" aria-label={accountMessage('lvShareName','Share {name}').replace('{name}',active.name)} title={accountMessage('lvShare','Share')} onClick={()=>onShare(active)}><Share2 size={16}/></button>}
              {(canEdit||active.writable)&&onMove&&<button type="button" className="xc-file-icon" aria-label={accountMessage('lvMoveName','Move {name}').replace('{name}',active.name)} title={accountMessage('lvMove','Move')} onClick={()=>onMove(active)}><FolderInput size={16}/></button>}
              {kind==='code'&&<button type="button" className="xc-file-icon" aria-label={copied?accountMessage('lvCopiedCode','Copied code'):accountMessage('lvCopyCode','Copy code')} title={copied?accountMessage('diagCopied','Copied'):accountMessage('lvCopy','Copy')} onClick={()=>{
                void navigator.clipboard?.writeText(text);
                setCopied(true);
                if(copyTimer.current)clearTimeout(copyTimer.current);
                copyTimer.current=setTimeout(()=>setCopied(false),2000);
              }}>{copied?<Check size={16}/>:<Copy size={16}/>}</button>}
              {!narrowWeb&&<button type="button" className="xc-file-icon" aria-label={fullscreen?accountMessage('lvExitFull','Exit full screen'):accountMessage('lvFull','Full screen')} title={fullscreen?accountMessage('lvExitFull','Exit full screen'):accountMessage('lvFull','Full screen')} aria-pressed={fullscreen} onClick={()=>{
                if(!fullscreen&&ownedLibrary&&active)
                  openAudio(active.id,false);

                setFullscreen(v=>!v);
              }}>{fullscreen?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>}
              <button type="button" className="xc-file-icon" aria-label={accountMessage('frDownload','Download {name}').replace('{name}',active.name)} title={accountMessage('lvDownload','Download')} onClick={()=>onDownload(active)}><Download size={16}/></button>
              {offlineDownloads&&<button type="button" className="xc-file-icon" disabled={!!offlineDownloads.progress}
                aria-label={downloadState(active)==='downloaded'?accountMessage('lvRemoveLocal','Remove local download'):accountMessage('lvKeepDownloaded','Keep downloaded')}
                title={downloadState(active)==='downloaded'?accountMessage('lvRemoveLocal','Remove local download'):accountMessage('lvKeepDownloaded','Keep downloaded')}
                onClick={()=>void (downloadState(active)==='downloaded'?offlineDownloads.remove(active.id):offlineDownloads.download([active.id]))}>
                {downloadState(active)==='downloaded'||offlineDownloads.progress?.id===active.id?<DownloadMark downloads={offlineDownloads} file={active}/>:<HardDriveDownload size={16}/>}
              </button>}
              {onReplace&&active.writable&&<button type="button" className="xc-file-icon" aria-label={accountMessage('lvReplaceName','Replace {name}').replace('{name}',active.name)} onClick={()=>onReplace(active)}>{accountMessage('lvReplace','Replace')}</button>}
              {onDelete&&<button type="button" className="xc-file-icon" aria-label={accountMessage('lvDeleteName','Delete {name}').replace('{name}',active.name)} title={accountMessage('naDelete','Delete')} onClick={()=>onDelete(active)}><Trash2 size={16}/></button>}
            </div>
          </>}
        </header>

        {audio&&<div className="xc-audio-card">
          {kind==='music'&&apiPrefix==='files'&&<button type="button" className="xc-button xc-secondary"
            aria-pressed={lyricsOpen} onClick={()=>setLyricsOpen(value=>!value)}>{lyricsOpen?accountMessage('lvShowArtwork','Show artwork'):accountMessage('lvShowLyrics','Show lyrics')}</button>}
          {lyricsOpen&&kind==='music'&&apiPrefix==='files'?<div className="xc-audio-lyrics-stage"><LyricsPanel key={active.id} path={apiPrefix+'/'+active.id} time={time}
            onSeek={seconds=>{if(managed){if(ownedTrack)webAudio?.seek(seconds);}
              else if(audioRef.current)audioRef.current.currentTime=seconds;}}/></div>:
          <div className="xc-audio-presentation">
            <div className="xc-audio-artwork" aria-hidden="true">
              {kind==='music'&&trackDetails?.artwork?
                <img
                  src={'data:image/jpeg;base64,'+trackDetails.artwork}
                  alt=""
                />:
                kind==='music'?<Music size={72}/>:<Mic size={72}/>}
            </div>

            <div className="xc-audio-track-details">
              <strong className="xc-audio-title">
                {kind==='music'&&trackDetails?.title
                  ?trackDetails.title
                  :active.name.replace(/\.[^.]+$/,'')}
              </strong>

              {kind==='music'&&
                (trackDetails?.artist||trackDetails?.album)&&
                <span className="xc-audio-artist">
                  {[trackDetails.artist,trackDetails.album]
                    .filter(Boolean).join(' · ')}
                </span>}
            </div>
          </div>}
          {!managed&&<audio key={active.id} ref={audioRef} src={mediaSrc} preload="metadata" muted={muted}
            onPlay={event=>{
              if(claimLocalAudio(event.currentTarget))
                setPlaying(true);
              else event.currentTarget.pause();
            }} onPause={()=>setPlaying(false)} onEnded={()=>stepTrack(1,true)}
            onTimeUpdate={e=>setTime(e.currentTarget.currentTime)}
            onLoadedMetadata={e=>{
              e.currentTarget.volume=volume;
              const seconds=e.currentTarget.duration;
              setDuration(Number.isFinite(seconds)?seconds:0);
              if(autoplayTrack.current===active.id){
                autoplayTrack.current=null;
                const player=e.currentTarget;
                if(claimLocalAudio(player))void player.play().catch(()=>setStatus(accountMessage('lvPlaybackFailed','Unable to start audio playback.')));
              }
            }}
            onError={()=>setStatus(accountMessage('lvFormatUnsupported','This audio format could not be played in this browser.'))}/>}
          <div className="xc-media-controls">
            <span>{durationLabel(time)}</span>
            <input className="xc-media-seek" type="range" min={0} max={duration||1} step={0.1} value={Math.min(time,duration||1)}
              aria-label={accountMessage('lvSeek','Audio seek')} style={{'--seek-fill':`calc(${fill/100} * (100% - 14px) + 7px)`} as CSSProperties}
              onChange={e=>{
                const t=Number(e.currentTarget.value);

                if(managed){
                  if(ownedTrack)webAudio?.seek(t);
                }else{
                  if(audioRef.current)
                    audioRef.current.currentTime=t;

                  setTime(t);
                }
              }}/>
            <span>{durationLabel(duration)}</span>
          </div>
          <div className="xc-audio-controls">
            {kind==='music'&&(!managed||ownedTrack)&&<button type="button" className="xc-photo-control" aria-label={accountMessage('lvShuffle','Shuffle')} aria-pressed={shuffled} onClick={toggleShuffle}><Shuffle size={18}/></button>}

            <button type="button" className="xc-photo-control" aria-label={accountMessage('lvPrevTrack','Previous track')} onClick={()=>stepTrack(-1)}><SkipBack size={18}/></button>
            <button type="button" className="xc-photo-control" aria-label={playing?accountMessage('lvPause','Pause'):accountMessage('lvPlay','Play')} onClick={toggleAudio}>{playing?<Pause size={20}/>:<Play size={20}/>}</button>
            <button type="button" className="xc-photo-control" aria-label={accountMessage('lvNextTrack','Next track')} onClick={()=>stepTrack(1)}><SkipForward size={18}/></button>
            {kind==='music'&&(!managed||ownedTrack)&&<button type="button" className="xc-photo-control" aria-label={repeat==='none'?accountMessage('lvRepeatOff','Repeat off'):repeat==='all'?accountMessage('lvRepeatAll','Repeat all'):accountMessage('lvRepeatOne','Repeat one')} aria-pressed={repeat!=='none'} onClick={()=>managed?webAudio?.cycleRepeat():setLocalRepeat(nextPlaybackRepeat)}>{repeat==='single'?<Repeat1 size={18}/>:<Repeat size={18}/>}</button>}
            {managed&&ownedTrack&&webAudio?.canPickAudioRoute()&&
              <button
                type="button"
                className="xc-photo-control"
                aria-label={accountMessage('lvAirPlay','AirPlay audio')}
                title={accountMessage('lvAirPlay','AirPlay audio')}
                onClick={()=>void webAudio.pickAudioRoute()}
              >
                <Airplay size={20}/>
              </button>}
            <div className="xc-audio-volume">
              <button type="button" className="xc-photo-control"
                aria-label={muted?accountMessage('lvUnmute','Unmute'):accountMessage('lvMute','Mute')}
                onClick={()=>{
                  if(managed)webAudio?.setMuted(!muted);
                  else setMuted(m=>!m);
                }}>
                {muted||volume===0?<VolumeX size={18}/>:<Volume2 size={18}/>}
              </button>
              <input type="range" min={0} max={1} step={0.01}
                value={muted?0:volume} aria-label={accountMessage('lvVolume','Volume')}
                onChange={event=>{
                  const value=Number(event.currentTarget.value);

                  if(managed)webAudio?.setVolume(value);
                  else{
                    setVolume(value);
                    setMuted(false);
                  }
                }}/>
            </div>
          </div>
          {managed&&ownedLibrary&&playback.error&&
            <p role="alert">{playback.error}</p>}
        </div>}

        {offlineMedia?.error&&kind!=='pdfs'&&!managed&&<p role="alert">{offlineMedia.error}</p>}
        {kind==='pdfs'&&<div className="xc-pdf-viewer">
          {mediaSrc?<iframe title={active.name} src={mediaSrc+'#toolbar=1'}/>:
            <p role={offlineMedia?.error?'alert':'status'}>{offlineMedia?.error??accountMessage('lvOpeningCopy','Opening the saved copy…')}</p>}
          <div className="xc-actions" style={{justifyContent:'space-between'}}>
            <button type="button" className="xc-button xc-secondary" onClick={()=>stepTrack(-1)}>{accountMessage('lvPrevDoc','Previous document')}</button>
            {mediaSrc&&<a className="xc-button xc-secondary" href={mediaSrc} target="_blank" rel="noreferrer">{accountMessage('lvOpenTab','Open in tab')}</a>}
            <button type="button" className="xc-button xc-secondary" onClick={()=>stepTrack(1)}>{accountMessage('lvNextDoc','Next document')}</button>
          </div>
        </div>}

        {(kind==='spreadsheets'||kind==='presentations'||kind==='models')&&<LibraryDocument key={active.id+'-'+previewVersion} path={apiPrefix+'/'+active.id} request={viewerRead}/>}

        {kind==='vector'&&<section aria-label={accountMessage('lvVectorPreview','Vector preview')} className="xc-stack">
          {vector?.id!==active.id?<p role="status">{accountMessage('lvLoadingVector','Loading vector preview…')}</p>:
            vector.data?<><div className="xc-actions">
              <button type="button" className="xc-button xc-secondary" disabled={zoom<=1} onClick={()=>setZoom(value=>Math.max(1,value/1.5))}>{accountMessage('lvZoomOut','Zoom out')}</button>
              <button type="button" className="xc-button xc-secondary" disabled={zoom===1} onClick={()=>setZoom(1)}>{accountMessage('lvResetZoom','Reset zoom')}</button>
              <button type="button" className="xc-button xc-secondary" disabled={zoom>=4} onClick={()=>setZoom(value=>Math.min(4,value*1.5))}>{accountMessage('lvZoomIn','Zoom in')}</button>
            </div><div style={{overflow:'auto',maxHeight:'65vh'}}>
              <img src={'data:'+vector.data.mime+';base64,'+vector.data.data} alt={active.name} draggable={false}
                style={{width:zoom*100+'%',height:'auto',maxWidth:'none',display:'block'}}/>
            </div></>:<p role="alert">{vector.error}</p>}
        </section>}

        {kind==='apps'&&<section aria-label={accountMessage('lvAppDetails','Application details')} className="xc-card xc-pad xc-stack">
          <h3>{appInfo?.id===active.id&&appInfo.data?.title||active.name}</h3>
          {appInfo?.id===active.id&&appInfo.data?.icon&&
            <img src={'data:image/png;base64,'+appInfo.data.icon} alt="" width={96} height={96}/>}
          {appInfo?.id!==active.id?<p role="status">{accountMessage('lvReadingApp','Reading application details…')}</p>:
            appInfo.data?<dl>
              <dt>{accountMessage('lvPlatform','Platform')}</dt><dd>{appInfo.data.platform}</dd>
              <dt>{accountMessage('lvPackageFormat','Package format')}</dt><dd>{appInfo.data.format}</dd>
              {appInfo.data.architecture&&<><dt>{accountMessage('lvArchitecture','Architecture')}</dt><dd>{appInfo.data.architecture}</dd></>}
              {appInfo.data.version&&<><dt>{accountMessage('lvVersion','Version')}</dt><dd>{appInfo.data.version}</dd></>}
              {appInfo.data.identifier&&<><dt>{accountMessage('lvBundleId','Bundle identifier')}</dt><dd>{appInfo.data.identifier}</dd></>}
              {appInfo.data.developer&&<><dt>{accountMessage('lvPublisher','Publisher')}</dt><dd>{appInfo.data.developer}</dd></>}
              {appInfo.data.description&&<><dt>{accountMessage('lvDescription','Description')}</dt><dd>{appInfo.data.description}</dd></>}
            </dl>:<p>{accountMessage('lvAppUnavailable','Application details are unavailable for this package.')}</p>}
        </section>}

        {kind==='zip'&&<div className="xc-zip-viewer">
          {zipError?<p role="alert">{zipError}</p>:!zip?<p>{accountMessage('lvReadingArchive','Reading archive…')}</p>:<>
            <p className="xc-muted">{(zip.total===1?accountMessage('lvEntriesOne','{count} entry · archives are listed without being extracted.'):accountMessage('lvEntriesOther','{count} entries · archives are listed without being extracted.')).replace('{count}',String(zip.total))}</p>
            <div className="xc-zip-scroll">
              <table className="xc-zip-table">
                <thead><tr><th scope="col">{accountMessage('lvName','Name')}</th><th scope="col">{accountMessage('lvSize','Size')}</th><th scope="col">{accountMessage('lvCompressed','Compressed')}</th><th scope="col">{accountMessage('lvMethod','Method')}</th><th scope="col">{accountMessage('lvModified','Modified')}</th></tr></thead>
                <tbody>{buildZipTree(zip.entries,expandedZip).map(row=><tr key={row.key}>
                  <td title={row.path} className="xc-zip-name" style={{paddingLeft:10+row.depth*18}}>
                    <div className="xc-zip-name-content">
                    {row.directory?<button type="button" className="xc-zip-folder-toggle" aria-expanded={row.expanded} onClick={()=>setExpandedZip(prev=>{const next=new Set(prev);if(next.has(row.path))next.delete(row.path);else next.add(row.path);return next;})}>
                      {row.hasChildren?(row.expanded?<ChevronDown size={14} aria-hidden="true"/>:<ChevronRight size={14} aria-hidden="true"/>):<span style={{width:14,display:'inline-block'}}/>}
                      <Folder size={14} aria-hidden="true"/><span>{row.name}</span>
                    </button>:<><span style={{width:14,display:'inline-block'}}/><FileText size={14} aria-hidden="true"/><span>{row.name}</span></>}
                    {row.encrypted&&<small>{accountMessage('lvEncrypted','encrypted')}</small>}
                    </div>
                  </td>
                  <td>{row.directory?'—':formatBytes(row.size)}</td>
                  <td>{row.directory?'—':formatBytes(row.compressedSize)}</td>
                  <td>{row.method}</td>
                  <td>{row.modified?row.modified.replace('T',' '):'—'}</td>
                </tr>)}</tbody>
              </table>
            </div>
          </>}
        </div>}

        {hasLibraryTextEditor(kind,active.name)&&(loadingText?<p>{accountMessage('lvLoading','Loading…')}</p>:editing?<div className="xc-stack">
          {kind==='spreadsheets'&&<SpreadsheetGrid name={active.name} draft={draft} change={value=>{
            setDraft(value);
            if(draftFolder)draftMemory?.writeDraft(draftFolder,active.id,text,value);
          }}/>}
          {kind==='presentations'?<SlideEditor key={active.id} draft={draft} ink="inherit" line="rgba(128,145,170,.4)" change={value=>{
            setDraft(value);
            if(draftFolder)draftMemory?.writeDraft(draftFolder,active.id,text,value);
          }}/>: <textarea aria-label={accountMessage('lvEditorLabel','{name} editor').replace('{name}',active.name)} className={kind==='code'?'xc-code-editor'+(wrapCode?' xc-code-wrap':''):undefined} wrap={kind==='code'&&!wrapCode?'off':'soft'} rows={fullscreen?24:14} value={draft} onChange={e=>{
            const value=e.currentTarget.value;
            setDraft(value);
            if(draftFolder)draftMemory?.writeDraft(draftFolder,active.id,text,value);
          }}/>}
          <div className="xc-actions">
            <button type="button" className="xc-button xc-primary" disabled={saving} onClick={()=>void saveNote()}>{accountMessage('lvSave','Save')}</button>
            <button type="button" className="xc-button xc-secondary" disabled={saving} onClick={()=>{
              if(draftFolder)draftMemory?.forgetDraft(draftFolder,active.id);
              setDraft(text);setEditing(false);
            }}>{accountMessage('cancel','Cancel')}</button>
          </div>
        </div>:<div className="xc-stack">
          {kind==='code'?<pre className={'xc-code-view '+(wrapCode?'xc-code-wrap':'xc-code-scroll')}><code>{text.split('\n').map((line,idx)=><span key={idx} className="xc-code-line"><span className="xc-code-num">{idx+1}</span><span>{highlightCodeLine(line,active.name).map((tok,tIdx)=>tok.type==='plain'?tok.text:<span key={tIdx} className={'xc-tok-'+tok.type}>{tok.text}</span>)}</span></span>)}</code></pre>:
            kind==='notes'?<pre className="xc-note-view">{text}</pre>:null}
          {textDigest!==undefined&&textEditable&&<div className="xc-actions"><button type="button" className="xc-button xc-secondary" onClick={()=>{setDraft(text);setEditing(true);}}>{kind==='notes'?accountMessage('lvEditNote','Edit note'):accountMessage('lvEditFile','Edit file')}</button>{!fullscreen&&<button type="button" className="xc-button xc-secondary" onClick={()=>{setDraft(text);setEditing(true);setFullscreen(true);}}>{accountMessage('lvFullEditor','Full screen editor')}</button>}</div>}
        </div>)}
        {!!status&&<p role="status">{status}</p>}
      </div>}
    </div>}
  </section>;
}
