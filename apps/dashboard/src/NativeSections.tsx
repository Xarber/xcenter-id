import {photoTileEdge} from './preview-window';
import {NativePreviewGroup, NativePreviewButton, NearScreen} from './NativePreviewGroup';
import {uploadOfficeCopy,type SaveOfficeCopy} from './office-copy';
import {visibleFiles,viewerQueue} from './photo-queue';
import {scheduleOfflineExpiry} from './offline-file-index';
import {localPreviewFile,hasNativeOfflineStore,nativeUploadStore,type DeviceOfflineTrack} from './native-offline-music';
import {LocalMailDrafts,useLocalMailDrafts} from './LocalMailDrafts';
import DownloadMark from './DownloadMark';
import SavedThumbnail from './SavedThumbnail';
import {renderedMime} from './saved-preview';
import TrackedItems from './TrackedItems';
import {useCallback,useMemo} from 'react';
import {saveThroughOutage} from './native-save-fallback';
import {useNativeOfflineViewer} from './native-offline-viewer';
import {localPreview} from './local-preview';
import LocalFilePreview from './LocalFilePreview';
import {enqueue} from './pending-uploads';
import {offlineFilesPage,ordinaryOfflineDirectory,protectionRevision,updateDirectoryIndex} from './offline-file-index';
import {exportNativeOfflineFile,saveNativeFileIndex,readNativeFileIndex} from './native-offline-music';
import {useNativeFileDownloads} from './use-native-file-downloads';
import type {FileViewMemory} from './file-view-memory';
import DavContactLink from './DavContactLink';
import FriendContactLink from './FriendContactLink';
import {
  nativeCallbackURL,
  parseNativeCallback,
  defaultCallbackScheme,
  publicCallbackScheme,
  type NativeCallbackScheme
} from './native-callback';
import {bookmark,resumeFile,type PreviewBookmark} from './preview-continuity';
import type {LibraryPreviewArgs,NativeLibraryEntry} from './LibraryViewer';
import MediaPlayer from './MediaPlayer';
import MediaEditor from './MediaEditor';
import LibraryViewer from './LibraryViewer';
import {Image as AnimatedMediaImage} from 'expo-image';
import {isVideo,isGif,durationLabel,isLibraryKind,libraryLabel,libraryLabelInline,type LibraryKind,type MediaEdit} from './media-library';
import {useFileSelection,selectionPath,type SelectionItem} from './file-selection';
import NativeActionButton from './NativeActionButton';
import NativeFileToolbar from './NativeFileToolbar';
import NativeShareRecipients from './NativeShareRecipients';
import {fileActions} from './file-toolbar';
import NativeFileDrop from './NativeFileDrop';
import {loadPhotoPreview,rememberPhoto,type PhotoCache} from './photo-preview';
import type {NativeDetail} from './native-navigation';
import ApplicationStorage from './ApplicationStorage';
import AdminStorageDefaults from './AdminStorageDefaults';
import AccountActivity from './AccountActivity';
import NativeProtectionControl from './NativeProtectionControl';
import AdminSearch from './AdminSearch';
import ListPages from './ListPages';
import {useListPage} from './list-page';
import {useDialog} from './dialog-model';
import type {useFileTransfers} from './file-transfers';
import {destinationFile,type FolderDestination} from './file-destinations';
import DestinationPicker from './DestinationPicker';
import type { AppFileContainer as Container } from './account-file-containers';
import NativeAdminInventory from './NativeAdminInventory';
import { Surface, SurfaceTitle, SymbolTile, type DashboardTheme } from './native-surfaces';
import CopyButton from './CopyButton';
import DeviceSignIn,{NativeDeviceReview} from './DeviceSignIn';
import LinkedAppPermissions from './LinkedAppPermissions';
import TrustBadges from './TrustBadges';
import MailClients from './MailClients';
import {portraitSource} from './saved-account';
import AppIcon from './AppIcon';
import PublicProfile from './PublicProfile';
import IncomingEmail from './IncomingEmail';
import NativeAdminUsers from './NativeAdminUsers';
import NativeSupport from './NativeSupport';
import type { SupportMessage, SupportRequest, UsernameRequest } from './support-model';
import {accountMessage,accountLocale,formatAccountMessage,localizedProblem} from './account-locale';
import {useFriendList} from './use-friend-list';
import {DirectorySearch} from './DirectoryToolbar';
import {friendView,readFriendDirectory,placeLabel,type ShareablePlace} from './friends-model';
import { Ionicons } from '@expo/vector-icons';
import { accountGreeting, accountShortcuts, accountStatus } from './account-overview';
import BirthdayPicker from './BirthdayPicker';
import NativeMailActions from './NativeMailActions';
import {mailboxLabel,mailSelection,type MailSummary,type MailDetail,type MailFolder,type MailChange,type MailboxResult,type PrivateAddress} from './mail-message';
import { pickDocumentAsync, pickDocumentsAsync, droppedTransfer, nativePhotoRendition, pickPhotosAsync, pickProfilePhoto, shareDownload, type ProfilePhotoSource } from './native-files';
import { openAuthSessionAsync } from 'expo-web-browser';
import { ActionSheetIOS, AppState, FlatList, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, Share, ScrollView, StyleSheet, StatusBar, Switch, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Animated, { FadeIn, ReduceMotion, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AccountRequestError, accountHost, currentNativeSession, nativeRequest, nativeReauthenticate, cleanupNativePasskeys } from './native-account';
import { formatBytes, storageCategories } from './storage-summary';
import type { Account } from './web-account';
import DeveloperPortal from './DeveloperPortal';

type Device = {id:string;label:string;created:number;current:boolean};
type ConnectedApp = {client:string;label:string;icon?:string|null;verified?:boolean;description?:string};
type Entry = {sha256?:string;libraryKind?:LibraryKind;favorite?:boolean;kind?:LibraryKind;convertError?:string;id:string;name:string;size:number;secure?:boolean;hidden?:boolean;method?:'pin'|'passkey'};
type Files = {appContainers?:Container[];secureFolders?:boolean;folders:Entry[];files:Entry[];breadcrumbs:Entry[];categories:Record<string,number>;used:number;limit:number};
type Grant = {source:string;destination:string;expires:number};
type SampleGrant = {source:string;destination:string;sourceName:string;app:string;shared:boolean;expires:number|null};
type App = {client:string;name:string};
type Theme = DashboardTheme;
export type NativeSection = 'mail-clients'|'dashboard'|'profile'|'devices'|'device-signin'|'security'|'apps'|'developer'|'permissions'|'storage'|'files'|'friends'|'items'|'mail'|'support'|'admin';

export type NativeSectionsProps = {
  onConnectionLost?:()=>Promise<void>;
  offline?:boolean;
  section:NativeSection;
  token:string;
  account:Account;
  colors:Theme;
  reload:()=>Promise<void>;
  expired:()=>void;
  passkeys:()=>void;
  permissionClient:string;
  detail?:NativeDetail;
  active?:boolean;
  openDetail?:(detail:NativeDetail)=>void;
  closeDetail?:()=>void;
  fileNavigation?:{
    folder:string|null;
    viewMemory?:FileViewMemory;
    resume?:PreviewBookmark;
    consumeResume?:()=>void;
    rememberPhoto?:(anchor?:PreviewBookmark)=>void;
    openFolder:(
      id:string|null,
      name?:string,
      ordinary?:boolean
    )=>void;
    openContainer:(app:Container)=>void;
    openPreview?:(args:LibraryPreviewArgs)=>void;
    onVideoSessionStart?:()=>void;
    transfers:ReturnType<typeof useFileTransfers>;
    active:boolean;
    refreshRevision:number;
  };
  navigate:(id:NativeSection,client?:string)=>void;
};

const message = (error:unknown)=>error instanceof Error?localizedProblem(error.message):localizedProblem('Could not complete the request.');
const date=(timestamp:number)=>new Date(timestamp).toLocaleDateString();
const mailEntrance=FadeIn.duration(180).reduceMotion(ReduceMotion.System);

function MailScreen({colors,close,children}:{colors:Theme;close:()=>void;children:ReactNode}) {
  return <Modal animationType="none" onRequestClose={close}>
    <SafeAreaProvider>
      <SafeAreaView style={[styles.mailScreen,{backgroundColor:colors.background}]}>
        <KeyboardAvoidingView style={styles.mailScreen} behavior={Platform.OS==='ios'?'padding':undefined}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.mailContent}>
            <Animated.View entering={mailEntrance} accessibilityViewIsModal style={styles.card}>
              {children}
            </Animated.View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  </Modal>;
}

const emptyFriendView=friendView();

