import {FileScrollListeners} from './NativePreviewGroup';
import {accountMessage,localizedProblem} from './account-locale';
import {useEffect, useRef, useState,type ComponentRef,type ReactNode} from 'react';
import {Alert, BackHandler, ScrollView, ActivityIndicator, Pressable, Text, View, Modal, TextInput, Image, KeyboardAvoidingView, Keyboard, Platform, useWindowDimensions} from 'react-native';
import {
  SafeAreaProvider,
  SafeAreaView
} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {destinationFile,type FolderDestination} from './file-destinations';
import DestinationPicker from './DestinationPicker';
import {accountHost} from './native-account';
import {ScreenStack, ScreenStackItem} from 'react-native-screens';
import NativeSections, {type NativeSectionsProps} from './NativeSections';
import AppFileContainer from './AppFileContainer';
import LibraryViewer, {type LibraryPreviewArgs,type NativeLibraryEntry} from './LibraryViewer';
import type {AppFileContainer as Container} from './account-file-containers';
import {useFileTransfers} from './file-transfers';
import {bookmark,type editReplay,type PreviewBookmark} from './preview-continuity';
import {FileViewMemory} from './file-view-memory';
import {
  pushFileScreen,
  retainOrdinaryFileRoutes
} from './native-navigation';
import {AccountRequestError,nativeRequest} from './native-account';
import {resetFileScope,resetUnavailable} from './reset-file-scope';
import {shareDownload} from './native-files';
import {
  readMusicLibrary,
  type MusicReturnRequest,
  type PersistentMusicController
} from './native-music';

type Route = {
  key:string;
  title:string;
  folder:string|null;
  ordinary?:boolean;
  app?:Container;
  collection?:string;
  preview?:LibraryPreviewArgs;
};
const root:Route = {key:'files',get title(){return accountMessage('fiYourFiles','Your files');},folder:null};

