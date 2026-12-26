import {accountMessage,formatAccountMessage,localizedProblem} from './account-locale';
import {useEffect,useRef,useState} from 'react';
import {requireNativeModule} from 'expo';
import {ActivityIndicator,AppState,Platform,StyleSheet,Modal,Pressable,ScrollView,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {FullWindowOverlay} from 'react-native-screens';
import {Ionicons} from '@expo/vector-icons';
import {File} from 'expo-file-system';
import {useIncomingShare} from 'expo-sharing';
import {nativeRequest} from './native-account';
import {eligibleDestinations,sharedFileKinds,type FolderDestination,type DestinationItem} from './file-destinations';
import DestinationPicker from './DestinationPicker';
import {useDialog} from './dialog-model';
import {isLibraryKind,type LibraryKind} from './media-library';
import {formatBytes} from './storage-summary';
import type {DashboardTheme} from './native-surfaces';

type ForwardedDocument={
  id:string;
  uri?:string;
  name?:string;
  mime?:string;
  error?:string;
};

type IncomingDocumentModule={
  getPendingFile:()=>ForwardedDocument|null;
  clearPendingFile:(id:string)=>void;
};

let incomingDocument:IncomingDocumentModule|null=null;

try{
  incomingDocument=requireNativeModule<IncomingDocumentModule>(
    'XIDIncomingDocument'
  );
}catch{
  // Android and earlier builds retain Expo Sharing.
}

type Destination=FolderDestination&{
  kind?:string|null;
  secure?:boolean;
  hidden?:boolean;
};

export default function IncomingFileShare({token,username,colors,onUploaded}:{
  token:string;username:string;colors:DashboardTheme;onUploaded:()=>void;
}){
  const showDialog=useDialog();

  const {
    sharedPayloads,resolvedSharedPayloads,isResolving,error:resolveError,
    clearSharedPayloads,
    refreshSharePayloads
  }=useIncomingShare();

  const [forwarded,setForwarded]=useState<ForwardedDocument|null>(null);

  useEffect(()=>{
    if(!incomingDocument)return;

    const refresh=()=>{
      try{
        const next=incomingDocument?.getPendingFile()??null;

        setForwarded(previous=>
          previous?.id===next?.id?previous:next
        );
      }catch{}
    };

    refresh();

    const timer=setInterval(refresh,750);

    return ()=>clearInterval(timer);
  },[]);

  const expoShare=sharedPayloads.length>0;
  const localDocument=expoShare?null:forwarded;

  const payload=resolvedSharedPayloads.length===1
    ?resolvedSharedPayloads[0]:undefined;

  const uri=localDocument?.uri??payload?.contentUri??'';
  const name=localDocument?.name??payload?.originalName??'';
  const mime=localDocument?.mime??payload?.contentMimeType??payload?.mimeType??'';

  const supported=(
      !!localDocument&&!localDocument.error||
      !!payload&&['file','image','video','audio'].includes(payload.shareType)
    )&&
    uri.startsWith('file://')&&!!name&&
    !/[\\/\u0000-\u001f]/.test(name)&&
    name!=='.'&&name!=='..'&&name.length<=160;

  const visible=expoShare||!!localDocument;
  const [folders,setFolders]=useState<Destination[]>([]);
  const [loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(0);
  const [failure,setFailure]=useState('');
  const [size,setSize]=useState(0);
  const [oggKind,setOggKind]=useState<
    'recordings'|'music'|null
  >(null);
  const [ready,setReady]=useState(false);
  const uploadController=useRef<AbortController|null>(null);

  useEffect(()=>()=>uploadController.current?.abort(),[]);

  const refreshShareRef=useRef(refreshSharePayloads);

  refreshShareRef.current=refreshSharePayloads;

  const incomingPresent=useRef(false);

  incomingPresent.current=
    visible||busy||isResolving;

  useEffect(()=>{
    if(Platform.OS!=='ios')return;

    let timers:ReturnType<typeof setTimeout>[]=[];

    const clearTimers=()=>{
      timers.forEach(clearTimeout);
      timers=[];
    };

    const refresh=()=>{
      if(
        incomingPresent.current||
        AppState.currentState!=='active'
      )return;

      try{
        void Promise.resolve(
          refreshShareRef.current()
        ).catch(()=>{
          console.warn(
            '[XIDShare] app: foreground-refresh-failed'
          );
        });
      }catch{
        console.warn(
          '[XIDShare] app: foreground-refresh-failed'
        );
      }
    };

    const schedule=()=>{
      clearTimers();

      // Give native navigation and the share extension
      // time to finish their foreground transitions.
      // Stop refreshing once a payload is present.
      timers=[0,350,1000,2000].map(
        delay=>setTimeout(refresh,delay)
      );
    };

    schedule();

    const subscription=AppState.addEventListener(
      'change',
      state=>{
        if(state==='active'){
          schedule();
        }else{
          clearTimers();
        }
      }
    );

    return ()=>{
      clearTimers();
      subscription.remove();
    };
  },[]);

  useEffect(()=>{
    if(!supported)return;

    const controller=new AbortController();

    setReady(false);
    setOggKind(null);
    setFolders([]);
    setProgress(0);
    setFailure('');
    setLoading(true);

    void (async()=>{
      try{
        const file=new File(uri);

        if(!file.exists||
           !Number.isSafeInteger(file.size)||
           file.size<0)
          throw new Error('The shared file is no longer available.');

        if(controller.signal.aborted)return;

        setSize(file.size);

        if(/\.(ogg|oga|opus)$/i.test(name)||
           /(?:ogg|opus)/i.test(mime)){
          const handle=file.open();

          try{
            const bytes=await handle.readBytes(
              Math.min(file.size,128)
            );

            if(controller.signal.aborted)return;

            const header=String.fromCharCode(...bytes);

            if(header.startsWith('OggS')){
              setOggKind(
                bytes.length>=36&&header.includes('OpusHead')
                  ?'recordings':'music'
              );
            }
          }finally{
            handle.close();
          }
        }

        if(controller.signal.aborted)return;

        const result=await nativeRequest(
          'files/destinations',
          token,
          undefined,
          'GET',
          controller.signal
        );

        if(!controller.signal.aborted){
          setFolders(result.folders??[]);
          setReady(true);
        }
      }catch(error){
        if(!controller.signal.aborted)
          setFailure(
            error instanceof Error
              ?localizedProblem(error.message):accountMessage('uiUnavailableFile','File unavailable.')
          );
      }finally{
        if(!controller.signal.aborted)setLoading(false);
      }
    })();

    return ()=>controller.abort();
  },[uri,name,mime,supported,token]);

  const ogg=/\.(ogg|oga|opus)$/i.test(name)||
    /(?:ogg|opus)/i.test(mime);

  const [primary,...alternatives]:(LibraryKind|null)[]=ogg?[oggKind]:sharedFileKinds(name,mime);

  const incomingItems:DestinationItem[]=[{
    libraryKind:isLibraryKind(primary)
      ?primary:null,
    alternativeKinds:alternatives.filter(isLibraryKind)
  }];

  const destinations=eligibleDestinations(
    folders,incomingItems,true
  );

  const [selectedDestination,setSelectedDestination]=useState<{
    uri:string;
    id:string|null;
  }|null>(null);

  const destination=
    selectedDestination?.uri===uri&&
    selectedDestination.id!==null&&
    destinations.some(folder=>folder.id===selectedDestination.id)
      ?selectedDestination.id
      :null;

  const uploadDisabled=
    busy||loading||!supported||!ready||isResolving;

  function clearIncoming(){
    setSelectedDestination(null);
    if(localDocument){
      incomingDocument?.clearPendingFile(localDocument.id);
      setForwarded(null);
    }else{
      clearSharedPayloads();
    }
  }

  function dismiss(){
    if(!busy)clearIncoming();
  }

  async function upload(destination:string|null){
    if(busy||loading||!supported||!ready||uploadController.current)return;
    if(destination!==null&&!destinations.some(folder=>folder.id===destination))return;

    const controller=new AbortController();
    uploadController.current=controller;
    setBusy(true);
    setFailure('');
    setProgress(0);
    let id:string|undefined;

    try{
      const file=new File(uri);
      if(!file.exists||file.size!==size)throw new Error('The shared file changed.');

      const started=await nativeRequest(
        'files/uploads',token,{name,size,folder:destination},'POST'
      );

      id=started.id;
      const chunkSize=started.chunkSize;

      if(!id||!Number.isSafeInteger(chunkSize)||chunkSize<=0){
        throw new Error('Could not start the upload.');
      }

      const handle=file.open();
      try{
        for(let offset=0;offset<size;offset+=chunkSize){
          if(controller.signal.aborted)throw new Error('Upload canceled.');
          const length=Math.min(chunkSize,size-offset);
          handle.offset=offset;
          const bytes=await handle.readBytes(length);
          if(bytes.length!==length)throw new Error('Incomplete file.');

          let raw='';
          for(let index=0;index<bytes.length;index+=8192){
            raw+=String.fromCharCode(...bytes.subarray(index,index+8192));
          }

          const accepted=await nativeRequest(
            'files/uploads/'+id,token,
            {position:offset,content:btoa(raw)},'PUT',controller.signal
          );

          if(accepted?.received!==offset+length)
            throw new Error('The server did not confirm the uploaded bytes.');

          setProgress((offset+length)/Math.max(size,1));
        }
      }finally{handle.close();}

      if(controller.signal.aborted)throw new Error('Upload canceled.');

      const committed=await nativeRequest(
        'files/uploads/'+id,token,{},'POST'
      );

      if(committed?.id!==id)
        throw new Error('The server did not confirm the saved file.');

      id=undefined;

      clearIncoming();
      onUploaded();
      showDialog(
        accountMessage('uiUploadComplete',"Upload complete"),
        formatAccountMessage('uiFileSavedInAccount',{name}),
        [{text:accountMessage('naDone','Done'),style:'default'}]
      );
    }catch(error){
      if(!controller.signal.aborted){
        setFailure(error instanceof Error?localizedProblem(error.message):accountMessage('uiShareUploadFailed','Upload failed.'));
      }
    }finally{
      if(id)void nativeRequest('files/uploads/'+id,token,{},'DELETE').catch(()=>{});
      uploadController.current=null;
      setBusy(false);
    }
  }

  const content=<SafeAreaView
      style={{flex:1,backgroundColor:colors.background}}>
      <ScrollView
        style={{flex:1,minHeight:0}}
        contentContainerStyle={{padding:20,gap:14}}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior="never"
      >
        <Text accessibilityRole="header" style={{fontSize:24,fontWeight:'800',color:colors.ink}}>
          {accountMessage('uiSaveToXCenterID',"Save to X-Center ID")}
        </Text>
        <Text style={{color:colors.muted}}>{accountMessage('uiUploadingTo',"Uploading to @")}{username}</Text>

        {expoShare&&isResolving?<ActivityIndicator/>:
          !supported?<Text style={{color:colors.ink}}>
            {localizedProblem(localDocument?.error??resolveError?.message??accountMessage('uiShareLocalFileOnly','Share one local file at a time. Text and web links are not supported here.'))}
          </Text>:<>
            <View style={{flexDirection:'row',alignItems:'center',gap:12,padding:14,borderRadius:12,backgroundColor:colors.panel}}>
              <Ionicons name="document-outline" size={26} color={colors.accent}/>
              <View style={{flex:1}}>
                <Text style={{color:colors.ink,fontWeight:'700'}}>{name}</Text>
                <Text style={{color:colors.muted}}>{formatBytes(size)}</Text>
              </View>
            </View>

            <Text style={{color:colors.ink,fontWeight:'700'}}>{accountMessage('uiChooseADestination',"Choose a destination")}</Text>
            {loading?<ActivityIndicator/>:
              <DestinationPicker
                key={uri}
                colors={colors}
                folders={folders}
                items={incomingItems}
                incoming
                busy={busy||!ready}
                hideActions
                selectedLocation={destination}
                onLocationChange={id=>setSelectedDestination({uri,id})}
                onConfirm={id=>void upload(id)}
              />
            }
          </>}

        {!!failure&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{failure}</Text>}

        {busy?<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>
          {progress>=1?accountMessage('uiSavingFile',"Saving file…"):formatAccountMessage('uiShareProgress',{percent:Math.round(progress*100)})}
        </Text>:null}

      </ScrollView>

      <View style={{
        flexDirection:'row',
        alignItems:'center',
        gap:10,
        paddingHorizontal:16,
        paddingVertical:12,
        borderTopWidth:1,
        borderTopColor:colors.line,
        backgroundColor:colors.background,
        flexShrink:0
      }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountMessage('uiUploadHere',"Upload here")}
          disabled={uploadDisabled}
          onPress={()=>void upload(destination)}
          style={{
            flex:1,
            minHeight:52,
            borderRadius:14,
            backgroundColor:colors.accent,
            alignItems:'center',
            justifyContent:'center',
            opacity:uploadDisabled?0.45:1
          }}
        >
          <Text style={{
            color:'#fff',
            fontWeight:'700',
            fontSize:16
          }}>
            {busy?accountMessage('uiUploading2',"Uploading…"):accountMessage('uiUploadHere',"Upload here")}
          </Text>
        </Pressable>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={accountMessage('uiCancelSharing',"Cancel sharing")}
          disabled={busy}
          onPress={dismiss}
          style={{
            width:52,
            height:52,
            borderRadius:14,
            backgroundColor:colors.soft,
            alignItems:'center',
            justifyContent:'center',
            opacity:busy?0.45:1
          }}
        >
          <Ionicons
            name="close"
            size={24}
            color={colors.ink}
          />
        </Pressable>
      </View>
    </SafeAreaView>;

  if(Platform.OS==='ios'){
    if(!visible)return null;

    // Present above native tabs and navigation stacks
    // without replacing the current page or its state.
    return <FullWindowOverlay>
      <View
        accessibilityViewIsModal
        onAccessibilityEscape={dismiss}
        style={[
          StyleSheet.absoluteFill,
          {backgroundColor:colors.background}
        ]}
      >
        {content}
      </View>
    </FullWindowOverlay>;
  }

  return <Modal
    visible={visible}
    presentationStyle="pageSheet"
    onRequestClose={dismiss}
  >
    {content}
  </Modal>;
}
