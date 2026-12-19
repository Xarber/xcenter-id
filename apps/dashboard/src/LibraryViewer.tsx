import DownloadMark from './DownloadMark';
import SlideEditor from './SlideEditor';
import SpreadsheetGrid from './SpreadsheetGrid';
import LyricsPanel from './LyricsPanel';
import LibraryDocument from './LibraryDocument';
import {nextPlaybackRepeat,playbackStep,reconcilePlaybackOrder,shufflePlaybackQueue,type PlaybackRepeat} from './audio-queue';
import {useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Pressable,ScrollView,Share,Text,TextInput,View,Keyboard,useColorScheme,Platform,Image,useWindowDimensions} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useVideoPlayer} from 'expo-video';
import {useEvent} from 'expo';
import * as Clipboard from 'expo-clipboard';
import {accountHost} from './native-account';
import NativePdfPreview from './NativePdfPreview';
import type {PersistentMusicController} from './native-music';
import {onOfflineEditsSynced} from './offline-edit-events';
import {buildZipTree,durationLabel,highlightCodeLine,hasLibraryTextEditor,libraryLabel,libraryLabelInline,type CodeTokenType,type LibraryKind,type ZipEntry,type ApplicationPackageInfo,type VectorPreview} from './media-library';
import {formatBytes} from './storage-summary';
import {accountMessage} from './account-locale';
import type {DashboardTheme} from './native-surfaces';
import type {FileViewMemory} from './file-view-memory';

import LibraryThumbnail from './LibraryThumbnail';
export type NativeLibraryEntry={
  id:string;
  name:string;
  size:number;
  sha256?:string;
  favorite?:boolean;
  writable?:boolean;
};
export type LibraryPreviewArgs={
  previewDownloads?:import('./use-native-file-downloads').PreviewDownloads;
  downloads?:ReturnType<typeof import('./use-native-file-downloads').useNativeFileDownloads>;
  standalone?:boolean;
  item:NativeLibraryEntry;kind:LibraryKind;items:NativeLibraryEntry[];
  draftFolder?:string;
  musicLibraryId?:string;
  resumeExistingMusic?:boolean;
  queueFavoritesOnly?:boolean;
  token:string;mediaPathPrefix:string;apiPathPrefix:string;
  request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;canEdit:boolean;
  offlineMedia?:(id:string)=>Promise<string>;offlineEdits?:boolean;
  onDownload:(item:NativeLibraryEntry)=>void;onDelete?:(item:NativeLibraryEntry)=>void;onReplace?:(item:NativeLibraryEntry)=>void;
  onRename?:(item:NativeLibraryEntry,name:string)=>Promise<unknown>;onShare?:(item:NativeLibraryEntry)=>void;onMove?:(item:NativeLibraryEntry)=>void;
  onRefresh:()=>Promise<unknown>;
};

function PreviewDownloadButton({source,item,color}:{
  source:import('./use-native-file-downloads').PreviewDownloads;item:NativeLibraryEntry;color:string;
}){
  const download=useSyncExternalStore(source.subscribe,source.snapshot);
  if(!download)return null;
  const saved=download.available(item);
  const progress=download.progress?.id===item.id?download.progress:undefined;
  return <Pressable accessibilityRole="button" disabled={!!download.progress}
    accessibilityState={{busy:!!progress,disabled:!!download.progress}}
    accessibilityLabel={progress?accountMessage('lvDownloading','Downloading {percent}%').replace('{percent}',String(Math.floor(100*progress.received/Math.max(1,progress.size)))):saved?accountMessage('lvRemoveLocal','Remove local download'):accountMessage('lvKeepDownloaded','Keep downloaded')}
    onPress={()=>void download.toggle(item)}
    style={({pressed})=>({width:44,height:44,alignItems:'center',justifyContent:'center',opacity:pressed?0.55:1})}>
    {progress||saved?<DownloadMark saved={saved} progress={progress} color={color}/>:<Ionicons name="arrow-down-outline" size={20} color={color}/>}
  </Pressable>;
}