export default function NativeFileStack(props:Omit<NativeSectionsProps,'section'|'fileNavigation'>&{
  refreshSignal?:number;
  resumedEdits:ReturnType<typeof editReplay>;
  onConnectionLost:()=>Promise<void>;
  onDepthChange?:(depth:number)=>void;
  onPreviewChange?:(visible:boolean)=>void;
  music?:PersistentMusicController;
  musicReturn?:MusicReturnRequest|null;
  onMusicReturnHandled?:(nonce:number)=>void;
}){
  const [screens,setScreens]=useState([root]);
  const [fileViews]=useState(()=>new FileViewMemory());

  const tabActive=props.active!==false;

  const activeRef=useRef(tabActive);
  activeRef.current=tabActive;

  const screensRef=useRef(screens);
  screensRef.current=screens;

  // Sequence scope revocation and reacquisition, even
  // during rapid repeated tab changes.
  const scopeWork=useRef<Promise<void>>(
    Promise.resolve()
  );
  const [previewAction,setPreviewAction]=useState<{
    key:string;
    kind:'share'|'move';
    item:NativeLibraryEntry;
  }|null>(null);
  const currentPreview=useRef<{screen:string;anchor?:PreviewBookmark}|undefined>(undefined);
  const lastScope=useRef({token:props.token,offline:!!props.offline});
  const [resume,setResume]=useState<PreviewBookmark>();
  const [scopeReady,setScopeReady]=useState(false);
  const [scopeError,setScopeError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const transfers=useFileTransfers();
  const pop=(key:string,count=1)=>setScreens(current=>{
    if(!activeRef.current||
       current.at(-1)?.key!==key)return current;
    return current.slice(0,Math.max(1,current.length-count));
  });
  const current=screens.at(-1)!;
  useEffect(()=>{
    setPreviewAction(action=>action&&action.key!==current.key?null:action);
    setResume(anchor=>current.app||current.preview||(anchor?.path.at(-1)??null)!==current.folder?undefined:anchor);
  },[current.key]);
  useEffect(()=>{props.onDepthChange?.(screens.length);},[screens.length,props.onDepthChange]);
  useEffect(()=>()=>props.onDepthChange?.(1),[props.onDepthChange]);

  const fullscreenPreview=
    tabActive&&!!current.preview;

  useEffect(()=>{
    props.onPreviewChange?.(fullscreenPreview);
  },[fullscreenPreview,props.onPreviewChange]);

  useEffect(()=>{
    return ()=>props.onPreviewChange?.(false);
  },[props.onPreviewChange]);
  const previousFolder=useRef<string|null>(null);

  const [refreshRevision,setRefreshRevision]=useState(0);

  useEffect(()=>{
    setRefreshRevision(value=>value+1);
  },[props.refreshSignal]);

  useEffect(()=>{
    const from=previousFolder.current;

    previousFolder.current=tabActive
      ?current.folder:null;

    if(
      !tabActive||
      !scopeReady||
      !from||
      from===current.folder
    )return;

    void nativeRequest(
      'files/secure/leave',
      props.token,
      {from,target:current.folder}
    ).then(()=>{
      if(activeRef.current)
        setRefreshRevision(value=>value+1);
    }).catch(()=>{});
  },[current.folder,props.token,tabActive,scopeReady]);

  useEffect(()=>{
    let live=true;

    const token=props.token;

    setScopeReady(false);
    setScopeError('');

    const retained=retainOrdinaryFileRoutes(
      screensRef.current
    );

    const previous=lastScope.current;
    lastScope.current={token,offline:!!props.offline};
    const last=currentPreview.current;
    let restore=tabActive&&previous.token===token&&previous.offline!==!!props.offline&&
      last?.screen===screensRef.current.at(-1)?.key?last?.anchor:undefined;
    setPreviewAction(null);
    setResume(undefined);
    if(!tabActive||token!==previous.token){
      currentPreview.current=undefined;
      if(token!==previous.token)fileViews.clear();
    }
    if(!tabActive){
      setScreens(retained);
    }

    const reset=async()=>{
      if(props.offline)return;
      await resetFileScope(signal=>nativeRequest(
        'files/secure/reset',token,{},'POST',signal
      ));
    };

    const task=scopeWork.current.catch(()=>{}).then(
      async()=>{
        await reset();

        if(live&&restore?.queued&&!props.offline){
          const saved=restore.queued;
          restore=await props.resumedEdits.applied(saved.id)?
            {...restore,sha256:saved.sha256,size:saved.size,queued:undefined}:undefined;
        }
        if(!live||!tabActive)return;

        // A remembered ordinary folder might have been
        // deleted, moved, hidden or secured since leaving.
        // Validate the entire ordinary prefix before
        // rendering its contents.
        const restored:Route[]=[root];

        for(const candidate of retained.slice(1)){
          if(!live)return;

          try{
            const listing=await nativeRequest(
              'files?folder='+encodeURIComponent(
                candidate.folder!
              ),
              token
            );

            if(!live)return;

            const crumbs=listing?.breadcrumbs;

            if(
              !Array.isArray(crumbs)||
              crumbs.at(-1)?.id!==candidate.folder||
              crumbs.some(
                (entry:any)=>entry.secure||entry.hidden
              )
            )break;

            const expected=[
              ...restored.slice(1).map(item=>item.folder),
              candidate.folder
            ];

            if(
              JSON.stringify(
                crumbs.map((item:any)=>item.id)
              )!==JSON.stringify(expected)
            )break;

            restored.push({
              ...candidate,
              title:crumbs.at(-1).name,
              ordinary:true
            });
          }catch{
            break;
          }
        }

        if(!live)return;

        currentPreview.current=undefined;
        // Never carry over callbacks, paths or media URLs. The receiving
        // folder constructs a new preview from its own fresh listing.
        if(restore&&restore.path.length===restored.length-1&&
          restore.path.every((id,i)=>restored[i+1]?.folder===id)){
          const playing=controllerRef.current?.state;
          setResume({...restore,playing:!!playing&&playing.libraryId===restored.at(-1)?.folder&&playing.track.id===restore.id});
        }
        setScreens(restored);
        setScopeReady(true);

        setRefreshRevision(value=>value+1);
      }
    );

    scopeWork.current=task.then(
      ()=>{},()=>{}
    );

    void task.catch(error=>{
      if(!live||!tabActive)return;
      if(error instanceof AccountRequestError&&error.status===401)props.expired();
      if(!props.offline&&resetUnavailable(error))
        void props.onConnectionLost().catch(()=>{});
      if(live&&tabActive)
        setScopeError(
          accountMessage('resetAccess','Reconnect to reset secure folder access.')
        );
    });

    return ()=>{
      live=false;

      // Preserve the previous security behavior:
      // leaving Files revokes temporary secure access.
      scopeWork.current=scopeWork.current.catch(
        ()=>{}
      ).then(reset).catch(()=>{});
    };
  },[props.token,attempt,tabActive,props.offline]);

  useEffect(()=>{
    if(!tabActive||screens.length<2)return;

    const subscription=BackHandler.addEventListener(
      'hardwareBackPress',()=>{
        if(!activeRef.current)return false;

        pop(current.key);
        return true;
      }
    );

    return ()=>subscription.remove();
  },[current.key,screens.length,tabActive]);

  const musicReturnRef=useRef(props.onMusicReturnHandled);
  musicReturnRef.current=props.onMusicReturnHandled;

  const controllerRef=useRef(props.music);
  controllerRef.current=props.music;

  useEffect(()=>{
    const pendingTarget=props.musicReturn;

    if(!tabActive||!scopeReady||!pendingTarget)return;

    const target:MusicReturnRequest=pendingTarget;

    const abort=new AbortController();
    const token=props.token;

    const request=(path:string,data?:object,method?:string)=>
      nativeRequest(path,token,data,method);

    function report(error:unknown){
      Alert.alert(
        accountMessage('libMusic','Music library'),
        error instanceof Error
          ?localizedProblem(error.message):accountMessage('uiCouldNotCompleteTheAction','Could not complete the action.')
      );
    }

    void readMusicLibrary(
      token,target.libraryId,abort.signal
    ).then(listing=>{
      if(abort.signal.aborted)return;

      // Playback may advance while the library lookup
      // is in progress. Follow the actual live track.
      const playing=controllerRef.current?.state;

      if(!playing||playing.libraryId!==target.libraryId)
        throw new Error('The music session has changed.');

      const selected=listing.files.find(
        item=>item.id===playing.track.id
      );

      if(!selected)
        throw new Error('The playing track is no longer available.');

      if(props.offline){
        // Recreate the local viewer in the matched folder. Its download
        // observer checks the file and keeps editing controls read-only.
        const target=bookmark(props.account.id,listing.breadcrumbs.map(d=>d.id),selected,
          listing.breadcrumbs.at(-1)?.kind==='recordings'?'recordings':'music',false,playing.queueFavoritesOnly);
        if(!target)throw new Error('Refresh this download while connected.');
        setScreens([root,...listing.breadcrumbs.map(dir=>({
          key:'folder:'+dir.id,title:dir.name,folder:dir.id,ordinary:true
        }))]);
        setResume({...target,playing:true});
        setRefreshRevision(value=>value+1);
        return;
      }
      const previewKey='preview:'+selected.id;

      async function refresh(){
        const latest=await readMusicLibrary(
          token,target.libraryId
        );

        setRefreshRevision(value=>value+1);

        setScreens(routes=>routes.map(route=>{
          if(route.key!==previewKey||!route.preview)
            return route;

          return {
            ...route,
            preview:{
              ...route.preview,
              items:latest.files
            }
          };
        }));

        await controllerRef.current?.revalidate();
      }

      const preview:LibraryPreviewArgs={
        item:selected,
        items:listing.files,
        kind:listing.breadcrumbs.at(-1)?.kind==='recordings'
          ?'recordings':'music',
        musicLibraryId:target.libraryId,
        resumeExistingMusic:true,
        queueFavoritesOnly:!!(
          controllerRef.current?.state?.libraryId===target.libraryId&&
          controllerRef.current?.state?.queueFavoritesOnly
        ),
        token,
        mediaPathPrefix:'/account/files',
        apiPathPrefix:'files',
        request,
        canEdit:true,

        onDownload:item=>{
          void shareDownload(
            'files/'+item.id,item.name,token
          ).catch(report);
        },

        onRename:async(item,name)=>{
          await request(
            'files/'+item.id,{name},'PATCH'
          );
          await refresh();
        },

        onDelete:item=>{
          Alert.alert(
            accountMessage('nfRemoveFileTitle','Remove file?'),
            accountMessage('nfRemoveFileBody','This permanently removes the file.'),
            [
              {text:accountMessage('cancel','Cancel'),style:'cancel'},
              {
                text:accountMessage('dirDelete','Delete'),
                style:'destructive',
                onPress:()=>{
                  void request(
                    'files/'+item.id,{},'DELETE'
                  ).then(async()=>{
                    pop(previewKey);
                    setRefreshRevision(value=>value+1);
                    await controllerRef.current?.revalidate();
                  }).catch(report);
                }
              }
            ]
          );
        },

        onRefresh:refresh
      };

      setScreens([
        root,
        ...listing.breadcrumbs.map(item=>({
          key:'folder:'+item.id,
          title:item.name,
          folder:item.id,
          ordinary:true
        })),
        {
          key:previewKey,
          title:selected.name,
          folder:target.libraryId,
          preview
        }
      ]);
    }).catch(error=>{
      if(!abort.signal.aborted)report(error);
    }).finally(()=>{
      if(!abort.signal.aborted)
        musicReturnRef.current?.(target.nonce);
    });

    return ()=>abort.abort();
  },[scopeReady,props.musicReturn,props.token,tabActive,props.offline,props.account.id]);

  // Keep the stack owner and upload controller mounted,
  // but do not retain protected data in inactive views.
  if(!tabActive)return <View style={{flex:1}}/>;

  if(!scopeReady||lastScope.current.token!==props.token||lastScope.current.offline!==!!props.offline)return <View style={{flex:1,alignItems:'center',justifyContent:'center',gap:12}}>
    {scopeError?<><Text style={{color:props.colors.ink}}>{scopeError}</Text><Pressable accessibilityRole="button" onPress={()=>setAttempt(value=>value+1)}><Text style={{color:props.colors.accent}}>{accountMessage('tryAgain','Try again')}</Text></Pressable></>:<ActivityIndicator accessibilityLabel={accountMessage('openingFiles','Opening files')}/>}
  </View>;
  return <ScreenStack style={{flex:1}}>{screens.map((screen,index)=>
    <ScreenStackItem key={screen.key} screenId={screen.key} stackPresentation="push"
      gestureEnabled={index>0&&screen.preview?.kind!=='notes'&&screen.preview?.kind!=='code'}
      fullScreenSwipeEnabled={index>0&&!screen.preview}
      onDismissed={({nativeEvent})=>pop(screen.key,nativeEvent.dismissCount)}
      headerConfig={{
        title:screen.title,
        hidden:!!screen.preview,
        backgroundColor:props.colors.panel,
        color:props.colors.accent,
        titleColor:props.colors.ink
      }}
      contentStyle={{
        backgroundColor:screen.preview
          ?props.colors.panel
          :props.colors.background
      }}>
      <FileScreenSurface
        boundedText={screen.preview?.kind==='notes'||screen.preview?.kind==='code'}
        preview={!!screen.preview}
        backgroundColor={props.colors.panel}
        fileView={!screen.preview&&!screen.app&&(!screen.folder||screen.ordinary)?fileViews:undefined}
        folder={screen.folder}
        active={current.key===screen.key}
      >
        {screen.preview?<LibraryViewer mode="preview" onOfficeCopy={screen.preview.onOfficeCopy} standalone={screen.preview.standalone}
          onShowing={(item,localRevision)=>{
            if(screen.key!==screensRef.current.at(-1)?.key)return;
            const ordinary=retainOrdinaryFileRoutes(screensRef.current);
            currentPreview.current={screen:screen.key,anchor:!screen.app&&
              screen.preview?.apiPathPrefix==='files'&&ordinary.length===screensRef.current.length-1&&
              (ordinary.at(-1)?.folder??null)===screen.folder?
              bookmark(props.account.id,ordinary.slice(1).map(row=>row.folder!),item,screen.preview.kind,
                !!screen.preview.standalone,screen.preview.queueFavoritesOnly,localRevision):undefined};
          }}
          draftFolder={screen.app?undefined:screen.preview.draftFolder}
          draftMemory={fileViews}
          music={props.music}
          musicLibraryId={screen.preview.musicLibraryId}
          resumeExistingMusic={screen.preview.resumeExistingMusic}
          queueFavoritesOnly={screen.preview.queueFavoritesOnly}
          onBack={()=>pop(screen.key)} initialFileId={screen.preview.item.id} kind={screen.preview.kind} items={screen.preview.items}
          token={screen.preview.token} mediaPathPrefix={screen.preview.mediaPathPrefix} apiPathPrefix={screen.preview.apiPathPrefix}
          request={screen.preview.request} offlineMedia={screen.preview.offlineMedia} offlineEdits={screen.preview.offlineEdits} previewDownloads={screen.preview.previewDownloads} canEdit={screen.preview.canEdit} onDownload={screen.preview.onDownload}
          onRename={screen.preview.onRename?async(item,name)=>{
            await screen.preview!.onRename!(item,name);
            setScreens(routes=>routes.map(route=>{
              if(route.key!==screen.key||!route.preview)return route;
              const preview=route.preview;
              return {...route,
                title:preview.item.id===item.id?name:route.title,
                preview:{...preview,
                  item:preview.item.id===item.id?{...preview.item,name}:preview.item,
                  items:preview.items.map(file=>file.id===item.id?{...file,name}:file)
                }};
            }));
          }:undefined}
          onShare={!props.offline&&(screen.preview.onShare||screen.preview.musicLibraryId)?item=>setPreviewAction({key:screen.key,kind:'share',item}):undefined}
          onMove={screen.app&&screen.preview.onMove?item=>{
            screen.preview?.onMove?.(item);
            pop(screen.key);
          }:screen.preview.onMove||screen.preview.musicLibraryId?item=>setPreviewAction({key:screen.key,kind:'move',item}):undefined}
          onDelete={screen.preview.onDelete} onReplace={screen.preview.onReplace} onRefresh={screen.preview.onRefresh} colors={props.colors}/> :
        screen.app?<AppFileContainer app={screen.app} token={props.token} colors={props.colors} initialCollection={screen.collection}
          openCollection={collection=>setScreens(items=>pushFileScreen(items,{...screen,key:JSON.stringify(['collection',screen.app!.client,collection]),title:collection,collection}))}
          openPreview={preview=>setScreens(items=>pushFileScreen(items,{key:'preview:'+preview.item.id,title:preview.item.name,folder:screen.folder,app:screen.app,preview:{...preview,token:props.token}}))}/> :
          <NativeSections {...props} section="files" fileNavigation={{
            folder:screen.folder,transfers,
            resume:screen.key===current.key&&(resume?.path.at(-1)??null)===screen.folder?resume:undefined,
            consumeResume:()=>setResume(undefined),
            rememberPhoto:anchor=>{
              if(screensRef.current.at(-1)?.key===screen.key)
                currentPreview.current={screen:screen.key,anchor};
            },
            viewMemory:!screen.folder||screen.ordinary?fileViews:undefined,
            active:tabActive&&current.key===screen.key,
            refreshRevision,
            onVideoSessionStart:()=>controllerRef.current?.stop(),
            openFolder:(folder,name,ordinary)=>setScreens(items=>
              activeRef.current?pushFileScreen(
                items,
                folder?{
                  key:'folder:'+folder,
                  title:name??accountMessage('libFolder','Folder'),
                  folder,
                  ordinary:ordinary===true
                }:root
              ):items
            ),
            openContainer:app=>setScreens(items=>
              activeRef.current?pushFileScreen(items,{
                key:'app:'+app.client,
                title:app.name,
                folder:null,app
              }):items
            ),
            openPreview:preview=>setScreens(items=>
              activeRef.current?pushFileScreen(items,{
                key:'preview:'+preview.item.id,
                title:preview.item.name,
                folder:screen.folder,
                preview
              }):items
            ),
          }}/>}
      </FileScreenSurface>
      {screen.preview&&current.key===screen.key&&previewAction?.key===screen.key&&
        <PreviewActionDialog
          key={previewAction.kind+':'+previewAction.item.id}
          kind={previewAction.kind}
          item={previewAction.item}
          preview={screen.preview}
          folder={screen.folder}
          colors={props.colors}
          close={()=>setPreviewAction(null)}
          moved={()=>{
            setPreviewAction(null);
            pop(screen.key);
            setRefreshRevision(value=>value+1);
            void controllerRef.current?.revalidate();
          }}
        />}
    </ScreenStackItem>)}</ScreenStack>;
}


type PreviewFriend={
  id:string;
  username:string;
  avatar?:string|null;
};

function PreviewActionDialog({kind,item,preview,folder,colors,close,moved}:{
  kind:'share'|'move';
  item:NativeLibraryEntry;
  preview:LibraryPreviewArgs;
  folder:string|null;
  colors:NativeSectionsProps['colors'];
  close:()=>void;
  moved:()=>void;
}){
  const [friends,setFriends]=useState<PreviewFriend[]>([]);
  const [destinations,setDestinations]=useState<FolderDestination[]>([]);
  const [query,setQuery]=useState('');
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const {height}=useWindowDimensions();

  useEffect(()=>{
    let active=true;
    setLoading(true);
    setError('');
    void preview.request(kind==='share'?'friends':'files/destinations')
      .then(result=>{
        if(!active)return;
        if(kind==='share')setFriends(result.friends??[]);
        else setDestinations(result.folders??[]);
      })
      .catch(error=>{
        if(active)setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotLoadDestinations',"Could not load destinations."));
      })
      .finally(()=>{
        if(active)setLoading(false);
      });
    return ()=>{active=false;};
  },[kind,preview.request]);

  async function submit(
    friend?:string,
    destination:string|null=null
  ){
    if(busy||loading)return;
    setBusy(true);
    setError('');
    try{
      if(kind==='share'){
        if(!friend)return;
        await preview.request('files/shared',{file:item.id,friend});
        close();
      }else{
        if(destination===folder)return;
        await preview.request(
          'files/'+item.id,
          {folder:destination},
          'PATCH'
        );
        moved();
      }
    }catch(error){
      setError(error instanceof Error?localizedProblem(error.message):accountMessage('uiCouldNotCompleteTheAction',"Could not complete the action."));
    }finally{
      setBusy(false);
    }
  }

  const rowStyle={
    flexDirection:'row' as const,
    alignItems:'center' as const,
    gap:10,
    minHeight:48,
    padding:10,
    borderRadius:10,
    borderWidth:1,
    borderColor:colors.line,
    backgroundColor:colors.panel
  };

  const matching=friends.filter(friend=>
    friend.username.toLowerCase().includes(query.trim().replace(/^@/,'').toLowerCase())
  );

  return <Modal
    visible
    presentationStyle="pageSheet"
    onRequestClose={()=>{if(!busy)close();}}
  >
    <SafeAreaView style={{flex:1,backgroundColor:colors.panel}}>
      <KeyboardAvoidingView
        style={{flex:1}}
        behavior={Platform.OS==='ios'?'padding':undefined}
      >
        <View style={{padding:18,gap:12,flex:1}}>
          <View style={{flexDirection:'row',alignItems:'center',gap:12}}>
            <Text accessibilityRole="header" style={{flex:1,color:colors.ink,fontSize:21,fontWeight:'700'}}>
              {kind==='share'?accountMessage('uiShareWithAFriend',"Share with a friend"):accountMessage('uiMoveFile',"Move file")}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={accountMessage('uiCloseDialog',"Close dialog")}
              disabled={busy}
              onPress={close}
            >
              <Ionicons name="close-outline" size={26} color={colors.ink}/>
            </Pressable>
          </View>
          <Text numberOfLines={2} style={{color:colors.muted}}>{item.name}</Text>
          {kind==='share'&&<TextInput
            accessibilityLabel={accountMessage('fiSearchFriends',"Search friends")}
            placeholder={accountMessage('fiSearchFriends',"Search friends")}
            placeholderTextColor={colors.muted}
            autoCapitalize="none"
            autoCorrect={false}
            value={query}
            onChangeText={setQuery}
            style={{padding:12,borderWidth:1,borderRadius:10,borderColor:colors.line,color:colors.ink}}
          />}
          {loading?<ActivityIndicator/>:
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={{flex:1,maxHeight:height}}
              contentContainerStyle={{gap:8}}
            >
              {kind==='share'?(
                matching.length?matching.map(friend=>
                  <Pressable
                    key={friend.id}
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={()=>void submit(friend.id)}
                    style={rowStyle}
                  >
                    {friend.avatar?
                      <Image source={{uri:accountHost+friend.avatar}} style={{width:34,height:34,borderRadius:17}}/>:
                      <Ionicons name="person-circle-outline" size={34} color={colors.muted}/>}
                    <Text style={{flex:1,color:colors.ink,fontWeight:'600'}}>
                      @{friend.username}
                    </Text>
                  </Pressable>
                ):<Text style={{color:colors.muted}}>{accountMessage('fiNoMatchingFriends',"No matching friends.")}</Text>
              ):(
                <DestinationPicker
                  colors={colors}
                  folders={destinations}
                  items={[destinationFile(item,preview.kind)]}
                  current={folder}
                  busy={busy||loading}
                  onConfirm={destination=>void submit(undefined,destination)}
                />
              )}
            </ScrollView>}
          {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
          {busy&&<ActivityIndicator/>}
          <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={{padding:12,alignItems:'center'}}>
            <Text style={{color:colors.accent}}>{accountMessage('cancel',"Cancel")}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}


function FullscreenPreviewViewport({
  boundedText,
  backgroundColor,
  children
}:{
  boundedText:boolean;
  backgroundColor:string;
  children:ReactNode;
}){
  const avoidKeyboard=
    boundedText&&Platform.OS==='ios';

  const [keyboardOpen,setKeyboardOpen]=useState(false);

  useEffect(()=>{
    if(!avoidKeyboard){
      setKeyboardOpen(false);
      return;
    }

    setKeyboardOpen(Keyboard.isVisible());

    const show=Keyboard.addListener(
      'keyboardWillShow',
      ()=>setKeyboardOpen(true)
    );

    const hide=Keyboard.addListener(
      'keyboardWillHide',
      ()=>setKeyboardOpen(false)
    );

    return ()=>{
      show.remove();
      hide.remove();
    };
  },[avoidKeyboard]);

  // Exactly one keyboard avoidance mechanism.
  // Never apply calculated keyboard-height padding
  // to a viewport that may already have resized.
  //
  // Height avoidance belongs at the outer viewport,
  // with safe-area handling inside it.

  return <KeyboardAvoidingView
    enabled={avoidKeyboard}
    behavior={avoidKeyboard?'height':undefined}
    keyboardVerticalOffset={0}
    style={{
      flex:1,
      minHeight:0,
      minWidth:0,
      backgroundColor
    }}
  >
    <SafeAreaView
      edges={
        avoidKeyboard&&keyboardOpen
          ?['top','left','right']
          :['top','bottom','left','right']
      }
      style={{
        flex:1,
        minHeight:0,
        minWidth:0,
        backgroundColor
      }}
    >
      {children}
    </SafeAreaView>
  </KeyboardAvoidingView>;
}

function FileScreenSurface({
  boundedText,
  preview,
  backgroundColor,
  fileView,
  folder,
  active,
  children
}:{
  boundedText:boolean;
  preview:boolean;
  backgroundColor:string;
  fileView?:FileViewMemory;
  folder:string|null;
  active:boolean;
  children:ReactNode;
}){
  const scroll=useRef<ComponentRef<typeof ScrollView>>(null);
  const [viewportState]=useState(()=>({
    listeners:new Set<()=>void>(),
    offset:0,
    content:()=>scroll.current?.getInnerViewRef()??null
  }));
  const {listeners}=viewportState;
  const notify=()=>listeners.forEach(callback=>callback());
  useEffect(()=>{if(active)listeners.forEach(callback=>callback());},[active,listeners]);
  const pendingScroll=useRef(fileView?.get(folder)?.scroll??0);
  const viewport=useRef(0);
  if(preview){
    return <SafeAreaProvider
      style={{
        flex:1,
        minHeight:0,
        minWidth:0,
        backgroundColor
      }}
    >
      <FullscreenPreviewViewport
        boundedText={boundedText}
        backgroundColor={backgroundColor}
      >
        {children}
      </FullscreenPreviewViewport>
    </SafeAreaProvider>;
  }

  // Ordinary folder browsing retains its original scrolling.
  return <FileScrollListeners.Provider value={viewportState}><ScrollView
    ref={scroll}
    style={{flex:1,minHeight:0}}
    contentInsetAdjustmentBehavior="automatic"
    keyboardShouldPersistTaps="handled"
    keyboardDismissMode={Platform.OS==='ios'?'interactive':'on-drag'}
    scrollEventThrottle={32}
    onLayout={event=>{viewport.current=event.nativeEvent.layout.height;notify();}}
    onContentSizeChange={(_width,height)=>{
      notify();
      if(!pendingScroll.current||height-viewport.current<pendingScroll.current)return;
      scroll.current?.scrollTo({y:pendingScroll.current,animated:false});
      pendingScroll.current=0;
    }}
    onScroll={event=>{
      viewportState.offset=event.nativeEvent.contentOffset.y;
      notify();
      if(active&&!pendingScroll.current)fileView?.update(folder,{scroll:Math.max(0,event.nativeEvent.contentOffset.y)});
    }}
    onMomentumScrollEnd={notify} onScrollEndDrag={notify}
    onScrollBeginDrag={()=>{pendingScroll.current=0;}}
    contentContainerStyle={{
      padding:18,
      gap:12
    }}
  >
    {children}
  </ScrollView></FileScrollListeners.Provider>;
}
