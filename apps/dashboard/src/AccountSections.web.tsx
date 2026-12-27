import {uploadOfficeCopy,type SaveOfficeCopy} from './office-copy';
import {AppWindow as KindAppWindow,Box as KindBox,PenTool as KindPenTool,Sheet as KindSheet,Presentation as KindPresentation} from 'lucide-react';
import SavedPhoto from './SavedPhoto.web';
import {useThumbnailFrame,VisibleSavedThumbnail as SavedThumbnail} from './thumbnail-viewport.web';
import {visibleFiles,viewerQueue} from './photo-queue';
import DownloadMark from './DownloadMark.web';
import {renderedMime} from './saved-preview';
import {useCallback} from 'react';
import {localPreview} from './local-preview';
import LocalFilePreview from './LocalFilePreview.web';
import {previewDashboardReads} from './web-account';
import {enqueue} from './pending-uploads';
import {offlineFilesPage,ordinaryOfflineDirectory,protectionRevision,updateDirectoryIndex} from './offline-file-index';
import {offlineFileSource,offlineMusicSource,saveWebFileIndex,readWebFileIndex} from './offline-music.web';
import {offlineDownloadState} from './offline-download-state';
import MediaPlayer from './MediaPlayer.web';
import MediaEditor from './MediaEditor.web';
import LibraryViewer from './LibraryViewer.web';
import {useOfflineViewerSource} from './offline-viewer.web';
import {useOfflineLibrary} from './offline-library.web';
import {isVideo,isGif,durationLabel,isLibraryKind,libraryAccept,libraryLabelInline,type LibraryKind,type MediaEdit} from './media-library';
import {useFileSelection,selectionPath} from './file-selection';
import type {FileViewMemory} from './file-view-memory';
import {
  useWebPhotoRendition,
  type WebPhotoCache,
  type WebPhotoRendition
} from './web-photo-rendition.web';
import Skeleton from './Skeleton.web';
import AdminStorageDefaults from './AdminStorageDefaults.web';
import AdminSearch from './AdminSearch.web';
import ListPages from './ListPages.web';
import {useListPage} from './list-page';
import CallbackApproval,{type ReviewedRegistration} from './CallbackApproval.web';
import {useConfirmDialog,useDialog} from './dialog-model';
import SecureFolderDialog,{removeFolderPasskeys,type FolderProtection, type FolderSetting} from './SecureFolderDialog.web';
import {useFileTransfers} from './file-transfers';
import {destinationFile,type FolderDestination} from './file-destinations';
import DestinationPicker from './DestinationPicker.web';
import AppFileContainer from './AppFileContainer.web';
import type { AppFileContainer as Container } from './account-file-containers';
import TrustBadges from './TrustBadges.web';
import AdminStorageVolumes from './AdminStorageVolumes.web';
import AppIcon from './AppIcon.web';
import Reauthenticate,{confirmIdentity} from './Reauthenticate.web';
import { AdminAccounts, IconAction } from './AdminUsers.web';
import { AdminUsernameChanges } from './UsernameChange.web';
import { AdminSupport } from './Support.web';
import { accountMessage,localizedProblem } from './account-locale';
import type { Friend } from './friends-model';
import { formatBytes, storageCategories } from './storage-summary';
import { HardDriveDownload, Archive, BookOpen, Code2, FileText, Image as PhotoIcon, Library, Mic, Music, Ellipsis, Share2, Star, StarOff, ChevronLeft, ChevronRight, Database, Download, UserRound, Grid2X2, BadgeCheck, File, FileUp, Folder, FolderInput, EyeOff, LockKeyhole, Settings2, FolderPlus, Pencil, Check, HardDrive, Laptop, Monitor, Shield, ShieldCheck, Trash2, X } from 'lucide-react';
import { Fragment as FileTableRows, useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent, type MouseEvent } from 'react';
import {webOffline, AccountApiError, api, fileAsBase64, type Account } from './web-account';

function notice(error:unknown) { return error instanceof Error ? localizedProblem(error.message) : accountMessage('fiActionFailed','Could not complete this action.'); }
const date = (value:number)=>new Date(value).toLocaleDateString(undefined,{dateStyle:'medium'});
function storageLabel(id:string,label:string){
  switch(id){
    case 'files':return accountMessage('files',label);
    case 'account':return accountMessage('fiCatAccount',label);
    case 'security':return accountMessage('fiCatSecurity',label);
    case 'apps':return accountMessage('fiCatApps',label);
    case 'mail':return accountMessage('mail',label);
    case 'other':return accountMessage('fiCatOther',label);
    default:return label;
  }
}
const size = (value:number)=>value>1024*1024 ? (value/(1024*1024)).toFixed(1)+' MB' : Math.ceil(value/1024)+' KB';

type Session = { id:string;label:string;created:number;current:boolean };
type StoredFile = {libraryKind?:LibraryKind; id:string;name:string;size:number;created:number;sha256?:string;favorite?:boolean };
type FolderItem = {kind?:LibraryKind;convertError?:string;id:string;name:string;size?:number;secure?:boolean;hidden?:boolean;method?:'pin'|'passkey'};
type Files = { appContainers?:Container[]; secureFolders?:boolean; files:StoredFile[]; folders:FolderItem[]; breadcrumbs:FolderItem[]; categories:Record<string,number>; used:number; total:number; limit:number };

export function DevicesPage() {
  const [devices,setDevices]=useState<Session[]>([]);
  const [devicesReady,setDevicesReady]=useState(false);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState('');
  const page=useListPage(devices.length);
  async function load(){setDevices((await api('devices')).devices);setDevicesReady(true);}
  useEffect(()=>{
    const cancel=previewDashboardReads(['devices'],([data])=>{setDevices(data.devices);setDevicesReady(true);});
    void load().catch(error=>setStatus(notice(error))).finally(cancel);
    return cancel;
  },[]);
  return <section className="xc-card xc-pad">
    <div className="xc-row-head"><span className="xc-symbol xc-sky"><Monitor size={21}/></span><div><h2>{accountMessage('dvTitle','Signed-in devices')}</h2><p>{accountMessage('dvHelp','Review and end active browser sessions.')}</p></div></div>
    <p><a className="xc-button xc-secondary" href="/device">{accountMessage('dvEnterCode','Enter a device code')}</a></p>
    {!devicesReady&&!status&&<Skeleton card={false} label={accountMessage('dvLoading','Loading devices')}/>}
    {devices.slice(page.start,page.end).map(device=><div className="xc-list-row" key={device.id}>
      <div className="xc-row-head"><Laptop size={20}/><div><strong>{device.label}</strong><p>{accountMessage('dvSignedIn','Signed in {date}').replace('{date}',date(device.created))}</p></div></div>
      {device.current?<span className="xc-pill">{accountMessage('dvThisDevice','This device')}</span>:<button type="button" className="xc-button xc-secondary" disabled={busy}
        onClick={()=>{if(confirm!==device.id){setConfirm(device.id);return;}setBusy(true);void api('devices/revoke',{id:device.id}).then(load)
          .then(()=>{setStatus(accountMessage('dvSignedOut','Device signed out.'));setConfirm('');}).catch(error=>setStatus(notice(error))).finally(()=>setBusy(false));}}>
        {confirm===device.id?accountMessage('dvConfirmSignOut','Confirm sign-out'):accountMessage('shSignOut','Sign out')}</button>}
    </div>)}
    {status && <p role="status">{status}</p>}
    <ListPages state={page} label={accountMessage('devices',"Devices")}/>
  </section>;
}

function PhotoPreview({
  id,
  name='',
  full=false,
  cache,
  reportDetails=full,
  onDetails
}:{
  id:string;
  name?:string;
  full?:boolean;
  cache?:WebPhotoCache;
  reportDetails?:boolean;
  onDetails?:(details:{
    shootTime?:string;
    location?:string;
  })=>void;
}){
  const {frame,visible}=useThumbnailFrame(full);
  const rendition=useWebPhotoRendition(id,full,cache,!visible);

  const detailsCallback=useRef(onDetails);
  detailsCallback.current=onDetails;

  useEffect(()=>{
    if(reportDetails&&rendition)
      detailsCallback.current?.(rendition);
  },[rendition,reportDetails]);

  return <span ref={frame} className={
    full?"xc-photo-preview xc-photo-full":"xc-photo-preview"
  }>
    {full&&isGif(name)?
      <img src={'/account/files/'+id+'?media=1'} alt=""/>:
      rendition?.preview?
        <img
          src={'data:image/jpeg;base64,'+rendition.preview}
          alt=""
          decoding="async"
        />:
        visible?<PhotoIcon size={28}/>:null
    }

    {!full&&isVideo(name)&&
      <span className="xc-media-duration">
        {rendition?.duration===undefined
          ?accountMessage('fiVideo','Video')
          :durationLabel(rendition.duration)}
      </span>}
  </span>;
}