export default function LibraryViewer({downloads,previewDownloads,standalone=false,kind,items,token,mediaPathPrefix,apiPathPrefix,request,canEdit,mode='list',initialFileId,selection,selectionWorking,onToggleSelect,onOpenPreview,onItemMenu,onDownload,onDelete,onReplace,onRename,onShare,onMove,onCreateNote,onRefresh,colors,onBack,music,musicLibraryId,resumeExistingMusic=false,queueFavoritesOnly=false,draftFolder,draftMemory,offlineMedia,offlineEdits=false}:{
  // Plays and opens verified downloads while the device is offline.
  offlineMedia?:(id:string)=>Promise<string>;
  // Offline text saves are kept on the device and sync later.
  offlineEdits?:boolean;
  previewDownloads?:import('./use-native-file-downloads').PreviewDownloads;
  downloads?:ReturnType<typeof import('./use-native-file-downloads').useNativeFileDownloads>;
  standalone?:boolean;
  kind:LibraryKind;items:NativeLibraryEntry[];token:string;mediaPathPrefix:string;apiPathPrefix:string;
  request:(path:string,data?:object,method?:string,signal?:AbortSignal)=>Promise<any>;canEdit:boolean;
  mode?:'list'|'preview';initialFileId?:string;
  draftMemory?:FileViewMemory;draftFolder?:string;
  music?:PersistentMusicController;
  musicLibraryId?:string;
  resumeExistingMusic?:boolean;
  queueFavoritesOnly?:boolean;
  onBack?:()=>void;
  selection?:ReadonlySet<string>|null;selectionWorking?:boolean;onToggleSelect?:(id:string)=>void;
  onItemMenu?:(item:NativeLibraryEntry)=>void;
  onOpenPreview?:(
    item:NativeLibraryEntry,
    queueFavoritesOnly?:boolean,
    queueItems?:NativeLibraryEntry[]
  )=>void;
  onDownload:(item:NativeLibraryEntry)=>void;onDelete?:(item:NativeLibraryEntry)=>void;onReplace?:(item:NativeLibraryEntry)=>void;
  onRename?:(item:NativeLibraryEntry,name:string)=>Promise<unknown>;onShare?:(item:NativeLibraryEntry)=>void;onMove?:(item:NativeLibraryEntry)=>void;
  onCreateNote?:(name:string,content:string)=>Promise<void>;onRefresh:()=>Promise<unknown>;colors:Pick<DashboardTheme,'ink'|'muted'|'accent'|'soft'|'danger'|'panel'|'line'>;
}){
  function menuProps(item:NativeLibraryEntry){
    if(!onItemMenu||selection)return {};
    return {
      onLongPress:()=>onItemMenu(item),
      onPointerDown:({nativeEvent}:{nativeEvent:{button:number}})=>{if(nativeEvent.button===2)onItemMenu(item);},
      accessibilityActions:[{name:'fileOptions',label:accountMessage('lvFileOptions','File options')}],
      onAccessibilityAction:()=>onItemMenu(item)
    };
  }
  const [selected,setSelected]=useState(initialFileId??'');
  const managed=!!(
    mode==='preview'&&
    (kind==='music'||kind==='recordings')&&
    apiPathPrefix==='files'&&
    music&&musicLibraryId
  );

  const [preparingMusic,setPreparingMusic]=useState(
    managed&&!resumeExistingMusic
  );

  const managedState=managed&&!preparingMusic&&
    music?.state?.libraryId===musicLibraryId
      ?music.state:null;

  const currentTrack=managedState?.track;
  const listedTrack=currentTrack
    ?items.find(item=>item.id===currentTrack.id)
    :undefined;

  // Preserve the controller's playback identity and
  // state, but prefer the latest committed file name.
  const active=currentTrack
    ?{
      ...currentTrack,
      name:listedTrack?.name??currentTrack.name
    }
    :items.find(i=>i.id===selected)??items[0];

  const musicRef=useRef(music);
  musicRef.current=music;

  useEffect(()=>{
    if(
      !managed||
      !musicLibraryId||
      !initialFileId||
      resumeExistingMusic
    ){
      setPreparingMusic(false);
      return;
    }

    const controller=musicRef.current;
    if(!controller)return;

    const abort=new AbortController();

    setPreparingMusic(true);

    void controller.start(
      musicLibraryId,
      items,
      initialFileId,
      false,
      abort.signal,
      queueFavoritesOnly
    ).catch(error=>{
      if(!abort.signal.aborted)
        setStatus(
          error instanceof Error
            ?error.message
            :accountMessage('lvPrepareFailed','Could not prepare music playback.')
        );
    }).finally(()=>{
      if(!abort.signal.aborted)
        setPreparingMusic(false);
    });

    return ()=>abort.abort();
  },[
    managed,musicLibraryId,initialFileId,token,
    resumeExistingMusic,queueFavoritesOnly
  ]);
  useEffect(()=>{
    setSelected(previous=>items.some(item=>item.id===previous)
      ?previous
      :items.find(item=>item.id===initialFileId)?.id??items[0]?.id??'');
  },[items,initialFileId]);
  const dark=useColorScheme()==='dark';
  const [keyboardVisible,setKeyboardVisible]=useState(false);

  useEffect(()=>{
    const show=Keyboard.addListener(
      'keyboardDidShow',()=>setKeyboardVisible(true)
    );

    const hide=Keyboard.addListener(
      'keyboardDidHide',()=>setKeyboardVisible(false)
    );

    return ()=>{show.remove();hide.remove();};
  },[]);

  const tokenColor=(t:CodeTokenType)=>t==='keyword'?(dark?'#c4b5fd':'#7c3aed'):t==='string'?(dark?'#86efac':'#15803d'):t==='comment'?colors.muted:t==='number'?(dark?'#fcd34d':'#b45309'):t==='type'?(dark?'#7dd3fc':'#0369a1'):colors.ink;

  const [shuffleOrder,setShuffleOrder]=useState<string[]|null>(null);
  const [lyricsOpen,setLyricsOpen]=useState(false);
  const [localRepeat,setLocalRepeat]=useState<PlaybackRepeat>('none');
  const autoplayTrack=useRef<string|null>(null);
  const audio=(kind==='music'||kind==='recordings')&&(mode==='preview'||!onOpenPreview);
  const [localMedia,setLocalMedia]=useState<{id:string;uri?:string;error?:string}>();
  useEffect(()=>{
    setLocalMedia(undefined);
    if(!offlineMedia||!active||!(audio||kind==='pdfs'))return;
    let live=true;
    const id=active.id;
    offlineMedia(id).then(uri=>{if(live)setLocalMedia({id,uri});},
      (error:unknown)=>{if(live)setLocalMedia({id,error:error instanceof Error?error.message:accountMessage('lvUnavailableOffline','This file is unavailable offline.')});});
    return ()=>{live=false;};
  },[offlineMedia,active?.id,audio,kind]);
  const localUri=offlineMedia&&localMedia?.id===active?.id?localMedia?.uri:undefined;
  const player=useVideoPlayer(audio&&active&&!managed&&(!offlineMedia||localUri)?(localUri?{uri:localUri,useCaching:false}:
    {uri:accountHost+mediaPathPrefix+'/'+active.id+'?media=1',headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'},useCaching:false}):null,p=>{
    p.timeUpdateEventInterval=.25;
    if(Platform.OS==='ios'){
      p.allowsExternalPlayback=false;
    }
  });
  const {isPlaying:localPlaying}=useEvent(
    player,'playingChange',{isPlaying:player.playing}
  );
  const {currentTime:localTime}=useEvent(
    player,'timeUpdate',{
      currentTime:0,
      currentLiveTimestamp:null,
      currentOffsetFromLive:null,
      bufferedPosition:0
    }
  );

  const isPlaying=managed
    ?!!managedState?.status.playing:localPlaying;

  const currentTime=managed
    ?managedState?.status.currentTime??0:localTime;

  const duration=managed
    ?managedState?.status.duration??0:player.duration||0;
  const [trackWidth,setTrackWidth]=useState(1);
  const [localVolume,setLocalVolume]=useState(1);
  const volume=managed
    ?managedState?.status.volume??localVolume
    :localVolume;

  function setVolume(value:number|((previous:number)=>number)){
    const next=Math.max(0,Math.min(
      1,typeof value==='function'?value(volume):value
    ));

    if(managed){
      if(managedState)
        musicRef.current?.volume(next);
    }else{
      setLocalVolume(next);
    }
  }

  function togglePlayback(){
    if(managed){
      const controller=musicRef.current;

      if(
        !controller||!musicLibraryId||!active||
        preparingMusic
      )return;

      if(managedState){
        if(isPlaying)controller.pause();
        else controller.resume();
      }else{
        void controller.start(
          musicLibraryId,items,active.id,true,
          undefined,queueFavoritesOnly
        ).catch(error=>setStatus(
          error instanceof Error
            ?error.message:accountMessage('lvPlayFailed','Could not play music.')
        ));
      }
    }else{
      if(isPlaying)player.pause();
      else{
        musicRef.current?.pause();
        player.play();
      }
    }
  }

  function seekPlayback(position:number){
    if(managed){
      if(managedState)
        musicRef.current?.seek(position);
    }else player.currentTime=position;
  }
  const [volumeWidth,setVolumeWidth]=useState(80);
  const {width:screenWidth,height:screenHeight}=useWindowDimensions();

  const [audioDetails,setAudioDetails]=useState<{
    id:string;
    title?:string;
    artist?:string;
    album?:string;
    artwork?:string;
  }|null>(null);

  const requestRef=useRef(request);
  requestRef.current=request;

  const details=managed
    ?managedState?.details??null
    :audioDetails?.id===active?.id?audioDetails:null;

  useEffect(()=>{
    if(!managed)player.volume=localVolume;
  },[player,localVolume,active?.id,managed]);

  useEffect(()=>{
    let cancelled=false;

    setAudioDetails(null);

    if(managed||!audio||!active||kind!=='music'||apiPathPrefix!=='files')
      return;

    const id=active.id;

    void requestRef.current(
      apiPathPrefix+'/'+id+'?audioMetadata=1'
    ).then(result=>{
      if(cancelled)return;

      const tag=(value:unknown)=>
        typeof value==='string'?value.slice(0,300):undefined;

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

    return ()=>{cancelled=true;};
  },[audio,active?.id,kind,apiPathPrefix,token,managed]);

  const coverSize=Math.min(
    280,
    screenWidth*.56,
    screenHeight*.33
  );

  function changeVolume(x:number){
    setVolume(
      Math.max(0,Math.min(1,x/volumeWidth))
    );
  }

  const libraryFavorites=!standalone&&
    kind!=='library'&&kind!=='photos'&&apiPathPrefix==='files';

  const [favoritesOnly,setFavoritesOnly]=useState(false);
  const [favoriteBusy,setFavoriteBusy]=useState<string|null>(null);

  const [favoriteOverrides,setFavoriteOverrides]=
    useState<Record<string,boolean>>({});

  useEffect(()=>{
    setFavoritesOnly(false);
    setFavoriteOverrides({});
    setFavoriteBusy(null);
  },[token,kind,apiPathPrefix]);

  function isFavorite(item:NativeLibraryEntry){
    return favoriteOverrides[item.id]??!!item.favorite;
  }

  const visibleItems=libraryFavorites&&favoritesOnly&&!selection
    ?items.filter(isFavorite)
    :items;

  async function toggleLibraryFavorite(item:NativeLibraryEntry){
    if(!libraryFavorites||!canEdit||favoriteBusy)return;

    const id=item.id;
    const favorite=!isFavorite(item);

    setFavoriteBusy(id);
    setStatus('');

    try{
      await requestRef.current(
        'files/'+id,
        {favorite},
        'PATCH'
      );

      setFavoriteOverrides(previous=>({
        ...previous,[id]:favorite
      }));

      try{
        await onRefresh();
        await musicRef.current?.revalidate();

        if(managed){
          setFavoriteOverrides(previous=>{
            const next={...previous};
            delete next[id];
            return next;
          });
        }
      }catch{
        setStatus(accountMessage('lvFavoriteRefreshFailed','Favorite updated. Could not refresh the library.'));
      }
    }catch(error){
      setStatus(
        error instanceof Error
          ?error.message
          :accountMessage('lvFavoriteFailed','Could not update favorite.')
      );
    }finally{
      setFavoriteBusy(null);
    }
  }

  const [text,setText]=useState('');
  const [textDigest,setTextDigest]=useState<string>();
  const [previewVersion,setPreviewVersion]=useState(0);
  const [draft,setDraft]=useState('');
  const [editing,setEditing]=useState(false);

  // When an offline edit of the open file syncs, adopt the server's new
  // checksum if it holds exactly the text shown, so the next save is not
  // reported as a conflict. A file that changed some other way keeps the old
  // checksum and the next save asks the user to open the current version.
  const syncedText=useRef({id:'',text:'',request:request,prefix:apiPathPrefix});
  syncedText.current={id:active?.id??'',text,request:request,prefix:apiPathPrefix};
  useEffect(()=>onOfflineEditsSynced(files=>{
    const {id,request:read,prefix:path}=syncedText.current;
    if(!id||!files.includes(id))return;
    void read(path+'/'+id+'?text=1').then((res:{content?:string;sha256?:string})=>{
      if(syncedText.current.id===id&&(res.content??'')===syncedText.current.text&&res.sha256)setTextDigest(res.sha256);
    }).catch(()=>{});
  }),[]);

  const [editorCycle,setEditorCycle]=useState(0);
  const savingRef=useRef(false);


  const [saving,setSaving]=useState(false);
  const [status,setStatus]=useState('');
  const [newNote,setNewNote]=useState(false);
  const [noteName,setNoteName]=useState('');
  const [wrapCode,setWrapCode]=useState(true);
  const [copied,setCopied]=useState(false);
  const copyTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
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
    void requestRef.current(apiPathPrefix+'/'+active.id+'?vector=1&raster=1',undefined,'GET',controller.signal).then(data=>{
      if(!controller.signal.aborted)setVector({id,data});
    }).catch(error=>{
      if(!controller.signal.aborted)setVector({id,error:error instanceof Error?error.message:accountMessage('lvVectorUnavailable','Vector preview unavailable.')});
    });
    return ()=>controller.abort();
  },[active?.id,kind,apiPathPrefix,previewVersion]);

  const [appInfo,setAppInfo]=useState<{id:string;data?:ApplicationPackageInfo}>();
  useEffect(()=>{
    if(kind!=='apps'||!active)return;
    const controller=new AbortController();
    const id=active.id;
    void requestRef.current(apiPathPrefix+'/'+active.id+'?appInfo=1',undefined,'GET',controller.signal).then(data=>{
      if(!controller.signal.aborted)setAppInfo({id,data});
    }).catch(()=>{
      if(!controller.signal.aborted)setAppInfo({id});
    });
    return ()=>controller.abort();
  },[active?.id,kind,apiPathPrefix]);

  const [zip,setZip]=useState<{entries:ZipEntry[];total:number}|null>(null);
  const [zipError,setZipError]=useState('');

  useEffect(()=>{
    setCopied(false);
    if(copyTimer.current){clearTimeout(copyTimer.current);copyTimer.current=null;}
    setExpandedZip(new Set());
    setRenamingInline(false);
  },[active?.id]);
  useEffect(()=>()=>{if(copyTimer.current)clearTimeout(copyTimer.current);},[]);

  useEffect(()=>{
    if(kind!=='zip'||!active){setZip(null);setZipError('');return;}
    setZip(null);setZipError('');
    let cancelled=false;
    void request(apiPathPrefix+'/'+active.id+'?zip=1').then((res:{entries?:ZipEntry[];total?:number;error?:string})=>{
      if(cancelled)return;
      if(res.error)setZipError(res.error);else setZip({entries:res.entries??[],total:res.total??0});
    }).catch(e=>{if(!cancelled)setZipError(e instanceof Error?e.message:accountMessage('lvArchiveFailed','Could not read this archive.'));});
    return ()=>{cancelled=true;};
  },[active?.id,kind,apiPathPrefix]);

  useEffect(()=>{
    if(!active||!hasLibraryTextEditor(kind,active.name))return;
    setTextDigest(undefined);
    let canceled=false;
    setEditing(false);setStatus('');setText('');setDraft('');
    void request(apiPathPrefix+'/'+active.id+'?text=1').then(res=>{
      if(canceled)return;
      const content=res.content??'';
      setTextDigest(res.sha256??'');
      const saved=draftFolder?draftMemory?.restoreDraft(draftFolder,active.id,content):undefined;
      setText(content);setDraft(saved&&'text' in saved?saved.text:content);
      setEditing(!!saved&&'text' in saved);
      if(saved&&'conflict' in saved)setStatus(accountMessage('lvDraftConflict','The file changed after the draft was made. Open the current version to edit it.'));
    }).catch(e=>{
      if(!canceled)setStatus(e instanceof Error?e.message:accountMessage('lvLoadFailed','Could not load file.'));
    });
    return ()=>{canceled=true;};
  },[active?.id,kind,apiPathPrefix,draftFolder,draftMemory]);

  function toggleShuffle(){
    if(managed){
      void musicRef.current?.toggleShuffle().catch(error=>{
        setStatus(error instanceof Error?error.message:accountMessage('lvShuffleFailed','Could not shuffle tracks.'));
      });
    }else if(active){
      setShuffleOrder(current=>current?null:shufflePlaybackQueue(visibleItems,active.id).map(item=>item.id));
    }
  }

  function stepTrack(delta:number,automatic=false){
    if(managed){
      if(!managedState)return;
      if(delta<0)musicRef.current?.previous();
      else musicRef.current?.next();
      return;
    }

    if(!active)return;
    const queue=reconcilePlaybackOrder(visibleItems,shuffleOrder??[]);
    const nextIndex=playbackStep(queue.findIndex(item=>item.id===active.id),queue.length,delta,
      kind==='music'?localRepeat:'all',automatic);
    if(nextIndex===null)return;
    const next=queue[nextIndex];
    const continuePlaying=kind==='music'&&(automatic||player.playing);
    if(next.id===active.id){
      if(continuePlaying){player.currentTime=0;player.play();}
      return;
    }
    if(continuePlaying)autoplayTrack.current=next.id;
    setSelected(next.id);
  }

  useEffect(()=>{
    if(managed||!audio||!active||autoplayTrack.current!==active.id)return;
    autoplayTrack.current=null;
    player.play();
  },[active?.id,audio,managed,player]);

  const onLocalEnd=useRef<()=>void>(()=>{});
  onLocalEnd.current=()=>stepTrack(1,true);
  useEffect(()=>{
    if(managed||!audio||kind!=='music')return;
    const subscription=player.addListener('playToEnd',()=>onLocalEnd.current());
    return ()=>subscription.remove();
  },[audio,kind,managed,player]);

  const shuffled=managed?!!managedState?.shuffle:!!shuffleOrder;
  const repeat=managed?managedState?.status.loop??'none':localRepeat;

  async function saveNote(){
    if(!active||savingRef.current||!editing||textDigest===undefined||!(offlineMedia?offlineEdits:canEdit||active.writable))return;

    const id=active.id;
    const content=draft;

    savingRef.current=true;
    setSaving(true);
    setStatus('');

    try{
      const result=await requestRef.current(
        apiPathPrefix+'/'+id,
        {text:content,...(textDigest?{baseSha256:textDigest}:{})},
        'PATCH'
      );

      console.info('Library editor action: save committed');
      if(draftFolder)draftMemory?.forgetDraft(draftFolder,id);

      Keyboard.dismiss();
      setText(content);
      setTextDigest(result.sha256??'');
      setPreviewVersion(value=>value+1);
      setDraft(content);
      setEditing(false);
      if(result.queued)setStatus(accountMessage('offlineEditQueued','Saved on this device. It will sync when you’re back online.'));

      // The write is committed. A subsequent listing
      // refresh must not keep the editor controls locked.
      void Promise.resolve()
        .then(()=>onRefresh())
        .catch(()=>{
          console.info(
            'Library editor action: saved, refresh failed'
          );
        });
    }catch(error){
      console.info('Library editor action: save failed');

      setStatus(
        error instanceof Error
          ?error.message
          :accountMessage('lvSaveFileFailed','Could not save file.')
      );
    }finally{
      savingRef.current=false;
      setSaving(false);
    }
  }

  function readOnlyText(fileName:string){
    return (
      kind==='code'?<View style={{gap:2,paddingBottom:8}}>
              {(text||accountMessage('lvEmptyFile','Empty file')).split('\n').map((line,idx)=><View key={idx} style={{flexDirection:'row',alignItems:'flex-start',gap:10}}>
                <Text style={{width:34,textAlign:'right',color:colors.muted,fontFamily:'monospace',borderRightWidth:1,borderRightColor:colors.line,paddingRight:8}}>{idx+1}</Text>
                <Text selectable style={{color:colors.ink,fontFamily:'monospace',flexShrink:wrapCode?1:0}}>
                  {highlightCodeLine(line,fileName).map((tok,tIdx)=><Text key={tIdx} style={{color:tokenColor(tok.type),fontWeight:tok.type==='keyword'?'700':'400'}}>{tok.text}</Text>)}
                </Text>
              </View>)}
            </View>:<Text selectable style={{color:colors.ink}}>{text||accountMessage('lvEmptyFile','Empty file')}</Text>
    );
  }

  function editorActions(){
    return <View style={{
      flexDirection:'row',
      alignItems:'center',
      gap:8,
      minHeight:44,
      flexShrink:0
    }}>
      <Pressable
        accessibilityRole="button"
        disabled={saving}
        accessibilityState={{disabled:saving,busy:saving}}
        hitSlop={6}
        onPress={()=>{
          console.info('Library editor action: save pressed');
          void saveNote();
        }}
        style={{
          paddingHorizontal:14,paddingVertical:9,
          borderRadius:10,backgroundColor:colors.accent
        }}>
        <Text style={{color:'#fff',fontWeight:'600'}}>
          {saving?accountMessage('lvSaving','Saving…'):accountMessage('lvSave','Save')}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        disabled={saving}
        hitSlop={6}
        onPress={()=>{
          console.info('Library editor action: cancel pressed');
          Keyboard.dismiss();
          if(savingRef.current)return;
          if(draftFolder&&active)draftMemory?.forgetDraft(draftFolder,active.id);
          setDraft(text);
          setStatus('');
          setEditing(false);
        }}
        style={{
          paddingHorizontal:14,paddingVertical:9,
          borderRadius:10,backgroundColor:colors.soft
        }}>
        <Text style={{color:colors.ink}}>{accountMessage('cancel','Cancel')}</Text>
      </Pressable>

      {keyboardVisible&&
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountMessage('lvDismissKeyboard','Dismiss keyboard')}
          hitSlop={6}
          onPress={()=>Keyboard.dismiss()}
          style={{
            marginLeft:'auto',
            minHeight:32,
            flexShrink:0,
            paddingHorizontal:8,
            flexDirection:'row',
            alignItems:'center',
            justifyContent:'center',
            gap:5
          }}>
          <Ionicons
            name="chevron-down-outline"
            size={18}
            color={colors.accent}
          />
          <Text style={{
            color:colors.accent,
            fontSize:13,
            fontWeight:'600'
          }}>{accountMessage('naDone','Done')}</Text>
        </Pressable>}
    </View>;
  }

  function editButton(){
    return textDigest!==undefined&&(offlineMedia?offlineEdits:canEdit||active?.writable)&&<Pressable
      accessibilityRole="button"
      hitSlop={6}
      onPress={()=>{
        console.info('Library editor action: edit pressed');
        setStatus('');
        if(savingRef.current)return;
        setDraft(text);
        setEditorCycle(value=>value+1);
        setEditing(true);
      }}
      style={{
        alignSelf:'flex-start',
        paddingHorizontal:12,paddingVertical:8,
        borderRadius:10,backgroundColor:colors.soft
      }}>
      <Text style={{color:colors.accent,fontWeight:'600'}}>{accountMessage('lvEdit','Edit')}</Text>
    </Pressable>;
  }

  if(kind==='library'){
    return <View style={{padding:14,borderRadius:12,borderWidth:1,borderColor:colors.line,backgroundColor:colors.soft,gap:8}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:8}}><Ionicons name="library-outline" size={20} color={colors.accent}/><Text style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('lvEmpty','Empty library')}</Text></View>
      <Text style={{color:colors.muted}}>{accountMessage('lvEmptyHelpShort','Upload any file (photo, video, music, recording, note, PDF, or code). The library sets its type automatically until emptied.')}</Text>
    </View>;
  }

  return <View style={{
    gap:12,
    flex:mode==='preview'?1:undefined,
    minHeight:0,
    minWidth:0
  }}>
    {mode==='list'&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between'}}>
      <Text style={{color:colors.ink,fontWeight:'700'}}>{libraryLabel(kind)} · {items.length}</Text>
      {canEdit&&onCreateNote&&kind==='notes'&&<Pressable accessibilityRole="button" onPress={()=>setNewNote(v=>!v)} style={{paddingHorizontal:12,paddingVertical:8,borderRadius:10,backgroundColor:colors.soft}}><Text style={{color:colors.accent,fontWeight:'600'}}>{accountMessage('lvNewNote','New note')}</Text></Pressable>}
    </View>}
    {mode==='list'&&onOpenPreview&&libraryFavorites&&
      <View style={{
        flexDirection:'row',
        alignItems:'center',
        justifyContent:'space-between'
      }}>
        <Text style={{color:colors.muted}}>
          {(visibleItems.length===1?accountMessage('lvItemsOne','{count} item'):accountMessage('lvItemsOther','{count} items')).replace('{count}',String(visibleItems.length))}
        </Text>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{selected:favoritesOnly}}
          onPress={()=>setFavoritesOnly(value=>!value)}
          style={{
            flexDirection:'row',
            alignItems:'center',
            gap:7,
            padding:10,
            borderRadius:10,
            backgroundColor:colors.soft
          }}
        >
          <Ionicons
            name={favoritesOnly?'star':'star-outline'}
            color={colors.accent}
            size={18}
          />
          <Text style={{color:colors.accent,fontWeight:'600'}}>
            {favoritesOnly?accountMessage('lvAllFiles','All files'):accountMessage('lvFavoritesOnly','Favorites only')}
          </Text>
        </Pressable>
      </View>}

    {mode==='list'&&newNote&&onCreateNote&&<View style={{gap:8,padding:10,borderRadius:10,borderWidth:1,borderColor:colors.line}}>
      <TextInput placeholder={accountMessage('lvNoteNameHint','Note name (note.md)')} placeholderTextColor={colors.muted} value={noteName} onChangeText={setNoteName} style={{color:colors.ink,borderWidth:1,borderColor:colors.line,borderRadius:8,padding:10}}/>
      <View style={{flexDirection:'row',gap:8}}>
        <Pressable accessibilityRole="button" onPress={()=>{const n=(noteName.trim()||'Note')+'.md';void onCreateNote(n.replace(/\.md\.md$/i,'.md'),'# '+noteName.trim()+'\n\n').then(()=>{setNewNote(false);setNoteName('');});}} style={{paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:colors.accent}}><Text style={{color:'#fff',fontWeight:'600'}}>{accountMessage('lvCreate','Create')}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={()=>setNewNote(false)} style={{paddingHorizontal:14,paddingVertical:10,borderRadius:10,backgroundColor:colors.soft}}><Text style={{color:colors.ink}}>{accountMessage('cancel','Cancel')}</Text></Pressable>
      </View>
    </View>}

    {!items.length?<Text style={{color:colors.muted}}>{accountMessage('lvNoFiles','No files in this {library}.').replace('{library}',libraryLabelInline(kind))}</Text>:mode==='list'&&onOpenPreview?<View style={{borderRadius:12,borderWidth:1,borderColor:colors.line,backgroundColor:colors.panel,overflow:'hidden'}}>
      {libraryFavorites&&favoritesOnly&&!visibleItems.length&&
        <Text style={{color:colors.muted,padding:14}}>
          {accountMessage('lvNoFavorites','No favorites in this library.')}
        </Text>}

      {visibleItems.map((item,idx)=><Pressable key={item.id} {...menuProps(item)} accessibilityRole="button" accessibilityState={selection?{selected:selection.has(item.id)}:undefined} disabled={!!selection&&selectionWorking}
        onPress={()=>{
          if(selection){
            onToggleSelect?.(item.id);
            return;
          }
          const filteredAudio=
            libraryFavorites&&favoritesOnly&&
            (kind==='music'||kind==='recordings');

          onOpenPreview(
            item,
            filteredAudio,
            filteredAudio?visibleItems:undefined
          );
        }}
        style={{flexDirection:'row',alignItems:'center',gap:10,paddingHorizontal:14,paddingVertical:12,minHeight:48,borderTopWidth:idx?1:0,borderTopColor:colors.line}}>
        {selection?<View style={{width:20,height:20,borderRadius:6,borderWidth:1.5,borderColor:selection.has(item.id)?colors.accent:colors.muted,backgroundColor:selection.has(item.id)?colors.accent:'transparent',alignItems:'center',justifyContent:'center'}}>{selection.has(item.id)&&<Ionicons name="checkmark" size={13} color="#fff"/>}</View>
          :<LibraryThumbnail path={!standalone?apiPathPrefix+'/'+item.id:''} request={request}><Ionicons name={kind==='music'?'musical-notes-outline':kind==='recordings'?'mic-outline':kind==='pdfs'?'book-outline':kind==='code'?'code-slash-outline':kind==='zip'?'archive-outline':'document-text-outline'} size={20} color={colors.accent}/></LibraryThumbnail>}
        <View style={{flex:1,minWidth:0}}>
          <Text numberOfLines={1} style={{color:colors.ink,fontWeight:'600'}}>{item.name}</Text>{downloads&&<DownloadMark saved={downloads.available(item)} color={colors.accent} progress={downloads.progress?.id===item.id?downloads.progress:undefined}/>}
          <Text style={{color:colors.muted,fontSize:12}}>{formatBytes(item.size)}</Text>
        </View>
        {!selection&&libraryFavorites&&isFavorite(item)&&
          <Ionicons
            name="star"
            accessibilityLabel={accountMessage('lvFavoriteFile','Favorite file')}
            size={17}
            color={colors.accent}
          />}
        {!selection&&<Ionicons name="chevron-forward" size={18} color={colors.muted}/>}
      </Pressable>)}
    </View>:<>
      {mode==='list'&&<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:8}}>
        {items.map(item=><Pressable key={item.id} {...menuProps(item)} accessibilityRole="button" accessibilityState={selection?{selected:selection.has(item.id)}:undefined} disabled={!!selection&&selectionWorking} onPress={()=>selection?onToggleSelect?.(item.id):setSelected(item.id)} style={{flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:12,paddingVertical:8,borderRadius:10,borderWidth:1,borderColor:selection?(selection.has(item.id)?colors.accent:colors.line):active?.id===item.id?colors.accent:colors.line,backgroundColor:selection?(selection.has(item.id)?colors.soft:colors.panel):active?.id===item.id?colors.soft:colors.panel}}>
          {selection&&<View style={{width:18,height:18,borderRadius:5,borderWidth:1.5,borderColor:selection.has(item.id)?colors.accent:colors.muted,backgroundColor:selection.has(item.id)?colors.accent:'transparent',alignItems:'center',justifyContent:'center'}}>{selection.has(item.id)&&<Ionicons name="checkmark" size={12} color="#fff"/>}</View>}
          <Text numberOfLines={1} style={{color:colors.ink,fontWeight:active?.id===item.id?'700':'400',maxWidth:180}}>{item.name}</Text>{downloads&&<DownloadMark saved={downloads.available(item)} color={colors.accent} progress={downloads.progress?.id===item.id?downloads.progress:undefined}/>}
        </Pressable>)}
      </ScrollView>}

      {active&&<View style={{padding:12,borderRadius:mode==='preview'?0:12,borderWidth:mode==='preview'?0:1,borderColor:colors.line,backgroundColor:colors.panel,gap:10,flex:mode==='preview'?1:undefined,minHeight:0}}>
        <View style={{
          flexDirection:'row',
          alignItems:'center',
          justifyContent:'space-between',
          gap:4,
          minWidth:0,
          flexShrink:0
        }}>
          {onBack&&<Pressable
            accessibilityRole="button"
            accessibilityLabel={accountMessage('lvBackToLibrary','Back to library')}
            onPress={onBack}
            hitSlop={8}
            style={{padding:6}}>
            <Ionicons name="chevron-back" size={22} color={colors.accent}/>
          </Pressable>}
          {renamingInline?<>
            <TextInput autoFocus accessibilityLabel={accountMessage('lvFileName','File name')} maxLength={160} value={renameDraft} onChangeText={setRenameDraft} style={{flex:1,minWidth:0,color:colors.ink,borderWidth:1,borderColor:colors.line,borderRadius:8,paddingHorizontal:10,paddingVertical:8}}/>
            <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('lvConfirmRename','Confirm rename')} disabled={renamingBusy||!renameDraft.trim()} onPress={()=>{const next=renameDraft.trim();if(!next||!onRename)return;setRenamingBusy(true);void Promise.resolve(onRename(active,next)).then(()=>setRenamingInline(false)).catch(e=>setStatus(e instanceof Error?e.message:accountMessage('lvRenameFailed','Could not rename file.'))).finally(()=>setRenamingBusy(false));}} style={{padding:8}}><Ionicons name="checkmark-outline" size={20} color={colors.accent}/></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('lvCancelRename','Cancel rename')} disabled={renamingBusy} onPress={()=>setRenamingInline(false)} style={{padding:8}}><Ionicons name="close-outline" size={20} color={colors.muted}/></Pressable>
          </>:<>
            <Text numberOfLines={1} style={{flex:1,color:colors.ink,fontWeight:'700'}}>{active.name}</Text>
            {libraryFavorites&&!audio&&<Pressable
              accessibilityRole="button"
              accessibilityLabel={isFavorite(active)
                ?accountMessage('lvRemoveFavorite','Remove from favorites'):accountMessage('lvAddFavorite','Add to favorites')}
              accessibilityState={{
                selected:isFavorite(active),
                disabled:!canEdit||!!favoriteBusy
              }}
              disabled={!canEdit||!!favoriteBusy}
              onPress={()=>void toggleLibraryFavorite(active)}
              style={{padding:8}}
            >
              <Ionicons
                name={isFavorite(active)?'star':'star-outline'}
                size={20}
                color={colors.accent}
              />
            </Pressable>}
            {kind==='code'&&<Pressable accessibilityRole="button" accessibilityLabel={wrapCode?accountMessage('lvUseScroll','Use horizontal scrolling'):accountMessage('lvWrapLong','Wrap long lines')} accessibilityState={{selected:wrapCode}} onPress={()=>setWrapCode(v=>!v)} style={{padding:8}}><Ionicons name="text-outline" size={18} color={colors.accent}/></Pressable>}
            {onRename&&<Pressable accessibilityRole="button" accessibilityLabel={accountMessage('lvRename','Rename')} onPress={()=>{setRenameDraft(active.name);setRenamingInline(true);}} style={{padding:8}}><Ionicons name="pencil-outline" size={18} color={colors.accent}/></Pressable>}
            {onShare&&<Pressable accessibilityRole="button" accessibilityLabel={accountMessage('lvShare','Share')} onPress={()=>onShare(active)} style={{padding:8}}><Ionicons name="share-social-outline" size={18} color={colors.accent}/></Pressable>}
            {!offlineMedia&&(canEdit||active.writable)&&onMove&&<Pressable accessibilityRole="button" accessibilityLabel={accountMessage('lvMove','Move')} onPress={()=>onMove(active)} style={{padding:8}}><Ionicons name="folder-open-outline" size={18} color={colors.accent}/></Pressable>}
            {kind==='code'&&<Pressable accessibilityRole="button" accessibilityLabel={copied?accountMessage('lvCopiedCode','Copied code'):accountMessage('lvCopyCode','Copy code')} onPress={()=>{void Clipboard.setStringAsync(text);setCopied(true);if(copyTimer.current)clearTimeout(copyTimer.current);copyTimer.current=setTimeout(()=>setCopied(false),2000);}} style={{padding:8}}><Ionicons name={copied?'checkmark':'copy-outline'} size={18} color={colors.accent}/></Pressable>}
            <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('lvDownload','Download')} onPress={()=>onDownload(active)} style={{padding:8}}><Ionicons name="share-outline" size={18} color={colors.accent}/></Pressable>
            {(downloads?.preview??previewDownloads)&&<PreviewDownloadButton source={(downloads?.preview??previewDownloads)!} item={active} color={colors.accent}/>}
            {!offlineMedia&&onReplace&&active.writable&&<Pressable accessibilityRole="button" accessibilityLabel={accountMessage('lvReplaceFile','Replace file')} onPress={()=>onReplace(active)} style={{padding:8}}><Ionicons name="cloud-upload-outline" size={18} color={colors.accent}/></Pressable>}
            {onDelete&&<Pressable accessibilityRole="button" accessibilityLabel={accountMessage('naDelete','Delete')} onPress={()=>onDelete(active)} style={{padding:8}}><Ionicons name="trash-outline" size={18} color="#dc2626"/></Pressable>}
          </>}
        </View>

        {!!status&&<Text
          accessibilityRole="alert"
          style={{color:colors.muted,flexShrink:0}}>
          {status}
        </Text>}

        {audio&&<View style={{
          flex:mode==='preview'?1:undefined,
          minHeight:0,
          gap:10,
          padding:8
        }}>
          {kind==='music'&&apiPathPrefix==='files'&&<Pressable accessibilityRole="button" accessibilityState={{selected:lyricsOpen}}
            onPress={()=>setLyricsOpen(value=>!value)}><Text style={{color:colors.accent,padding:8}}>
              {lyricsOpen?accountMessage('lvShowArtwork','Show artwork'):accountMessage('lvShowLyrics','Show lyrics')}
            </Text></Pressable>}
          {lyricsOpen&&kind==='music'&&apiPathPrefix==='files'?<View style={{flex:mode==='preview'?1:undefined,minHeight:mode==='preview'?0:180}}>
            <LyricsPanel key={active.id} path={apiPathPrefix+'/'+active.id}
              time={currentTime} request={request} colors={colors} onSeek={seekPlayback}/>
          </View>:
          <View style={{
            flex:mode==='preview'?1:undefined,
            minHeight:0,
            justifyContent:'center',
            alignItems:'center',
            gap:8,
            overflow:'hidden'
          }}>
            <View style={{
              width:coverSize,
              height:coverSize,
              maxHeight:'70%',
              borderRadius:18,
              overflow:'hidden',
              alignItems:'center',
              justifyContent:'center',
              backgroundColor:colors.soft
            }}>
              {kind==='music'&&details?.artwork?
                <Image
                  accessible={false}
                  source={{
                    uri:'data:image/jpeg;base64,'+details.artwork
                  }}
                  resizeMode="cover"
                  style={{width:'100%',height:'100%'}}
                />:
                <Ionicons
                  name={kind==='music'
                    ?'musical-notes-outline':'mic-outline'}
                  size={Math.min(72,coverSize*.45)}
                  color={colors.accent}
                />}
            </View>

            <View style={{
              flexDirection:'row',
              alignItems:'center',
              justifyContent:'center',
              gap:10,
              maxWidth:'100%'
            }}>
              <Text numberOfLines={2} style={{
                color:colors.ink,
                fontSize:18,
                fontWeight:'700',
                textAlign:'center',
                flexShrink:1
              }}>
                {details?.title||
                  active.name.replace(/\.[^.]+$/,'')}
              </Text>


            </View>

            {kind==='music'&&(details?.artist||details?.album)&&
              <Text numberOfLines={1} style={{
                color:colors.muted,
                textAlign:'center'
              }}>
                {[details.artist,details.album]
                  .filter(Boolean).join(' · ')}
              </Text>}
          </View>}

          <View style={{
            flexDirection:'row',
            alignItems:'center',
            gap:8
          }}>
            <Text style={{color:colors.muted,fontSize:12}}>
              {durationLabel(currentTime)}
            </Text>

            <Pressable
              accessibilityRole="adjustable"
              accessibilityLabel={accountMessage('lvPosition','Playback position')}
              onLayout={e=>setTrackWidth(
                Math.max(1,e.nativeEvent.layout.width)
              )}
              onPress={e=>{
                seekPlayback(Math.max(
                  0,
                  Math.min(
                    duration,
                    e.nativeEvent.locationX/trackWidth*duration
                  )
                ));
              }}
              style={{flex:1,height:28,justifyContent:'center'}}>
              <View pointerEvents="none" style={{
                height:4,
                borderRadius:2,
                backgroundColor:colors.line
              }}>
                <View style={{
                  height:4,
                  borderRadius:2,
                  width:`${duration?Math.min(
                    100,currentTime/duration*100
                  ):0}%`,
                  backgroundColor:colors.accent
                }}/>
              </View>
            </Pressable>

            <Text style={{color:colors.muted,fontSize:12}}>
              {durationLabel(duration)}
            </Text>
          </View>

          <View style={{
            flexDirection:'row',
            alignItems:'center',
            justifyContent:'space-between',
            gap:8,
            minHeight:46
          }}>
            <View style={{
              flex:1,
              flexDirection:'row',
              alignItems:'center',
              justifyContent:'flex-start'
            }}>
              {libraryFavorites&&<Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  isFavorite(active)
                    ?accountMessage('lvRemoveFavorite','Remove from favorites')
                    :accountMessage('lvAddFavorite','Add to favorites')
                }
                accessibilityState={{
                  selected:isFavorite(active),
                  disabled:!canEdit||!!favoriteBusy
                }}
                disabled={!canEdit||!!favoriteBusy}
                hitSlop={8}
                onPress={()=>void toggleLibraryFavorite(active)}
              >
                <Ionicons
                  name={isFavorite(active)?'star':'star-outline'}
                  color={colors.accent}
                  size={23}
                />
              </Pressable>}
            </View>

            <View style={{
              flexDirection:'row',
              alignItems:'center',
              justifyContent:'center',
              gap:18
            }}>
              {kind==='music'&&(!managed||managedState)&&<Pressable
                accessibilityRole="button"
                accessibilityLabel={accountMessage('lvShuffle','Shuffle')}
                accessibilityState={{selected:shuffled}}
                hitSlop={8}
                onPress={toggleShuffle}>
                <Ionicons name="shuffle" size={23} color={
                  shuffled?colors.accent:colors.ink
                }/>
              </Pressable>}
              <Pressable accessibilityRole="button"
                accessibilityLabel={accountMessage('lvPrevious','Previous')}
                hitSlop={8}
                onPress={()=>stepTrack(-1)}>
                <Ionicons name="play-skip-back"
                  size={23} color={colors.ink}/>
              </Pressable>

              <Pressable accessibilityRole="button"
                accessibilityLabel={isPlaying?accountMessage('lvPause','Pause'):accountMessage('lvPlay','Play')}
                onPress={togglePlayback}
                style={{
                  width:46,height:46,borderRadius:23,
                  backgroundColor:colors.accent,
                  alignItems:'center',
                  justifyContent:'center'
                }}>
                <Ionicons name={isPlaying?'pause':'play'}
                  size={24} color="#fff"/>
              </Pressable>

              <Pressable accessibilityRole="button"
                accessibilityLabel={accountMessage('lvNext','Next')}
                hitSlop={8}
                onPress={()=>stepTrack(1)}>
                <Ionicons name="play-skip-forward"
                  size={23} color={colors.ink}/>
              </Pressable>
              {kind==='music'&&(!managed||managedState)&&<Pressable
                accessibilityRole="button"
                accessibilityLabel={repeat==='single'
                  ?accountMessage('lvRepeatOne','Repeat one'):repeat==='all'
                    ?accountMessage('lvRepeatAll','Repeat all'):accountMessage('lvRepeatOff','Repeat off')}
                accessibilityState={{selected:repeat!=='none'}}
                hitSlop={8}
                onPress={()=>managed?musicRef.current?.cycleRepeat():setLocalRepeat(nextPlaybackRepeat)}>
                <Ionicons name="repeat" size={23} color={
                  repeat==='none'?colors.ink:colors.accent
                }/>
                {repeat==='single'&&<Text style={{
                  position:'absolute',alignSelf:'center',top:5,
                  color:colors.accent,fontSize:10,fontWeight:'700'
                }}>1</Text>}
              </Pressable>}

            </View>

            <View style={{
              flex:1,
              flexDirection:'row',
              justifyContent:'flex-end',
              alignItems:'center',
              gap:4
            }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={volume===0?accountMessage('lvUnmute','Unmute'):accountMessage('lvMute','Mute')}
                onPress={()=>setVolume(v=>v===0?1:0)}>
                <Ionicons
                  name={volume===0?'volume-mute-outline':'volume-medium-outline'}
                  size={18} color={colors.muted}/>
              </Pressable>

              <View
                accessible
                accessibilityRole="adjustable"
                accessibilityLabel={accountMessage('lvVolume','Volume')}
                accessibilityValue={{
                  min:0,max:100,now:Math.round(volume*100)
                }}
                accessibilityActions={[
                  {name:'increment'},
                  {name:'decrement'}
                ]}
                onAccessibilityAction={event=>{
                  setVolume(v=>Math.max(0,Math.min(
                    1,v+(event.nativeEvent.actionName==='increment'?.1:-.1)
                  )));
                }}
                onLayout={event=>setVolumeWidth(
                  Math.max(1,event.nativeEvent.layout.width)
                )}
                onStartShouldSetResponder={()=>true}
                onResponderGrant={e=>changeVolume(e.nativeEvent.locationX)}
                onResponderMove={e=>changeVolume(e.nativeEvent.locationX)}
                style={{
                  width:Math.min(80,screenWidth*.12),
                  height:36,
                  justifyContent:'center'
                }}>
                <View pointerEvents="none" style={{
                  height:4,
                  borderRadius:2,
                  backgroundColor:colors.line
                }}>
                  <View style={{
                    height:4,
                    borderRadius:2,
                    width:`${volume*100}%`,
                    backgroundColor:colors.accent
                  }}/>
                </View>
              </View>
            </View>
          </View>
        </View>}

        {offlineMedia&&localMedia?.id===active.id&&localMedia.error&&
          <Text accessibilityRole="alert" style={{color:colors.danger}}>{localMedia.error}</Text>}
        {kind==='pdfs'&&(!offlineMedia||localUri)&&<NativePdfPreview
          key={active.id}
          localUri={localUri}
          path={apiPathPrefix+'/'+active.id}
          token={token}
          colors={colors}
          onDownload={()=>onDownload(active)}
        />}

        {(kind==='spreadsheets'||kind==='presentations'||kind==='models')&&<LibraryDocument key={active.id+'-'+previewVersion} path={apiPathPrefix+'/'+active.id} request={request} colors={colors}/>}

        {kind==='vector'&&<View style={{gap:10}}>
          {vector?.id!==active.id?<Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{accountMessage('lvLoadingVector','Loading vector preview…')}</Text>:
            vector.data?<><View style={{flexDirection:'row',flexWrap:'wrap',gap:12}}>
              {([[accountMessage('lvZoomOut','Zoom out'),Math.max(1,zoom/1.5)],[accountMessage('lvResetZoom','Reset zoom'),1],[accountMessage('lvZoomIn','Zoom in'),Math.min(4,zoom*1.5)]] as const).map(([label,value])=>
                <Pressable key={label} accessibilityRole="button" disabled={value===zoom} onPress={()=>setZoom(value)}>
                  <Text style={{padding:8,color:value===zoom?colors.muted:colors.accent}}>{label}</Text>
                </Pressable>)}
            </View><ScrollView style={{maxHeight:420}}><ScrollView horizontal>
              <Image accessibilityLabel={active.name} source={{uri:'data:image/png;base64,'+vector.data.data}}
                style={{width:Math.min(screenWidth-48,512)*zoom,height:Math.min(screenWidth-48,512)*zoom*vector.data.height/vector.data.width,maxHeight:4096}}
                resizeMode="contain"/>
            </ScrollView></ScrollView></>:<Text accessibilityRole="alert" style={{color:colors.danger}}>{vector.error}</Text>}
        </View>}

        {kind==='apps'&&<View style={{gap:10,padding:16,backgroundColor:colors.panel}}>
          <Text accessibilityRole="header" style={{fontWeight:'700',fontSize:18,color:colors.ink}}>{appInfo?.id===active.id&&appInfo.data?.title||active.name}</Text>
          {appInfo?.id===active.id&&appInfo.data?.icon&&
            <Image source={{uri:'data:image/png;base64,'+appInfo.data.icon}} style={{width:96,height:96}} resizeMode="contain"/>}
          {appInfo?.id!==active.id?<Text accessibilityLiveRegion="polite" style={{color:colors.muted}}>{accountMessage('lvReadingApp','Reading application details…')}</Text>:
            appInfo.data?<View style={{gap:8}}>
              <Text style={{color:colors.ink}}>{appInfo.data.platform}</Text>
              <Text style={{color:colors.ink}}>{appInfo.data.format}</Text>
              {appInfo.data.architecture&&<Text style={{color:colors.ink}}>{appInfo.data.architecture}</Text>}
              {appInfo.data.version&&<Text style={{color:colors.ink}}>{appInfo.data.version}</Text>}
              {appInfo.data.identifier&&<Text style={{color:colors.ink}}>{appInfo.data.identifier}</Text>}
              {appInfo.data.developer&&<Text style={{color:colors.ink}}>{appInfo.data.developer}</Text>}
              {appInfo.data.description&&<Text style={{color:colors.ink}}>{appInfo.data.description}</Text>}
            </View>:<Text style={{color:colors.muted}}>{accountMessage('lvAppUnavailable','Application details are unavailable for this package.')}</Text>}
        </View>}

        {kind==='zip'&&<View style={{
          gap:8,
          padding:12,
          borderRadius:10,
          backgroundColor:colors.soft,
          flex:mode==='preview'?1:undefined,
          minHeight:0,
          minWidth:0
        }}>
          {zipError?<Text style={{color:colors.danger}}>{zipError}</Text>:!zip?<Text style={{color:colors.muted}}>{accountMessage('lvReadingArchive','Reading archive…')}</Text>:<>
            <Text style={{color:colors.muted}}>{(zip.total===1?accountMessage('lvEntriesOne','{count} entry · archives are listed without being extracted.'):accountMessage('lvEntriesOther','{count} entries · archives are listed without being extracted.')).replace('{count}',String(zip.total))}</Text>
            <ScrollView
              style={mode==='preview'
                ?{flex:1,minHeight:0,minWidth:0}
                :{maxHeight:300}}
              contentContainerStyle={{paddingBottom:8}}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              {buildZipTree(zip.entries,expandedZip).map(row=>row.directory?<Pressable key={row.key} accessibilityRole="button" accessibilityState={{expanded:row.expanded}} onPress={()=>setExpandedZip(prev=>{const next=new Set(prev);if(next.has(row.path))next.delete(row.path);else next.add(row.path);return next;})} style={{flexDirection:'row',alignItems:'center',gap:6,paddingVertical:6,paddingLeft:row.depth*16,borderBottomWidth:1,borderBottomColor:colors.line}}>
                <Ionicons name={row.hasChildren?(row.expanded?'chevron-down':'chevron-forward'):'remove-outline'} size={14} color={colors.muted}/>
                <Ionicons name="folder-outline" size={16} color={colors.accent}/>
                <View style={{flex:1}}>
                  <Text numberOfLines={1} style={{color:colors.ink,fontFamily:'monospace',fontSize:12,fontWeight:'700'}}>{row.name}</Text>
                  {row.modified&&<Text style={{color:colors.muted,fontSize:11}}>{row.modified.replace('T',' ')}</Text>}
                </View>
              </Pressable>:<View key={row.key} style={{flexDirection:'row',alignItems:'center',gap:6,paddingVertical:6,paddingLeft:row.depth*16+20,borderBottomWidth:1,borderBottomColor:colors.line}}>
                <Ionicons name="document-outline" size={16} color={colors.accent}/>
                <View style={{flex:1}}>
                  <Text selectable numberOfLines={2} style={{color:colors.ink,fontFamily:'monospace',fontSize:12}}>{row.name}</Text>
                  <Text style={{color:colors.muted,fontSize:11}}>{formatBytes(row.size)+' · '+formatBytes(row.compressedSize)+' compressed · '+row.method}{row.encrypted?' · encrypted':''}{row.modified?' · '+row.modified.replace('T',' '):''}</Text>
                </View>
              </View>)}
            </ScrollView>
          </>}
        </View>}

        {hasLibraryTextEditor(kind,active.name)&&(editing?<View style={{
          gap:8,
          flex:mode==='preview'?1:undefined,
          minHeight:0
        }}>
          {editorActions()}

          {kind==='spreadsheets'&&<SpreadsheetGrid name={active.name} draft={draft} ink={colors.ink} line={colors.line} change={value=>{
            setDraft(value);
            if(draftFolder)draftMemory?.writeDraft(draftFolder,active.id,text,value);
          }}/>}
          {kind==='presentations'?<SlideEditor key={active.id} draft={draft} ink={colors.ink} line={colors.line} change={value=>{
            setDraft(value);
            if(draftFolder)draftMemory?.writeDraft(draftFolder,active.id,text,value);
          }}/>: <TextInput
            multiline
            accessibilityLabel={accountMessage('lvFileContents','File contents')}
            value={draft}
            onChangeText={value=>{
              setDraft(value);
              if(draftFolder)draftMemory?.writeDraft(draftFolder,active.id,text,value);
            }}
            key={'editor-'+active.id+'-'+editorCycle}
            scrollEnabled
            underlineColorAndroid="transparent"
            style={{
              ...(mode==='preview'
                ?{flex:1,minHeight:0}
                :{height:240}),
              textAlignVertical:'top',
              color:colors.ink,
              borderWidth:1,
              borderColor:colors.line,
              borderRadius:8,
              paddingHorizontal:10,
              paddingVertical:8,
              fontFamily:kind==='code'?'monospace':undefined
            }}
          />}






        </View>:<View style={{
          gap:8,
          flex:mode==='preview'?1:undefined,
          minHeight:0,
          minWidth:0
        }}>
          {editButton()}
          {(kind==='notes'||kind==='code')&&<ScrollView
            style={{
              ...(mode==='preview'
                ?{flex:1,minHeight:0}
                :{maxHeight:260}),
              minWidth:0,
              backgroundColor:colors.soft,
              borderRadius:8
            }}
            contentContainerStyle={{
              padding:10,
              paddingBottom:16
            }}
            keyboardShouldPersistTaps="handled"
          >
            {kind==='code'&&!wrapCode?
              <ScrollView
                horizontal
                nestedScrollEnabled
                showsHorizontalScrollIndicator
                keyboardShouldPersistTaps="handled"
              >
                {readOnlyText(active.name)}
              </ScrollView>:
              readOnlyText(active.name)}
          </ScrollView>}
        </View>)}

      </View>}
    </>}
  </View>;
}