export default function NativeSections({ section,onConnectionLost,token,account,colors,reload,expired,passkeys,navigate,permissionClient,fileNavigation,detail,active=true,offline=false,openDetail,closeDetail }:NativeSectionsProps) {
  const showDialog=useDialog();
  const compactFiles=useWindowDimensions().width<650;
  const [tileWidth,setTileWidth]=useState(0);
  const photoEdge=photoTileEdge(tileWidth,compactFiles);
  const gridProps={onLayout:({nativeEvent}:{nativeEvent:{layout:{width:number}}})=>setTileWidth(nativeEvent.layout.width),
    style:{flexDirection:'row' as const,flexWrap:'wrap' as const,gap:3,marginTop:8}};
  const editingProfile=!account.profile||detail?.kind==='profile-edit';
  const mailId=detail?.kind==='mail-message'?detail.id:null;
  const supportId=detail?.kind==='admin-support'?detail.id:null;
  const openAdminStorage=(id:string)=>openDetail?.({kind:'app-storage',id,admin:true});
  const [supportSubject,setSupportSubject]=useState('');
  const [supportText,setSupportText]=useState('');
  const portrait=(section==='dashboard'||section==='profile')&&account.profile?.hasPicture
    ?portraitSource(account.profile.avatar,accountHost,token,!!offline):undefined;
  const [heroPhotoFailed,setHeroPhotoFailed]=useState(false);
  const [adminAuthorized,setAdminAuthorized]=useState(false);
  const [newUsername,setNewUsername]=useState('');
  const [usernameRequest,setUsernameRequest]=useState<UsernameRequest|null>(null);
  const [usernameRequests,setUsernameRequests]=useState<UsernameRequest[]>([]);
  const [requests,setRequests]=useState<SupportRequest[]>([]);
  const supportPage=useListPage(requests.length);

  const [request,setRequest]=useState<{id:string;message:SupportMessage}|null>(null);
  const [devices,setDevices]=useState<Device[]>([]);
  const [apps,setApps]=useState<ConnectedApp[]>([]);
  const [appsReady,setAppsReady]=useState(false);
  const [grants,setGrants]=useState<Grant[]>([]);
  const [sampleGrants,setSampleGrants]=useState<SampleGrant[]>([]);
  const [published,setPublished]=useState<App[]>([]);
  const [source,setSource]=useState('');
  const [destination,setDestination]=useState('');
  const [messages,setMessages]=useState<MailSummary[]>([]);
  const [mailFolders,setMailFolders]=useState<MailFolder[]>([]);
  const [mailFolder,setMailFolder]=useState('INBOX');
  const [mailFilter,setMailFilter]=useState('all');
  const [mailSort,setMailSort]=useState('newest');
  const [mailSearch,setMailSearch]=useState('');
  const [mailQuery,setMailQuery]=useState('');
  const [mailOffset,setMailOffset]=useState(0);
  const [mailNext,setMailNext]=useState<number|null>(null);
  const [mailTotal,setMailTotal]=useState(0);
  const [mailLoading,setMailLoading]=useState(false);
  const [mailFolderEdit,setMailFolderEdit]=useState<'create'|'rename'|null>(null);
  const [mailFolderName,setMailFolderName]=useState('');
  const [draftId,setDraftId]=useState('');
  const [selectingMail,setSelectingMail]=useState(false);
  const [selectedMail,setSelectedMail]=useState<string[]>([]);
  useEffect(()=>{
    setSelectedMail([]);
    if(offline)setSelectingMail(false);
  },[mailQuery,mailFilter,mailSort,mailFolder,mailOffset,offline]);
  const [premiumAliases,setPremiumAliases]=useState(false);const [aliasName,setAliasName]=useState('');const [creatingAlias,setCreatingAlias]=useState(false);
  const [aliases,setAliases]=useState<PrivateAddress[]>([]);
  const [openMail,setOpenMail]=useState<{id:string;message:MailDetail}|null>(null);
  const [inviteMode,setInviteMode]=useState<'create'|'accept'|null>(null);
  const [friendUsername,setFriendUsername]=useState('');
  const [directory,showDirectory]=useState<ReturnType<typeof friendView>>();
  const {friends,incoming,outgoing,requests:friendRequests,records:recordIndex}=directory??emptyFriendView;
  const friendList=useFriendList(friends);
  const incomingPage=useListPage(incoming.length),outgoingPage=useListPage(outgoing.length);
  const [places,setPlaces]=useState<ShareablePlace[]>([]);
  const publisher=detail?.kind==='friend-source'?detail.id:'';
  const [placeCursor,setPlaceCursor]=useState<string|null>(null);
  const [placeSelection,setPlaceSelection]=useState('');
  const [invite,setInvite]=useState('');
  const [friendCode,setFriendCode]=useState('');
  const [localItem,setLocalItem]=useState<{track:import('./native-offline-music').DeviceOfflineTrack;mime:string}>();
  const closeLocal=useCallback(()=>setLocalItem(undefined),[]);
  useEffect(closeLocal,[closeLocal,token,offline,section,active,fileNavigation?.folder,fileNavigation?.active]);
  const [files,setFiles]=useState<Files|null>(null);
  const acceptedListing=useRef<Files|null>(null);
  const folder=fileNavigation?.folder??null;
  const downloadsAllowed=section==='files'&&!!account.id&&!!files&&
    (folder===null||files.breadcrumbs.at(-1)?.id===folder)&&
    !files.breadcrumbs.some(item=>item.secure||item.hidden);
  // A new listing, inactive stack, session change or loss of access drops
  // the in-memory tile window. Protected folders never enter this cache.
  const tileCache=useMemo<PhotoViewerCache|undefined>(()=>
    active&&fileNavigation?.active&&!offline&&downloadsAllowed&&files?.breadcrumbs.at(-1)?.kind==='photos'?
      Object.assign(new Map<string,CachedPhotoRendition>(),{tiles:true as const}):undefined,
    [active,fileNavigation?.active,offline,downloadsAllowed,files,account.id,token,folder]);
  useEffect(()=>()=>tileCache?.clear(),[tileCache]);
  // Offline, the online viewer reads the verified downloads in this folder.
  const viewerFiles=useMemo(()=>{
    const container=files?.breadcrumbs.at(-1)?.kind;
    return new Map((files?.files??[]).map(file=>[file.id,{name:file.name,sha256:file.sha256,
      kind:isLibraryKind(file.libraryKind)?file.libraryKind:isLibraryKind(container)?container:undefined}]));
  },[files]);
  const downloads=useNativeFileDownloads(account.id??'',token,folder,downloadsAllowed,
    files?.breadcrumbs.at(-1)?.kind==='music'?'music':'file',report,viewerFiles);
  const savedViewer=useNativeOfflineViewer(token,downloadsAllowed?account.id:undefined,downloads.track,viewerFiles,
    files?.breadcrumbs.at(-1)?.kind,folder);

  const offlineViewer=offline?savedViewer:undefined;
  const selection=useFileSelection(token+':'+section+':'+(folder??''));
  const [thumbnailAction,setThumbnailAction]=useState<{item:Entry;action:'rename'|'share'}|null>(null);
  const [thumbnailName,setThumbnailName]=useState('');
  const [bulkAction,setBulkAction]=useState<'move'|'share'|null>(null);
  useEffect(()=>{
    if(offline){
      setBulkAction(null);
      setThumbnailAction(null);
      selection.cancel();
    }
  },[offline]);

  const visibleFolder=useRef(folder);
  visibleFolder.current=folder;
  const listingEpoch=useRef(0);
  const [readingFiles,setReadingFiles]=useState(false);
  async function refreshFiles(){
    const target=visibleFolder.current;
    const epoch=++listingEpoch.current;
    const protection=protectionRevision();
    let pending=true;
    setReadingFiles(!offline);
    if(!offline&&account.id&&section==='files'&&!files){
      void readNativeFileIndex(account.id,token,target).then(saved=>{
        if(saved&&pending&&protection===protectionRevision()&&epoch===listingEpoch.current&&visibleFolder.current===target){
          const cached=offlineFilesPage(saved) as Files;
          setFiles(cached);
        }
      }).catch(()=>{});
    }
    try{
      const next=await api('files'+(target?'?folder='+encodeURIComponent(target):''));
      if(epoch!==listingEpoch.current)return;
      if(visibleFolder.current===target){
        acceptedListing.current=next;
        setFiles(next);
        if(section==='files'&&account.id&&!offline){
          const owner=account.id;
          for(const row of next.folders){
            if(row.secure||row.hidden)void import('./native-offline-music').then(cache=>
              cache.forgetProtectedNativeFolder(owner,token,row.id)).catch(()=>{});
          }
          const index=ordinaryOfflineDirectory(target,next);
          if(!index&&target)void import('./native-offline-music').then(cache=>
            cache.forgetProtectedNativeFolder(owner,token,target)).catch(()=>{});
          if(index&&protection===protectionRevision())void updateDirectoryIndex(()=>saveNativeFileIndex(owner,token,index)).catch(()=>{});
        }
      }
    }catch(error){
      if(epoch!==listingEpoch.current)return;
      const owner=account.id;
      if(target&&owner&&!offline&&error instanceof AccountRequestError&&[403,404,423].includes(error.status))
        void import('./native-offline-music').then(cache=>cache.forgetProtectedNativeFolder(owner,token,target)).catch(()=>{});
      if(visibleFolder.current===target&&(offline||error instanceof AccountRequestError&&[403,404,423].includes(error.status)))setFiles(null);
      throw error;
    }finally{pending=false;if(epoch===listingEpoch.current)setReadingFiles(false);}
  }
  const [pinRequest,setPinRequest]=useState<{item?:Entry;create?:string;folderKind?:LibraryKind;configure?:boolean;after?:()=>void}|null>(null);
  const [folderEdit,setFolderEdit]=useState<{action:'menu'|'hide'|'rename';item:Entry}|null>(null);
  const [folderEditValue,setFolderEditValue]=useState('');
  const [folderPin,setFolderPin]=useState('');
  const [pinError,setPinError]=useState('');
  const [pinBusy,setPinBusy]=useState(false);
  const [folderName,setFolderName]=useState('');
  const [creatingFolder,setCreatingFolder]=useState(false);
  const [creatingSecureFolder,setCreatingSecureFolder]=useState(false);
  const [creatingPhotos,setCreatingPhotos]=useState(false);
  const [selectedPhoto,setSelectedPhoto]=useState<string|null>(null);
  const [favoritesOnly,setFavoritesOnly]=useState(()=>fileNavigation?.viewMemory?.get(folder)?.favoritesOnly??false);
  const privateFileView=files?.breadcrumbs.some(item=>item.secure||item.hidden);
  const fileViewMemory=fileNavigation?.viewMemory;
  useEffect(()=>{
    if(!fileNavigation?.active)return;
    const photo=downloadsAllowed&&fileViewMemory&&files&&selectedPhoto?
      bookmark(account.id,files.breadcrumbs.map(d=>d.id),files.files.find(row=>row.id===selectedPhoto),
        'photos',files.breadcrumbs.at(-1)?.kind!=='photos',favoritesOnly):undefined;
    fileNavigation.rememberPhoto?.(photo);
  },[selectedPhoto,downloadsAllowed,fileViewMemory,files,account.id,favoritesOnly,fileNavigation]);
  useEffect(()=>{
    if(privateFileView){
      fileViewMemory?.discard(folder);
      setFavoritesOnly(false);
    }
  },[folder,fileViewMemory,privateFileView]);
  const folderSubmission=useRef(false);
  const [renameEntry,setRenameEntry]=useState<{id:string;name:string}|null>(null);
  const [movingFile,setMovingFile]=useState<{id:string;name:string;folder:boolean}|null>(null);
  const [fileDestinations,setFileDestinations]=useState<FolderDestination[]>([]);
  const [moveTarget,setMoveTarget]=useState<string|null>(null);
  const [picture,setPicture]=useState<string|null|undefined>(undefined);
  const [givenName,setGiven]=useState(account.profile?.givenName??'');
  const [surname,setSurname]=useState(account.profile?.surname??'');
  const [birthday,setBirthday]=useState(account.profile?.birthday??'');
  const [selectedKey,setSelectedKey]=useState<string|null>(null);
  const [keyName,setKeyName]=useState('');
  const [email,setEmail]=useState('');
  const [compose,setCompose]=useState(false);
  const [sender,setSender]=useState('');
  const [recipient,setRecipient]=useState('');
  const [subject,setSubject]=useState('');
  const [mailText,setMailText]=useState('');
  const [formatted,setFormatted]=useState(false);
  const [attachment,setAttachment]=useState<{name:string;content:string}|undefined>();
  const [busy,setBusy]=useState(false);
  const [status,setStatus]=useState('');
  const appsPage=useListPage(apps.length,section);
  const devicePage=useListPage(devices.length,section);
  const usernamePage=useListPage(usernameRequests.length);
  const api=(path:string,data?:object,method?:string,signal?:AbortSignal)=>nativeRequest(path,token,data,method,signal);
  function askPin(request:{item?:Entry;create?:string;folderKind?:LibraryKind;configure?:boolean;after?:()=>void}){
    setFolderPin('');setPinError('');setPinRequest(request);
  }
  async function acceptPin(){
    if(!pinRequest||pinBusy||!/^\d{4,12}$/.test(folderPin))return;
    setPinBusy(true);setPinError('');
    try{
      if(pinRequest.create){
        await api('files/folders',{folder,name:pinRequest.create,kind:pinRequest.folderKind,secure:{method:'pin',pin:folderPin}});
        setCreatingFolder(false);setFolderName('');await refreshFiles();
      }else if(pinRequest.configure&&pinRequest.item){
        const result=await api('files/secure/configure',{folder:pinRequest.item.id,method:'pin',pin:folderPin});
        await cleanupNativePasskeys(result.credentialCleanup);
        leaveCurrentFolder();
      }else if(pinRequest.item){
        await api('files/secure/unlock',{folder:pinRequest.item.id,pin:folderPin});
        pinRequest.after?.();
      }
      setFolderPin('');setPinRequest(null);
    }catch(error){setPinError(message(error));}
    finally{setPinBusy(false);}
  }
  async function browserFolderApproval(
    action:'native-request'|'native-enroll',
    folderId:string|null,
    callbackScheme:NativeCallbackScheme=defaultCallbackScheme
  ){
    const {ticket}=await api('files/finder',{
      action,
      folder:folderId,
      ...(callbackScheme===publicCallbackScheme
        ?{callback_scheme:callbackScheme}:{})
    });
    try{
      const params=new URLSearchParams({
        'finder-approval':ticket,
        account:account.profile?.username??''
      });

      if(callbackScheme===publicCallbackScheme)
        params.set('callback_scheme',callbackScheme);

      const result=await openAuthSessionAsync(
        accountHost+'/files#'+params,
        nativeCallbackURL('folder-approval',callbackScheme)
      );
      if(result.type!=='success')return null;
      const callback=parseNativeCallback(
        result.url,'folder-approval',callbackScheme
      );

      if(!callback||
         callback.searchParams.get('ticket')!==ticket||
         [...callback.searchParams.keys()].some(
           key=>key!=='ticket'
         ))
        throw new Error('Invalid folder confirmation.');
      const approved=await api('files/finder',{action:'native-status',ticket});
      if(!approved.approved)throw new Error('Folder approval was not completed.');
      return approved;
    }finally{await api('files/finder',{action:'native-cancel',ticket}).catch(()=>{});}
  }
  function unlockFolder(item:Entry,after:()=>void){
    if(item.method==='pin'){askPin({item,after});return;}
    run(async()=>{
      if(await browserFolderApproval('native-request',item.id))after();
    });
  }
  function openSecureFiles(id:string|null,_creating=false,_hidden=false){
    const item=files?.folders.find(entry=>entry.id===id);
    if(item)unlockFolder(item,()=>fileNavigation?.openFolder(item.id,item.name));
  }
  function leaveCurrentFolder(){
    const parent=files?.breadcrumbs.at(-2);
    fileNavigation?.openFolder(parent?.id??null,parent?.name);
  }
  function chooseLockMethod(item?:Entry,name?:string,folderKind?:LibraryKind){
    showDialog(accountMessage('fiSecureFolder','Secure folder'),undefined,[
      {text:'PIN',onPress:()=>askPin(item?{item,configure:true}:{create:name,folderKind})},
      {text:accountMessage('nfPasskey','Passkey'),onPress:()=>run(async()=>{
        const approval=await browserFolderApproval('native-enroll',item?.id??null);
        if(!approval?.registration)return;
        if(item){
          const result=await api('files/secure/configure',{folder:item.id,...approval.registration});
          await cleanupNativePasskeys(result.credentialCleanup);
          leaveCurrentFolder();
        }else{
          await api('files/folders',{folder,name,kind:folderKind,secure:approval.registration});
          setCreatingFolder(false);setFolderName('');await refreshFiles();
        }
      })},
      {text:accountMessage('cancel','Cancel'),style:'cancel'},
    ]);
  }
  function chooseMove(item:{id:string;name:string},isFolder:boolean){
    void api('files/destinations').then(result=>{
      setFileDestinations(result.folders);setMoveTarget(folder);setMovingFile({...item,folder:isFolder});
    }).catch(report);
  }
  function folderSettings(){
    const item=files?.breadcrumbs.at(-1);
    if(!item)return;
    setFolderEdit({action:'menu',item});
  }
  function showHiddenFolder(parent:string|null){
    setCreatingFolder(false);setFolderName('');setRenameEntry(null);setStatus('');
    if(parent===visibleFolder.current)void refreshFiles().catch(report);
    else fileNavigation?.openFolder(parent);
  }
  useEffect(()=>{
    if(section!=='files'||!creatingFolder||!files?.secureFolders||folderName.trim().length<8)return;
    const controller=new AbortController();
    const timer=setTimeout(()=>{
      if(folderSubmission.current)return;
      void nativeRequest('files/secure/reveal',token,{phrase:folderName},'POST',controller.signal).then(result=>{
        if(!controller.signal.aborted&&!folderSubmission.current&&result.folder)showHiddenFolder(result.parent);
      }).catch(()=>{});
    },650);
    return ()=>{clearTimeout(timer);controller.abort();};
  },[section,creatingFolder,folderName,token,files?.secureFolders]);

  function report(error:unknown) {
    if(error instanceof AccountRequestError&&error.status===401)expired();
    else setStatus(message(error));
  }
  async function load() {
    if(section==='profile'&&account.profile)setUsernameRequest((await api('username-change')).request);
    if(section==='admin'&&account.admin){
      const {authorized}=await api('admin/access');
      setAdminAuthorized(authorized);
      if(!authorized)return;
      if(supportId){
        const message=await api('admin/support/'+encodeURIComponent(supportId));
        setRequest({id:supportId,message});
      }else if(!detail){
        setRequests((await api('admin/support')).requests);
        setUsernameRequests((await api('admin/username-changes')).requests);
      }else if(detail.kind==='admin-usernames'){
        setUsernameRequests((await api('admin/username-changes')).requests);
      }
    }
    if(section==='devices')setDevices((await api('devices')).devices);
    if(section==='apps')setApps((await api('connected-apps')).apps);
    if(section==='permissions'){
      const [active,registered,linked]=await Promise.all([api('data-grants'),api('apps'),api('connected-apps')]);
      setApps(linked.apps);setAppsReady(true);
      setGrants(active.grants.filter((entry:Grant & {dataset:string})=>entry.dataset==='saved-place.v1'));
      setSampleGrants([]);
      setPublished(registered.apps);
    }
    if(section==='files'||section==='storage')await refreshFiles();
    if(section==='friends'){
      showDirectory(await readFriendDirectory(api));
      if(publisher){
        const page=await api('friends/records?source='+encodeURIComponent(publisher));
        setPlaces(page.records);setPlaceCursor(page.nextCursor);
      }
    }
    if(section==='mail'&&account.canReceiveMail){
      const addresses=await api('mail/aliases');
      setAliases(addresses.aliases);setPremiumAliases(addresses.premium);
    }
  }
  useEffect(()=>{
    if(!active||(section==='files'&&fileNavigation&&!fileNavigation.active))return;
    let pending=true;
    const owner=account.id;
    if(owner&&!offline){
      const read=async(path:string)=>{
        const cache=await import('./native-offline-music');
        return cache.readNativeDashboardRead(owner,token,path);
      };
      const restore=async()=>{
        if(section==='devices'){
          const data=await read('devices');
          if(pending&&data)setDevices(data.devices);
        }else if(section==='apps'){
          const data=await read('connected-apps');
          if(pending&&data)setApps(data.apps);
        }else if(section==='permissions'){
          const [active,registered,linked]=await Promise.all([read('data-grants'),read('apps'),read('connected-apps')]);
          if(!pending||!active||!registered||!linked)return;
          setApps(linked.apps);setAppsReady(true);
          setGrants(active.grants.filter((entry:Grant & {dataset:string})=>entry.dataset==='saved-place.v1'));
          setPublished(registered.apps);
        }else if(section==='profile'&&account.profile){
          const data=await read('username-change');
          if(pending&&data)setUsernameRequest(data.request);
        }else if(section==='mail'&&account.canReceiveMail){
          const data=await read('mail/aliases');
          if(pending&&data){setAliases(data.aliases);setPremiumAliases(data.premium);}
        }else if(section==='friends'){
          const [people,shares,index]=await Promise.all([read('friends'),read('files/shared'),read('friends/records')]);
          if(!pending||!people||!shares||!index)return;
          const cached=friendView(people,shares,index);
          if(!cached.incomplete)showDirectory(cached);
        }
      };
      void restore().catch(()=>{});
    }
    void load().catch(report).finally(()=>{pending=false;});
    return ()=>{pending=false;};
  },[section,folder,token,active,offline,detail,fileNavigation?.active,fileNavigation?.refreshRevision]);
  useEffect(()=>{
    if(
      !active||
      (section!=='apps'&&section!=='permissions')
    )return;

    const subscription=AppState.addEventListener(
      'change',state=>{
        if(state==='active')void load().catch(report);
      }
    );

    return ()=>subscription.remove();
  },[section,token,active]);

  const storeReady=section==='mail'&&!!account.id&&!!account.canSendMail&&hasNativeOfflineStore();
  const draftStore=useMemo(()=>storeReady?nativeUploadStore(account.id!,token):undefined,[storeReady,account.id,token]);
  const [draftRevision,refreshDrafts]=useState(0);
  const localDrafts=useLocalMailDrafts({owner:account.id,store:draftStore,offline,request:api,refresh:()=>refreshDrafts(x=>x+1)});
  function mailPath(offset=mailOffset){
    return 'inbox?'+new URLSearchParams({folder:mailFolder,filter:mailFilter,sort:mailSort,q:mailQuery,offset:String(offset)});
  }
  function applyMailbox(result:MailboxResult,preview=false){
    setMessages(result.messages);setMailFolders(result.folders);setMailNext(result.nextOffset);setMailTotal(result.total);
    if(!preview&&mailOffset&&mailOffset>=result.total)setMailOffset(Math.max(0,Math.floor((result.total-1)/50)*50));
  }
  async function refreshMail(){
    const result:MailboxResult=await api(mailPath());
    applyMailbox(result);
  }
  useEffect(()=>{
    if(section!=='mail'||mailId||!active||!account.canReceiveMail&&!account.canSendMail)return;
    const request=new AbortController();
    setMailLoading(true);setSelectedMail([]);if(offline)setSelectingMail(false);
    const path=mailPath();
    let settled=false;
    const owner=account.id;
    if(owner&&!offline)void import('./native-offline-music').then(cache=>cache.readNativeMailbox(owner,token,path))
      .then(saved=>{if(saved&&!settled&&!request.signal.aborted&&(!mailOffset||saved.messages.length))applyMailbox(saved,true);}).catch(()=>{});
    void api(path,undefined,'GET',request.signal).then(result=>{
      settled=true;
      if(!request.signal.aborted)applyMailbox(result);
    }).catch(error=>{if(!request.signal.aborted)report(error);})
      .finally(()=>{if(!request.signal.aborted)setMailLoading(false);});
    return ()=>request.abort();
  },[section,token,offline,mailId,active,mailFolder,mailFilter,mailSort,mailQuery,mailOffset,account.canReceiveMail,account.canSendMail,draftRevision]);
  useEffect(()=>{
    if(!mailId)return;
    const controller=new AbortController();
    const path='inbox/'+encodeURIComponent(mailId);
    void (async()=>{
      const mail:MailDetail=await api(path+'/view',undefined,'GET',controller.signal);
      if(controller.signal.aborted)return;
      setOpenMail({id:mailId,message:mail});
      if(!offline&&!mail.flags.includes('\\Seen')&&mail.folder!=='Drafts'){
        await api(path,{action:'read',enabled:true},'PATCH',controller.signal);
        if(!controller.signal.aborted)setOpenMail(current=>current?
          {...current,message:{...current.message,flags:[...new Set([...current.message.flags,'\\Seen'])]}}:current);
      }
    })().catch(error=>{if(!controller.signal.aborted)report(error);});
    return ()=>controller.abort();
  },[mailId,token,offline]);
  useEffect(()=>{
    if(!mailId)return;
    const controller=new AbortController();
    void api('inbox?folder=INBOX&offset=0',undefined,'GET',controller.signal).then(result=>{
      if(!controller.signal.aborted)setMailFolders(result.folders);
    }).catch(error=>{if(!controller.signal.aborted)report(error);});
    return ()=>controller.abort();
  },[mailId,token,offline]);
  function selectMailFolder(name:string){
    setMailOffset(0);setMailFolder(name);setSelectedMail([]);setMailFolderEdit(null);
  }
  function chooseMailOption(title:string,items:{label:string;value:string}[],select:(value:string)=>void){
    showDialog(title,undefined,[...items.map(item=>({text:item.label,onPress:()=>select(item.value)})),{text:accountMessage('cancel','Cancel'),style:'cancel'}]);
  }
  async function changeMail(ids:string[],change:MailChange){
    const {updated}=await api('inbox',{ids,...change},'PATCH');
    if(!updated)throw new Error('The selected messages are unavailable.');
    if(openMail&&ids.includes(openMail.id)){
      if(change.action==='move'){closeDetail?.();return;}
      else{
        const flag=change.action==='read'?'\\Seen':'\\Flagged';
        const flags=new Set(openMail.message.flags);
        if(change.enabled)flags.add(flag);else flags.delete(flag);
        setOpenMail({...openMail,message:{...openMail.message,flags:[...flags]}});
      }
    }
    setSelectedMail([]);setSelectingMail(false);
    if(!mailId)await refreshMail();
  }
  function run(work:()=>Promise<unknown>,success?:string) {
    if(busy)return;
    setStatus('');
    setBusy(true);
    void work().then(()=>setStatus(success??'')).catch(report).finally(()=>setBusy(false));
  }

  async function mutate(path:string,data:object,method?:string) {
    const result=await api(path,data,method);
    await cleanupNativePasskeys(result?.credentialCleanup);
    await Promise.all([load(),reload()]);
  }
  function button(label:string,work:()=>void,disabled=busy) {
    return <NativeActionButton label={label} onPress={work} colors={colors} disabled={disabled}/>;
  }
  function fileAction(label:string, icon:'download-outline'|'trash-outline'|'folder-open-outline', work:()=>void) {
    return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={work}
      style={({pressed})=>[styles.fileAction,{backgroundColor:colors.soft,opacity:pressed||busy?0.6:1}]}>
      <Ionicons name={icon} size={21} color={colors.accent}/>
    </Pressable>;
  }
  function field(label:string,value:string,change:(text:string)=>void,options:Partial<React.ComponentProps<typeof TextInput>>={}) {
    return <View style={styles.field}><Text style={{color:colors.ink,fontWeight:'600'}}>{label}</Text>
      <TextInput value={value} onChangeText={change} accessibilityLabel={label} autoCorrect={false}
        style={[styles.input,{color:colors.ink,borderColor:colors.muted}]} {...options}/>
    </View>;
  }
  function paragraph(value:string) {return <Text style={{color:colors.muted}}>{value}</Text>;}
  function chooseProfilePhoto() {
    const sources: {text:string;source:ProfilePhotoSource}[] = [
      {text:accountMessage('nfPhotoLibrary','Photo Library'),source:'library'},
      {text:accountMessage('nfTakePhoto','Take Photo'),source:'camera'},
      {text:accountMessage('nfChooseFile','Choose File'),source:'files'},
    ];
    const pick=(source:ProfilePhotoSource)=>run(async()=>{
      const selected=await pickProfilePhoto(source);
      if(selected)setPicture(selected);
    });
    if(Platform.OS==='ios'){
      ActionSheetIOS.showActionSheetWithOptions({
        options:[...sources.map(choice=>choice.text),accountMessage('cancel','Cancel')],cancelButtonIndex:sources.length,
      },index=>{if(sources[index])pick(sources[index].source);});
      return;
    }
    showDialog(accountMessage('nfChoosePhoto','Choose profile photo'),undefined,[
      ...sources.map(({text,source})=>({text,onPress:()=>pick(source)})),{text:accountMessage('cancel','Cancel'),style:'cancel'},
    ]);
  }

  function confirm(title:string,body:string,operation:()=>void) {
    showDialog(title,body,[{text:accountMessage('cancel','Cancel'),style:'cancel'},{text:accountMessage('dlgConfirm','Confirm'),style:'destructive',onPress:operation}]);
  }
  function row(key:string,label:string,description:string,actions?:ReactNode) {
    return <View style={[styles.row,{borderColor:colors.line}]} key={key}><Text style={[styles.label,{color:colors.ink}]}>{label}</Text>
      {description?paragraph(description):null}{actions}</View>;
  }

  let content:ReactNode;
  if(detail?.kind==='app-storage'||detail?.kind==='service-files'||detail?.kind==='service-collection'){
    if(detail.admin&&!account.admin)return paragraph(accountMessage('nfAdminRequired','Administrator access is required.'));
    const {id,admin}=detail;
    return <ApplicationStorage id={id} admin={admin} token={token} colors={colors}
      openBrowser={()=>openDetail?.({kind:'service-files',id,admin})}
      collection={detail.collection}
      openCollection={detail.kind==='app-storage'?undefined:collection=>openDetail?.({kind:'service-collection',id,admin,collection})}/>;
  }
  switch(section) {
    case 'mail-clients':content=<MailClients token={token} colors={colors} username={account.profile?.username} avatar={account.profile?.avatar} offline={!!offline}/>;break;
    case 'items':return <TrackedItems offline={!!offline} accountHost={accountHost} request={api} colors={colors}/>;
    case 'dashboard': {
      const shortcutIcons = {
        profile: ['person-outline', 'blue'],
        security: ['shield-checkmark-outline', 'mint'],
        permissions: ['key-outline', 'lavender'],
        devices: ['phone-portrait-outline', 'blue'],
      } as const;
      content=<>
        <View style={styles.overviewHero}>
          <View style={styles.heroContent}>
            <Text style={styles.heroSecondary}>{accountMessage('personalAccount','Personal account')}</Text>
            <Text accessibilityRole="header" style={styles.overviewTitle}>{accountGreeting(account.profile?.givenName||account.name)}</Text>
            {account.profile&&<Text style={styles.heroSecondary}>@{account.profile.username}</Text>}
            <TrustBadges verified={account.verified} admin={account.admin} color="#f9fbff"/>
            <Pressable accessibilityRole="button" onPress={()=>navigate('profile')}
              style={({pressed})=>[styles.heroButton,{opacity:pressed?0.8:1}]}>
              <Text style={styles.heroButtonText}>{accountMessage('viewProfile','View profile')}</Text>
              <Ionicons name="arrow-forward" size={16} color="#233887" accessible={false}/>
            </Pressable>
          </View>
          {portrait&&!heroPhotoFailed?<Image style={styles.heroAvatar} accessibilityLabel={accountMessage('nfProfilePhoto','Profile photo')} onError={()=>setHeroPhotoFailed(true)}
            source={portrait}/>:<View style={styles.heroAvatar}><Ionicons accessible={false} name="person-outline" size={30} color="#3144a5"/></View>}
        </View>
        <TrackedItems compact openItems={()=>navigate("items")} offline={!!offline} accountHost={accountHost} request={api} colors={colors}/>
        <View style={styles.shortcutGrid}>
          {accountShortcuts().map(({id,label,description})=>{
            const [icon,tint]=shortcutIcons[id];
            return <Pressable key={id} accessibilityRole="button" onPress={()=>navigate(id)}
              style={({pressed})=>[styles.overviewShortcut,{borderColor:colors.line,backgroundColor:pressed?colors.soft:colors.panel}]}>
              <SymbolTile colors={colors} icon={icon} tint={tint}/>
              <Text style={[styles.label,{color:colors.ink}]}>{label}</Text>
              {paragraph(description)}
            </Pressable>;
          })}
        </View>
        <Surface colors={colors}>
          <SurfaceTitle colors={colors} title={accountMessage('accountStatus','Account status')} icon="shield-checkmark-outline" tint="mint"/>
          {paragraph(accountStatus(account.passkeys.length,account.emails.filter(email=>email.verified).length))}
        </Surface>
      </>;
      break;
    }
    case 'profile':
      content=<>{paragraph(account.profile?'@'+account.profile.username:accountMessage('nfCompleteProfile','Complete your profile to finish creating your account.'))}
        <TrustBadges verified={account.verified} admin={account.admin} color={colors.ink}/>
        {(!detail||editingProfile)&&(editingProfile?<>{(picture||(picture===undefined&&portrait))&&<Image accessibilityLabel={accountMessage('nfProfilePhoto','Profile photo')} style={styles.avatar}
          source={picture?{uri:'data:image/jpeg;base64,'+picture}:portrait}/>}
        <View style={styles.actions}>
          {button(accountMessage('nfChoosePhoto','Choose profile photo'),chooseProfilePhoto)}
          {(picture||(picture===undefined&&account.profile?.hasPicture))&&button(accountMessage('nfRemovePhoto','Remove photo'),()=>setPicture(null))}
        </View>
        {field(accountMessage('nfGivenName','Given name'),givenName,setGiven,{maxLength:64,autoComplete:'given-name'})}
        {field(accountMessage('nfSurname','Surname'),surname,setSurname,{maxLength:64,autoComplete:'family-name'})}
        {<BirthdayPicker value={birthday} onChange={setBirthday} ink={colors.ink} accent={colors.accent}/>}
        {button(accountMessage('nfSaveProfile','Save profile'),()=>run(async()=>{await mutate('profile',{givenName,surname,birthday,picture});if(detail)closeDetail?.();},accountMessage('nfProfileSaved','Profile saved.')))}
        </>:<>{portrait&&<Image accessibilityLabel={accountMessage('nfProfilePhoto','Profile photo')} style={styles.avatar} source={portrait}/>} {paragraph([account.profile?.givenName,account.profile?.surname].filter(Boolean).join(' '))}{paragraph(accountMessage('nfAgeGroup','Age group: {value}').replace('{value}',account.profile?.ageRange??accountMessage('nfNotSet','Not set')))}{paragraph(account.profile?.birthday?new Date(account.profile.birthday+'T12:00:00Z').toLocaleDateString(accountLocale(),{timeZone:'UTC'}):accountMessage('nfBirthdayNotSet','Birthday not set'))}{button(accountMessage('nfEditProfile','Edit profile'),()=>openDetail?.({kind:'profile-edit'}))}</>)}
        {!detail&&account.profile&&button(accountMessage('nfChangeUsername','Change username'),()=>openDetail?.({kind:'profile-username'}))}
        {account.profile&&detail?.kind==='profile-username'&&<>
          <Text accessibilityRole="header" style={[styles.label,{color:colors.ink}]}>{accountMessage('nfUsernameChange','Username change')}</Text>
          {paragraph(accountMessage('nfUsernameHelp','Confirm your request here. An administrator must approve the change, including your mailbox address.'))}
          {usernameRequest?<>
            {paragraph('@'+usernameRequest.proposed+(usernameRequest.confirmed?' · '+accountMessage('nfAwaitingAdmin','Waiting for administrator approval'):' · '+accountMessage('nfAwaitingYou','Waiting for your confirmation')))}
            {!usernameRequest.confirmed&&button(accountMessage('nfConfirmRequest','Confirm request'),()=>run(async()=>{if(!(await api('session/access')).confirmed&&!await nativeReauthenticate(token))return;await mutate('username-change',{action:'confirm',id:usernameRequest.id});}))}
            {button(accountMessage('nfCancelRequest','Cancel request'),()=>run(()=>mutate('username-change',{action:'cancel',id:usernameRequest.id})))}
          </>:<>
            {field(accountMessage('nfNewUsername','New username'),newUsername,setNewUsername,{autoCapitalize:'none',maxLength:24})}
            {button(accountMessage('nfRequestChange','Request change'),()=>run(()=>mutate('username-change',{action:'request',username:newUsername})),busy||!newUsername.trim())}
          </>}
        </>}
        {(!detail||detail.kind==='profile-email')&&account.emails.map(item=>row(item.address,item.address,item.verified?accountMessage('nfVerifiedEmail','Verified email'):accountMessage('nfUnverifiedEmail','Unverified · Cannot be used')))}
        {!detail&&button(accountMessage('nfManageEmails','Manage email addresses'),()=>openDetail?.({kind:'profile-email'}))}
        {detail?.kind==='profile-email'&&<IncomingEmail token={token} updated={reload} addresses={account.emails} colors={colors}/>}
        {!detail&&account.profile&&button(accountMessage('nfPublicProfile','Public profile settings'),()=>openDetail?.({kind:'profile-visibility'}))}
        {detail?.kind==='profile-visibility'&&<PublicProfile token={token} colors={colors} close={()=>closeDetail?.()}/>}</>;
      break;
    case 'device-signin':
      content=detail?.kind==='device-review'
        ?<NativeDeviceReview review={detail.review} token={token} colors={colors} close={()=>closeDetail?.()}/>
        :<DeviceSignIn token={token} colors={colors} active={active} openReview={review=>openDetail?.({kind:'device-review',review})}/>;
      break;
    case 'devices':
      content=<>{button(accountMessage('shOtherDevice','Sign in on another device'),()=>navigate('device-signin'))}{devices.slice(devicePage.start,devicePage.end).map(device=>row(device.id,device.label,device.current?accountMessage('dvThisDevice','This device'):accountMessage('dvSignedIn','Signed in {date}').replace('{date}',date(device.created)),
        !device.current&&button(accountMessage('nfSignOutDevice','Sign out device'),()=>confirm(accountMessage('nfSignOutDeviceTitle','Sign out this device?'),accountMessage('nfSignOutDeviceBody','It will need to sign in again.'),
          ()=>run(()=>mutate('devices/revoke',{id:device.id}),accountMessage('dvSignedOut','Device signed out.'))))))}<ListPages state={devicePage} label={accountMessage('devices','Devices')} colors={colors}/></>;
      break;
    case 'security':{
      const saveEmailPreference=(enabled:boolean,address?:string,method:'code'|'incoming'='code')=>run(async()=>{
        if(!(await api('session/access')).confirmed&&!await nativeReauthenticate(token))return;
        await mutate('security/email-codes',{enabled,address,method});
      },accountMessage('pkPrefSaved','Sign-in preference saved.'));
      const pickSignInEmail=(method:'code'|'incoming')=>showDialog(accountMessage('pkChooseSignInEmail','Choose your sign-in email'),accountMessage('pkSameAddress','Both email sign-in methods use the same verified address.'),[
        ...(account.emailCodeAddresses??[]).map(address=>({text:address,onPress:()=>saveEmailPreference(true,address,method)})),{text:accountMessage('cancel','Cancel'),style:'cancel'},
      ]);
      content=<>{([{method:'code',title:accountMessage('pkEmailCodes','Email sign-in codes'),description:accountMessage('pkEmailCodesHelp','Receive a six-digit code.'),enabled:account.emailCodeEnabled},{method:'incoming',title:accountMessage('pkEmailSend','Send email to sign in'),description:accountMessage('pkEmailSendHelpShort','Authorize by sending a prepared message.'),enabled:account.emailIncomingEnabled}] as const).map(option=><View key={option.method} style={{flexDirection:'row',alignItems:'center',gap:10}}><View style={{flex:1,gap:6}}><Text style={{color:colors.ink,fontWeight:'700'}}>{option.title}</Text>{paragraph(option.description+' '+accountMessage('pkOffDefault','Off by default.'))}</View>
        <Switch accessibilityLabel={option.title} disabled={busy||!account.emailCodeAddresses?.length} value={!!option.enabled} onValueChange={enabled=>enabled&&!account.emailCodeAddress?pickSignInEmail(option.method):saveEmailPreference(enabled,account.emailCodeAddress??undefined,option.method)}/></View>)}
        {!account.emailCodeAddresses?.length&&paragraph(accountMessage('pkNeedEmailShort','Add and verify an eligible email address in your profile first.'))}
        {(account.emailCodeEnabled||account.emailIncomingEnabled)&&<View style={[styles.row,{borderColor:colors.line}]}>{paragraph(accountMessage('pkSignInEmailValue','Sign-in email: {address}').replace('{address}',account.emailCodeAddress??''))}{button(accountMessage('pkChangeEmail','Change email'),()=>pickSignInEmail(account.emailCodeEnabled?'code':'incoming'))}</View>}
        {account.passkeys.map(key=>row(key.id,key.label,accountMessage('pkAddedOn','Added {date}').replace('{date}',date(key.created)),<View style={styles.actions}>
        {button(accountMessage('pkRename','Rename'),()=>{setSelectedKey(key.id);setKeyName(key.label);})}
        {account.passkeys.length>1&&button(accountMessage('pkRemove','Remove'),()=>confirm(accountMessage('pkRemoveTitle','Remove this passkey?'),accountMessage('pkRemoveBody','It will no longer unlock your X-Center ID. Your password manager will be asked to remove its saved copy.'),
          ()=>run(()=>mutate('passkey/remove',{id:key.id}),accountMessage('pkRemoved','Passkey removed.'))))}
      </View>))}
        {selectedKey&&<>{field(accountMessage('pkName','Passkey name'),keyName,setKeyName,{maxLength:64})}{button(accountMessage('pkSaveName','Save name'),()=>run(async()=>{
          await mutate('passkey/rename',{id:selectedKey,name:keyName});setSelectedKey(null);
        },accountMessage('pkRenamed','Passkey renamed.')))}</>}
        {button(accountMessage('pkAddSecure','Add a passkey in secure browser'),passkeys)}
        <NativeProtectionControl token={token} enabled={active&&!offline} colors={colors}/>
        <AccountActivity token={token} colors={colors}/></>;
      break;}
    case 'apps':
      content=<>{apps.length===0&&paragraph(accountMessage('nfNoAppsYet','No linked apps yet.'))}
        {apps.slice(appsPage.start,appsPage.end).map(app=><View key={app.client} style={{gap:10,borderBottomWidth:1,borderColor:colors.soft,paddingVertical:12}}><View style={{flexDirection:'row',gap:12,alignItems:'center'}}>
          <AppIcon key={app.icon} icon={app.icon} color={colors.accent}/>
          <View style={{flexShrink:1,gap:4}}><Text style={{color:colors.ink,fontWeight:'700'}}>{app.label}</Text><TrustBadges kind="app" verified={app.verified} color={colors.ink}/></View></View>
          {button(accountMessage('nfManagePermissions','Manage permissions'),()=>navigate('permissions',app.client))}
          {button(accountMessage('caBackups','Backups'),()=>navigate('apps',app.client))}
          {button(accountMessage('caUnlink','Unlink app'),()=>confirm(accountMessage('nfUnlinkTitle','Unlink {name}?').replace('{name}',app.label),accountMessage('caUnlinkWarning','This ends the app’s access and permanently deletes the copies it saved in your X-Center ID account.'),()=>run(()=>mutate('connected-apps/unlink',{client:app.client}),accountMessage('caUnlinked','App unlinked.'))))}</View>)}
        {!!apps.length&&button(accountMessage('caSignOutAll','Sign out of connected apps'),()=>confirm(accountMessage('caSignOutTitle','Sign out of all connected apps?'),
          accountMessage('caSignOutBody','Your links, permissions and stored data are kept. Apps may ask you to sign in again.'),
          ()=>run(async()=>{
            if(!(await api('session/access')).confirmed&&!await nativeReauthenticate(token))return;
            await api('connected-apps/sign-out',{});
            setStatus(accountMessage('caSignedOut','Connected app access ended.'));
          })))}
        {button(accountMessage('nfManageDeveloperApps','Manage developer apps'),()=>navigate('developer'))}<ListPages state={appsPage} label={accountMessage('caTitle','Authorized apps')} colors={colors}/></>;
      break;
    case 'developer':
      content=openDetail&&<DeveloperPortal token={token} colors={colors} detail={detail} openDetail={openDetail} active={active}/>;
      break;
    case 'permissions': {
      const selected=apps.find(app=>app.client===permissionClient);
      if(permissionClient&&!selected){
        content=paragraph(appsReady?accountMessage('nfAppNoLongerLinked','This app is no longer linked.'):accountMessage('nfLoadingPermissions','Loading app permissions…'));break;
      }
      if(selected){
        content=<>
          <View style={styles.actions}><AppIcon icon={selected.icon} color={colors.accent}/>
            <Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{selected.label}</Text></View>
          <LinkedAppPermissions key={selected.client} client={selected.client} token={token} colors={colors} offline={offline}/>
          {grants.filter(grant=>grant.source===selected.client||grant.destination===selected.client).map(grant=>{
            const other=grant.source===selected.client?grant.destination:grant.source;
            return row(grant.source+grant.destination,apps.find(app=>app.client===other)?.label??accountMessage('nfAnotherApp','Another app'),
              accountMessage('nfPreviouslyShared','Previously shared data'),button(accountMessage('frRevoke','Revoke access'),()=>run(()=>mutate('data-grants',grant,'DELETE'),accountMessage('nfAccessRevoked','Access revoked.'))));
          })}</>;
        break;
      }
      content=<>{!apps.length&&paragraph(accountMessage('nfNoApps','No linked apps.'))}
        {apps.map(app=><Pressable key={app.client} accessibilityRole="button" onPress={()=>navigate('permissions',app.client)}
          style={{paddingVertical:12,gap:12,flexDirection:'row',alignItems:'center',borderBottomWidth:1,borderColor:colors.line}}>
          <AppIcon icon={app.icon} color={colors.accent}/>
          <View style={{flex:1,gap:4}}><Text style={{color:colors.ink,fontWeight:'700'}}>{app.label}</Text>
            <TrustBadges kind="app" verified={app.verified} color={colors.ink}/></View>
          <Ionicons name="chevron-forward" size={18} color={colors.muted}/>
        </Pressable>)}</>;
      break;
    }
    case 'storage':
      content=files&&<>{paragraph(formatBytes(files.used)+' '+accountMessage('fiStorageUsed','of {limit} used').replace('{limit}',formatBytes(files.limit)))}
        <View style={[styles.bar,{backgroundColor:colors.soft}]} accessibilityLabel={accountMessage('nfStorageBreakdown','Account storage breakdown')}>
          {storageCategories.map(([id,,color])=>files.categories[id]>0&&<View key={id}
            style={{backgroundColor:color,flex:Math.min(files.categories[id],files.limit)}}/>)}
          {files.limit>files.used&&<View style={{flex:files.limit-files.used}}/>}
        </View>
        {storageCategories.map(([id,label,color])=><View key={id} style={styles.legend}>
          <View style={[styles.dot,{backgroundColor:color}]}/><Text style={{color:colors.ink}}>{storageLabel(id,label)}</Text>
          <Text style={{color:colors.muted}}>{formatBytes(files.categories[id]??0)}</Text>
        </View>)}
        {!!files.appContainers?.length&&<><Text accessibilityRole="header" style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('fiAppContainers','App containers in your account')}</Text>
          {files.appContainers.map(app=><View key={app.client} style={{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:8}}><AppIcon icon={app.icon} color={colors.accent}/><View style={{flex:1}}><Text numberOfLines={1} style={{color:colors.ink,fontWeight:'700'}}>{app.name}</Text><Text style={{color:colors.muted}}>{formatBytes(app.bytes)}</Text></View></View>)}</>}
      </>;
      break;
    case 'files': {
      if(!fileNavigation)break;
      const {transfers}=fileNavigation;
      const folderKind=files?.breadcrumbs.at(-1)?.kind;
      const photoLibrary=folderKind==='photos';
      const specializedLibrary=isLibraryKind(folderKind)&&folderKind!=='photos';
      const anyLibrary=isLibraryKind(folderKind);
      const folderIconName=(item:Entry):React.ComponentProps<typeof Ionicons>['name']=>
        item.hidden?'eye-off-outline':item.secure?'lock-closed-outline':item.kind==='photos'?'images-outline':item.kind==='music'?'musical-notes-outline':item.kind==='recordings'?'mic-outline':item.kind==='notes'?'document-text-outline':item.kind==='pdfs'?'book-outline':item.kind==='code'?'code-slash-outline':item.kind==='zip'?'archive-outline':item.kind==='apps'?'apps-outline':item.kind==='models'?'cube-outline':item.kind==='vector'?'color-palette-outline':item.kind==='spreadsheets'?'grid-outline':item.kind==='presentations'?'easel-outline':item.kind==='library'?'library-outline':'folder-outline';
      const photoItems=visibleFiles(files?.files??[],photoLibrary,favoritesOnly);
      const slides=viewerQueue(photoItems,photoLibrary,selectedPhoto,!!offline,
        file=>!!file.sha256&&downloads.available(file));
      const selectable:SelectionItem[]=[...(files?.folders??[]).map(item=>({...item,folder:true})),...photoItems];
      const picked=selectable.filter(item=>selection.selection?.has(item.id));
      const actions=fileActions(offline,downloadsAllowed,picked,selectable.length);
      const photoFilter=()=>{
        const next=!favoritesOnly;
        setFavoritesOnly(next);
        if(downloadsAllowed)fileNavigation.viewMemory?.update(folder,{favoritesOnly:next});
      };
      const mark=(id:string)=><Ionicons accessible={false} name={selection.selection?.has(id)?'checkbox':'square-outline'} size={23} color={colors.accent}/>;
      const choose=(item:SelectionItem)=><Pressable accessibilityRole="checkbox" accessibilityState={{checked:selection.selection?.has(item.id)}} disabled={selection.working} style={[styles.finderName,{minHeight:44,flexDirection:'row',alignItems:'center',gap:8}]} onPress={()=>selection.toggle(item.id)}>{mark(item.id)}<Text style={{color:colors.ink,flex:1}}>{item.name}</Text></Pressable>;
      async function applyBulk(action:'move'|'share'|'download'|'delete',target:string|null=null) {
        if(!actions[action]||selection.working)return;
        const error=await selection.apply(picked,async item=>{
          const path=selectionPath(item);
          if(action==='download')await shareDownload(path,item.name,token);
          else if(action==='share')await api('files/shared',{file:item.id,friend:target});
          else if(action==='move')await api(path,{folder:target},'PATCH');
          else {
            const result=await api(path+(item.folder?'?recursive=1':''),{},'DELETE');
            if(item.folder)await cleanupNativePasskeys(result.credentialCleanup);
          }
        });
        setBulkAction(null);
        await refreshFiles();
        setStatus(error||accountMessage('fiSelectionUpdated','Selection updated.'));
      }

      const icon=(label:string,name:React.ComponentProps<typeof Ionicons>['name'],onPress:()=>void)=>
        <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={onPress}
          style={({pressed})=>[styles.fileToolbarButton,{opacity:pressed||busy?0.55:1}]}><Ionicons accessible={false} name={name} size={20} color={colors.accent}/></Pressable>;
      const sheetHeader=(title:string,locked:boolean,dismiss:()=>void)=>
        <View style={{flexDirection:'row',alignItems:'center',gap:12,paddingLeft:20,paddingRight:12,paddingTop:12,paddingBottom:8,
          borderBottomColor:colors.line,borderBottomWidth:StyleSheet.hairlineWidth}}>
          <Text accessibilityRole="header" style={{flex:1,color:colors.ink,fontSize:21,fontWeight:'700'}}>{title}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('cancel','Cancel')} onPress={dismiss} disabled={locked}
            style={({pressed})=>[styles.fileToolbarButton,{opacity:pressed||locked?.55:1}]}>
            <Ionicons accessible={false} name="close-circle" size={28} color={colors.muted}/>
          </Pressable>
        </View>;
      const openFolder=(id:string|null,name?:string)=>{
        setFavoritesOnly(false);
        setCreatingFolder(false);
        setRenameEntry(null);

        const destination=files?.folders.find(
          item=>item.id===id
        );

        const ordinary=!!(
          files&&destination&&
          !destination.secure&&!destination.hidden&&
          !files.breadcrumbs.some(
            item=>item.secure||item.hidden
          )
        );

        fileNavigation.openFolder(id,name,ordinary);
      };
      const fileLine=[styles.finderRow,{borderColor:colors.line}];
      const saveOfficeCopy:SaveOfficeCopy|undefined=folder&&files?.breadcrumbs.at(-1)?.id===folder&&(!offline||downloadsAllowed)?async source=>{
        if(offline){
          const owner=account.id;
          if(!owner||!downloadsAllowed)throw Error('offlineDestination');
          const {nativeUploadStore}=await import('./native-offline-music');
          await enqueue(owner,nativeUploadStore(owner,token),folder,[source]);
          return 'queued';
        }
        return uploadOfficeCopy(source,(file,done,fail)=>transfers.add([file],folder,api,()=>{
          done();
          void refreshFiles().catch(report);
        },fail));
      }:undefined;
      function acceptSources(sources:readonly import('./file-transfers').Source[]){
        if(!offline){transfers.add(sources,folder,api,()=>void refreshFiles().catch(report),report);return;}
        const owner=account.id;
        if(!owner||!downloadsAllowed){
          sources.forEach(source=>source.dispose?.());
          setStatus(accountMessage('offlineDestination','Offline uploads require an ordinary saved folder.'));return;
        }
        void import('./native-offline-music').then(({nativeUploadStore})=>enqueue(owner,nativeUploadStore(owner,token),folder,sources))
          .then(count=>setStatus(accountMessage('queueWait','Waiting for connection')+' · '+count)).catch(report);
      }
      function savedThumbnail(item:Entry){
        const placeholder=<Ionicons name={photoLibrary?'image-outline':'document-outline'} size={22} color={colors.muted} accessible={false}/>;
        const owner=account.id;
        if(!anyLibrary||!owner||!item.sha256||!downloads.available(item))return placeholder;
        return <SavedThumbnail owner={owner} id={item.id} checksum={item.sha256} large={photoLibrary}
          load={()=>import('./native-offline-music').then(cache=>cache.readNativeDashboardRead(owner,token,'preview/thumb-'+item.id))}>
          {placeholder}
        </SavedThumbnail>;
      }
      const openLocal=(item:Entry)=>{
        const track=downloads.track(item.id);
        if(!track||!downloads.available(item))return;
        if((item.libraryKind??folderKind)==='photos'&&item.sha256){
          setSelectedPhoto(item.id);return;
        }
        const kind=item.libraryKind;
        if(offlineViewer&&fileNavigation?.openPreview&&isLibraryKind(kind)&&kind!=='photos'&&kind!=='library'){
          fileNavigation.openPreview({standalone:true,item,kind,items:[item],token,mediaPathPrefix:'/account/files',apiPathPrefix:'files',
            request:offlineViewer.request,offlineMedia:offlineViewer.media,offlineEdits:offlineViewer.queuesEdits,canEdit:false,
            onDownload:()=>void exportNativeOfflineFile(track,token,new AbortController().signal).catch(report),onRefresh:refreshFiles});
          return;
        }
        const mime=track.rendered?renderedMime:localPreview(item.libraryKind??folderKind,item.name,item.size);
        if(mime)setLocalItem({track,mime});
        else void exportNativeOfflineFile(track,token,new AbortController().signal).catch(report);
      };

      const exportFile=(item:NativeLibraryEntry)=>{
        if(!offline)return void shareDownload('files/'+item.id,item.name,token).catch(report);
        const copy=downloads.track(item.id);
        if(!copy||!downloads.available(item))return report(new Error(accountMessage('offlineViewerMiss','Download this file while connected to open this view offline.')));
        void exportNativeOfflineFile(copy,token,new AbortController().signal).catch(report);
      };
      const openStandalone=(item:Entry)=>{
        if(offline)return openLocal(item);
        if(item.libraryKind==='photos')return setSelectedPhoto(item.id);
        if(item.libraryKind&&fileNavigation.openPreview)return fileNavigation.openPreview({
          previewDownloads:downloadsAllowed?downloads.preview:undefined,standalone:true,item,items:[item],kind:item.libraryKind,token,mediaPathPrefix:'/account/files',
          apiPathPrefix:'files',request:api,canEdit:false,onRefresh:refreshFiles,
          onDownload:f=>void shareDownload('files/'+f.id,f.name,token).catch(report)
        });
        run(()=>shareDownload('files/'+item.id,item.name,token));
      };
      const viewerRequest=offlineViewer?.request??saveThroughOutage(api,
        savedViewer?.queuesEdits?savedViewer.request:undefined,
        id=>currentNativeSession(token)?viewerFiles.get(id)?.sha256:undefined,onConnectionLost);
      const openLibrary=(item:NativeLibraryEntry,queueFavoritesOnly?:boolean,queueItems?:NativeLibraryEntry[],resumeExistingMusic=false)=>{
        if(!folderKind||!fileNavigation.openPreview||offline&&!downloads.available(item))return;
        const eligible=queueItems??files?.files??[];
        const items=offline?eligible.filter(downloads.available):eligible;
        fileNavigation.openPreview({onOfficeCopy:saveOfficeCopy,previewDownloads:downloadsAllowed?downloads.preview:undefined,item,kind:folderKind,items,token,queueFavoritesOnly,resumeExistingMusic,
            draftFolder:folder&&files?.breadcrumbs.at(-1)?.id===folder&&!privateFileView?folder:undefined,
            musicLibraryId:(folderKind==='music'||folderKind==='recordings')&&folder&&
              files?.breadcrumbs.at(-1)?.id===folder&&
              !files.breadcrumbs.some(ancestor=>ancestor.secure||ancestor.hidden)
                ?folder:undefined,
            mediaPathPrefix:'/account/files',apiPathPrefix:'files',request:viewerRequest,offlineMedia:offline?offlineViewer?.media:undefined,offlineEdits:offline&&!!offlineViewer?.queuesEdits,canEdit:!busy&&!offline,onDownload:exportFile,...(offline?{}:{onRename:(f:any,name:string)=>api('files/'+f.id,{name},'PATCH').then(()=>refreshFiles()),onShare:downloadsAllowed?(f:any)=>setThumbnailAction({item:f,action:'share'}):undefined,onMove:(f:any)=>chooseMove(f,false),onDelete:(f:any)=>confirm(accountMessage('nfRemoveFileTitle','Remove file?'),accountMessage('nfRemoveFileBody','This permanently removes the file.'),()=>run(()=>mutate('files/'+f.id,{},'DELETE'),accountMessage('fiFileRemoved','File removed.')))}),onRefresh:refreshFiles});
      };

      function renderNameEditor(label:string,name:string,onChange:(value:string)=>void,save:()=>void,cancel:()=>void,protect=false,creating=false){
        return <View style={styles.finderName}>
          <TextInput autoFocus accessibilityLabel={label} value={name} onChangeText={onChange}
            onSubmitEditing={save} maxLength={160} returnKeyType="done" editable={!busy}
            style={[styles.finderInput,{color:colors.ink,borderColor:colors.line}]}/>
          <View style={{flexDirection:'row',justifyContent:'flex-end',alignItems:'center',gap:4}}>
          {creating&&<Pressable accessibilityRole="switch" accessibilityLabel={accountMessage('libLibrary','Library')} accessibilityState={{checked:creatingPhotos}} onPress={()=>setCreatingPhotos(!creatingPhotos)} style={[styles.fileToolbarButton,{backgroundColor:creatingPhotos?colors.soft:undefined}]}><Ionicons name="library-outline" color={colors.accent} size={20}/></Pressable>}
          {protect&&<Pressable accessibilityRole="switch" accessibilityLabel={accountMessage('fiSecureFolder','Secure folder')} accessibilityState={{checked:creatingSecureFolder}}
            disabled={busy} onPress={()=>setCreatingSecureFolder(!creatingSecureFolder)}
            style={[styles.fileToolbarButton,{backgroundColor:creatingSecureFolder?colors.soft:undefined}]}>
            <Ionicons name="lock-closed-outline" color={colors.accent} size={20}/>
          </Pressable>}
          {icon(accountMessage('fiSaveName','Save name'),'checkmark-outline',save)}
          {icon(accountMessage('cancel','Cancel'),'close-outline',cancel)}
          </View>
        </View>;
      }
      function saveRename(id:string,isFolder:boolean){
        const name=renameEntry?.name.trim();
        if(!name)return;
        run(async()=>{await mutate('files/'+(isFolder?'folders/':'')+id,{name},'PATCH');setRenameEntry(null);},isFolder?accountMessage('fiFolderRenamed','Folder renamed.'):accountMessage('fiFileRenamed','File renamed.'));
      }
      function itemActions(item:Entry,isFolder:boolean){
        const actions=[
          // `id` is what the code compares; `text` is the translated label.
          {id:'select',text:accountMessage('fiSelect','Select'),onPress:()=>{setCreatingFolder(false);setRenameEntry(null);selection.select([{...item,folder:isFolder}]);}},
          {id:'rename',text:accountMessage('lvRename','Rename'),onPress:()=>{const rename=()=>{if(photoLibrary&&!isFolder){setThumbnailName(item.name);setThumbnailAction({item,action:'rename'});return;}setCreatingFolder(false);setRenameEntry(item);};if(item.secure)openSecureFiles(item.id,false,item.hidden);else rename();}},
          ...(!isFolder&&downloadsAllowed?[{id:'download',text:downloads.available(item)?accountMessage('lvRemoveLocal','Remove local download'):accountMessage('lvKeepDownloaded','Keep downloaded'),onPress:()=>void downloads.toggle(item)}]:[]),
          ...(!isFolder&&downloadsAllowed?[{id:'share',text:accountMessage('lvShare','Share'),onPress:()=>{setThumbnailAction({item,action:'share'});}}]:[]),
          {id:'move',text:accountMessage('lvMove','Move'),onPress:()=>item.secure?openSecureFiles(item.id,false,item.hidden):chooseMove(item,isFolder)},
          {id:'delete',text:accountMessage('naDelete','Delete'),style:'destructive' as const,onPress:()=>{const remove=()=>confirm(isFolder?accountMessage('nfRemoveFolderTitle','Remove folder and contents?'):accountMessage('nfRemoveFileTitle','Remove file?'),isFolder?accountMessage('nfRemoveFolderBody','This permanently removes the folder and everything inside it.'):accountMessage('nfRemoveFileBody','This permanently removes the file.'),()=>run(()=>mutate('files/'+(isFolder?'folders/':'')+item.id+(isFolder?'?recursive=1':''),{},'DELETE'),isFolder?accountMessage('nfFolderRemoved','Folder removed.'):accountMessage('fiFileRemoved','File removed.')));if(item.secure)openSecureFiles(item.id,false,item.hidden);else remove();}},
        ];
        return actions;
      }
      const actionIcons={rename:'pencil-outline',share:'share-social-outline',move:'folder-open-outline',delete:'trash-outline'} as const;
      // Only descriptors are common to tiles. Resolve callbacks for the actual
      // item on demand so no cell can accidentally run another file’s command.
      const menuLabels=new Map<string,{name:string;label:string}[]>();
      function menuProps(item:Entry,isFolder:boolean){
        if(offline||selection.selection)return {};
        const group=isFolder?'folder':!downloadsAllowed?'private':downloads.available(item)?'saved':'remote';
        if(!menuLabels.has(group)){
          menuLabels.set(group,itemActions(item,isFolder).map(action=>({name:action.id,label:action.text})));
        }
        const open=()=>{
          if(!busy)showDialog(item.name,undefined,[...itemActions(item,isFolder),{text:accountMessage('cancel','Cancel'),style:'cancel'}]);
        };
        return {
          onLongPress:open,
          onPointerDown:({nativeEvent}:{nativeEvent:{button:number}})=>{if(nativeEvent.button===2)open();},
          accessibilityActions:menuLabels.get(group),
          onAccessibilityAction:({nativeEvent}:{nativeEvent:{actionName:string}})=>{
            if(!busy)itemActions(item,isFolder).find(action=>action.id===nativeEvent.actionName)?.onPress();
          },
        };
      }
      function createFolder(){
        const name=folderName.trim();
        if(!name||folderSubmission.current)return;
        folderSubmission.current=true;
        run(async()=>{
          try{
            const found=files?.secureFolders&&name.length>=8?await api('files/secure/reveal',{phrase:name}):{};
            if(found.folder){showHiddenFolder(found.parent);return;}
            if(creatingSecureFolder){chooseLockMethod(undefined,name,creatingPhotos?'library':undefined);return;}
            await mutate('files/folders',{name,folder,kind:creatingPhotos?'library':'regular'});setFolderName('');setCreatingFolder(false);setStatus(accountMessage('fiFolderCreated','Folder created.'));
          }finally{folderSubmission.current=false;}
        });
      }
      content=<>
        {offline&&active&&localItem&&localItem.track.owner===account.id&&localItem.track.folder===folder&&
          <LocalFilePreview item={localItem} token={token} colors={colors} close={closeLocal}/>}
        <Modal visible={active&&(!!pinRequest)} transparent animationType="fade" onRequestClose={()=>{if(!pinBusy){setPinRequest(null);setFolderPin('');}}}>
          <View style={{flex:1,justifyContent:'center',padding:22,backgroundColor:'#0007'}}>
            <View style={{gap:14,padding:20,borderRadius:18,backgroundColor:colors.panel}}>
              <Ionicons name="lock-closed-outline" size={28} color={colors.accent}/>
              <Text style={{color:colors.ink,fontSize:20,fontWeight:'700'}}>{pinRequest?.create||pinRequest?.configure?accountMessage('nfSetPin','Set folder PIN'):accountMessage('nfUnlockName','Unlock {name}').replace('{name}',pinRequest?.item?.name??'')}</Text>
              <Text style={{color:colors.muted}}>{accountMessage('nfPinHelp','Use 4–12 digits. Six or more is recommended.')}</Text>
              <TextInput accessibilityLabel={accountMessage('nfFolderPin','Folder PIN')} autoFocus secureTextEntry keyboardType="number-pad" maxLength={12} value={folderPin} onChangeText={value=>setFolderPin(value.replace(/[^0-9]/g,''))} style={{minHeight:46,padding:10,borderWidth:1,borderRadius:8,borderColor:colors.line,color:colors.ink}}/>
              {!!pinError&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{pinError}</Text>}
              <View style={styles.actions}>{button(accountMessage('cancel','Cancel'),()=>{setPinRequest(null);setFolderPin('');},pinBusy)}{button(pinRequest?.create?accountMessage('lvCreate','Create'):pinRequest?.configure?accountMessage('lvSave','Save'):accountMessage('nfUnlock','Unlock'),()=>void acceptPin(),pinBusy||!/^\d{4,12}$/.test(folderPin))}</View>
            </View>
          </View>
        </Modal>
        <Modal visible={active&&(!!folderEdit)} transparent animationType="fade" onRequestClose={()=>setFolderEdit(null)}>
          <View style={{flex:1,justifyContent:'center',padding:22,backgroundColor:'#0007'}}>
            <View style={{gap:10,padding:20,borderRadius:18,backgroundColor:colors.panel}}>
              {folderEdit?.action==='menu'?(()=>{
                const item=files?.breadcrumbs.at(-1)??folderEdit.item;
                const convertBlocked=!item.kind&&!!item.convertError;
                const rowBtn=(label:string,onPress:()=>void,disabled=false,danger=false)=><Pressable accessibilityRole="button" disabled={disabled||busy} onPress={onPress} style={{paddingVertical:11,paddingHorizontal:12,borderRadius:10,backgroundColor:colors.soft,opacity:disabled?0.45:1}}><Text style={{color:danger?colors.danger:colors.ink,fontWeight:'600'}}>{label}</Text></Pressable>;
                return <>
                  <Text style={{color:colors.ink,fontSize:20,fontWeight:'700'}}>{item.name}</Text>
                  {files?.secureFolders&&(item.secure?<>
                    {rowBtn(item.hidden?accountMessage('nfUnhideFolder','Unhide folder'):accountMessage('nfHideFolder','Hide folder'),()=>{setFolderEdit(null);if(item.hidden)void run(async()=>{await api('files/secure/unhide',{folder:item.id});await refreshFiles();});else{setFolderEditValue('');setFolderEdit({action:'hide',item});}})}
                    {rowBtn(accountMessage('nfChangeLock','Change PIN / Passkey'),()=>{setFolderEdit(null);chooseLockMethod(item);})}
                    {rowBtn(accountMessage('nfRemoveAuth','Remove authentication'),()=>{setFolderEdit(null);confirm(accountMessage('nfRemoveAuthTitle','Remove authentication?'),accountMessage('nfRemoveAuthBody','This removes the folder lock.'),()=>run(async()=>{const result=await api('files/secure/configure',{folder:item.id,method:'regular'});await cleanupNativePasskeys(result.credentialCleanup);await refreshFiles();}));})}
                  </>:rowBtn(accountMessage('nfMakeSecure','Make secure folder'),()=>{setFolderEdit(null);chooseLockMethod(item);}))}
                  <View>
                    {rowBtn(item.kind?accountMessage('nfConvertRegular','Convert to regular folder'):accountMessage('nfConvertLibrary','Convert to library'),()=>{
                      setFolderEdit(null);
                      confirm(accountMessage('nfConvertTitle','Convert folder?'),accountMessage('nfConvertBody','Original files and folder protection are preserved.'),()=>run(async()=>{await api('files/folders/'+item.id,{kind:item.kind?'regular':'library'},'PATCH');await refreshFiles();}));
                    },convertBlocked)}
                    {convertBlocked&&<Text style={{color:'#dc2626',fontSize:12,marginTop:4}}>{item.convertError}</Text>}
                  </View>
                  {rowBtn(accountMessage('nfRenameFolder','Rename folder'),()=>{setFolderEditValue(item.name);setFolderEdit({action:'rename',item});})}
                  {rowBtn(accountMessage('nfMoveFolder','Move folder'),()=>{setFolderEdit(null);chooseMove(item,true);})}
                  {rowBtn(accountMessage('nfDeleteFolder','Delete folder'),()=>{setFolderEdit(null);confirm(accountMessage('nfRemoveFolderTitle','Remove folder and contents?'),accountMessage('nfRemoveFolderBody','This permanently removes the folder and everything inside it.'),()=>run(async()=>{const result=await api('files/folders/'+item.id+'?recursive=1',{},'DELETE');await cleanupNativePasskeys(result.credentialCleanup);leaveCurrentFolder();}));},false,true)}
                  {button(accountMessage('cancel','Cancel'),()=>setFolderEdit(null))}
                </>;
              })():<>
              <Text style={{color:colors.ink,fontSize:20,fontWeight:'700'}}>{folderEdit?.action==='hide'?accountMessage('nfHideFolder','Hide folder'):accountMessage('nfRenameFolder','Rename folder')}</Text>
              {folderEdit?.action==='hide'&&<Text style={{color:colors.muted}}>{accountMessage('nfPassphraseHelp','Enter a passphrase of at least 8 characters. Use it in New folder to reveal this folder.')}</Text>}
              <TextInput accessibilityLabel={folderEdit?.action==='hide'?accountMessage('nfFolderPassphrase','Folder passphrase'):accountMessage('fiFolderName','Folder name')} autoFocus secureTextEntry={folderEdit?.action==='hide'} value={folderEditValue} onChangeText={setFolderEditValue} maxLength={160} style={{minHeight:46,padding:10,borderWidth:1,borderRadius:8,borderColor:colors.line,color:colors.ink}}/>
              <View style={styles.actions}>{button(accountMessage('cancel','Cancel'),()=>setFolderEdit(null))}{button(accountMessage('lvSave','Save'),()=>run(async()=>{
                if(!folderEdit)return;
                if(folderEdit.action==='hide')await api('files/secure/hide',{folder:folderEdit.item.id,phrase:folderEditValue});
                else await api('files/folders/'+folderEdit.item.id,{name:folderEditValue},'PATCH');
                setFolderEdit(null);setFolderEditValue('');await refreshFiles();
              }),busy||folderEditValue.trim().length<(folderEdit?.action==='hide'?8:1))}</View>
              </>}
            </View>
          </View>
        </Modal>
        <Modal visible={active&&(!!movingFile)} onRequestClose={()=>setMovingFile(null)} presentationStyle="pageSheet">
          <SafeAreaView style={{flex:1,backgroundColor:colors.panel}}>
            <ScrollView contentContainerStyle={{padding:20,gap:10}}>
              {movingFile&&<>
                <Text accessibilityRole="header" style={{fontSize:21,fontWeight:'700',color:colors.ink}}>{accountMessage('lvMoveName','Move {name}').replace('{name}',movingFile.name)}</Text>
                <DestinationPicker
                  colors={colors}
                  folders={fileDestinations}
                  items={[destinationFile(
                    movingFile.folder?movingFile:
                      files?.files.find(file=>file.id===movingFile.id)??movingFile,
                    folderKind
                  )]}
                  current={folder}
                  busy={busy}
                  onCancel={()=>setMovingFile(null)}
                  onConfirm={target=>run(async()=>{
                    await mutate(
                      'files/'+(movingFile.folder?'folders/':'')+movingFile.id,
                      {folder:target},
                      'PATCH'
                    );
                    if(movingFile.id===folder)leaveCurrentFolder();
                    setMovingFile(null);
                  },accountMessage('nfItemMoved','Item moved.'))}
                />
              </>}
            </ScrollView>
          </SafeAreaView>
        </Modal>
        {fileNavigation.resume&&fileNavigation.active&&active&&files&&acceptedListing.current===files&&
          (!offline||!downloadsAllowed||downloads.ready)&&
          <ResumePreview anchor={fileNavigation.resume} apply={anchor=>{
            fileNavigation.consumeResume?.();
            if(!downloadsAllowed||!fileViewMemory||selection.selection||selectedPhoto||offline&&!offlineViewer)return;
            const item=resumeFile(anchor,account.id,files,offline?downloads.available:undefined);
            if(!item)return;
            if(anchor.kind==='photos'){
              if(!favoritesOnly||item.favorite)setSelectedPhoto(item.id);
            }else if(anchor.standalone)openStandalone(item);
            else openLibrary(item,anchor.favorites,anchor.favorites?files.files.filter(file=>file.favorite):undefined,!!anchor.playing);
          }}/>}
        <NativeFileDrop enabled={!!files&&fileNavigation.active&&active} color={colors.muted} line={colors.line} maxBytes={Math.max(0,(files?.limit??0)-(files?.used??0))} accept={(uri,name)=>{try{acceptSources([droppedTransfer(uri,name)]);}catch(error){report(error);}}} report={setStatus}>
        <NativeFileToolbar colors={colors} offline={offline} actions={actions}
          busy={busy||selection.working} reading={readingFiles&&!!files}
          path={files&&files.breadcrumbs.length>1?()=>showDialog(accountMessage('fiPath','Folder path'),undefined,[
            {text:accountMessage('fiYourFiles','Your files'),onPress:()=>openFolder(null)},
            ...files.breadcrumbs.slice(0,-1).map(item=>({text:item.name,onPress:()=>openFolder(item.id,item.name)})),
            {text:accountMessage('cancel','Cancel'),style:'cancel'},
          ]):undefined}
          settings={folder?folderSettings:undefined}
          archive={folder&&anyLibrary&&downloadsAllowed?()=>void shareDownload(
            'files/folders/'+folder+'?libraryArchive=1',(files?.breadcrumbs.at(-1)?.name??accountMessage('libLibrary','Library'))+'.library',token
          ).catch(report):undefined}
          photos={photoLibrary?{count:photoItems.length,favorites:favoritesOnly,filter:photoFilter}:undefined}
          uploadLabel={photoLibrary?accountMessage('fiAddPhotos','Add photos'):anyLibrary?
            accountMessage('libAddTo','Add to {library}').replace('{library}',libraryLabelInline(folderKind)):
            accountMessage('fiUploadFiles','Upload files')}
          upload={()=>{setStatus('');void (photoLibrary?pickPhotosAsync():pickDocumentsAsync()).then(acceptSources).catch(report);}}
          cancelDownload={downloads.progress?downloads.cancel:undefined}
          selection={selection.selection?picked.length:null}
          select={()=>{setCreatingFolder(false);setRenameEntry(null);selection.select([]);}}
          selectAll={()=>selection.select(actions.all?[]:selectable)}
          cancel={selection.cancel}
          move={()=>{setMoveTarget(folder);void api('files/destinations').then(result=>{
            setFileDestinations(result.folders);setBulkAction('move');
          }).catch(report);}}
          share={()=>setBulkAction('share')}
          keep={downloadsAllowed?()=>{
            const selected=photoItems.filter(file=>selection.selection?.has(file.id));
            selection.cancel();void downloads.keep(selected);
          }:undefined}
          download={()=>void applyBulk('download').catch(report)}
          remove={()=>confirm(accountMessage('nfRemoveSelectedTitle','Remove selected items?'),
            (picked.length===1?accountMessage('fiRemoveSelectedOne','Permanently remove {count} selected item and any folder contents?'):
              accountMessage('fiRemoveSelectedOther','Permanently remove {count} selected items and any folder contents?')).replace('{count}',String(picked.length)),
            ()=>void applyBulk('delete').catch(report))}
        />
        {selection.selection&&picked.some(item=>item.folder)&&paragraph(accountMessage('fiFilesOnlyHint','Share and Download are available for files.'))}
        {selection.selection&&picked.some(item=>item.secure||item.hidden)&&paragraph(accountMessage('fiSecureSelectionHint','Open a secure folder to authorize moving or deleting it.'))}
        {(!offline||offlineViewer)&&specializedLibrary&&folderKind&&<LibraryViewer onOfficeCopy={saveOfficeCopy} downloads={downloadsAllowed?downloads:undefined} kind={folderKind} items={files?.files??[]} token={token} mediaPathPrefix="/account/files" apiPathPrefix="files"
          request={viewerRequest} offlineMedia={offline?offlineViewer?.media:undefined} offlineEdits={offline&&!!offlineViewer?.queuesEdits} canEdit={!busy&&!offline}
          selection={offline?null:selection.selection} selectionWorking={selection.working} onToggleSelect={selection.toggle}
          onItemMenu={offline?undefined:item=>menuProps(item,false).onLongPress?.()}
          onOpenPreview={fileNavigation.openPreview?openLibrary:undefined}
          onDownload={exportFile}
          onRename={offline?undefined:(item,name)=>api('files/'+item.id,{name},'PATCH').then(()=>refreshFiles())}
          onShare={offline||!downloadsAllowed?undefined:item=>setThumbnailAction({item,action:'share'})}
          onMove={offline?undefined:item=>chooseMove(item,false)}
          onDelete={offline?undefined:item=>confirm(accountMessage('nfRemoveFileTitle','Remove file?'),accountMessage('nfRemoveFileBody','This permanently removes the file.'),()=>run(()=>mutate('files/'+item.id,{},'DELETE'),accountMessage('fiFileRemoved','File removed.')))}
          onCreateNote={offline?undefined:async(name,noteContent)=>{const b64=btoa(unescape(encodeURIComponent(noteContent)));await api('files',{name,folder,content:b64},'POST');await refreshFiles();}}
          onRefresh={refreshFiles} colors={colors}/>}
        {!offline&&bulkAction&&selection.selection&&<Modal visible={active&&fileNavigation.active} onRequestClose={()=>{if(!selection.working)setBulkAction(null);}} presentationStyle="pageSheet">
          <SafeAreaView style={{flex:1,backgroundColor:colors.panel}}>
          {sheetHeader(bulkAction==='move'?accountMessage('fiMoveSelected','Move selected items'):accountMessage('fiShareSelected','Share selected files'),selection.working,()=>setBulkAction(null))}
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
            contentContainerStyle={{padding:20,gap:12}}>
            {bulkAction==='move'?<>
              <DestinationPicker
                colors={colors}
                folders={fileDestinations}
                items={picked.map(item=>destinationFile(item,folderKind))}
                current={folder}
                busy={selection.working}
                onConfirm={target=>void applyBulk('move',target).catch(report)}
              />
            </>:<NativeShareRecipients token={token} colors={colors} busy={selection.working}
              onChoose={id=>void applyBulk('share',id).catch(report)}/>}
          </ScrollView></SafeAreaView>
        </Modal>}
        {!anyLibrary&&<View style={fileLine}><Text accessibilityRole="header" style={[styles.finderName,{color:colors.muted}]}>{accountMessage('fiName','Name')}</Text>
          <Text accessibilityRole="header" style={{color:colors.muted}}>{accountMessage('lvSize','Size')}</Text></View>}
        {!offline&&!anyLibrary&&<View style={fileLine}>
          <Ionicons name="folder-outline" size={21} color={colors.accent} accessible={false}/>
          {creatingFolder?renderNameEditor(accountMessage('fiNewFolderName','New folder name'),folderName,setFolderName,createFolder,()=>setCreatingFolder(false),!!files?.secureFolders,true):
            <Pressable accessibilityRole="button" disabled={busy} style={[styles.finderName,{minHeight:44,justifyContent:'center'}]}
              onPress={()=>{setFolderName('');setRenameEntry(null);setCreatingSecureFolder(false);setCreatingPhotos(false);setCreatingFolder(true);}}>
              <Text style={{color:colors.accent,fontWeight:'700'}}>{accountMessage('fiNewFolder','New folder')}</Text>
            </Pressable>}
        </View>}
        {!folder&&files?.appContainers?.filter(app=>app.showInFiles).map(app=>
          <Pressable accessibilityRole={(app.canBrowse??app.canManage)?"button":undefined} disabled={!(app.canBrowse??app.canManage)} key={app.client} onPress={()=>fileNavigation.openContainer(app)} style={fileLine}>
            <AppIcon icon={app.icon} color={colors.accent} compact/>
            <Text style={[styles.finderName,{color:colors.ink,fontWeight:'700'}]}>{app.name}</Text>
            {paragraph(formatBytes(app.bytes))}
            {(app.canBrowse??app.canManage)&&<Ionicons accessible={false} name="chevron-forward" size={18} color={colors.muted}/>}
          </Pressable>)}
        {files?.folders.map(item=><View style={fileLine} key={item.id}>
          <Ionicons name={folderIconName(item)} size={21} color={colors.accent} accessible={false}/>
          {selection.selection?choose({...item,folder:true}):renameEntry?.id===item.id?renderNameEditor(accountMessage('fiFolderName','Folder name'),renameEntry.name,name=>setRenameEntry({...renameEntry,name}),()=>saveRename(item.id,true),()=>setRenameEntry(null)):
            <Pressable accessibilityRole="button" {...menuProps(item,true)} style={[styles.finderName,{minHeight:44,justifyContent:'center'}]} onPress={()=>item.secure?openSecureFiles(item.id,false,item.hidden):openFolder(item.id,item.name)}>
              <Text style={{color:colors.ink,fontWeight:'700'}}>{item.name}</Text>
            </Pressable>}
          {paragraph(formatBytes(item.size??0))}
          {!offline&&!selection.selection&&!compactFiles&&itemActions(item,true).filter(action=>action.id!=='select').map(action=><View key={action.id}>{icon(action.text+' '+item.name,actionIcons[action.id as keyof typeof actionIcons],action.onPress)}</View>)}
        </View>)}
        {transfers.rows.filter(row=>row.folder===folder).map(row=>{
          const percent=row.size?Math.floor(row.sent/row.size*100):0;
          return <View key={'upload-'+row.key} style={fileLine}>
            <Ionicons name="document-outline" size={20} color={colors.accent}/>
            <Text numberOfLines={2} style={[styles.finderName,{color:colors.ink,fontWeight:'700'}]}>{row.name}</Text>
            <View style={{minWidth:94,gap:4}} accessibilityRole="progressbar" accessibilityLabel={accountMessage('nfUploadName','Upload {name}').replace('{name}',row.name)} accessibilityValue={{min:0,max:100,now:percent}}>
              <View style={{height:4,borderRadius:3,backgroundColor:colors.line}}><View style={{height:4,borderRadius:3,width:`${percent}%`,backgroundColor:colors.accent}}/></View>
              <Text style={{fontSize:11,color:colors.muted}}>{percent}% ({formatBytes(row.sent)} / {formatBytes(row.size)})</Text>
            </View>
            {!row.finishing&&icon(accountMessage('fiCancelUpload','Cancel upload of {name}').replace('{name}',row.name),'close-outline',()=>transfers.cancel(row.key))}
          </View>;
        })}
        {offline&&photoLibrary&&<NativePreviewGroup {...gridProps}>
          {photoItems.map(item=><NativePreviewButton key={item.id} disabled={!downloads.available(item)}
            accessibilityLabel={item.name} accessibilityRole="button" onPress={()=>openLocal(item)}
            style={{width:photoEdge,height:photoEdge,alignItems:'center',justifyContent:'center',overflow:'hidden',
              borderRadius:5,backgroundColor:colors.soft,opacity:downloads.available(item)?1:0.55}}>
            <NearScreen>{active&&fileNavigation.active&&savedThumbnail(item)}</NearScreen>
            {item.favorite&&<Ionicons accessible={false} allowFontScaling={false} name="star" size={15} color="white" style={styles.fileFavorite}/>}
            <DownloadMark saved={downloads.available(item)} color="white" overlay/>
          </NativePreviewButton>)}
        </NativePreviewGroup>}
        {!offline&&photoLibrary&&<NativePreviewGroup {...gridProps}>
          {photoItems.map(item=><NativePreviewButton key={item.id}
            accessibilityRole={selection.selection?'checkbox':'button'}
            accessibilityLabel={selection.selection?item.name:accountMessage('fiViewName','View {name}').replace('{name}',item.name)}
            accessibilityState={selection.selection?{checked:selection.selection.has(item.id)}:undefined}
            disabled={selection.working} {...menuProps(item,false)}
            onPress={()=>selection.selection?selection.toggle(item.id):setSelectedPhoto(item.id)}
            style={{width:photoEdge,height:photoEdge,backgroundColor:colors.panel,borderRadius:8}}>
            <NearScreen>{fileNavigation.active&&active&&<NativePhotoPreview id={item.id} name={item.name} hash={item.sha256} cache={tileCache} token={token} color={colors.accent}/>}</NearScreen>
            <DownloadMark saved={downloads.available(item)} progress={downloads.progress?.id===item.id?downloads.progress:undefined} color="white" overlay/>
            {selection.selection&&<View style={[styles.photoCheck,{backgroundColor:colors.panel}]}>{mark(item.id)}</View>}
            {item.favorite&&<Ionicons accessible={false} allowFontScaling={false} name="star" size={15} color="white" style={styles.fileFavorite}/>}
          </NativePreviewButton>)}
        </NativePreviewGroup>}
        {photoLibrary&&favoritesOnly&&!photoItems.length&&paragraph(accountMessage('fiNoFavoritePhotos','No favorite photos.'))}
        {!offline&&thumbnailAction&&<Modal visible={active&&fileNavigation.active} onRequestClose={()=>{if(!busy)setThumbnailAction(null);}} presentationStyle="pageSheet">
          <SafeAreaView style={{flex:1,backgroundColor:colors.panel}}>
          {sheetHeader(thumbnailAction.action==='rename'?accountMessage('fiRenameFile','Rename file'):accountMessage('fiShareFile','Share file'),busy,()=>setThumbnailAction(null))}
          <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
            contentContainerStyle={{padding:20,gap:12}}>
            {thumbnailAction.action==='rename'?<><TextInput accessibilityLabel={accountMessage('lvFileName','File name')} value={thumbnailName} onChangeText={setThumbnailName} maxLength={160} style={{color:colors.ink,borderColor:colors.line,borderWidth:1,borderRadius:8,padding:12}}/>{button(accountMessage('lvSave','Save'),()=>run(async()=>{await api('files/'+thumbnailAction.item.id,{name:thumbnailName.trim()},'PATCH');setThumbnailAction(null);await refreshFiles();}),busy||!thumbnailName.trim())}</>:
              <NativeShareRecipients token={token} colors={colors} busy={busy} onChoose={id=>run(async()=>{
                await api('files/shared',{file:thumbnailAction.item.id,friend:id});
                setThumbnailAction(null);
              },accountMessage('fiAccessGranted','Access granted.'))}/>}
          </ScrollView></SafeAreaView>
        </Modal>}
        {selectedPhoto&&slides.length>0&&fileNavigation.active&&active&&<NativePhotoViewer key={offline?'saved':'online'} tileCache={tileCache} downloads={downloadsAllowed?downloads:undefined}
          onVideoSessionStart={fileNavigation.onVideoSessionStart}
          allowBackgroundVideo={!files?.breadcrumbs.some(ancestor=>ancestor.secure||ancestor.hidden)}
          standalone={!photoLibrary} items={slides} offline={!!offline} thumbnail={savedThumbnail} selected={selectedPhoto} token={token} close={()=>setSelectedPhoto(null)}
          select={setSelectedPhoto} download={item=>{
            if(!offline)return run(()=>shareDownload('files/'+item.id,item.name,token));
            const track=downloads.track(item.id);
            if(track&&downloads.available(item))void exportNativeOfflineFile(track,token,new AbortController().signal).catch(report);
          }}
          folder={folder} favoritesOnly={favoritesOnly} secure={!!files?.breadcrumbs.some(ancestor=>ancestor.secure||ancestor.hidden)} refresh={refreshFiles}/>}
        {(offline&&!offlineViewer||!specializedLibrary)&&<View>{files?.files.filter(()=>!photoLibrary).map(item=><View key={item.id} style={undefined}>
          <View style={fileLine}>
            {offline?savedThumbnail(item):<Ionicons name="document-outline" size={20} color={colors.accent} accessible={false}/>}
            {selection.selection?choose(item):renameEntry?.id===item.id?renderNameEditor(accountMessage('lvFileName','File name'),renameEntry.name,name=>setRenameEntry({...renameEntry,name}),()=>saveRename(item.id,false),()=>setRenameEntry(null)):
              <Pressable accessibilityRole="button" {...menuProps(item,false)} style={styles.finderName} disabled={offline&&!downloads.available(item)}
                onPress={()=>{
                  openStandalone(item);
                }}>
                <Text style={{color:offline&&!downloads.available(item)?colors.muted:colors.ink,fontWeight:'700'}}>{item.name}</Text>
                <DownloadMark saved={downloads.available(item)} progress={downloads.progress?.id===item.id?downloads.progress:undefined} color={colors.accent}/>
              </Pressable>}
            <View style={styles.finderActions}>
              {paragraph(formatBytes(item.size??0))}
              {!offline&&!selection.selection&&!compactFiles&&itemActions(item,false).filter(action=>action.id!=='select').map(action=><View key={action.id}>{icon(action.text+' '+item.name,
                action.id==='download'?downloads.available(item)?'cloud-done-outline':'cloud-download-outline':actionIcons[action.id as keyof typeof actionIcons],action.onPress)}</View>)}
            </View>
          </View>
        </View>)}</View>}
        {!specializedLibrary&&transfers.rows.every(row=>row.folder!==folder)&&files&&!files.files.length&&!files.folders.length&&(folder||!files.appContainers?.some(app=>app.showInFiles))&&paragraph(accountMessage('fiFolderEmpty','This folder is empty.'))}
        </NativeFileDrop>
      </>;
      break;
    }
    case 'friends': {
      const requestDisabled=busy||offline||!friendUsername.trim();
      const sendRequest=()=>{
        if(requestDisabled)return;
        run(async()=>{await api('friends/request',{username:friendUsername.trim()});setFriendUsername('');},accountMessage('frRequestSent','Request submitted.'));
      };
      content=<>{!publisher&&<>
        {!offline&&<>
        {paragraph(accountMessage('frInviteHelp','Create a one-time code and share it privately. It expires after 15 minutes.'))}
        <View style={{flexDirection:'row',flexWrap:'wrap',gap:8}}>
          <NativeActionButton colors={colors} label={accountMessage('frCreateInvite','Create invitation')} icon="link-outline"
            style={styles.inviteAction} disabled={busy} onPress={()=>{setInvite('');setInviteMode('create');run(async()=>setInvite((await api('friends/invite',{})).code));}}/>
          <NativeActionButton colors={colors} label={accountMessage('frEnterShort','Enter code')} icon="keypad-outline"
            style={styles.inviteAction} disabled={busy} onPress={()=>setInviteMode('accept')}/>
        </View>
        <View style={{flexDirection:'row',alignItems:'flex-end',gap:8}}>
          <View style={{flex:1}}>{field(accountMessage('frUsername','Friend’s username'),friendUsername,setFriendUsername,
            {maxLength:24,autoCapitalize:'none',returnKeyType:'send',onSubmitEditing:sendRequest,editable:!busy})}</View>
          <NativeActionButton colors={colors} iconOnly icon="send-outline" label={accountMessage('frSendRequest','Send request')}
            style={{alignSelf:'flex-end',height:48,width:48,backgroundColor:colors.soft}} disabled={requestDisabled} onPress={sendRequest}/>
        </View>
        </>}
        {friendRequests.map(item=>row(item.id,'@'+item.username,accountMessage('nfFriendRequest','Friend request'),<View><TrustBadges verified={item.verified} admin={item.admin} color={colors.ink}/>
          {!offline&&<>
          {button(accountMessage('frAccept','Accept'),()=>run(()=>mutate('friends/respond',{id:item.id,accept:true})))}
          {button(accountMessage('frDecline','Decline'),()=>run(()=>mutate('friends/respond',{id:item.id,accept:false})))}
          </>}
        </View>))}
        {!offline&&active&&inviteMode&&<MailScreen colors={colors} close={()=>setInviteMode(null)}>
          {inviteMode==='create'?<>
            {paragraph(accountMessage('nfShareInvitation','Share this invitation'))}
            {!!invite&&<Text selectable style={{color:colors.ink}}>{invite}</Text>}
            {!!invite&&<View style={styles.actions}><CopyButton value={invite} label={accountMessage('frCopyCode','Copy invitation code')} color={colors.accent}/>
              {button(accountMessage('nfShareInviteLink','Share invitation link'),()=>void Share.share({message:accountHost+'/friends#invite='+invite}))}</View>}
          </>:<>
            {field(accountMessage('frInviteFrom','Invitation from a friend'),friendCode,setFriendCode,{maxLength:32,autoCapitalize:'none'})}
            {button(accountMessage('frAcceptInvitation','Accept invitation'),()=>run(async()=>{await api('friends/accept',{code:friendCode.trim()});setFriendCode('');await load();setInviteMode(null);},accountMessage('nfInviteAccepted','Invitation accepted.')),busy||![10,32].includes(friendCode.trim().length))}
          </>}
          {status&&paragraph(status)}
          {button(accountMessage('closeViewer','Close'),()=>setInviteMode(null))}
        </MailScreen>}
        {directory?.incomplete&&<View style={{gap:8}}>
          {paragraph(accountMessage('frUnavailable','Some lists couldn’t be loaded.'))}
          {!offline&&button(accountMessage('dirRetry','Try again'),()=>run(load))}
        </View>}
        {!!friends.length&&<Text accessibilityRole="header" style={[styles.label,{color:colors.ink}]}>{accountMessage('frPeople','Your friends')}</Text>}
        {friendList.searchable&&<DirectorySearch colors={colors} pending={false} query={friendList.query} change={friendList.change}/>}
        {!!friendList.query&&!friendList.visible.length&&paragraph(accountMessage('uiNoResults','No results.'))}
        <ListPages state={friendList.pages} label={accountMessage('friends','Friends')} colors={colors}/>
        {friendList.visible.map(friend=><View key={friend.id} style={{gap:10,borderTopWidth:1,borderTopColor:colors.line,paddingTop:12}}>
          <View style={{flexDirection:'row',gap:10,alignItems:'center'}}>
            {friend.avatar?<Image style={{width:36,height:36,borderRadius:18}} source={{uri:accountHost+friend.avatar}}/>:<Ionicons name="person-circle-outline" size={36} color={colors.muted}/>}
            <View style={{flexShrink:1,gap:4}}>{paragraph('@'+friend.username)}<TrustBadges verified={friend.verified} admin={friend.admin} color={colors.ink}/></View>
          </View>
          {!offline&&<>
          <View style={{flexDirection:'row',alignItems:'center',gap:8}}>
            <DavContactLink friend={friend.id} username={friend.username} token={token} colors={colors}/>
            <NativeActionButton colors={{...colors,accent:colors.danger}} iconOnly icon="person-remove-outline" disabled={busy}
              label={accountMessage('frRemove','Remove friend')+' @'+friend.username}
              onPress={()=>confirm(formatAccountMessage('nfRemoveFriendTitle',{name:friend.username}),
                accountMessage('nfRemoveFriendBody','Both accounts will lose access to files shared through this friendship.'),
                ()=>run(()=>mutate('friends/'+friend.id,{},'DELETE'),accountMessage('nfFriendRemoved','Friend removed.')))}/>
          </View>
          {friend.contactLinkKey&&<FriendContactLink linkKey={friend.contactLinkKey} colors={colors}/>}
          </>}
        </View>)}
        {directory?.shared&&<>
        <Text accessibilityRole="header" style={[styles.label,{color:colors.ink}]}>{accountMessage('sharedWithYou','Shared with you')}</Text>
        {!incoming.length&&paragraph(accountMessage('frNoShared','No files have been shared with you.'))}
        <ListPages state={incomingPage} label={accountMessage('sharedWithYou','Shared with you')} colors={colors}/>
        {incoming.slice(incomingPage.start,incomingPage.end).map(file=>row(file.id,file.name,accountMessage('frFromUser','From @{name}').replace('{name}',String(file.from)),offline?null:fileAction(accountMessage('frDownload','Download {name}').replace('{name}',file.name),'download-outline',
          ()=>run(()=>shareDownload('files/shared/'+file.id,file.name,token)))))}
        <Text accessibilityRole="header" style={[styles.label,{color:colors.ink}]}>{accountMessage('frYouShared','Files you shared')}</Text>
        {!outgoing.length&&paragraph(accountMessage('frShareHint','Choose a file in Files to share with a friend.'))}
        <ListPages state={outgoingPage} label={accountMessage('frYouShared','Files you shared')} colors={colors}/>
        {outgoing.slice(outgoingPage.start,outgoingPage.end).map(file=>row(file.id,file.name,accountMessage('nfWithUser','With @{name}').replace('{name}',String(file.to)),offline?null:button(accountMessage('frRevoke','Revoke access'),
          ()=>run(()=>mutate('files/shared/'+file.id,{},'DELETE'),accountMessage('nfAccessRevoked','Access revoked.')))))}
        </>}
        {recordIndex&&(recordIndex.sources.length>0||recordIndex.incoming.length>0||recordIndex.outgoing.length>0)&&<>
          <Text accessibilityRole="header" style={[styles.label,{color:colors.ink}]}>{accountMessage('sharedAppData','Shared app data')}</Text>
          {recordIndex.sources.map(app=><View key={app.id}>{button(app.name,()=>openDetail?.({kind:'friend-source',id:app.id}))}</View>)}
          {recordIndex.incoming.map(item=>row(item.id,placeLabel(item.value),accountMessage('frFromUser','From @{name}').replace('{name}',item.username)))}
          {recordIndex.outgoing.map(item=>row(item.id,placeLabel(item.value),accountMessage('frToUser','To @{name}').replace('{name}',item.username),button(accountMessage('frRevoke','Revoke access'),
            ()=>run(()=>mutate('friends/records/'+item.id,{},'DELETE'),accountMessage('nfAccessRevoked','Access revoked.')))))}
        </>}</>}
        {publisher&&<>
          {!places.length&&paragraph(accountMessage('nfNoPlaces','No shareable places in this app.'))}
          {places.map(place=>row(place.id,placeLabel(place.value),'',button(
            placeSelection===place.id?accountMessage('nfCancelSelection','Cancel selection'):accountMessage('nfSelectPlace','Select place'),()=>setPlaceSelection(previous=>previous===place.id?'':place.id),
          )))}
          {placeCursor&&button(accountMessage('frMorePlaces','Load more places'),()=>run(async()=>{
            const page=await api('friends/records?source='+encodeURIComponent(publisher)+'&cursor='+encodeURIComponent(placeCursor));
            setPlaces(previous=>[...previous,...page.records]);setPlaceCursor(page.nextCursor);
          }))}
          {!!placeSelection&&friends.map(friend=><View key={friend.id}>{button(accountMessage('frSharePlace','Share this place with @{name}').replace('{name}',friend.username),()=>run(async()=>{
            await api('friends/records',{friend:friend.id,source:publisher,id:placeSelection});setPlaceSelection('');await load();
          },accountMessage('frPlaceShared','Place shared.')))}</View>)}
        </>}
      </>;
      break;
    }
    case 'support':
      content=<NativeSupport token={token} colors={colors} offline={!!offline}/>;
      break;
    case 'admin':
      if(!account.admin){content=paragraph(accountMessage('nfAdminRequired','Administrator access is required.'));break;}
      if(!adminAuthorized){
        content=button(accountMessage('nfAuthenticate','Authenticate'),()=>run(async()=>{if(await nativeReauthenticate(token))await load();}));
        break;
      }
      content=<>
        {!detail&&<AdminSearch token={token} colors={colors} open={(category,item)=>{
          if(category==='support'){
            openDetail?.({kind:'admin-support',id:item.id});
          }else if(category==='storage'||category==='usernames'){
            openDetail?.({kind:category==='storage'?'admin-volumes':'admin-usernames'});
          }else if(category==='apps'){
            openDetail?.({kind:'admin-app',id:item.id,owner:item.username});
          }else if(item.username){
            openDetail?.({kind:'admin-account',id:item.username});
          }
        }}/>}
        {!detail&&<AdminStorageDefaults token={token} colors={colors}/>}
        {(!detail||detail.kind==='admin-account'||(detail.kind==='admin-app'&&detail.owner))&&<NativeAdminUsers token={token} colors={colors}
          requested={detail?.kind==='admin-account'?{username:detail.id}:detail?.kind==='admin-app'&&detail.owner?{username:detail.owner,app:detail.id}:undefined}
          active={active} close={()=>closeDetail?.()} openAccount={id=>openDetail?.({kind:'admin-account',id})}
          openApp={(id,owner)=>openDetail?.({kind:'admin-app',id,owner})} openStorage={openAdminStorage}/>}
        {(!detail||detail.kind==='admin-usernames')&&<Surface colors={colors}>
        <SurfaceTitle colors={colors} title={accountMessage('nfUsernameRequests','Username requests')} icon="id-card-outline" tint="lavender"/>
        {usernameRequests.length===0&&paragraph(accountMessage('nfNoConfirmed','No confirmed requests.'))}
        {usernameRequests.slice(usernamePage.start,usernamePage.end).map(item=>row(item.id,'@'+item.previous+' → @'+item.proposed,accountMessage('nfConfirmedByHolder','Confirmed by the account holder'),
          <View style={styles.actions}>{(['approve','reject'] as const).map(action=><View key={action}>
            {button(action==='approve'?accountMessage('nfApproveChange','Approve change'):accountMessage('nfDeclineRequest','Decline request'),()=>run(async()=>{
              await api('admin/username-changes',{id:item.id,action});await load();
            },action==='approve'?accountMessage('nfUsernameChanged','Username changed.'):accountMessage('nfRequestDeclined','Request declined.')))}
          </View>)}</View>))}
        <ListPages state={usernamePage} label={accountMessage('nfUsernameRequests','Username requests')} colors={colors}/>
        </Surface>}
        {(!detail||supportId)&&<Surface colors={colors}>
        <SurfaceTitle colors={colors} title={accountMessage('nfSupportInbox','Support inbox')} icon="mail-open-outline" tint="mint"/>
        {request?<>
          {row(request.id,request.message.subject||accountMessage('noSubject','(No subject)'),request.message.sender)}
          {paragraph(request.message.text)}
          {request.message.external&&paragraph(accountMessage('nfUnverifiedSender','Unverified email sender. External replies require a configured sender.'))}
          {request.message.canReply&&<>
            {field(accountMessage('nfReply','Reply'),supportText,setSupportText,{multiline:true,maxLength:3000,editable:!busy})}
            {button(accountMessage('nfSendReply','Send mailbox reply'),()=>run(async()=>{
              await api('admin/support/'+request.id,{text:supportText});
              closeDetail?.();
            },accountMessage('nfReplyDelivered','Reply delivered to Mail.')),busy||!supportText.trim())}
          </>}
          {button(accountMessage('nfRemoveRequest','Remove request'),()=>confirm(accountMessage('nfRemoveRequestTitle','Remove this support request?'),accountMessage('nfRemoveRequestBody','This removes it for every administrator.'),()=>run(async()=>{
            await api('admin/support/'+request.id,{},'DELETE');closeDetail?.();
          },accountMessage('nfRequestRemoved','Request removed.'))))}
        </>:supportId?(status?null:paragraph(accountMessage('nfLoadingRequest','Loading support request…'))):<>
          {button(accountMessage('nfRefreshRequests','Refresh requests'),()=>run(load))}
          {!requests.length&&paragraph(accountMessage('nfNoSupport','No support requests.'))}
          {requests.slice(supportPage.start,supportPage.end).map(item=><View key={item.id}>{button((item.external?accountMessage('nfIncomingEmail','Incoming email'):item.replied?accountMessage('nfAnsweredRequest','Answered request'):accountMessage('nfAccountRequest','Account request'))+' · '+new Date(item.received).toLocaleString(),
            ()=>openDetail?.({kind:'admin-support',id:item.id}))}</View>)}
          <ListPages state={supportPage} label={accountMessage('nfSupportRequests','Support requests')} colors={colors}/>
        </>}
        </Surface>}
        {(!detail||detail.kind==='admin-volumes'||(detail.kind==='admin-app'&&!detail.owner))&&<NativeAdminInventory token={token} colors={colors}
          volumesOnly={detail?.kind==='admin-volumes'} active={active} selectedApp={detail?.kind==='admin-app'?detail.id:undefined}
          openApp={id=>openDetail?.({kind:'admin-app',id})} openStorage={openAdminStorage}/>}
      </>;
      break;
    case 'mail':{
      const filters=[{label:accountMessage('nfAllMessages','All messages'),value:'all'},{label:accountMessage('nfUnread','Unread'),value:'unread'},{label:accountMessage('nfRead','Read'),value:'read'},{label:accountMessage('nfFlagged','Flagged'),value:'flagged'},{label:accountMessage('nfAttachments','Attachments'),value:'attachments'}];
      const sorts=[{label:accountMessage('nfNewest','Newest first'),value:'newest'},{label:accountMessage('nfOldest','Oldest first'),value:'oldest'},{label:accountMessage('subject','Subject'),value:'subject'},{label:accountMessage('nfSender','Sender'),value:'sender'},{label:accountMessage('lvSize','Size'),value:'size'}];
      const custom=!['INBOX','Archive','Sent','Drafts','Junk','Trash','*'].includes(mailFolder);
      const mailBatch=mailSelection(messages,selectedMail,mailFolder);
      const permanentlyDelete=(ids:string[])=>run(async()=>{
        const {deleted}=await api('inbox',{ids,folder:'Trash'},'DELETE');
        if(!deleted)throw new Error('Mail is no longer in Trash.');
        if(mailId){closeDetail?.();return;}
        setSelectedMail([]);setSelectingMail(false);await refreshMail();
      },accountMessage('nfMailDeleted','Mail deleted.'));
      const deleteMail=(ids:string[])=>confirm(accountMessage('nfDeletePermanentlyTitle','Delete permanently?'),ids.length===1?accountMessage('nfDeleteMailOne','Permanently remove the selected email from Trash.'):accountMessage('nfDeleteMailOther','Permanently remove the selected emails from Trash.'),()=>permanentlyDelete(ids));
      const startCompose=(values?:{to:string;subject:string;text:string},id='',file?:{name:string;content:string},format=false,from='',operation='')=>{
        localDrafts.open(operation);
        setRecipient(values?.to??'');setSubject(values?.subject??'');setMailText(values?.text??'');setDraftId(id);
        setSender(from);setAttachment(file);setFormatted(format);setStatus('');setCompose(true);
      };
      const quote=(forward:boolean)=>{
        if(!openMail)return;
        const mail=openMail.message,prefix=forward?'Fwd: ':'Re: ';
        startCompose({to:forward?'':mail.address??'',subject:(mail.subject.toLowerCase().startsWith(prefix.toLowerCase())?mail.subject:prefix+mail.subject).slice(0,120),text:'\n\n'+formatAccountMessage('uiQuotedSender',{name:mail.from})+'\n'+mail.text.split('\n').map(line=>'> '+line).join('\n').slice(0,27000)});
      };
      const reader=openMail?<>
          {row(openMail.id,openMail.message.subject||accountMessage('noSubject','(No subject)'),[openMail.message.from,openMail.message.to?accountMessage('nfToAddress','To {address}').replace('{address}',openMail.message.to):'',date(openMail.message.received)].filter(Boolean).join(' · '))}
          {openMail.message.badges?.verified&&paragraph('✓ '+accountMessage('nfVerifiedSender','Verified sender'))}{openMail.message.badges?.admin&&paragraph('◆ '+accountMessage('nfAdministrator','Administrator'))}
          <View style={styles.actions}>
            {account.canSendMail&&(!offline||localDrafts.enabled&&(openMail.message.folder!=='Drafts'||!openMail.message.attachments.length))&&(openMail.message.folder==='Drafts'?button(accountMessage('nfEditDraft','Edit draft'),()=>run(async()=>{
              const mail=openMail.message;
              if(mail.hasHtml&&!mail.formatted||mail.attachments.length>1||mail.attachments[0]?.size>256*1024)throw new Error('Finish this draft in your external mail client to preserve its formatting or attachments.');
              let file;
              if(mail.attachments[0]){
                const item=mail.attachments[0];
                const response=await fetch(accountHost+'/account/inbox/'+openMail.id+'/attachments/'+item.index,{credentials:'omit',redirect:'error',headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'}});
                if(!response.ok)throw new Error('Could not load the draft attachment.');
                const bytes=new Uint8Array(await response.arrayBuffer());
                if(bytes.length>256*1024)throw new Error('Attachment exceeds the composer limit.');
                let raw='';for(let start=0;start<bytes.length;start+=8192)raw+=String.fromCharCode(...bytes.subarray(start,start+8192));
                file={name:item.name,content:btoa(raw)};
              }
              startCompose({to:mail.toAddress??'',subject:mail.subject,text:mail.text},openMail.id,file,mail.formatted,aliases.some(item=>item.active&&item.premium&&item.address===mail.address)?mail.address:'');
            })): <>{button(accountMessage('nfReply','Reply'),()=>quote(false))}{button(accountMessage('nfForward','Forward'),()=>quote(true))}</>)}
          </View>
          {!offline&&<NativeMailActions single colors={colors} folders={mailFolders} folder={openMail.message.folder} disabled={busy}
            selection={mailSelection([openMail.message],[openMail.id],openMail.message.folder)}
            perform={action=>action==='delete'?deleteMail([openMail.id]):run(()=>changeMail([openMail.id],action))}/>}
          {paragraph(openMail.message.text)}
          {openMail.message.attachments.map(file=><View key={file.index}>
            {paragraph(file.name+' · '+formatBytes(file.size))}
            {!offline&&button(accountMessage('nfDownloadAttachment','Download attachment'),()=>run(()=>shareDownload('inbox/'+openMail.id+'/attachments/'+file.index,'attachment-'+(file.index+1),token)))}
          </View>)}
          {!offline&&button(accountMessage('downloadEmail','Download original email'),()=>run(()=>shareDownload('inbox/'+openMail.id,'message.eml',token)))}
          {status&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{status}</Text>}
        </>:status?null:paragraph(accountMessage('nfLoadingMessage','Loading message…'));

      const composer=compose&&<MailScreen colors={colors} close={()=>{if(!busy)setCompose(false);}}>
          <View style={styles.composeHeader}>
            <Text accessibilityRole="header" style={[styles.overviewTitle,{color:colors.ink,flex:1}]}>{accountMessage('newEmail','New email')}</Text>
            {button(accountMessage('cancel','Cancel'),()=>{setStatus('');setCompose(false);})}
          </View>
          {localDrafts.local&&paragraph(accountMessage('draftSaveHint','Save a draft here. Send it from Drafts when online.'))}
          {!localDrafts.local&&!account.externalMailSubmission&&paragraph(accountMessage('nfSendToXCenter','You can send to X-Center mailboxes.'))}
          {paragraph(accountMessage('nfFromAddress','From: {address}').replace('{address}',sender||account.mailbox||''))}
          {(!!sender||aliases.some(item=>item.active&&item.premium))&&<>{button(accountMessage('nfUsePrimary','Use primary address'),()=>setSender(''))}{aliases.filter(item=>item.active&&item.premium).map(item=><View key={item.address}>{button(item.address,()=>setSender(item.address))}</View>)}</>}
          {field(accountMessage('recipient','Recipient'),recipient,setRecipient,{maxLength:254,keyboardType:'email-address',autoCapitalize:'none',editable:!busy})}
          {field(accountMessage('subject','Subject'),subject,setSubject,{maxLength:120,editable:!busy})}
          {field(accountMessage('message','Message'),mailText,setMailText,{multiline:true,maxLength:30_000,editable:!busy})}
          {button(formatted?accountMessage('nfPlainText','Use plain text'):accountMessage('nfFormatMessage','Format message'),()=>setFormatted(value=>!value))}
          {formatted&&paragraph(accountMessage('nfFormatHelp','Use **bold** or _italics_ in your message.'))}
          {attachment ? button(accountMessage('fiRemoveName','Remove {name}').replace('{name}',attachment.name),()=>setAttachment(undefined))
            : button(accountMessage('nfAttachFile','Attach a file (up to 256 KB)'),()=>run(async()=>{
              const file=await pickDocumentAsync(256*1024);
              if(file)setAttachment(file);
            }))}
          {button(localDrafts.changed?accountMessage('draftAsCopy','Save as new draft'):accountMessage('nfSaveDraft','Save draft'),()=>run(async()=>{
            const fields={id:draftId||undefined,from:sender||undefined,to:recipient,subject,text:mailText,formatted,attachment};
            if(localDrafts.local){
              await localDrafts.save(fields);
              setDraftId('');setCompose(false);
              if(mailId)closeDetail?.();
              return;
            }
            const {id}=await api('inbox/drafts',fields);
            setDraftId(id);setCompose(false);
            if(mailId){closeDetail?.();return;}
            selectMailFolder('Drafts');setMailSearch('');setMailQuery('');setMailFilter('all');if(mailFolder==='Drafts')await refreshMail();
          },accountMessage('nfDraftSaved','Draft saved.')))}
          {!localDrafts.local&&button(accountMessage('sendEmail','Send email'),()=>{
            if(busy)return;
            setBusy(true);setStatus('');
            void api('mail/send',{from:sender||undefined,to:recipient,subject,text:mailText,formatted,attachment,draftId:draftId||undefined}).then(result=>{
              setRecipient('');setSubject('');setMailText('');setFormatted(false);setAttachment(undefined);setDraftId('');setCompose(false);
              setStatus(result.sentCopy===false?accountMessage('nfSentNoCopy','Message sent. The Sent copy could not be saved.'):accountMessage('nfMailAccepted','Mail accepted for delivery.'));
              if(mailId){closeDetail?.();return;}
              void refreshMail().catch(()=>setStatus(accountMessage('nfMailAcceptedRefresh','Mail accepted for delivery. Refresh the mailbox to see it.')));
            }).catch(report).finally(()=>setBusy(false));
          },busy||!recipient.trim()||!subject.trim()||!mailText.trim())}
          {status&&<Text accessibilityRole="alert" style={{color:colors.ink}}>{status}</Text>}
        </MailScreen>;
      if(mailId){content=<>{reader}{composer}</>;break;}
      content=<>{paragraph(account.mailbox??accountMessage('nfNoMailbox','No mailbox has been reserved.'))}
        {offline&&paragraph(accountMessage('offlineMailbox','Offline · Showing saved messages and searching their previews.'))}
        {account.canReceiveMail||account.canSendMail?<><View style={styles.actions}>
          {button(mailboxLabel(mailFolder)+' ▾',()=>chooseMailOption(accountMessage('nfMailFolders','Mail folders'),[...mailFolders.map(item=>({value:item.name,label:mailboxLabel(item.name)+(item.unread?' · '+accountMessage('nfUnreadCount','{count} unread').replace('{count}',String(item.unread)):'')})),{value:'*',label:accountMessage('nfAllMail','All mail')}],selectMailFolder))}
          {(!offline||localDrafts.enabled)&&account.canSendMail&&button(accountMessage('newEmail','New email'),()=>startCompose())}
          {button(accountMessage('nfRefresh','Refresh'),()=>run(refreshMail))}
        </View>
        <LocalMailDrafts drafts={localDrafts} colors={colors} busy={busy}
          edit={item=>startCompose(item,item.id,item.attachment,item.formatted,item.from,item.operation)}
          remove={id=>confirm(accountMessage('draftDiscard','Discard local draft'),
            accountMessage('draftDiscardBody','Delete this unsynced draft from this device?'),()=>run(()=>localDrafts.remove(id)))}/>
        {!offline&&<View style={styles.actions}>
          {button(accountMessage('fiNewFolder','New folder'),()=>{setMailFolderName('');setMailFolderEdit('create');})}
          {custom&&button(accountMessage('nfRenameFolder','Rename folder'),()=>{setMailFolderName(mailFolder);setMailFolderEdit('rename');})}
          {custom&&mailFolders.find(item=>item.name===mailFolder)?.total===0&&button(accountMessage('nfDeleteEmptyFolder','Delete empty folder'),()=>confirm(accountMessage('nfDeleteEmptyFolderTitle','Delete empty folder?'),accountMessage('nfRemoveNameQuestion','Remove {name}?').replace('{name}',mailFolder),()=>run(async()=>{await api('inbox/folders',{action:'delete',name:mailFolder});selectMailFolder('INBOX');})))}
        </View>}
        {!offline&&mailFolderEdit&&<>{field(accountMessage('fiFolderName','Folder name'),mailFolderName,setMailFolderName,{maxLength:120})}<View style={styles.actions}>
          {button(accountMessage('nfSaveFolder','Save folder'),()=>run(async()=>{
            const name=mailFolderName.trim();
            await api('inbox/folders',{action:mailFolderEdit,name:mailFolderEdit==='create'?name:mailFolder,next:name});
            selectMailFolder(name);setMailFolderEdit(null);
          }),busy||!mailFolderName.trim())}
          {button(accountMessage('cancel','Cancel'),()=>setMailFolderEdit(null))}
        </View></>}
        {field(accountMessage('nfSearchMail','Search mail'),mailSearch,setMailSearch,{returnKeyType:'search',maxLength:200,onSubmitEditing:()=>{setMailQuery(mailSearch.trim());setMailOffset(0);}})}
        <View style={styles.actions}>
          {button(accountMessage('search','Search'),()=>{setMailQuery(mailSearch.trim());setMailOffset(0);})}
          {button((filters.find(item=>item.value===mailFilter)?.label??accountMessage('nfFilter','Filter'))+' ▾',()=>chooseMailOption(accountMessage('nfFilterMail','Filter mail'),filters,value=>{setMailFilter(value);setMailOffset(0);}))}
          {button((sorts.find(item=>item.value===mailSort)?.label??accountMessage('nfSort','Sort'))+' ▾',()=>chooseMailOption(accountMessage('nfSortMail','Sort mail'),sorts,value=>{setMailSort(value);setMailOffset(0);}))}
        </View>
        {mailLoading?paragraph(accountMessage('nfLoadingMail','Loading mail…')):!messages.length?paragraph(accountMessage('nfNoMessages','No messages in this view.')):null}
        {!offline&&!!messages.length&&<View style={[styles.actions,{justifyContent:'space-between'}]}>
          {selectingMail&&<NativeActionButton colors={colors} icon={mailBatch.all?'square-outline':'checkbox-outline'} disabled={busy||mailLoading}
            label={mailBatch.all?accountMessage('fiDeselectAll','Deselect All'):accountMessage('nfSelectAll','Select all')}
            onPress={()=>setSelectedMail(mailBatch.all?[]:messages.map(item=>item.id))}/>}
          <NativeActionButton colors={colors} icon={selectingMail?'close':'checkmark-circle-outline'}
            label={selectingMail?accountMessage('cancel','Cancel'):accountMessage('nfSelectMessages','Select messages')}
            onPress={()=>{setSelectingMail(!selectingMail);setSelectedMail([]);}}/>
        </View>}
        {!offline&&selectingMail&&!!mailBatch.ids.length&&<NativeMailActions colors={colors} selection={mailBatch} folders={mailFolders}
          folder={mailFolder} disabled={busy||mailLoading}
          perform={action=>action==='delete'?deleteMail(mailBatch.ids):run(()=>changeMail(mailBatch.ids,action))}/>}
        {messages.map(item=>{
          const checked=selectedMail.includes(item.id),unread=!item.flags.includes('\\Seen');
          return <Pressable key={item.id} accessibilityRole={selectingMail?'checkbox':'button'} accessibilityState={selectingMail?{checked}:undefined} disabled={busy} onPress={()=>{
            if(selectingMail){setSelectedMail(previous=>checked?previous.filter(id=>id!==item.id):[...previous,item.id]);return;}
            openDetail?.({kind:'mail-message',id:item.id});
          }} style={[styles.finderRow,{borderColor:colors.line,minHeight:76}]}>
            <Ionicons name={selectingMail?(checked?'checkbox':'square-outline'):'person-circle-outline'} color={colors.accent} size={22}/>
            <View style={{flex:1,minWidth:0,gap:4}}>
              <Text numberOfLines={1} style={{color:colors.muted}}>{['Sent','Drafts'].includes(item.folder)?item.to:item.from||accountMessage('nfUnknownSender','Unknown sender')}{item.badges?.verified?' ✓':''}{item.badges?.admin?' ◆':''}</Text>
              <Text numberOfLines={1} style={{color:colors.ink,fontWeight:unread?'700':'500'}}>{unread?'• ':''}{item.subject||accountMessage('noSubject','(No subject)')}</Text>
              <Text numberOfLines={2} style={{color:colors.muted}}>{item.preview}</Text>
            </View>
            <View style={{alignItems:'flex-end',gap:5}}><Text style={{color:colors.muted,fontSize:12}}>{date(item.received)}</Text><View style={styles.actions}>{item.flags.includes('\\Flagged')&&<Ionicons name="star" color={colors.accent} size={15}/>}
              {item.hasAttachments&&<Ionicons name="attach" color={colors.muted} size={15}/>}</View></View>
          </Pressable>;
        })}
        {(mailOffset>0||mailNext!==null)&&<View style={styles.actions}>
          {button(accountMessage('lvPrevious','Previous'),()=>setMailOffset(Math.max(0,mailOffset-50)),busy||mailLoading||!mailOffset)}
          {paragraph(accountMessage('nfRange','{start}–{end} of {total}').replace('{start}',String(mailOffset+1)).replace('{end}',String(Math.min(mailOffset+messages.length,mailTotal))).replace('{total}',String(mailTotal)))}
          {button(accountMessage('lvNext','Next'),()=>setMailOffset(mailNext??mailOffset),busy||mailLoading||mailNext===null)}
        </View>}</>:paragraph(accountMessage('nfMailUnavailable','Mailbox delivery is unavailable.'))}
        {account.externalMailLimits&&paragraph(accountMessage('nfExternalLimits','External mail: {today} / {daily} today · {month} / {monthly} this month').replace('{today}',String(account.externalMailLimits.usedToday)).replace('{daily}',String(account.externalMailLimits.daily??accountMessage('nfUnlimited','unlimited'))).replace('{month}',String(account.externalMailLimits.usedMonth)).replace('{monthly}',String(account.externalMailLimits.monthly??accountMessage('nfUnlimited','unlimited'))))}
        <View style={styles.actions}>
        {!offline&&account.canReceiveMail&&button(accountMessage('nfCreateAlias','Create private email address'),()=>setCreatingAlias(!creatingAlias))}
        {button(accountMessage('nfMailClients','Mail clients'),()=>navigate('mail-clients'))}
        </View>
        {!offline&&creatingAlias&&<>{premiumAliases&&account.admin&&field(accountMessage('nfAliasName','Address name (optional)'),aliasName,setAliasName,{autoCapitalize:'none',maxLength:24})}{button(accountMessage('nfCreateAddress','Create address'),()=>run(async()=>{await api('mail/aliases',{name:aliasName||undefined});setCreatingAlias(false);setAliasName('');await load();},accountMessage('nfAliasCreated','Private address created.')))}</>}
        {aliases.length>0&&<Text accessibilityRole="header" style={[styles.label,{color:colors.ink}]}>{accountMessage('privateAddresses','Hide My Email addresses')}</Text>}
        {aliases.map(item=>row(item.address,item.address,[item.active?(item.premium?accountMessage('nfAliasOnPremium','On · Premium address'):accountMessage('nfAliasOnPrivate','On · Private address')):accountMessage('nfAliasOff','Off · Not receiving mail'),item.clientLabel??(item.client.startsWith('dashboard')?accountMessage('nfCreatedByYou','Created by you'):item.client)].join(' · '),
          offline?undefined:item.active?button(accountMessage('disableAddress','Disable address'),()=>confirm(accountMessage('nfDisableAliasTitle','Disable this address?'),accountMessage('nfAliasRejectBody','Future messages to this address will be rejected.'),
            ()=>run(async()=>{await api('mail/aliases/'+item.address,{},'DELETE');await load();},accountMessage('nfAliasDisabled','Private address disabled.')),
          )):<View style={styles.actions}>
            {button(accountMessage('nfTurnOn','Turn on'),()=>run(async()=>{await api('mail/aliases/'+item.address,{active:true},'PUT');await load();},accountMessage('nfAliasEnabled','Private address enabled.')))}
            {button(accountMessage('nfDeleteAddress','Delete address'),()=>confirm(accountMessage('nfDeleteAliasTitle','Permanently delete {address}?').replace('{address}',item.address),accountMessage('nfAliasRejectBody','Future messages to this address will be rejected.'),
              ()=>run(async()=>{await api('mail/aliases/'+item.address+'?permanent=true',{},'DELETE');await load();},accountMessage('nfAliasDeleted','Private address deleted.'))))}
          </View>))}
        {composer}
      </>;break;}
  }
  const statusMessage=status&&!compose&&(!mailId||!openMail)?<Text accessibilityRole="alert" style={{color:colors.ink}}>{status}</Text>:null;
  if(section==='dashboard'||section==='admin')return <View style={styles.sectionStack}>{content}{statusMessage}</View>;
  return <Surface colors={colors}>{content}{statusMessage}</Surface>;
}