export function FilesPage({
  summary=false,onOrdinaryRoute,offlineOwner,viewMemory
}:{
  summary?:boolean;
  offlineOwner?:string;
  onOrdinaryRoute?:(route:string|null)=>void;
  viewMemory?:FileViewMemory;
}){
  const confirmAction=useConfirmDialog();
  const showContext=useDialog();
  const press=useRef<{x:number;y:number;timer:ReturnType<typeof setTimeout>}|null>(null);
  const held=useRef(false);
  useEffect(()=>()=>{if(press.current)clearTimeout(press.current.timer);},[]);
  const [loaded,setLoaded]=useState<{folder:string|null;state:Files}|null>(null);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  const [confirm,setConfirm]=useState('');
  const createOnEntry=!summary&&new URLSearchParams(location.search).get('new')==='secure';
  const [creating,setCreating]=useState(createOnEntry);
  const [secureCreation,setSecureCreation]=useState(createOnEntry);
  const [photoCreation,setPhotoCreation]=useState(false);
  const [favoritesOnly,setFavoritesOnly]=useState(false);
  const [photoAction,setPhotoAction]=useState<'menu'|'rename'|'move'|'friend'|'delete'|'edit'|null>(null);
  const [photoDetails,setPhotoDetails]=useState<{shootTime?:string;location?:string}>({});
  const [photoError,setPhotoError]=useState('');
  const [photoName,setPhotoName]=useState('');
  const [photoTarget,setPhotoTarget]=useState('');
  const [photoBusy,setPhotoBusy]=useState(false);
  const [mediaTime,setMediaTime]=useState(0),[mediaDuration,setMediaDuration]=useState(0);
  const [standalone,setStandalone]=useState<StoredFile|null>(null);

  const [viewPhoto,setViewPhoto]=useState<string|null>(null);

  const photoViewerOpen=!!viewPhoto;

  // A fresh cache when opening or closing the viewer, or
  // replacing its authorized directory listing.
  const photoViewerCache=useMemo<WebPhotoCache>(
    ()=>new Map<string,WebPhotoRendition>(),
    [photoViewerOpen,loaded]
  );

  useEffect(()=>{
    return ()=>photoViewerCache.clear();
  },[photoViewerCache]);
  const [immersive,setImmersive]=useState(false);
  const toggleImmersive=()=>setImmersive(value=>!value);
  useEffect(()=>{if(!viewPhoto)setImmersive(false);},[viewPhoto]);
  const photoDialog=useRef<HTMLDialogElement>(null);
  const photoStrip=useRef<HTMLDivElement>(null);
  const photoTrack=useRef<HTMLDivElement>(null);
  const photoScrollTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  useEffect(()=>()=>clearTimeout(photoScrollTimer.current),[]);
  useEffect(()=>{if(viewPhoto&&!photoDialog.current?.open)photoDialog.current?.showModal();},[viewPhoto]);
  useEffect(()=>{if(viewPhoto&&!photoAction)photoDialog.current?.focus();},[viewPhoto,photoAction]);
  useEffect(()=>{setViewPhoto(null);setFavoritesOnly(false);},[new URLSearchParams(location.search).get('folder')]);
  const [draftName,setDraftName]=useState('');
  const [protection,setProtection]=useState<FolderProtection|null>(null);
  const checkingName=useRef(false);
  const pendingSetting=useRef<{folder:string;editing:FolderSetting}|null>(null);
  const navigation=useRef(0);
  const [renaming,setRenaming]=useState<{id:string;name:string}|null>(null);
  const [sharing,setSharing]=useState('');
  const [friends,setFriends]=useState<Friend[]>([]);
  const [friendQuery,setFriendQuery]=useState('');

  useEffect(()=>setFriendQuery(''),[friends]);

  const normalizedFriendQuery=
    friendQuery.trim().replace(/^@/,'').toLowerCase();

  const matchingFriends=friends.filter(friend=>
    friend.username.toLowerCase().includes(normalizedFriendQuery)
  );

  const friendSearch=<input
    type="search"
    aria-label={accountMessage('fiSearchFriends','Search friends')}
    placeholder={accountMessage('fiSearchFriends','Search friends')}
    value={friendQuery}
    onChange={event=>setFriendQuery(event.currentTarget.value)}
    className="xc-share-friend-search"
  />;
  const [query,setQuery]=useState(()=>new URLSearchParams(window.location.search));
  const container=summary?null:query.get('app');
  const folder=summary||container?null:query.get('folder');
  const state=loaded?.folder===folder?loaded.state:null;
  const authorizedView=!!state&&!summary&&!container&&(!folder||state.breadcrumbs.at(-1)?.id===folder);
  const privateView=state?.breadcrumbs.some(item=>item.secure||item.hidden);
  useEffect(()=>{
    if(!viewMemory||!authorizedView)return;
    if(privateView){viewMemory.discard(folder);return;}
    const currentURL=new URL(location.href);
    const main=document.querySelector<HTMLElement>('.xc-main');
    const remembered=viewMemory.get(folder);
    setFavoritesOnly(remembered?.favoritesOnly??false);
    const complete=requestAnimationFrame(()=>{
      if(currentURL.href!==location.href||!remembered)return;
      main?.scrollTo({top:remembered.scroll,behavior:'instant'});
      window.scrollTo({top:remembered.windowScroll??0,behavior:'instant'});
    });
    const record=()=>{
      if(currentURL.href===location.href)viewMemory.update(folder,{scroll:main?.scrollTop??0,windowScroll:window.scrollY});
    };
    main?.addEventListener('scroll',record,{passive:true});
    window.addEventListener('scroll',record,{passive:true});
    return ()=>{
      cancelAnimationFrame(complete);
      main?.removeEventListener('scroll',record);
      window.removeEventListener('scroll',record);
    };
  },[folder,viewMemory,authorizedView,privateView]);
  const secureHere=state?.breadcrumbs.at(-1);
  const folderKind=secureHere?.kind;
  const photoLibrary=folderKind==='photos';
  const offline=webOffline();
  // The grid, selection mode and filmstrip show the same tiles. Share a small
  // window for this authorized listing only, never across folder unlocks.
  const tiles=useMemo<WebPhotoCache|undefined>(()=>
    photoLibrary&&authorizedView&&!privateView&&!offline?
      Object.assign(new Map<string,WebPhotoRendition>(),{tiles:true as const}):undefined,
    [photoLibrary,authorizedView,privateView,offline,offlineOwner,loaded]);
  useEffect(()=>()=>tiles?.clear(),[tiles]);
  useEffect(()=>{setStandalone(null);},[folder,offline]);
  const specializedLibrary=isLibraryKind(folderKind)&&folderKind!=='photos';
  const anyLibrary=isLibraryKind(folderKind);
  const downloadsAllowed=!summary&&!!offlineOwner&&!!state&&
    !state.breadcrumbs.some(item=>item.secure||item.hidden);
  const downloads=useOfflineLibrary(downloadsAllowed?offlineOwner:undefined,folder,folderKind==='music'?'music':'file');
  const savedDownloads=new Set(downloads.tracks.filter(item=>item.leaseExpiresAt>Date.now()).map(item=>item.id));
  const localCopy=(file:{id:string;size:number;sha256?:string})=>
    offlineDownloadState(downloads.byId.get(file.id),file)==='downloaded';
  // Offline, the same viewers read verified saved copies instead of the network.
  const viewerFiles=useMemo(()=>new Map((state?.files??[]).map(file=>[file.id,{name:file.name,sha256:file.sha256,
    kind:(isLibraryKind(file.libraryKind)?file.libraryKind:isLibraryKind(folderKind)?folderKind:undefined) as LibraryKind|undefined}])),[state?.files,folderKind]);
  const offlineViewer=useOfflineViewerSource(offline&&downloadsAllowed?offlineOwner:undefined,folder,
    folderKind==='music'?'music':'file',viewerFiles,folderKind);
  // Offline without a verified source (secure folders, summaries) keeps the plain list.
  const libraryViewer=specializedLibrary&&(!offline||!!offlineViewer);
  const visible=visibleFiles(state?.files??[],photoLibrary,favoritesOnly);
  const photoItems=viewerQueue(visible,photoLibrary,viewPhoto,offline,file=>!!file.sha256&&localCopy(file));
  useEffect(()=>{
    if(viewPhoto&&!photoItems.length)setViewPhoto(null);
  },[viewPhoto,photoItems.length]);
  const selection=useFileSelection((container??'')+':'+(folder??''));
  const [thumbnailAction,setThumbnailAction]=useState<{id:string;name:string;action:'rename'|'share'}|null>(null);
  const thumbnailDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(thumbnailAction)thumbnailDialog.current?.showModal();},[thumbnailAction]);
  const [bulkAction,setBulkAction]=useState<'move'|'share'|null>(null);
  const bulkDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(bulkAction)bulkDialog.current?.showModal();},[bulkAction]);
  const selectable=[...(state?.folders??[]).map(item=>({...item,folder:true})),...visible.map(file=>({...file,folder:false,secure:false}))];
  const picked=selectable.filter(item=>selection.selection?.has(item.id));
  const fileOnly=picked.every(item=>!item.folder);
  const canMutateSelection=picked.length>0&&picked.every(item=>!item.secure);
  const mark=(id:string)=><span className="xc-file-selection-mark" data-checked={selection.selection?.has(id)||undefined} aria-hidden="true">{selection.selection?.has(id)&&<Check size={16}/>}</span>;
  async function applySelection(action:'delete'|'move'|'share',target:string|null=null) {
    const message=await selection.apply(picked,async item=>{
      const path=selectionPath(item);
      if(action==='move')await api(path,{folder:target},'PATCH');
      else if(action==='share')await api('files/shared',{file:item.id,friend:target});
      else {
        const result=await api(path+(item.folder?'?recursive=1':''),{},'DELETE');
        if(item.folder)await removeFolderPasskeys(result.folderCredentials,result.credentialCleanup);
      }
    });
    setBulkAction(null);
    await load();
    setStatus(message||accountMessage('fiSelectionUpdated','Selection updated.'));
  }
  const photoIndex=photoItems.findIndex(file=>file.id===viewPhoto);
  const currentPhoto=photoItems[photoIndex];
  useEffect(()=>{setPhotoAction(null);setPhotoDetails({});setPhotoError('');setMediaTime(0);setMediaDuration(0);},[viewPhoto]);
  async function photoMutation(data:object,close=false,method='PATCH'){
    if(!currentPhoto||photoBusy)return;setPhotoBusy(true);setPhotoError('');
    try{if(method==='friend')await api('files/shared',{file:currentPhoto.id,...data});else await api('files/'+currentPhoto.id,data,method);
      if(Object.hasOwn(data,'mediaEdit'))setPhotoError(accountMessage('fiEditedCopy','Saved an edited copy.'));
      if(close||favoritesOnly&&Object.hasOwn(data,"favorite")&&currentPhoto.favorite)setViewPhoto(null);setPhotoAction(null);await load();
    }catch(error){setPhotoError(notice(error));}finally{setPhotoBusy(false);}
  }
  function saveMedia(edit:MediaEdit){if(photoIndex>=0)void photoMutation({mediaEdit:edit});}
  function scrollPhoto(index:number,smooth=true){
    const item=photoItems[index],track=photoTrack.current;
    if(!item||!track)return;
    setViewPhoto(item.id);
    track.scrollTo({left:index*track.clientWidth,behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
  }
  function openPhoto(id:string){
    setViewPhoto(id);setSharing('');setConfirm('');

  }
  const activeSlide=useRef(-1);
  activeSlide.current=photoIndex;
  // Only scroll the filmstrip, leaving the gallery and the active slide alone.
  useEffect(()=>{
    const strip=photoStrip.current;
    if(!strip||photoIndex<0||immersive)return;
    const center=()=>{
      const current=strip.children[photoIndex];
      if(!current)return;
      const slide=current.getBoundingClientRect(),rail=strip.getBoundingClientRect();
      strip.scrollLeft+=slide.left-rail.left+(slide.width-rail.width)/2;
    };
    center();
    const resize=typeof ResizeObserver==='function'?new ResizeObserver(center):null;
    resize?.observe(strip);
    return ()=>resize?.disconnect();
  },[photoIndex,immersive,photoItems.length]);
  // Rotation and viewport changes resize each slide, so realign the carousel to
  // the photo that is currently open instead of keeping the old pixel offset.
  useEffect(()=>{
    if(!viewPhoto)return;
    let frame=0;
    const align=()=>{
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const track=photoTrack.current;
        if(!track)return;
        const index=activeSlide.current;
        if(index>=0)track.scrollLeft=index*track.clientWidth;
      });
    };
    align();
    window.addEventListener('resize',align);
    window.addEventListener('orientationchange',align);
    window.visualViewport?.addEventListener('resize',align);
    return ()=>{
      cancelAnimationFrame(frame);
      window.removeEventListener('resize',align);
      window.removeEventListener('orientationchange',align);
      window.visualViewport?.removeEventListener('resize',align);
    };
  },[photoViewerOpen,photoItems.length,offline]);
  const [localItem,setLocalItem]=useState<StoredFile&{mime:string}>();
  const closeLocal=useCallback(()=>setLocalItem(undefined),[]);
  useEffect(closeLocal,[closeLocal,offlineOwner,folder,offline]);
  function savedThumbnail(file:StoredFile){
    const placeholder=photoLibrary?<PhotoIcon size={28}/>:<File size={18}/>;
    if(!anyLibrary||!offlineOwner||!localCopy(file)||!file.sha256)return placeholder;
    return <SavedThumbnail owner={offlineOwner} checksum={file.sha256} id={file.id} large={photoLibrary}
      load={()=>import('./offline-music.web').then(cache=>cache.readWebDashboardRead(offlineOwner,offlineOwner+'/thumbnail/'+file.id))}>
      {placeholder}
    </SavedThumbnail>;
  }
  async function openDownloaded(file:StoredFile){
    if((file.libraryKind??folderKind)==='photos'&&file.sha256&&localCopy(file)){openPhoto(file.id);return;}
    if(offlineViewer&&isLibraryKind(file.libraryKind)&&file.libraryKind!=='photos'&&file.libraryKind!=='library'){setStandalone(file);return;}
    const mime=downloads.byId.get(file.id)?.rendered?renderedMime:localPreview(file.libraryKind??folderKind,file.name,file.size);
    if(mime){setLocalItem({...file,mime});return;}
    await saveLocalCopy(file);
  }
  async function saveLocalCopy(file:{id:string;name:string}){
    if(!offlineOwner)return;
    try{
      const source=folderKind==='music'&&folder?
        await offlineMusicSource(offlineOwner,folder,file.id):await offlineFileSource(offlineOwner,folder,file.id);
      if(!source)throw new Error(accountMessage('fiDownloadUnavailable','This download is unavailable.'));
      const link=document.createElement('a');
      link.href=source.url;link.download=file.name;link.click();
      setTimeout(source.dispose,1000);
    }catch(error){setStatus(notice(error));}
  }
  const insideSecure=state?.breadcrumbs.some(item=>item.secure);
  const currentFolder=useRef(folder);
  currentFolder.current=folder;

  const protectedLocation=useRef<boolean|undefined>(
    insideSecure
  );

  protectedLocation.current=state
    ?state.breadcrumbs.some(
      item=>item.secure||item.hidden
    )
    :undefined;

  const mounted=useRef(true);

  useEffect(()=>{
    mounted.current=true;
    return ()=>{mounted.current=false;};
  },[]);

  const routeReporter=useRef(onOrdinaryRoute);
  routeReporter.current=onOrdinaryRoute;
  const transfers=useFileTransfers();
  const [moving,setMoving]=useState<{id:string;name:string;folder:boolean}|null>(null);
  const [destinations,setDestinations]=useState<FolderDestination[]>([]);
  const [dragging,setDragging]=useState(false);
  const [dropTarget,setDropTarget]=useState<string|null>(null);
  const dragged=useRef<typeof moving>(null);
  const moveDialog=useRef<HTMLDialogElement>(null);
  const folderPath=(id:string|null)=>id?'/files?folder='+encodeURIComponent(id):'/files';
  const listingEpoch=useRef(0);
  const [readingFiles,setReadingFiles]=useState(false);
  async function load(){
    const target=currentFolder.current;
    const epoch=++listingEpoch.current;
    const protection=protectionRevision();
    let pending=true;
    setReadingFiles(!offline);
    if(!offline&&offlineOwner&&!summary&&!container&&!state){
      void readWebFileIndex(offlineOwner,target).then(saved=>{
        if(saved&&pending&&protection===protectionRevision()&&epoch===listingEpoch.current&&currentFolder.current===target){
          const cached=offlineFilesPage(saved) as Files;
          setLoaded({folder:target,state:cached});
        }
      }).catch(()=>{});
    }
    try{
      const next=await api('files'+(target?'?folder='+encodeURIComponent(target):''));
      if(epoch!==listingEpoch.current)return;
      if(!mounted.current||currentFolder.current!==target)
        return;

      if(!summary&&location.pathname==='/files'){
        const currentQuery=new URLSearchParams(location.search);

        const ordinary=!!(
          !currentQuery.has('app')&&
          Array.isArray(next.breadcrumbs)&&
          (
            target===null||
            next.breadcrumbs.at(-1)?.id===target
          )&&
          !next.breadcrumbs.some(
            (item:any)=>item.secure||item.hidden
          )
        );

        routeReporter.current?.(
          ordinary?folderPath(target):null
        );
        if(!ordinary&&target&&offlineOwner&&!offline&&next.breadcrumbs?.some((item:any)=>item.secure||item.hidden))
          void import('./offline-music.web').then(cache=>cache.forgetProtectedWebFolder(offlineOwner,target)).catch(()=>{});
        if(ordinary&&offlineOwner&&!offline){
          for(const row of next.folders){
            if(row.secure||row.hidden)void import('./offline-music.web').then(cache=>
              cache.forgetProtectedWebFolder(offlineOwner,row.id)).catch(()=>{});
          }
          const index=ordinaryOfflineDirectory(target,next);
          if(index&&protection===protectionRevision())void updateDirectoryIndex(()=>saveWebFileIndex(offlineOwner,index)).catch(()=>{});
        }
      }

      setLoaded({folder:target,state:next});
      const requested=pendingSetting.current;
      const item=next.breadcrumbs.at(-1) as FolderItem|undefined;
      if(requested&&requested.folder===target&&item){
        pendingSetting.current=null;
        setProtection({kind:'settings',folder:item.id,name:item.name,folderKind:item.kind,convertError:item.convertError,method:item.method,hidden:!!item.hidden,editing:requested.editing});
      }
    }catch(error){
      if(!mounted.current||currentFolder.current!==target)
        return;

      if(epoch!==listingEpoch.current)return;
      if(target&&offlineOwner&&!offline&&error instanceof AccountApiError&&[403,404,423].includes(error.status))
        void import('./offline-music.web').then(cache=>cache.forgetProtectedWebFolder(offlineOwner,target)).catch(()=>{});
      routeReporter.current?.(null);
      setLoaded(null);
      if(error instanceof AccountApiError&&error.status===423&&error.body?.folder&&error.body.method){
        setProtection({kind:'unlock',folder:error.body.folder,method:error.body.method});
        return;
      }
      throw error;
    }finally{pending=false;if(epoch===listingEpoch.current)setReadingFiles(false);}
  }
  async function goTo(target:string|null,push=true){
    const from=currentFolder.current;
    const transition=++navigation.current;

    if(from!==target)
      routeReporter.current?.(null);

    if(pendingSetting.current?.folder!==target)pendingSetting.current=null;
    setCreating(false);setDraftName('');setSharing('');setRenaming(null);setStatus('');setProtection(null);
    if(!webOffline()&&from&&from!==target&&protectedLocation.current!==false){
      try{await api('files/secure/leave',{from,target});}
      catch(error){
        if(transition===navigation.current){
          if(!push)history.replaceState(null,'',folderPath(from));
          setStatus(notice(error));
        }
        return;
      }
    }
    if(
      !mounted.current||
      transition!==navigation.current||
      location.pathname!=='/files'
    )return;

    if(push&&target!==from)
      history.pushState(null,'',folderPath(target));

    setQuery(new URLSearchParams(location.search));

    window.dispatchEvent(
      new Event('xid:nested-navigation')
    );
  }
  function manageFolder(item:FolderItem,editing?:FolderSetting){
    if(item.id===currentFolder.current){
      setProtection({kind:'settings',folder:item.id,name:item.name,folderKind:item.kind,convertError:item.convertError,method:item.method,hidden:!!item.hidden,editing});
    }else if(editing){
      pendingSetting.current={folder:item.id,editing};
      void goTo(item.id);
    }
  }
  function change(operation:()=>Promise<unknown>, message:string){
    setBusy(true);
    setStatus('');
    void operation().then(async result=>{await load();setConfirm('');setCreating(false);setRenaming(null);setStatus(typeof result==='string'?result:message);})
      .catch(error=>setStatus(notice(error))).finally(()=>setBusy(false));
  }
  useEffect(()=>{
    const sync=()=>{
      if(location.pathname==='/files')
        void goTo(
          new URLSearchParams(location.search).get('folder'),
          false
        );
    };
    const leave=()=>{const from=currentFolder.current;if(from&&protectedLocation.current!==false)void fetch('/account/files/secure/leave',{
      method:'POST',keepalive:true,headers:{'Content-Type':'application/json','X-AuthNJS-Request':'account-consent'},
      body:JSON.stringify({from,target:null}),
    }).catch(()=>{});};
    const restore=(event:PageTransitionEvent)=>{
      if(event.persisted&&currentFolder.current&&protectedLocation.current!==false){
        setLoaded(null);
        void api('files/secure/leave',{from:currentFolder.current,target:null}).then(load).catch(error=>setStatus(notice(error)));
      }
    };
    window.addEventListener('popstate',sync);
    window.addEventListener('pagehide',leave);
    window.addEventListener('pageshow',restore);
    return ()=>{
      navigation.current++;

      if(location.pathname!=='/files'||new URLSearchParams(location.search).get('folder')!==currentFolder.current)leave();
      window.removeEventListener('popstate',sync);
      window.removeEventListener('pagehide',leave);
      window.removeEventListener('pageshow',restore);
    };
  },[]);
  useEffect(()=>{
    const refresh=()=>void load().catch(error=>setStatus(notice(error)));
    refresh();
    window.addEventListener('xid-upload-complete',refresh);
    return ()=>{listingEpoch.current++;window.removeEventListener('xid-upload-complete',refresh);};
  },[folder,offline]);
  useEffect(()=>{
    if(!creating||!state?.secureFolders||protection||draftName.trim().length<8)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      if(checkingName.current)return;
      void api('files/secure/reveal',{phrase:draftName},'POST',controller.signal).then(result=>{
        if(!controller.signal.aborted&&!checkingName.current&&result.folder)revealFolder(result.parent);
      }).catch(()=>{});
    },650);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[creating,protection,draftName,state?.secureFolders]);
  async function revealFolder(parent:string|null){
    const same=parent===currentFolder.current;
    await goTo(parent);
    if(same)await load();
  }
  async function createFolder(){
    const name=draftName.trim();
    if(!name||checkingName.current)return;
    checkingName.current=true;setBusy(true);setStatus('');
    try{
      const revealed=state?.secureFolders&&name.length>=8?await api('files/secure/reveal',{phrase:name}):{};
      if(revealed.folder){await revealFolder(revealed.parent);return;}
      if(state?.secureFolders&&secureCreation){setProtection({kind:'create',name,parent:folder,folderKind:photoCreation?'library':undefined});return;}
      await api('files/folders',{name,folder,kind:photoCreation?'library':'regular'});await load();
      setCreating(false);setDraftName('');setStatus(accountMessage('fiFolderCreated','Folder created.'));
    }catch(error){setStatus(notice(error));}
    finally{checkingName.current=false;setBusy(false);}
  }
  async function finishProtection(id?:string,outcome?:'deleted',cleanupNotice?:string){
    setProtection(current=>current===protection?null:current);
    if(outcome==='deleted'){await goTo(state?.breadcrumbs.at(-2)?.id??null);if(cleanupNotice)setStatus(cleanupNotice);return;}
    if(id){await goTo(id);return;}
    await load();
    if(cleanupNotice)setStatus(cleanupNotice);
  }
  useEffect(()=>{if(moving)moveDialog.current?.showModal();},[moving]);
  function folderBadge(item:FolderItem){
    if(item.hidden)return <EyeOff size={18} aria-label={accountMessage('fiHiddenSecureFolder','Hidden secure folder')}/>;
    if(item.secure)return <LockKeyhole size={18} aria-label={accountMessage('fiSecureFolder','Secure folder')}/>;
    switch(item.kind){
      case 'photos':return <PhotoIcon size={18} aria-label={accountMessage('libPhotos','Photo library')}/>;
      case 'music':return <Music size={18} aria-label={accountMessage('libMusic','Music library')}/>;
      case 'recordings':return <Mic size={18} aria-label={accountMessage('libRecordings','Recordings library')}/>;
      case 'notes':return <FileText size={18} aria-label={accountMessage('libNotes','Notes library')}/>;
      case 'pdfs':return <BookOpen size={18} aria-label={accountMessage('libPdfs','PDF library')}/>;
      case 'code':return <Code2 size={18} aria-label={accountMessage('libCode','Code library')}/>;
      case 'zip':return <Archive size={18} aria-label={accountMessage('libZip','ZIP library')}/>;
      case 'apps':return <KindAppWindow size={18} aria-label={libraryLabelInline(item.kind)}/>;
      case 'models':return <KindBox size={18} aria-label={libraryLabelInline(item.kind)}/>;
      case 'vector':return <KindPenTool size={18} aria-label={libraryLabelInline(item.kind)}/>;
      case 'spreadsheets':return <KindSheet size={18} aria-label={libraryLabelInline(item.kind)}/>;
      case 'presentations':return <KindPresentation size={18} aria-label={libraryLabelInline(item.kind)}/>;
      case 'library':return <Library size={18} aria-label={accountMessage('libLibrary','Library')}/>;
      default:return <Folder size={18}/>;
    }
  }
  const saveOfficeCopy:SaveOfficeCopy|undefined=folder&&authorizedView&&(!offline||downloadsAllowed)?async source=>{
    if(offline){
      if(!offlineOwner||!downloadsAllowed)throw Error('offlineDestination');
      const {webUploadStore}=await import('./offline-music.web');
      await enqueue(offlineOwner,webUploadStore(offlineOwner),folder,[source]);
      return 'queued';
    }
    return uploadOfficeCopy(source,(file,done,fail)=>transfers.add([file],folder,api,()=>{
      done();
      void load().catch(error=>setStatus(notice(error)));
    },fail));
  }:undefined;
  async function createLibraryFile(name:string,bytes:Uint8Array){
    const copy=new Uint8Array(bytes.byteLength);copy.set(bytes);
    const file=new globalThis.File([copy.buffer],name);
    add([file]);
  }
  function add(files:FileList|File[],destination=folder){
    if(!files.length||!state)return;
    setStatus('');
    const sources=Array.from(files,file=>({name:file.name,size:file.size,read:(offset:number,size:number)=>fileAsBase64(file.slice(offset,offset+size))}));
    if(offline){
      if(!offlineOwner||!downloadsAllowed||state.folders.some(item=>item.id===destination&&(item.hidden||item.secure))){
        setStatus(accountMessage('offlineDestination','Offline uploads require an ordinary saved folder.'));return;
      }
      void import('./offline-music.web').then(({webUploadStore})=>enqueue(offlineOwner,webUploadStore(offlineOwner),destination,sources))
        .then(count=>setStatus(accountMessage('queueWait','Waiting for connection')+' · '+count)).catch(error=>setStatus(notice(error)));
      return;
    }
    transfers.add(sources,destination,api,()=>void load().catch(error=>setStatus(notice(error))),error=>setStatus(notice(error)));
  }
  function upload(event:ChangeEvent<HTMLInputElement>){
    if(event.target.files)add(event.target.files);
    event.target.value='';
  }
  function move(entry:NonNullable<typeof moving>,target:string|null){
    if(target===folder)return;
    change(()=>api('files/'+(entry.folder?'folders/':'')+entry.id,{folder:target},'PATCH'),accountMessage('fiMoved','{name} moved.').replace('{name}',()=>entry.name));
  }
  function chooseMove(entry:NonNullable<typeof moving>){
    void api('files/destinations').then(result=>{setDestinations(result.folders);setMoving(entry);}).catch(error=>setStatus(notice(error)));
  }
  function startDrag(event:DragEvent,entry:NonNullable<typeof moving>){
    if(busy){event.preventDefault();return;}
    dragged.current=entry;
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('application/x-xcenter-file',entry.id);
  }
  function drop(event:DragEvent,target=folder){
    event.preventDefault();
    event.stopPropagation();
    setDragging(false);
    setDropTarget(null);
    if(event.dataTransfer.files.length){
      if(offline||target===folder)add(event.dataTransfer.files,target);
      else transfers.add(Array.from(event.dataTransfer.files,file=>({name:file.name,size:file.size,read:(offset,size)=>fileAsBase64(file.slice(offset,offset+size))})),
        target,api,()=>void load().catch(error=>setStatus(notice(error))),error=>setStatus(notice(error)));
    }else if(dragged.current&&!busy&&dragged.current.id!==target&&event.dataTransfer.getData('application/x-xcenter-file')===dragged.current.id){
      move(dragged.current,target);
    }
    dragged.current=null;
  }
  function folderTarget(target:string|null){
    return {
      onDragOver:(event:DragEvent)=>{event.preventDefault();event.stopPropagation();setDropTarget(target??'root');},
      onDragLeave:()=>setDropTarget(null),
      onDrop:(event:DragEvent)=>drop(event,target),
    };
  }
  function showEntryMenu(entry:{id:string;name:string;folder:boolean;secure?:boolean}){
    if(offline||selection.selection)return;

    if(busy||selection.selection)return;
    showContext(entry.name,undefined,[
      {text:accountMessage('fiSelect','Select'),onPress:()=>{setCreating(false);setRenaming(null);setSharing('');selection.select([entry]);}},
      {text:accountMessage('lvRename','Rename'),onPress:()=>{if(entry.folder&&entry.secure){const item=state?.folders.find(item=>item.id===entry.id);if(item)manageFolder(item,'name');return;}if(photoLibrary&&!entry.folder){setThumbnailAction({...entry,action:'rename'});return;}setCreating(false);setRenaming(entry);}},
      {text:accountMessage('lvMove','Move'),onPress:()=>chooseMove(entry)},
      ...(!entry.folder&&downloadsAllowed?[{
        text:savedDownloads.has(entry.id)?accountMessage('lvRemoveLocal','Remove local download'):accountMessage('lvKeepDownloaded','Keep downloaded'),
        onPress:()=>void (savedDownloads.has(entry.id)?downloads.remove(entry.id):downloads.download([entry.id]))
      }]:[]),
      ...(!entry.folder?[{text:accountMessage('fiDownloadOriginal','Download original'),onPress:()=>{window.location.assign('/account/files/'+entry.id);}}]:[]),
      ...(!entry.folder&&!insideSecure?[{text:accountMessage('lvShare','Share'),onPress:()=>{if(photoLibrary)setThumbnailAction({...entry,action:'share'});else setSharing(entry.id);setFriends([]);void api('friends').then(result=>setFriends(result.friends)).catch(error=>setStatus(notice(error)));}}]:[]),
      {text:accountMessage('naDelete','Delete'),style:'destructive',onPress:()=>{if(entry.folder&&entry.secure){const item=state?.folders.find(item=>item.id===entry.id);if(item)manageFolder(item,'delete');return;}void confirmAction(accountMessage('fiRemoveConfirm','Permanently remove {name}?').replace('{name}',()=>entry.name)).then(ok=>{if(ok)change(async()=>{const result=await api('files/'+(entry.folder?'folders/':'')+entry.id+(entry.folder?'?recursive=1':''),{},'DELETE');if(entry.folder)await removeFolderPasskeys(result.folderCredentials,result.credentialCleanup);},accountMessage('fiItemRemoved','Item removed.'));});}},
      {text:accountMessage('cancel','Cancel'),style:'cancel'}
    ]);
  }
  function entryMenuProps(entry:{id:string;name:string;folder:boolean;secure?:boolean}){
    const cancel=()=>{if(press.current)clearTimeout(press.current.timer);press.current=null;};
    return {
      onContextMenu:(event:MouseEvent)=>{event.preventDefault();cancel();held.current=false;showEntryMenu(entry);},
      onPointerDown:(event:PointerEvent)=>{if(event.button!==0||event.pointerType==='mouse'&&!matchMedia('(max-width:650px)').matches)return;cancel();held.current=false;press.current={x:event.clientX,y:event.clientY,timer:setTimeout(()=>{held.current=true;showEntryMenu(entry);},500)};},
      onPointerMove:(event:PointerEvent)=>{if(press.current&&Math.hypot(event.clientX-press.current.x,event.clientY-press.current.y)>10)cancel();},
      onPointerUp:cancel,onPointerCancel:cancel,onPointerLeave:cancel,
      onClickCapture:(event:MouseEvent)=>{if(held.current){event.preventDefault();event.stopPropagation();held.current=false;}},
      onKeyDown:(event:React.KeyboardEvent)=>{if(event.key==='ContextMenu'||event.shiftKey&&event.key==='F10'){event.preventDefault();showEntryMenu(entry);}}
    };
  }
  function nameField(label:string,value:string,submit:(name:string)=>void,cancel:()=>void){
    return <form className="xc-file-name-form" onSubmit={event=>{
      event.preventDefault();
      const name=String(new FormData(event.currentTarget).get('name')??'').trim();
      if(name)submit(name);
    }} onKeyDown={event=>{if(event.key==='Escape')cancel();}}>
      <input name="name" autoFocus aria-label={label} defaultValue={value} maxLength={160} required/>
      <button type="submit" className="xc-file-icon" aria-label={accountMessage('fiSaveName','Save name')} disabled={busy}><Check size={17}/></button>
      <button type="button" className="xc-file-icon" aria-label={accountMessage('cancel','Cancel')} onClick={cancel}><X size={17}/></button>
    </form>;
  }
  if(!state&&!protection&&!status)return <Skeleton kind={summary?'storage':'files'} label={summary?accountMessage('fiLoadingStorage','Loading storage'):accountMessage('fiLoadingFiles','Loading your files')}/>;
  if(container&&!offline){
    const app=state?.appContainers?.find(item=>item.client===container&&(item.canBrowse??item.canManage));
    if(app)return <AppFileContainer app={app}/>;
    return <section className="xc-card xc-pad"><a href="/files">{accountMessage('fiBackToFiles','Back to your files')}</a><p role="status">{status||(state?accountMessage('fiAppFolderUnavailable','App folder unavailable.'):accountMessage('fiLoadingFolder','Loading folder…'))}</p></section>;
  }
  return <section className="xc-card xc-pad" data-selecting={!!selection.selection} data-file-drop={dragging||undefined}
    onDragOver={summary?undefined:event=>{
      if(event.dataTransfer.types.includes('Files')){event.preventDefault();setDragging(true);}
    }}
    onDragLeave={event=>{if(!event.currentTarget.contains(event.relatedTarget as Node|null))setDragging(false);}}
    onDrop={summary?undefined:event=>drop(event)}>
    <div className="xc-row-head"><span className="xc-symbol xc-lavender">{summary?<HardDrive size={21}/>:<File size={21}/>}</span>
      <div><h2>{summary?accountMessage('fiAccountStorage','Account storage'):accountMessage('fiPrivateFiles','Your private files')}</h2><p>{summary?accountMessage('fiStorageHelp','Files, app containers and other data in this account.'):accountMessage('fiUploadsHelp','Uploads are available only in your X-Center ID account.')}</p></div></div>
    {state && summary && <><div className="xc-storage"><strong>{formatBytes(state.used)}</strong><span> {accountMessage('fiStorageUsed','of {limit} used').replace('{limit}',formatBytes(state.limit))}</span></div>
      <div className="xc-storage-meter" role="meter" aria-label={accountMessage('fiAccountStorage','Account storage')} aria-valuemin={0} aria-valuemax={state.limit} aria-valuenow={Math.min(state.limit,state.used)}>
        {storageCategories.map(([id,,color])=><span aria-hidden="true" key={id} style={{backgroundColor:color,flex:state.categories[id]??0}}/>)}
        {state.limit>state.used&&<span style={{flex:state.limit-state.used}}/>}
      </div>
      <ul className="xc-storage-legend">{storageCategories.map(([id,label,color])=><li key={id}><span style={{backgroundColor:color}}/>{storageLabel(id,label)}<strong>{formatBytes(state.categories[id]??0)}</strong></li>)}</ul>
      {!!state.appContainers?.length&&<div className="xc-stack"><h3>{accountMessage('fiAppContainers','App containers in your account')}</h3>
        {state.appContainers.map(app=><div className="xc-list-row" key={app.client}><div className="xc-row-head"><AppIcon icon={app.icon}/><span>{app.name}</span></div><strong>{formatBytes(app.bytes)}</strong></div>)}</div>}
      </>}

    {!summary && <>
      {readingFiles&&state&&<progress aria-label={accountMessage('fiRefreshing','Refreshing files')}/>}
      <div className="xc-file-toolbar">
        <nav className="xc-actions xc-file-path" aria-label={accountMessage('fiCurrentFolder','Current folder')}>
          <a href={folderPath(null)} {...folderTarget(null)} data-file-target={dropTarget==='root'||undefined} onClick={event=>{event.preventDefault();goTo(null);}} aria-current={folder?undefined:'page'}>{accountMessage('fiYourFiles','Your files')}</a>
          {state?.breadcrumbs.map(item=><a key={item.id} href={folderPath(item.id)} {...folderTarget(item.id)} data-file-target={dropTarget===item.id||undefined} onClick={event=>{event.preventDefault();goTo(item.id);}} aria-current={item.id===folder?'page':undefined}>{item.name}</a>)}
        </nav>
        <div className="xc-file-toolbar-actions">
        {downloads.progress&&<button type="button" className="xc-button xc-secondary" onClick={downloads.cancel}>{accountMessage('fiCancelDownload','Cancel download')}</button>}
        {selection.selection?<><button className="xc-button xc-secondary" disabled={selection.working} onClick={()=>selection.select(picked.length===selectable.length?[]:selectable)}>{selectable.length>0&&picked.length===selectable.length?accountMessage('fiDeselectAll','Deselect All'):accountMessage('fiSelectAll','Select All')}</button><button className="xc-button xc-secondary" disabled={selection.working} onClick={selection.cancel}>{accountMessage('cancel','Cancel')}</button></>:<button className="xc-button xc-secondary" disabled={!selectable.length||busy} onClick={()=>{setCreating(false);setRenaming(null);setSharing('');selection.select([]);}}>{accountMessage('fiSelect','Select')}</button>}

        {secureHere&&<button type="button" className="xc-file-icon" aria-label={secureHere.secure?accountMessage('fiSecureFolderSettings','Secure folder settings'):accountMessage('fiFolderSettings','Folder settings')} title={accountMessage('fiFolderSettings','Folder settings')}
          onClick={()=>manageFolder(secureHere)}><Settings2 size={18}/></button>}
        {folder&&anyLibrary&&!protectedLocation.current&&<a className="xc-file-icon" download
          href={'/account/files/folders/'+folder+'?libraryArchive=1'} title={accountMessage('fiDownloadArchive','Download library archive')} aria-label={accountMessage('fiDownloadArchive','Download library archive')}><Archive size={19}/></a>}
        <label className="xc-file-icon" title={photoLibrary?accountMessage('fiAddPhotos','Add photos'):anyLibrary?accountMessage('libAddTo','Add to {library}').replace('{library}',libraryLabelInline(folderKind)):accountMessage('fiUploadFiles','Upload files')}><FileUp size={19} aria-hidden="true"/>
          <input className="xc-sr" type="file" multiple accept={libraryAccept(folderKind)} aria-label={photoLibrary?accountMessage('fiAddPhotos','Add photos'):anyLibrary?accountMessage('fiAddFiles','Add files'):accountMessage('fiUploadFiles','Upload files')} disabled={busy||!state} onChange={upload}/>
        </label>
        </div>
      </div>
      {photoLibrary&&<div className="xc-photo-toolbar"><span><PhotoIcon size={18}/> {(visible.length===1?accountMessage('fiPhotosOne','{count} photo'):accountMessage('fiPhotosOther','{count} photos')).replace('{count}',String(visible.length))}</span><button type="button" className="xc-button xc-secondary" aria-pressed={favoritesOnly} onClick={()=>{
        const next=!favoritesOnly;
        setFavoritesOnly(next);
        if(authorizedView&&!privateView)viewMemory?.update(folder,{favoritesOnly:next});
      }}><Star size={17}/>{favoritesOnly?accountMessage('fiAllPhotos','All photos'):accountMessage('lvFavoritesOnly','Favorites only')}</button></div>}
      {downloads.error&&<p role="alert">{downloads.error}</p>}
      {offline&&localItem&&offlineOwner&&<LocalFilePreview item={localItem} owner={offlineOwner} folder={folder}
        music={folderKind==='music'} close={closeLocal}/>}
      {standalone?.libraryKind&&(!offline||offlineViewer)&&<dialog className="xc-single-preview" aria-label={standalone.name}
        ref={node=>{if(node&&!node.open)node.showModal();}} onCancel={()=>setStandalone(null)}>
        <button className="xc-button xc-secondary" onClick={()=>setStandalone(null)}>{accountMessage('closeViewer','Close')}</button>
        <LibraryViewer standalone offline={offline?offlineViewer:undefined} offlineDownloads={downloadsAllowed?downloads:undefined} kind={standalone.libraryKind} items={[standalone]} mediaBase="/account/files"
          apiPrefix="files" canEdit={false} onDownload={item=>offline?void saveLocalCopy(item):window.location.assign('/account/files/'+item.id)} onRefresh={load}/>
      </dialog>}
      {libraryViewer&&folderKind&&<LibraryViewer onOfficeCopy={saveOfficeCopy}
        key={folder??'root'}
        draftMemory={viewMemory}
        draftFolder={folder&&authorizedView&&!privateView?folder:undefined}
        offlineDownloads={downloadsAllowed?downloads:undefined}
        persistentLibraryId={
          folder&&state&&
          !state.breadcrumbs.some(item=>item.secure||item.hidden)
            ?folder:undefined
        }
        offline={offline?offlineViewer:undefined}
        kind={folderKind} items={state?.files??[]} mediaBase="/account/files" apiPrefix="files" canEdit={!busy&&!offline}
        selection={offline?null:selection.selection} selectionWorking={selection.working} onToggleSelect={selection.toggle}
        onEntryMenu={offline?undefined:item=>entryMenuProps({...item,folder:false})}
        onDownload={item=>offline?void saveLocalCopy(item):window.location.assign('/account/files/'+item.id)}
        onRename={offline?undefined:async(item,name)=>{
          setBusy(true);
          try{
            await api('files/'+item.id,{name},'PATCH');
            await load();
            setStatus(accountMessage('fiFileRenamed','File renamed.'));
          }finally{setBusy(false);}
        }}
        onShare={offline?undefined:item=>{setFriends([]);setThumbnailAction({id:item.id,name:item.name,action:'share'});void api('friends').then(result=>setFriends(result.friends??[])).catch(error=>setStatus(notice(error)));}}
        onMove={offline?undefined:item=>chooseMove({...item,folder:false})}
        onDelete={offline?undefined:item=>void confirmAction(accountMessage('fiRemoveConfirm','Permanently remove {name}?').replace('{name}',()=>item.name)).then(ok=>{if(ok)change(()=>api('files/'+item.id,{},'DELETE'),accountMessage('fiFileRemoved','File removed.'));})}
        onCreateFile={offline?undefined:createLibraryFile} onRefresh={load}/>}
      {selection.selection&&<div className="xc-file-selection-bar" aria-label={accountMessage('fiSelectionActions','Selection actions')}>
        <span role="status">{(picked.length===1?accountMessage('fiSelectedOne','{count} selected'):accountMessage('fiSelectedOther','{count} selected')).replace('{count}',String(picked.length))}</span>
        {downloadsAllowed&&!offline&&<button className="xc-file-icon" aria-label={accountMessage('lvKeepDownloaded','Keep downloaded')} title={accountMessage('lvKeepDownloaded','Keep downloaded')}
          disabled={!fileOnly||!picked.length||!!downloads.progress||selection.working}
          onClick={()=>{const ids=visible.filter(file=>selection.selection?.has(file.id)&&!localCopy(file)).map(f=>f.id);selection.cancel();void downloads.download(ids);}}><HardDriveDownload size={18}/></button>}
        <button className="xc-button xc-secondary" disabled={!canMutateSelection||selection.working} onClick={()=>void api('files/destinations').then(result=>{setDestinations(result.folders);setBulkAction('move');}).catch(error=>setStatus(notice(error)))}>{accountMessage('lvMove','Move')}</button>
        <button className="xc-button xc-secondary" disabled={!picked.length||!fileOnly||insideSecure||selection.working} onClick={()=>void api('friends').then(result=>{setFriends(result.friends);setBulkAction('share');}).catch(error=>setStatus(notice(error)))}>{accountMessage('lvShare','Share')}</button>
        <button className="xc-button xc-secondary" disabled={!picked.length||!fileOnly||selection.working} onClick={()=>{for(const item of picked){const link=document.createElement('a');link.href='/account/'+selectionPath(item);link.download=item.name;document.body.append(link);link.click();link.remove();}}}>{accountMessage('lvDownload','Download')}</button>
        <button className="xc-button xc-secondary" disabled={!canMutateSelection||selection.working} onClick={async()=>{if(await confirmAction((picked.length===1?accountMessage('fiRemoveSelectedOne','Permanently remove {count} selected item and any folder contents?'):accountMessage('fiRemoveSelectedOther','Permanently remove {count} selected items and any folder contents?')).replace('{count}',String(picked.length))))await applySelection('delete');}}>{accountMessage('naDelete','Delete')}</button>
        {picked.length>0&&!fileOnly&&<small>{accountMessage('fiFilesOnlyHint','Share and Download are available for files.')}</small>}
        {picked.length>0&&!canMutateSelection&&<small>{accountMessage('fiSecureSelectionHint','Open a secure folder to authorize moving or deleting it.')}</small>}
      </div>}
      {bulkAction&&selection.selection&&<dialog ref={bulkDialog} className="xc-intro xc-release-dialog" aria-label={bulkAction==='move'?accountMessage('fiMoveSelected','Move selected items'):accountMessage('fiShareSelected','Share selected files')} onCancel={event=>{event.preventDefault();if(!selection.working)setBulkAction(null);}}>
        {bulkAction==='move'?<DestinationPicker
          folders={destinations}
          items={picked.map(item=>destinationFile(item,folderKind))}
          current={folder}
          busy={selection.working}
          onConfirm={target=>void applySelection('move',target)}
          onCancel={()=>setBulkAction(null)}
        />:<div className="xc-stack">
          <h2>{accountMessage('fiShareSelected','Share selected files')}</h2>
          <div className="xc-share-friend-list">{friendSearch}{matchingFriends.length?matchingFriends.map(friend=><button key={friend.id} type="button" className="xc-button xc-secondary xc-share-friend-row" disabled={selection.working} onClick={()=>void applySelection('share',friend.id)}>
            <span className="xc-avatar">{friend.avatar?<img src={friend.avatar} alt=""/>:<UserRound size={18}/>}</span>
            <span className="xc-identity-label"><strong>@{friend.username}</strong><TrustBadges compact verified={friend.verified} admin={friend.admin}/></span>
          </button>):<p>{friends.length?accountMessage('fiNoMatchingFriends','No matching friends.'):accountMessage('fiNoFriends','No friends available.')}</p>}</div>
          <div className="xc-actions"><button type="button" className="xc-button xc-secondary" disabled={selection.working} onClick={()=>setBulkAction(null)}>{accountMessage('cancel','Cancel')}</button></div>
        </div>}
      </dialog>}
      {!libraryViewer&&<>
      <table className={photoLibrary?"xc-file-table xc-photo-library":"xc-file-table"}>
        <thead><tr><th scope="col">{accountMessage('fiName','Name')}</th><th scope="col">{accountMessage('lvSize','Size')}</th><th scope="col" className="xc-file-date">{accountMessage('fiAdded','Added')}</th><th scope="col"><span className="xc-sr">{accountMessage('fiActions','Actions')}</span></th></tr></thead>
        <tbody>
        {!offline&&state&&!anyLibrary&&<tr><td colSpan={4}>{creating?<div className="xc-file-name">{secureCreation?<LockKeyhole size={18}/>:<Folder size={18}/>}
          <form className="xc-file-name-form" onSubmit={event=>{event.preventDefault();void createFolder();}}
            onKeyDown={event=>{if(event.key==='Escape'){setCreating(false);setDraftName('');}}}>
            <input autoFocus aria-label={accountMessage('fiNewFolderName','New folder name')} value={draftName} onChange={event=>setDraftName(event.target.value)} autoComplete="off" maxLength={160} required/>
            <button type="button" className="xc-file-icon xc-folder-secure-toggle" aria-label={accountMessage('libLibrary','Library')} title={accountMessage('libLibrary','Library')} aria-pressed={photoCreation} onClick={()=>setPhotoCreation(!photoCreation)}><Library size={17}/></button>
            {state.secureFolders&&<button type="button" className="xc-file-icon xc-folder-secure-toggle" aria-label={accountMessage('fiSecureFolder','Secure folder')} title={accountMessage('fiSecureFolder','Secure folder')}
              aria-pressed={secureCreation} onClick={()=>setSecureCreation(!secureCreation)}><LockKeyhole size={17}/></button>}
            <button type="submit" className="xc-file-icon" aria-label={accountMessage('fiSaveName','Save name')} disabled={busy}><Check size={17}/></button>
            <button type="button" className="xc-file-icon" aria-label={accountMessage('cancel','Cancel')} disabled={busy} onClick={()=>{setCreating(false);setDraftName('');}}><X size={17}/></button>
          </form>
          </div>:<button type="button" className="xc-file-new" onClick={()=>{setDraftName('');setSecureCreation(false);setPhotoCreation(false);setCreating(true);setRenaming(null);}} disabled={busy}><FolderPlus size={18}/> {accountMessage('fiNewFolder','New folder')}</button>}</td></tr>}
        {!folder&&state?.appContainers?.filter(app=>app.showInFiles).map(app=><tr key={app.client}>
          <td>{(app.canBrowse??app.canManage)?<a className="xc-file-name" href={'/files?app='+encodeURIComponent(app.client)}><AppIcon icon={app.icon} compact/><strong>{app.name}</strong></a>
            :<div className="xc-file-name"><AppIcon icon={app.icon} compact/><strong>{app.name}</strong></div>}</td>
          <td>{formatBytes(app.bytes)}</td><td className="xc-file-date">—</td><td/>
        </tr>)}
        {state?.folders.map(item=><tr className="xc-context-row" {...entryMenuProps({...item,folder:true})} key={item.id} draggable={!selection.selection&&!renaming&&!busy} {...folderTarget(item.id)}
          data-file-target={dropTarget===item.id||undefined} onDragStart={event=>startDrag(event,{...item,folder:true})} onDragEnd={()=>{dragged.current=null;setDropTarget(null);}}>
          <td>{selection.selection?<button className="xc-file-name xc-file-selection-choice" aria-pressed={selection.selection.has(item.id)} disabled={selection.working} onClick={()=>selection.toggle(item.id)}>{mark(item.id)}<Folder size={18}/><strong>{item.name}</strong></button>:renaming?.id===item.id?<div className="xc-file-name"><Folder size={18}/>
            {nameField(accountMessage('fiFolderName','Folder name'),renaming.name,name=>change(()=>api('files/folders/'+item.id,{name},'PATCH'),accountMessage('fiFolderRenamed','Folder renamed.')),()=>setRenaming(null))}
          </div>:<a className="xc-file-name" href={folderPath(item.id)} onClick={event=>{event.preventDefault();goTo(item.id);}}>
              {folderBadge(item)}<strong>{item.name}</strong></a>}</td>
          <td>{formatBytes(item.size??0)}</td><td className="xc-file-date">—</td><td><button className="xc-compact-file-menu xc-file-icon" aria-label={accountMessage('fiActionsFor','Actions for {name}').replace('{name}',()=>item.name)} onClick={()=>showEntryMenu({...item,folder:true})}><Settings2 size={17}/></button><div className="xc-file-actions">
            <button className="xc-file-icon" aria-label={accountMessage('lvRenameName','Rename {name}').replace('{name}',()=>item.name)} onClick={()=>{if(item.secure){manageFolder(item,'name');return;}setCreating(false);setRenaming(item);}} disabled={busy}><Pencil size={16}/></button>
            <button type="button" className="xc-file-icon" aria-label={accountMessage('lvMoveName','Move {name}').replace('{name}',()=>item.name)} disabled={busy} onClick={()=>chooseMove({...item,folder:true})}><FolderInput size={16}/></button>
            <button type="button" className="xc-file-icon" disabled={busy} onClick={async()=>{
              if(item.secure){manageFolder(item,'delete');return;}
              if(!await confirmAction(accountMessage('fiRemoveFolderConfirm','Permanently remove {name} and everything inside it?').replace('{name}',()=>item.name)))return;
              change(async()=>{
                const result=await api('files/folders/'+item.id+'?recursive=1',{},'DELETE');
                if(!await removeFolderPasskeys(result.folderCredentials,result.credentialCleanup))return accountMessage('fiFolderRemovedPasskeys','Folder removed. Remove any remaining saved folder passkeys in your password manager.');
              },accountMessage('fiFolderContentsRemoved','Folder and contents removed.'));
            }} aria-label={accountMessage('fiRemoveFolderName','Remove folder {name}').replace('{name}',()=>item.name)}><Trash2 size={16}/></button>
          </div></td>
        </tr>)}
        {transfers.rows.filter(row=>row.folder===folder).map(row=><tr key={'upload-'+row.key}>
          <td><div className="xc-file-name"><File size={18}/><strong>{row.name}</strong></div></td><td>{formatBytes(row.size)}</td>
          <td className="xc-file-date">—</td><td><div className="xc-file-actions xc-transfer">
            <div><progress aria-label={accountMessage('fiUploadProgress','Upload progress for {name}').replace('{name}',()=>row.name)} max={Math.max(row.size,1)} value={row.sent}/>
              <small>{row.size?Math.floor(row.sent/row.size*100):0}% ({formatBytes(row.sent)} / {formatBytes(row.size)})</small></div>
            <button type="button" className="xc-file-icon" disabled={row.finishing} aria-label={accountMessage('fiCancelUpload','Cancel upload of {name}').replace('{name}',()=>row.name)} onClick={()=>transfers.cancel(row.key)}><X size={16}/></button>
          </div></td>
        </tr>)}
        {visible.map(file=><FileTableRows key={file.id}>
          {offline&&photoLibrary?<tr className="xc-photo-row" data-online-only={!localCopy(file)||undefined}>
            <td><button className="xc-photo-tile" type="button" disabled={!localCopy(file)} aria-label={file.name}
              onClick={()=>void openDownloaded(file)}>
              <span className="xc-photo-preview">{savedThumbnail(file)}</span>
              {file.favorite&&<Star className="xc-photo-star" size={17} aria-label={accountMessage('lvFavorite','Favorite')}/>}
              <DownloadMark downloads={downloads} file={file} overlay/>
            </button></td>
          </tr>:offline?<tr data-online-only={!localCopy(file)||undefined}>
            <td><button className="xc-file-name" type="button" disabled={!localCopy(file)} onClick={()=>void openDownloaded(file)}>
              {savedThumbnail(file)}<strong>{file.name}</strong><DownloadMark downloads={downloads} file={file}/>
            </button></td><td>{formatBytes(file.size)}</td><td className="xc-file-date">{file.created?date(file.created):'—'}</td><td/>
          </tr>:<>
          <tr {...entryMenuProps({...file,folder:false})} className={photoLibrary?"xc-photo-row":"xc-context-row"} draggable={!selection.selection&&!renaming&&!busy} onDragStart={event=>startDrag(event,{...file,folder:false})} onDragEnd={()=>{dragged.current=null;setDropTarget(null);}}>
            <td>{selection.selection?<button className={photoLibrary?"xc-photo-tile":"xc-file-name xc-file-selection-choice"} aria-label={file.name} aria-pressed={selection.selection.has(file.id)} disabled={selection.working} onClick={()=>selection.toggle(file.id)}>{mark(file.id)}{photoLibrary?<PhotoPreview id={file.id} name={file.name} cache={tiles}/>:<><File size={18}/><strong>{file.name}</strong></>}</button>:renaming?.id===file.id?<div className="xc-file-name"><File size={18}/>
              {nameField(accountMessage('lvFileName','File name'),renaming.name,name=>change(()=>api('files/'+file.id,{name},'PATCH'),accountMessage('fiFileRenamed','File renamed.')),()=>setRenaming(null))}
            </div>:photoLibrary?<button type="button" className="xc-photo-tile" aria-label={accountMessage('fiViewName','View {name}').replace('{name}',()=>file.name)}  onClick={()=>openPhoto(file.id)}><PhotoPreview key={folder+file.id} id={file.id} name={file.name} cache={tiles}/><DownloadMark downloads={downloads} file={file} overlay/>{file.favorite&&<Star className="xc-photo-star" size={17} aria-label={accountMessage('lvFavorite','Favorite')}/>}</button>:<a className="xc-file-name" href={'/account/files/'+file.id} onClick={event=>{
              if(offline||!isLibraryKind(file.libraryKind)||event.metaKey||event.ctrlKey)return;
              event.preventDefault();
              if(file.libraryKind==='photos')openPhoto(file.id);
              else setStandalone(file);
            }}><File size={18}/><strong>{file.name}</strong><DownloadMark downloads={downloads} file={file}/></a>}</td>
            {!photoLibrary&&<><td>{formatBytes(file.size)}</td><td className="xc-file-date">{date(file.created)}</td>
            <td><button className="xc-compact-file-menu xc-file-icon" aria-label={accountMessage('fiActionsFor','Actions for {name}').replace('{name}',()=>file.name)} onClick={()=>showEntryMenu({...file,folder:false})}><Settings2 size={17}/></button><div className="xc-file-actions">
              <button className="xc-file-icon" aria-label={accountMessage('lvRenameName','Rename {name}').replace('{name}',()=>file.name)} onClick={()=>{setCreating(false);setRenaming(file);}} disabled={busy}><Pencil size={16}/></button>
              {!insideSecure&&<button type="button" className="xc-file-icon" aria-label={accountMessage('lvShareName','Share {name}').replace('{name}',()=>file.name)} disabled={busy} onClick={()=>{
                if(sharing===file.id){setSharing('');return;}
                setSharing(file.id);setFriends([]);
                void api('friends').then(result=>setFriends(result.friends)).catch(error=>setStatus(notice(error)));
              }}><UserRound size={16}/></button>}
              <button type="button" className="xc-file-icon" aria-label={accountMessage('lvMoveName','Move {name}').replace('{name}',()=>file.name)} disabled={busy} onClick={()=>chooseMove({...file,folder:false})}><FolderInput size={16}/></button>
              <button type="button" className="xc-file-icon" disabled={busy} onClick={()=>{
                if(confirm!==file.id){setConfirm(file.id);return;}
                change(()=>api('files/'+file.id,{},'DELETE'),accountMessage('fiFileRemoved','File removed.'));
              }} aria-label={confirm===file.id?accountMessage('fiConfirmRemoveName','Confirm permanently removing {name}').replace('{name}',()=>file.name):accountMessage('fiRemoveName','Remove {name}').replace('{name}',()=>file.name)}>{confirm===file.id?<Check size={16}/>:<Trash2 size={16}/>}</button>
            </div></td></>}
          </tr>
          {!photoLibrary&&sharing===file.id&&<tr><td colSpan={4}><div className="xc-stack">
            {!friends.length&&<p>{accountMessage('fiInviteHint','Find or invite a friend from Friends.')}</p>}
            {friendSearch}{matchingFriends.map(friend=><button type="button" className="xc-button xc-secondary" key={friend.id} disabled={busy}
              onClick={()=>change(async()=>{await api('files/shared',{file:file.id,friend:friend.id});setSharing('');},accountMessage('fiAccessGranted','Access granted.'))}>{accountMessage('fiShareWith','Share with @{name}').replace('{name}',()=>friend.username)}</button>)}
          </div></td></tr>}
          </>}
        </FileTableRows>)}
        </tbody>
      </table>
      </>}
      {photoLibrary&&favoritesOnly&&!visible.length&&<div className="xc-empty">{accountMessage('fiNoFavoritePhotos','No favorite photos.')}</div>}
      {!libraryViewer&&transfers.rows.every(row=>row.folder!==folder)&&state?.files.length===0 && state.folders.length===0 && (folder||!state.appContainers?.some(app=>app.showInFiles)) && <div className="xc-empty">{accountMessage('fiFolderEmpty','This folder is empty.')}</div>}
    </>}
    {thumbnailAction&&<dialog ref={thumbnailDialog} className="xc-intro xc-release-dialog" aria-label={thumbnailAction.action==='rename'?accountMessage('fiRenameFile','Rename file'):accountMessage('fiShareFile','Share file')} onCancel={event=>{event.preventDefault();setThumbnailAction(null);}}>
      <h2>{thumbnailAction.action==='rename'?accountMessage('fiRenameFile','Rename file'):accountMessage('fiShareFile','Share file')}</h2>
      {thumbnailAction.action==='rename'?<form className="xc-stack" onSubmit={event=>{event.preventDefault();const name=String(new FormData(event.currentTarget).get('name')??'').trim();if(name)change(async()=>{await api('files/'+thumbnailAction.id,{name},'PATCH');setThumbnailAction(null);},accountMessage('fiFileRenamed','File renamed.'));}}>
        <label>{accountMessage('lvFileName','File name')}<input name="name" defaultValue={thumbnailAction.name} required maxLength={160}/></label>
        <button className="xc-button xc-primary" disabled={busy}>{accountMessage('lvSave','Save')}</button>
      </form>:<div className="xc-share-friend-list">{friendSearch}{matchingFriends.length?matchingFriends.map(friend=><button key={friend.id} type="button" className="xc-button xc-secondary xc-share-friend-row" disabled={busy} onClick={()=>change(async()=>{await api('files/shared',{file:thumbnailAction.id,friend:friend.id});setThumbnailAction(null);},accountMessage('fiAccessGranted','Access granted.'))}>
        <span className="xc-avatar">{friend.avatar?<img src={friend.avatar} alt=""/>:<UserRound size={18}/>}</span>
        <span className="xc-identity-label"><strong>@{friend.username}</strong><TrustBadges compact verified={friend.verified} admin={friend.admin}/></span>
      </button>):<p>{friends.length?accountMessage('fiNoMatchingFriends','No matching friends.'):accountMessage('fiNoFriends','No friends available.')}</p>}</div>}
      <button className="xc-button xc-secondary" onClick={()=>setThumbnailAction(null)}>{accountMessage('cancel','Cancel')}</button>
    </dialog>}
    {viewPhoto&&photoItems.some(file=>file.id===viewPhoto)&&<dialog ref={photoDialog} className="xc-photo-viewer" data-immersive={immersive} tabIndex={-1} aria-label={accountMessage('fiPhotoPreview','Photo preview')} onCancel={event=>{event.preventDefault();if(photoAction)setPhotoAction(null);else if(immersive)setImmersive(false);else setViewPhoto(null);}} onKeyDown={event=>{if(!photoAction&&(event.key==='ArrowLeft'||event.key==='ArrowRight')){event.preventDefault();scrollPhoto(photoIndex+(event.key==='ArrowLeft'?-1:1));}}}>
      <header className="xc-photo-header"><button className="xc-photo-control" aria-label={accountMessage('shBack','Back')} onClick={()=>setViewPhoto(null)}><ChevronLeft/></button><div className="xc-photo-heading"><strong title={currentPhoto?.name}>{currentPhoto?.name}</strong>{photoDetails.shootTime&&<small>{photoDetails.shootTime}</small>}{photoDetails.location&&<small>{photoDetails.location}</small>}</div>{offline?<span/>:<button className="xc-photo-control" aria-label={accountMessage('fiPhotoOptions','Photo options')} onClick={()=>setPhotoAction(photoAction?'menu'===photoAction?null:'menu':'menu')}><Ellipsis/></button>}</header>
      <div className="xc-photo-carousel-wrap">
        <div ref={photoTrack} className="xc-photo-carousel" onScroll={()=>{clearTimeout(photoScrollTimer.current);photoScrollTimer.current=setTimeout(()=>{const track=photoTrack.current;if(!track)return;const item=photoItems[Math.round(track.scrollLeft/track.clientWidth)];if(item){setViewPhoto(item.id);}},100);}}>
          {photoItems.map((file,index)=><div key={file.id} className="xc-photo-slide" aria-hidden={index!==photoIndex}>{Math.abs(index-photoIndex)<=1&&(offline?
            index===photoIndex&&offlineOwner?<SavedPhoto key={file.id+file.sha256} owner={offlineOwner} file={file} folder={folder} immersive={immersive} toggle={toggleImmersive}/>:savedThumbnail(file)
            :index===photoIndex&&isVideo(file.name)?<MediaPlayer
          key={file.id}
          id={file.id}
          name={file.name}
          libraryId={folder??undefined}
          allowExternalMedia={!!(
            folder&&state&&
            !state.breadcrumbs.some(item=>item.secure||item.hidden)
          )}
          cache={photoViewerCache} paused={!!photoAction} immersive={immersive} onToggleChrome={toggleImmersive} onTime={setMediaTime} onDuration={setMediaDuration}/>:<button type="button" className="xc-photo-media-surface" tabIndex={index===photoIndex?0:-1} aria-label={immersive?accountMessage('fiShowControls','Show preview controls'):accountMessage('fiHideControls','Hide preview controls')} onClick={toggleImmersive}><PhotoPreview
      id={file.id}
      name={file.name}
      full={!isGif(file.name)||index===photoIndex}
      cache={photoViewerCache}
      reportDetails={index===photoIndex}
      onDetails={setPhotoDetails}
    /></button>)}</div>)}
        </div>
        <button type="button" className="xc-photo-edge xc-photo-left" aria-label={accountMessage('lvPrevious','Previous')} disabled={photoIndex<=0} onClick={()=>scrollPhoto(photoIndex-1)}><ChevronLeft size={28}/></button>
        <button type="button" className="xc-photo-edge xc-photo-right" aria-label={accountMessage('lvNext','Next')} disabled={photoIndex>=photoItems.length-1} onClick={()=>scrollPhoto(photoIndex+1)}><ChevronRight size={28}/></button>
      </div>
      <div ref={photoStrip} className="xc-photo-strip">{photoItems.map((file,i)=><button key={file.id} aria-label={accountMessage('fiViewName','View {name}').replace('{name}',()=>file.name)} aria-current={i===photoIndex} onClick={()=>scrollPhoto(i)}>{offline?savedThumbnail(file):<PhotoPreview id={file.id} name={file.name} cache={tiles}/>}</button>)}</div>
      <footer className="xc-photo-footer">
        <button className="xc-photo-control" aria-label={accountMessage('fiShareOriginal','Share original')} onClick={()=>{const file=currentPhoto;if(!file)return;
          if(offline){
            if(!offlineOwner)return;
            void offlineFileSource(offlineOwner,folder,file.id).then(source=>{
              if(!source)throw Error();
              try{
                if(source.sha256!==file.sha256||source.expires<=Date.now())throw Error();
                const link=document.createElement('a');link.href=source.url;link.download=file.name;link.click();
              }finally{setTimeout(source.dispose,1000);}
            }).catch(()=>setPhotoError(accountMessage('fiExportFailed','Could not export this file.')));
            return;
          }
          void (async()=>{if(navigator.share&&file.size<=32*1024*1024){const response=await fetch('/account/files/'+file.id,{credentials:'same-origin',cache:'no-store'});if(!response.ok)throw Error(accountMessage('fiPhotoUnavailable','Photo unavailable.'));const original=new globalThis.File([await response.blob()],file.name);if(navigator.canShare?.({files:[original]})){await navigator.share({files:[original]});return;}}window.location.assign('/account/files/'+file.id);})().catch(error=>{if(error.name!=='AbortError')setPhotoError(notice(error));});}}><Share2/></button>
        {photoLibrary&&<button className="xc-photo-control xc-photo-favorite" disabled={offline||photoBusy} onClick={()=>void photoMutation({favorite:!currentPhoto?.favorite})}>{currentPhoto?.favorite?<StarOff/>:<Star/>}{currentPhoto?.favorite?accountMessage('fiUnfavorite','Unfavorite'):accountMessage('lvFavorite','Favorite')}</button>}
        {offline?<span/>:<button className="xc-photo-control xc-photo-danger" aria-label={accountMessage('fiDeletePhoto','Delete photo')} onClick={()=>setPhotoAction('delete')}><Trash2/></button>}
      </footer>
      {!offline&&photoAction&&photoAction!=='edit'&&<div className="xc-photo-actions-panel" aria-label={accountMessage('fiPhotoActions','Photo actions')}>
        {photoAction==='menu'?<>{currentPhoto&&downloadsAllowed&&<button disabled={!!downloads.progress} onClick={()=>{setPhotoAction(null);void (localCopy(currentPhoto)?downloads.remove(currentPhoto.id):downloads.download([currentPhoto.id]));}}><Download/>{localCopy(currentPhoto)?accountMessage('lvRemoveLocal','Remove local download'):accountMessage('lvKeepDownloaded','Keep downloaded')}</button>}<button disabled={!!currentPhoto&&isVideo(currentPhoto.name)&&!mediaDuration} onClick={()=>setPhotoAction('edit')}><Pencil/>{accountMessage('fiEditMedia','Edit media')}</button>{currentPhoto&&isVideo(currentPhoto.name)&&<button disabled={!mediaDuration||photoBusy} onClick={()=>saveMedia({kind:'frame',time:mediaTime})}>{accountMessage('fiExportFrame','Export current frame')}</button>}<button onClick={()=>{setPhotoName(currentPhoto?.name??'');setPhotoAction('rename');}}><Pencil/>{accountMessage('lvRename','Rename')}</button><button onClick={()=>{setPhotoTarget(folder??'');setPhotoAction('move');void api('files/destinations').then(r=>setDestinations(r.folders)).catch(e=>setPhotoError(notice(e)));}}><FolderInput/>{accountMessage('lvMove','Move')}</button>{!insideSecure&&<button onClick={()=>{setFriends([]);setPhotoAction('friend');void api('friends').then(r=>setFriends(r.friends)).catch(e=>setPhotoError(notice(e)));}}><UserRound/>{accountMessage('fiShareWithFriend','Share with friend')}</button>}<button onClick={()=>setPhotoAction('delete')}><Trash2/>{accountMessage('naDelete','Delete')}</button></>:
        photoAction==='rename'?<><label>{accountMessage('lvFileName','File name')}<input value={photoName} onChange={e=>setPhotoName(e.target.value)}/></label><button disabled={photoBusy||!photoName.trim()} onClick={()=>void photoMutation({name:photoName.trim()})}><Check/>{accountMessage('lvSave','Save')}</button></>:
        photoAction==='move'?<DestinationPicker
          folders={destinations}
          items={[{id:currentPhoto?.id,libraryKind:'photos'}]}
          current={folder}
          busy={photoBusy}
          onConfirm={target=>void photoMutation({folder:target},true)}
        />:
        photoAction==='friend'?<div className="xc-share-friend-list">{friendSearch}{matchingFriends.length?matchingFriends.map(friend=><button key={friend.id} disabled={photoBusy} onClick={()=>void photoMutation({friend:friend.id},false,'friend')}><span className="xc-avatar">{friend.avatar?<img src={friend.avatar} alt=""/>:<UserRound size={16}/>}</span>@{friend.username}</button>):<p>{friends.length?accountMessage('fiNoMatchingFriends','No matching friends.'):accountMessage('fiNoFriends','No friends available.')}</p>}</div>:
        <><p>{accountMessage('fiDeletePhotoConfirm','Delete this photo permanently?')}</p><button className="xc-photo-danger" disabled={photoBusy} onClick={()=>void photoMutation({},true,'DELETE')}><Trash2/>{accountMessage('naDelete','Delete')}</button></>}
        <button onClick={()=>setPhotoAction(null)}><X/>{accountMessage('cancel','Cancel')}</button>
      </div>}
      {!offline&&photoAction==='edit'&&currentPhoto&&<MediaEditor id={currentPhoto.id} duration={mediaDuration} video={isVideo(currentPhoto.name)} busy={photoBusy} onSave={saveMedia} onCancel={()=>setPhotoAction(null)} onExportFrame={time=>void saveMedia({kind:'frame',time})}/>}
      {photoError&&<p className="xc-photo-error" role="alert">{photoError}</p>}
    </dialog>}
    {protection&&<SecureFolderDialog key={protection.kind+('folder' in protection?protection.folder:'')} task={protection}
      complete={finishProtection} cancel={()=>{const blocked=protection.kind==='unlock';setProtection(null);if(blocked)goTo(null);}}/>}
    {moving&&<dialog className="xc-intro xc-release-dialog" ref={moveDialog} aria-labelledby="move-heading" onCancel={event=>{event.preventDefault();setMoving(null);}}>
      <h2 id="move-heading">{accountMessage('lvMoveName','Move {name}').replace('{name}',()=>moving.name)}</h2>
      <DestinationPicker
        folders={destinations}
        items={[destinationFile(
          moving.folder?moving:
            state?.files.find(file=>file.id===moving.id)??moving,
          folderKind
        )]}
        current={folder}
        busy={busy}
        onConfirm={target=>{
          move(moving,target);
          setMoving(null);
        }}
        onCancel={()=>setMoving(null)}
      />
    </dialog>}
    {status && <p role="status">{status}</p>}
  </section>;
}

type AdminApp=ReviewedRegistration&{icon?:string|null;id:string;name:string;status:string;callback:string;developerName?:string;repository?:string;verified:boolean;administration?:boolean};
type AdminDeveloper={owner:string;name:string;status:string;githubProfile?:string};
function AdminContent() {
  const confirm=useConfirmDialog();
  const [apps,setApps]=useState<AdminApp[]>([]);
  const [developers,setDevelopers]=useState<AdminDeveloper[]>([]);
  const [inventoryReady,setInventoryReady]=useState(false);
  const registered=apps.filter(app=>app.status!=='revoked');
  const appPage=useListPage(registered.length);
  const developerPage=useListPage(developers.length);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  async function refresh(){
    const inventory=await api('admin/apps');setApps(inventory.apps);setDevelopers(inventory.developers);setInventoryReady(true);
  }
  useEffect(()=>{void refresh().catch(error=>setStatus(notice(error)));},[]);
  function save(path:string,value:object,success:string){
    setStatus('');setBusy(true);
    void api(path,value).then(refresh).then(()=>{setStatus(success);})
      .catch(error=>setStatus(notice(error))).finally(()=>setBusy(false));
  }
  return <>
    {!inventoryReady&&!status&&<Skeleton label={accountMessage('uiLoadingDeveloperInventory',"Loading developer inventory")}/>}
    <AdminSearch/>
    <AdminAccounts/>
    <AdminUsernameChanges refreshAccounts={refresh}/>
    <AdminSupport/>
    <AdminStorageDefaults/>
    <AdminStorageVolumes/>
    <section className="xc-card xc-pad"><div className="xc-row-head"><BadgeCheck size={21}/><h2>{accountMessage('uiDeveloperVerification',"Developer verification")}</h2></div>
      {developers.length===0&&<p className="xc-empty">{accountMessage('uiNoDeveloperReviews',"No developer reviews.")}</p>}
      {developers.slice(developerPage.start,developerPage.end).map(developer=><div className="xc-list-row xc-permission-row" key={developer.owner}>
        <div><strong>{developer.name}</strong><p>{developer.status==='verified'?accountMessage('uiVerified',"Verified"):developer.status==='requested'?accountMessage('uiReviewRequested',"Review requested"):accountMessage('uiUnverified',"Unverified")}</p>
          {developer.githubProfile&&<a href={developer.githubProfile} target="_blank" rel="noreferrer">{accountMessage('uiReviewGitHubProfile',"Review GitHub profile")}</a>}</div>
        <IconAction label={developer.status==='verified'?accountMessage('uiRemoveVerification',"Remove verification"):accountMessage('auVerifyDeveloper',"Verify developer")} disabled={busy} onClick={()=>
          save('admin/apps',{type:'developer',id:developer.owner,verified:developer.status!=='verified'},'Developer verification updated.')}><BadgeCheck size={20}/></IconAction>
      </div>)}
      <ListPages state={developerPage} label={accountMessage('uiDevelopers',"Developers")}/>
    </section>
    <section className="xc-card xc-pad"><div className="xc-row-head"><BadgeCheck size={21}/><h2>{accountMessage('dpRegisteredApps',"Registered apps")}</h2></div>
      {apps.length===0&&<p className="xc-empty">{accountMessage('uiNoRegisteredDeveloperApps',"No registered developer apps.")}</p>}
      {registered.slice(appPage.start,appPage.end).map(app=><div className="xc-list-row xc-permission-row" key={app.id}>
        <div className="xc-row-head"><AppIcon icon={app.icon}/><div><strong className="xc-identity-label">{app.name}<TrustBadges compact kind="app" verified={app.verified}/></strong><p>{app.developerName??accountMessage('uiDeveloperRole','Developer')} · {app.status}</p>
          <p>{new URL(app.callback).hostname}</p>{app.repository&&<a href={app.repository} rel="noreferrer" target="_blank">{accountMessage('uiReviewRepository',"Review repository")}</a>}</div></div>
        <div className="xc-actions xc-registration-actions">{app.status==='active'&&app.verified&&<a className="xc-button xc-secondary" href={'/developer/storage/'+app.id+'?from=admin'}><Database size={17}/> {accountMessage('dpManageStorage',"Manage app storage")}</a>}
        {!app.local&&app.status==='active'&&(app.verified||app.administration)&&<IconAction
          label={app.administration?accountMessage('uiRemoveAdministrationAppTrust',"Remove Administration app trust"):accountMessage('uiEnableAdministrationApp',"Enable Administration app")} disabled={busy}
          onClick={async()=>{
            const label=app.administration?'Remove Administration app trust':'Enable Administration app';
            if(await confirm(label+'?',label,accountMessage('uiTrustedAppsHint','Users must separately approve account access. Trusted apps can request storage totals and manage public profile visibility and optional linked permissions.'),!!app.administration)){
              save('admin/apps',{type:'administration',id:app.id,verified:!app.administration},'Administration app trust updated.');
            }
          }}><Shield size={20}/></IconAction>}
        <CallbackApproval app={app} disabled={busy} save={body=>save('admin/apps',body,'Callback approval updated.')}/>
        {app.status!=='revoked'&&<IconAction label={app.verified?accountMessage('uiRemoveVerification',"Remove verification"):accountMessage('auVerifyApp',"Verify app")} disabled={busy}
          onClick={()=>save('admin/apps',{type:'app',id:app.id,verified:!app.verified},'App verification updated.')}><BadgeCheck size={20}/></IconAction>}</div>
      </div>)}
      <ListPages state={appPage} label={accountMessage('dpRegisteredApps',"Registered apps")}/>
    </section>
    {status&&<p className="xc-notice" role="status">{status}</p>}
  </>;
}