const styles=StyleSheet.create({
  adminAvatar:{width:44,height:44,borderRadius:22},
  mailScreen:{flex:1},
  mailContent:{width:'100%',maxWidth:680,alignSelf:'center'},
  composeHeader:{flexDirection:'row',alignItems:'center',gap:12},
  adminAction:{minHeight:44,flexDirection:'row',alignItems:'center',alignSelf:'flex-start',gap:7,borderWidth:1,borderRadius:10,paddingHorizontal:11,paddingVertical:7},
  photoCheck:{position:'absolute',top:5,right:5,borderRadius:5,overflow:'hidden'},
  fileFavorite:{position:'absolute',bottom:5,left:5,padding:3,borderRadius:11,backgroundColor:'#101828ad',overflow:'hidden'},
  finderRow:{minHeight:52,flexDirection:'row',alignItems:'center',gap:7,borderTopWidth:1,paddingVertical:3},
  finderName:{flex:1,minWidth:0},
  finderInput:{minHeight:44,borderWidth:1,borderRadius:8,paddingHorizontal:8,fontSize:16},
  finderActions:{maxWidth:96,flexDirection:'row',flexWrap:'wrap',justifyContent:'flex-end',gap:2},
  fileToolbarButton:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  fileAction:{width:44,height:44,borderRadius:11,alignItems:'center',justifyContent:'center'},
  card:{gap:14,padding:16,borderRadius:20},
  sectionStack:{gap:14},
  overviewHero:{flexDirection:'row',alignItems:'center',gap:14,borderRadius:19,padding:20,backgroundColor:'#263b93'},
  heroContent:{flex:1,gap:6},
  heroSecondary:{color:'#e1e8ff'},
  overviewTitle:{fontSize:26,fontWeight:'800',letterSpacing:-0.6,color:'#f9fbff'},
  heroAvatar:{width:66,height:66,borderRadius:33,borderWidth:4,borderColor:'#aab9ea',backgroundColor:'#e0e7ff',alignItems:'center',justifyContent:'center'},
  heroButton:{flexDirection:'row',alignItems:'center',alignSelf:'flex-start',gap:8,minHeight:44,paddingHorizontal:12,borderRadius:10,backgroundColor:'#ffffff',marginTop:6},
  heroButtonText:{color:'#233887',fontWeight:'700',flexShrink:1},
  shortcutGrid:{flexDirection:'row',flexWrap:'wrap',gap:8},
  overviewShortcut:{flexBasis:'47%',flexGrow:1,gap:6,borderWidth:1,borderRadius:14,padding:11},
  row:{gap:7,borderBottomWidth:StyleSheet.hairlineWidth,paddingBottom:12},
  avatar:{width:72,height:72,borderRadius:36},
  label:{fontSize:16,fontWeight:'700'},
  field:{gap:5},
  inviteAction:{flexGrow:1,flexBasis:136,alignSelf:'stretch',paddingHorizontal:6},
  input:{borderWidth:1,borderRadius:10,paddingHorizontal:12,paddingVertical:10,minHeight:48,fontSize:16},
  button:{minHeight:46,padding:12,alignSelf:'flex-start',justifyContent:'center',borderRadius:11},
  actions:{flexDirection:'row',flexWrap:'wrap',gap:6},
  bar:{flexDirection:'row',height:15,borderRadius:8,overflow:'hidden'},
  legend:{flexDirection:'row',alignItems:'center',flexWrap:'wrap',gap:10},
  dot:{width:10,height:10,borderRadius:6},
});