export function ConnectedApps() {
  const confirmAction=useConfirmDialog();
  const [apps,setApps]=useState<{client:string;label:string;updated:number;icon?:string;verified?:boolean}[]|null>(null);
  const page=useListPage(apps?.length??0);
  const [status,setStatus]=useState('');
  const [confirm,setConfirm]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    const cancel=previewDashboardReads(['connected-apps'],([data])=>setApps(data.apps));
    void api('connected-apps').then(data=>setApps(data.apps)).catch(error=>setStatus(notice(error))).finally(cancel);
    return cancel;
  },[]);
  return <div className="xc-pad">
    <h2>{accountMessage('caTitle','Authorized apps')}</h2>
    {!apps&&!status&&<Skeleton card={false} label={accountMessage('caLoading','Loading connected apps')}/>}
    {apps?.length===0 && <div className="xc-empty">{accountMessage('caEmpty','No apps have been authorized yet.')}</div>}
    {apps?.slice(page.start,page.end).map(item=><div className="xc-list-row" key={item.client}><div className="xc-row-head"><AppIcon key={item.icon} icon={item.icon}/><div><strong className="xc-identity-label">{item.label}<TrustBadges compact kind="app" verified={item.verified}/></strong><p>{accountMessage('caLastAuthorized','Last authorized {date}').replace('{date}',date(item.updated))}</p></div></div>
      <div className="xc-actions"><a href={'/permissions/'+encodeURIComponent(item.client)}>{accountMessage('caManageData','Manage data access')}</a>
        <a className="xc-button xc-secondary" href={'/apps/'+encodeURIComponent(item.client)+'/backups'}>{accountMessage('caBackups','Backups')}</a>
        {confirm===item.client?<><span>{accountMessage('caUnlinkWarning','This ends the app’s access and permanently deletes the copies it saved in your X-Center ID account.')}</span><button className="xc-button xc-secondary" disabled={busy} onClick={()=>{
          setBusy(true);
          void api('connected-apps/unlink',{client:item.client}).then(()=>{
            setApps(previous=>previous?.filter(app=>app.client!==item.client)??null);
            setConfirm('');setStatus(accountMessage('caUnlinked','App unlinked.'));
          }).catch(error=>setStatus(notice(error))).finally(()=>setBusy(false));
        }}>{accountMessage('caConfirmUnlink','Confirm unlink')}</button><button className="xc-button xc-secondary" disabled={busy} onClick={()=>setConfirm('')}>{accountMessage('cancel','Cancel')}</button></>
          :<button className="xc-button xc-secondary" disabled={busy} onClick={()=>setConfirm(item.client)}>{accountMessage('caUnlink','Unlink app')}</button>}
      </div></div>)}
    <ListPages state={page} label={accountMessage('caTitle',"Authorized apps")}/>
    {!!apps?.length&&<button type="button" className="xc-button xc-secondary" disabled={busy} onClick={async()=>{
      if(busy||!await confirmAction(accountMessage('caSignOutTitle','Sign out of all connected apps?'),accountMessage('shSignOut','Sign out'),accountMessage('caSignOutBody','Your links, permissions and stored data are kept. Apps may ask you to sign in again.'),false))return;
      setBusy(true);
      setStatus('');
      try{
        if(!(await api('session/access')).confirmed)await confirmIdentity();
        await api('connected-apps/sign-out',{});
        setStatus(accountMessage('caSignedOut','Connected app access ended.'));
      }catch(error){setStatus(notice(error));}
      finally{setBusy(false);}
    }}>{accountMessage('caSignOutAll','Sign out of connected apps')}</button>}
    {status&&<p role="status">{status}</p>}
  </div>;
}

export function AdminPage(){
  const [authorized,setAuthorized]=useState(false);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState('');
  useEffect(()=>{void api('admin/access').then(result=>setAuthorized(result.authorized)).catch(error=>setError(localizedProblem(error.message))).finally(()=>setLoading(false));},[]);
  if(loading)return <Skeleton label={accountMessage('uiCheckingAdministratorAccess',"Checking administrator access")}/>;
  return authorized?(/^\/admin\/users\//.test(location.pathname)?<AdminAccounts/>:<AdminContent/>):<><Reauthenticate complete={()=>setAuthorized(true)}/>{error&&<p role="alert">{error}</p>}</>;
}