type CachedPhotoRendition=Awaited<ReturnType<typeof nativePhotoRendition>>;
type PhotoViewerCache=PhotoCache<CachedPhotoRendition>;

function NativePhotoPreview({id,name='',hash,token,color,full=false,onDetails,cache,reportDetails=full,viewer=false}:{id:string;name?:string;hash?:string;token:string;color:string;full?:boolean;onDetails?:(details:{shootTime?:string;location?:string})=>void;cache?:PhotoViewerCache;reportDetails?:boolean;viewer?:boolean}){
  const [preview,setPreview]=useState('');
  const [duration,setDuration]=useState<number|null>(null);
  const [failed,setFailed]=useState(false);
  const [metadata,setMetadata]=useState<{shootTime?:string;location?:string}|null>(null);
  const detailsCallback=useRef(onDetails);
  detailsCallback.current=onDetails;
  const cacheKey=JSON.stringify([id,name,hash,full]);
  useEffect(()=>{
    if(reportDetails&&metadata)detailsCallback.current?.(metadata);
  },[reportDetails,metadata]);

  useEffect(()=>{
    setFailed(false);
    setDuration(null);
    const controller=new AbortController();

    function apply(result:CachedPhotoRendition){
      if(controller.signal.aborted)return;
      setPreview(result.preview);
      setDuration('duration' in result&&typeof result.duration==='number'?result.duration:null);
      setMetadata({
        shootTime:'shootTime' in result?result.shootTime:undefined,
        location:'location' in result?result.location:undefined
      });
    }

    const cached=cache?.get(cacheKey);
    if(cached){
      cache!.delete(cacheKey);
      cache!.set(cacheKey,cached);
      apply(cached);
      return ()=>controller.abort();
    }

    setPreview('');
    setMetadata(null);

    void loadPhotoPreview(controller.signal,()=>nativePhotoRendition(id,token,full,controller.signal),full).then(result=>{
      if(controller.signal.aborted)return;
      if(cache)rememberPhoto(cache,cacheKey,result);
      apply(result);
    }).catch(()=>{
      if(!controller.signal.aborted)setFailed(true);
    });

    return ()=>controller.abort();
  },[id,name,token,full,cache,cacheKey]);
  return <View style={{width:'100%',...(viewer||full?{flex:1,minHeight:0}:{aspectRatio:1}),borderRadius:8,overflow:'hidden',alignItems:'center',justifyContent:'center'}}>
    {full&&isGif(name)?<AnimatedMediaImage source={{uri:accountHost+'/account/files/'+id+'?media=1',headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'}}} cachePolicy="none" contentFit="contain" style={{width:'100%',height:'100%'}}/>:preview?<Image source={{uri:'data:image/jpeg;base64,'+preview}} style={{width:'100%',height:'100%'}} resizeMode={viewer||full?"contain":"cover"} onError={()=>{setPreview('');setFailed(true);}} accessible={false}/>:<Ionicons name={failed?"alert-circle-outline":"images-outline"} accessibilityLabel={failed?accountMessage('nfPreviewUnavailable','Photo preview unavailable'):accountMessage('nfLoadingPhoto','Loading photo')} size={28} color={color}/>}
    {!full&&isVideo(name)&&<Text style={{position:'absolute',bottom:5,right:5,padding:3,borderRadius:4,backgroundColor:'#101828bb',color:'white',fontSize:11}}>{duration===null?accountMessage('fiVideo','Video'):durationLabel(duration)}</Text>}
  </View>;
}

function SavedSlide({track,token,immersive,toggle}:{
  track:DeviceOfflineTrack;token:string;immersive:boolean;toggle:()=>void;
}){
  const [uri,setUri]=useState<string>();
  const [failed,fail]=useState(false);
  useEffect(()=>{
    let live=true;
    const cancel=scheduleOfflineExpiry(track.leaseExpiresAt,()=>fail(true));
    void localPreviewFile(track,token).then(file=>{
      if(live&&track.leaseExpiresAt>Date.now())setUri(file.uri);
    }).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;cancel();};
  },[track,token]);
  if(failed)return <Text accessibilityRole="alert" style={{textAlign:'center',color:'white'}}>{accountMessage('fiSavedOpenFailed','Could not open this saved photo or video.')}</Text>;
  if(!uri)return <View style={{alignItems:'center'}}><Ionicons name="hourglass-outline" size={24} color="white"/></View>;
  if(isVideo(track.name))return <MediaPlayer id={track.id} name={track.name} token={token}
    localUri={uri} immersive={immersive} onToggleChrome={toggle} onTime={()=>{}} onDuration={()=>{}}/>;
  return <Pressable style={{flex:1}} accessibilityRole="button"
    accessibilityLabel={immersive?accountMessage('fiShowControls','Show preview controls'):accountMessage('fiHideControls','Hide preview controls')} onPress={toggle}>
    <AnimatedMediaImage style={{flex:1}} contentFit="contain" cachePolicy="none" source={{uri}} onError={()=>fail(true)}/>
  </Pressable>;
}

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

function NativePhotoViewer({offline,thumbnail,tileCache,downloads,standalone,items,selected,token,close,select,download,folder,secure,refresh,favoritesOnly,allowBackgroundVideo=false,onVideoSessionStart}:{offline:boolean;thumbnail:(file:Entry)=>React.ReactNode;tileCache?:PhotoViewerCache;downloads?:ReturnType<typeof useNativeFileDownloads>;standalone:boolean;allowBackgroundVideo?:boolean;onVideoSessionStart?:()=>void;favoritesOnly:boolean;items:Entry[];selected:string;token:string;close:()=>void;select:(id:string)=>void;download:(item:Entry)=>void;folder:string|null;secure:boolean;refresh:()=>Promise<unknown>}){
  const {width,height}=useWindowDimensions(),landscape=width>height,list=useRef<FlatList<Entry>>(null);
  const filmstrip=useRef<FlatList<Entry>>(null);
  const reduceMotion=useReducedMotion();
  const [viewerWidth,setViewerWidth]=useState(0);
  const [viewerHeight,setViewerHeight]=useState(0);
  const pageWidth=viewerWidth||width;
  const pageHeight=viewerHeight||Math.max(1,height-120);

  const cacheRef=useRef<{token:string;entries:PhotoViewerCache}>({token,entries:new Map()});
  if(cacheRef.current.token!==token){
    cacheRef.current.entries.clear();
    cacheRef.current={token,entries:new Map()};
  }
  const viewerCache=cacheRef.current.entries;
  useEffect(()=>()=>viewerCache.clear(),[viewerCache]);
  const index=Math.max(0,items.findIndex(item=>item.id===selected)),item=items[index];
  const [immersive,setImmersive]=useState(false);
  const toggleImmersive=()=>setImmersive(value=>!value);
  const [action,setAction]=useState<'menu'|'rename'|'move'|'friend'|'delete'|'edit'|null>(null);
  const [details,setDetails]=useState<{shootTime?:string;location?:string}>({});
  const [mediaTime,setMediaTime]=useState(0),[mediaDuration,setMediaDuration]=useState(0);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[name,setName]=useState('');
  const [destinations,setDestinations]=useState<FolderDestination[]>([]),[target,setTarget]=useState<string|null>(folder);
  useEffect(()=>{setDetails({});setAction(null);setError('');setMediaTime(0);setMediaDuration(0);},[selected]);
  // Start close to a deep selection, then keep the selected tile in the
  // center when paging or returning from immersive mode and landscape.
  const stride=57;
  const halfStrip=Math.max(0,Math.floor((width-28-stride)/(2*stride)));
  const start=Math.max(0,index-halfStrip);
  const previousSlide=useRef(index);
  useEffect(()=>{
    const animate=Math.abs(previousSlide.current-index)===1&&!reduceMotion;
    previousSlide.current=index;
    if(landscape||immersive||!item)return;
    const frame=requestAnimationFrame(()=>filmstrip.current?.scrollToIndex({index,animated:animate,viewPosition:.5}));
    return ()=>cancelAnimationFrame(frame);
  },[index,width,landscape,immersive,reduceMotion,item?.id]);
  const saved=offline?downloads?.track(selected):undefined;
  const dismiss=useRef(close);dismiss.current=close;
  useEffect(()=>{
    if(offline&&saved)return scheduleOfflineExpiry(saved.leaseExpiresAt,()=>dismiss.current());
  },[offline,saved]);
  if(!item||offline&&!saved)return null;
  const control=(label:string,icon:React.ComponentProps<typeof Ionicons>['name'],onPress:()=>void,caption?:string,look:{danger?:boolean;crossed?:boolean}={})=> <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={busy} onPress={onPress} style={({pressed})=>({minWidth:48,height:48,paddingHorizontal:caption?18:0,borderRadius:16,backgroundColor:pressed?'#334054':'#202b3c',alignItems:'center',justifyContent:'center',flexDirection:'row',gap:7})}><View><Ionicons name={icon} size={23} color={look.danger?'#ff9c9c':'#edf3ff'}/>{look.crossed&&<View style={{position:'absolute',left:1,top:11,width:22,height:2,backgroundColor:'#edf3ff',transform:[{rotate:'-45deg'}]}}/>}</View>{caption&&<Text style={{color:'#edf3ff',fontWeight:'600'}}>{caption}</Text>}</Pressable>;
  const choice=(label:string,icon:React.ComponentProps<typeof Ionicons>['name'],onPress:()=>void)=><Pressable disabled={busy} accessibilityRole="button" onPress={onPress} style={{flexDirection:'row',alignItems:'center',gap:12,padding:12,minHeight:46,borderBottomWidth:1,borderColor:'#39465d'}}><Ionicons name={icon} size={20} color="#edf3ff"/><Text style={{color:'#edf3ff',flex:1}}>{label}</Text></Pressable>;
  function go(next:number){if(!items[next])return;select(items[next].id);list.current?.scrollToIndex({index:next,animated:!reduceMotion});}
  async function mutate(data:object,method='PATCH',dismiss=false){if(busy)return;setBusy(true);setError('');try{
    if(method==='friend')await nativeRequest('files/shared',token,{file:item.id,...data});
    else await nativeRequest('files/'+item.id,token,data,method);
    if(Object.hasOwn(data,'mediaEdit'))viewerCache.clear();
    if(dismiss)close();setAction(null);await refresh();
  }catch(e){setError(e instanceof Error?localizedProblem(e.message):accountMessage('nfActionFailed','Could not complete action.'));}finally{setBusy(false);}}
  function fetchDestinations(){setAction('move');setTarget(folder);void nativeRequest('files/destinations',token).then(result=>setDestinations(result.folders)).catch(e=>setError(localizedProblem(e.message)));}

  return <Modal visible presentationStyle="fullScreen" supportedOrientations={['portrait','landscape']} onRequestClose={()=>action?setAction(null):immersive?setImmersive(false):close()}>
    <StatusBar barStyle="light-content" hidden={immersive&&action!=='edit'}/>
    <SafeAreaView edges={action==='edit'?['top','bottom','left','right']:immersive?[]:['top','bottom','left','right']} style={{flex:1,backgroundColor:'#0b1220'}}>
      {action==='edit'?<MediaEditor id={item.id} token={token} duration={mediaDuration} video={isVideo(item.name)} busy={busy} onSave={edit=>void mutate({mediaEdit:edit})} onCancel={()=>setAction(null)} onExportFrame={time=>void mutate({mediaEdit:{kind:'frame',time} satisfies MediaEdit})}/>:<>
      {!immersive&&<View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:14,paddingVertical:landscape?4:8,gap:12}}>
        {control(accountMessage('shBack','Back'),'chevron-back',close)}
        <View style={{flex:1,minWidth:0,alignItems:'center'}}><Text numberOfLines={1} style={{color:'#edf3ff',fontWeight:'700'}}>{item.name}</Text>{!landscape&&details.shootTime&&<Text numberOfLines={1} style={{color:'#aebdd7',fontSize:12}}>{details.shootTime}</Text>}{!landscape&&details.location&&<Text numberOfLines={1} style={{color:'#aebdd7',fontSize:12}}>{details.location}</Text>}</View>
        {offline?<View style={{width:48}}/>:control(accountMessage('fiPhotoOptions','Photo options'),'ellipsis-horizontal',()=>setAction(action?null:'menu'))}
      </View>}
      <View style={{flex:1,minHeight:0,overflow:'hidden'}} onLayout={e=>{
        const {width:nextWidth,height:nextHeight}=e.nativeEvent.layout;
        if(nextWidth>0&&Math.abs(nextWidth-viewerWidth)>1)setViewerWidth(nextWidth);
        if(nextHeight>0&&Math.abs(nextHeight-viewerHeight)>1)setViewerHeight(nextHeight);
      }}>
      <FlatList key={'pager-'+Math.round(pageWidth)} ref={list} horizontal pagingEnabled snapToInterval={pageWidth} snapToAlignment="start" decelerationRate="fast" data={items} extraData={`${immersive}:${index}:${Math.round(pageHeight)}:${action??''}`} keyExtractor={file=>file.id} initialScrollIndex={index}
        getItemLayout={(_data,i)=>({length:pageWidth,offset:pageWidth*i,index:i})} showsHorizontalScrollIndicator={false}
        initialNumToRender={2} maxToRenderPerBatch={3} windowSize={3} style={{flex:1}} scrollEnabled={!action}
        onMomentumScrollEnd={event=>{const next=items[Math.round(event.nativeEvent.contentOffset.x/pageWidth)];if(next)select(next.id);}}
        renderItem={({item:file,index:i})=><View style={{width:pageWidth,height:pageHeight,overflow:'hidden',alignItems:'stretch',justifyContent:'center'}}>{Math.abs(i-index)<=1&&(offline?
          i===index&&saved?<SavedSlide key={file.id+saved.sha256} track={saved} token={token} immersive={immersive} toggle={toggleImmersive}/>:thumbnail(file)
          :i===index&&isVideo(file.name)?<MediaPlayer key={file.id} id={file.id} name={file.name} token={token}
              allowBackgroundVideo={allowBackgroundVideo}
              onSessionStart={onVideoSessionStart} paused={!!action} immersive={immersive} onToggleChrome={toggleImmersive} onTime={setMediaTime} onDuration={setMediaDuration}/>:<Pressable style={{flex:1}} accessibilityRole="button" accessibilityLabel={immersive?accountMessage('fiShowControls','Show preview controls'):accountMessage('fiHideControls','Hide preview controls')} onPress={toggleImmersive}><NativePhotoPreview
      key={file.id}
      id={file.id}
      hash={file.sha256}
      name={file.name}
      token={token}
      color="#a5bdff"
      viewer
      cache={viewerCache}
      full={i===index||(!isVideo(file.name)&&!isGif(file.name))}
      reportDetails={i===index}
      onDetails={setDetails}
    /></Pressable>)}</View>}/>
      </View>
      {!immersive&&<>{!landscape&&<FlatList ref={filmstrip} horizontal data={items} extraData={index}
        initialScrollIndex={start} initialNumToRender={Math.ceil(width/stride)+1}
        windowSize={3} maxToRenderPerBatch={6}
        getItemLayout={(_,i)=>({length:52,offset:14+i*stride,index:i})}
        keyExtractor={file=>file.id} showsHorizontalScrollIndicator={false}
        style={{flexGrow:0,height:58,marginVertical:10}} contentContainerStyle={{gap:5,paddingHorizontal:14}}
        renderItem={({item:file,index:i})=><Pressable accessibilityRole="button"
          accessibilityLabel={accountMessage('fiViewName','View {name}').replace('{name}',file.name)}
          accessibilityState={{selected:i===index}} onPress={()=>go(i)}
          style={{width:52,height:52,borderRadius:7,borderWidth:i===index?2:0,borderColor:'#a5bdff',overflow:'hidden'}}>
          {offline?thumbnail(file):<NativePhotoPreview id={file.id} name={file.name} hash={file.sha256}
            cache={tileCache} token={token} color="#a5bdff"/>}
        </Pressable>}/>}
      <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingHorizontal:18,paddingBottom:landscape?2:6}}>
        {control(accountMessage('fiShareOriginal','Share original'),'share-outline',()=>download(item))}
        {offline&&item.favorite&&<Ionicons name="star" color="white" size={22} accessibilityLabel={accountMessage('lvFavorite','Favorite')}/>}
        {!offline&&!standalone&&control(item.favorite?accountMessage('fiUnfavorite','Unfavorite'):accountMessage('lvFavorite','Favorite'),'star-outline',()=>void mutate({favorite:!item.favorite},'PATCH',favoritesOnly&&!!item.favorite),' '+(item.favorite?accountMessage('fiUnfavorite','Unfavorite'):accountMessage('lvFavorite','Favorite')),{crossed:!!item.favorite})}
        {offline?<View style={{width:48}}/>:control(accountMessage('fiDeletePhoto','Delete photo'),'trash-outline',()=>setAction('delete'),undefined,{danger:true})}
      </View></>}
      {action&&<View style={{position:'absolute',top:78,right:14,left:14,maxHeight:'70%',backgroundColor:'#202b3c',borderRadius:16,padding:12,borderWidth:1,borderColor:'#39465d'}}>
        {action==='friend'&&choice(accountMessage('cancel','Cancel'),'close-outline',()=>setAction(null))}
        <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        {action==='menu'?<>{downloads&&choice(downloads.available(item)?accountMessage('lvRemoveLocal','Remove local download'):accountMessage('lvKeepDownloaded','Keep downloaded'),'download-outline',()=>{setAction(null);void downloads.toggle(item);})}{(!isVideo(item.name)||mediaDuration>0)&&choice(accountMessage('fiEditMedia','Edit media'),'crop-outline',()=>setAction('edit'))}{isVideo(item.name)&&mediaDuration>0&&choice(accountMessage('fiExportFrame','Export current frame'),'image-outline',()=>void mutate({mediaEdit:{kind:'frame',time:mediaTime} satisfies MediaEdit}))}{!secure&&choice(accountMessage('fiShareWithFriend','Share with friend'),'person-add-outline',()=>setAction('friend'))}{choice(accountMessage('lvRename','Rename'),'pencil-outline',()=>{setName(item.name);setAction('rename');})}{choice(accountMessage('lvMove','Move'),'folder-open-outline',fetchDestinations)}{choice(accountMessage('naDelete','Delete'),'trash-outline',()=>setAction('delete'))}</>:
        action==='rename'?<><TextInput accessibilityLabel={accountMessage('lvFileName','File name')} value={name} onChangeText={setName} style={{color:'#edf3ff',borderWidth:1,borderColor:'#39465d',padding:10,borderRadius:8}}/>{choice(accountMessage('lvSave','Save'),'checkmark-outline',()=>{if(name.trim())void mutate({name:name.trim()});})}</>:
        action==='move'?<DestinationPicker
          colors={{
            ink:'#edf3ff',
            muted:'#aab9cf',
            accent:'#b7caff',
            panel:'#202b3c',
            soft:'#334054',
            line:'#39465d'
          }}
          folders={destinations}
          items={[{id:item.id,libraryKind:'photos'}]}
          current={folder}
          busy={busy}
          onConfirm={destination=>void mutate(
            {folder:destination},'PATCH',true
          )}
        />:
        action==='friend'?<NativeShareRecipients token={token} busy={busy} onChoose={id=>void mutate({friend:id},'friend')}/>:
        <><Text style={{color:'#edf3ff',padding:12}}>{accountMessage('fiDeletePhotoConfirm','Delete this photo permanently?')}</Text>{choice(accountMessage('naDelete','Delete'),'trash-outline',()=>void mutate({},'DELETE',true))}</>}
        {action!=='friend'&&choice(accountMessage('cancel','Cancel'),'close-outline',()=>setAction(null))}
        </ScrollView>
      </View>}
      </>}
      {!!error&&<Text accessibilityRole="alert" style={{position:'absolute',bottom:70,left:16,right:16,color:'#ffb6b6',backgroundColor:'#202b3c',padding:12}}>{error}</Text>}
    </SafeAreaView>
  </Modal>;
}

// Build a fresh viewer exactly once, after the folder and download catalog
// have both loaded. A cached online placeholder cannot authorize a preview.
function ResumePreview({anchor,apply}:{anchor:PreviewBookmark;apply:(value:PreviewBookmark)=>void}){
  const done=useRef<PreviewBookmark|undefined>(undefined);
  useEffect(()=>{
    if(done.current===anchor)return;
    done.current=anchor;
    apply(anchor);
  },[anchor,apply]);
  return null;
}
