import {useEffect,useRef,useState} from 'react';
import {requireNativeModule} from 'expo';
import {ActivityIndicator,Alert,Modal,Pressable,ScrollView,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {File} from 'expo-file-system';
import {useIncomingShare} from 'expo-sharing';
import {nativeRequest} from './native-account';
import {destinationLabels,type FolderDestination} from './file-destinations';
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

function candidateKind(name:string,mime:string){
  if(/\.pdf$/i.test(name))return 'pdfs';
  if(/\.zip$/i.test(name))return 'zip';
  if(/\.(wav|caf|amr|opus|weba)$/i.test(name))return 'recordings';
  if(/\.(mp3|flac|m4a|m4b|aac|ogg|aiff?)$/i.test(name))return 'music';
  if(/\.(txt|md|markdown|rtf|csv|tsv|log|org)$/i.test(name))return 'notes';
  if(/\.(?:[cm]?[jt]sx?|py|rs|swift|go|java|kt|cpp?|hpp?|mm?|css|scss|html?|xml|svg|json|ya?ml|toml|sql|sh|zsh)$/i.test(name))return 'code';
  if(mime.startsWith('image/')&&/\.(jpe?g|png|gif|webp|heic|heif|avif|tiff?|bmp)$/i.test(name))return 'photos';
  if(mime.startsWith('video/')&&/\.(mp4|m4v|mov|webm)$/i.test(name))return 'photos';
  return null;
}

function availableDestinations(folders:Destination[],kind:string|null){
  const byId=new Map(folders.map(folder=>[folder.id,folder]));
  return destinationLabels(folders).filter(label=>{
    let current=byId.get(label.id);
    if(!current)return false;
    if(current.kind&&(!kind||
      (current.kind!=='library'&&current.kind!==kind)))return false;
    const visited=new Set<string>();
    while(current){
      if(visited.has(current.id)||current.secure||current.hidden)return false;
      visited.add(current.id);
      if(!current.parent)return true;
      current=byId.get(current.parent);
    }
    return false;
  });
}

export default function IncomingFileShare({token,username,colors,onUploaded}:{
  token:string;username:string;colors:DashboardTheme;onUploaded:()=>void;
}){
  const {
    sharedPayloads,resolvedSharedPayloads,isResolving,error:resolveError,
    clearSharedPayloads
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
  const [destination,setDestination]=useState<string|null>(null);
  const [loading,setLoading]=useState(false);
  const [busy,setBusy]=useState(false);
  const [progress,setProgress]=useState(0);
  const [failure,setFailure]=useState('');
  const [size,setSize]=useState(0);
  const [ready,setReady]=useState(false);
  const uploadController=useRef<AbortController|null>(null);

  useEffect(()=>()=>uploadController.current?.abort(),[]);

  useEffect(()=>{
    if(!supported)return;
    const controller=new AbortController();
    setReady(false);
    setDestination(null);
    setFolders([]);
    setProgress(0);
    setFailure('');
    setLoading(true);

    try{
      const file=new File(uri);
      if(!file.exists||!Number.isSafeInteger(file.size)||file.size<0){
        throw new Error('The shared file is no longer available.');
      }
      setSize(file.size);
    }catch(error){
      setFailure(error instanceof Error?error.message:'File unavailable.');
      setLoading(false);
      return ()=>controller.abort();
    }

    void nativeRequest('files/destinations',token,undefined,'GET',controller.signal)
      .then(result=>{
        if(!controller.signal.aborted){
          setFolders(result.folders??[]);
          setReady(true);
        }
      })
      .catch(error=>{
        if(!controller.signal.aborted)setFailure(error.message);
      })
      .finally(()=>{
        if(!controller.signal.aborted)setLoading(false);
      });

    return ()=>controller.abort();
  },[uri,name,supported,token]);

  const destinations=availableDestinations(folders,candidateKind(name,mime));

  function clearIncoming(){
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

  async function upload(){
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

          await nativeRequest(
            'files/uploads/'+id,token,
            {position:offset,content:btoa(raw)},'PUT',controller.signal
          );

          setProgress((offset+length)/Math.max(size,1));
        }
      }finally{handle.close();}

      if(controller.signal.aborted)throw new Error('Upload canceled.');

      await nativeRequest('files/uploads/'+id,token,{},'POST');
      id=undefined;

      clearIncoming();
      onUploaded();
      Alert.alert('Upload complete',name+' was saved to your files.');
    }catch(error){
      if(!controller.signal.aborted){
        setFailure(error instanceof Error?error.message:'Upload failed.');
      }
    }finally{
      if(id)void nativeRequest('files/uploads/'+id,token,{},'DELETE').catch(()=>{});
      uploadController.current=null;
      setBusy(false);
    }
  }

  const button=(label:string,action:()=>void,primary=false,disabled=false)=>
    <Pressable accessibilityRole="button" disabled={disabled}
      onPress={action} style={{
        minHeight:48,padding:12,borderRadius:12,
        alignItems:'center',justifyContent:'center',
        opacity:disabled ? 0.5 : 1,
        backgroundColor:primary?colors.accent:colors.soft
      }}>
      <Text style={{color:primary?'#fff':colors.ink,fontWeight:'700'}}>{label}</Text>
    </Pressable>;

  return <Modal visible={visible} presentationStyle="pageSheet" onRequestClose={dismiss}>
    <SafeAreaView style={{flex:1,backgroundColor:colors.background}}>
      <ScrollView contentContainerStyle={{padding:20,gap:14}}>
        <Text accessibilityRole="header" style={{fontSize:24,fontWeight:'800',color:colors.ink}}>
          Save to X-Center ID
        </Text>
        <Text style={{color:colors.muted}}>Uploading to @{username}</Text>

        {expoShare&&isResolving?<ActivityIndicator/>:
          !supported?<Text style={{color:colors.ink}}>
            {localDocument?.error??resolveError?.message??'Share one local file at a time. Text and web links are not supported here.'}
          </Text>:<>
            <View style={{flexDirection:'row',alignItems:'center',gap:12,padding:14,borderRadius:12,backgroundColor:colors.panel}}>
              <Ionicons name="document-outline" size={26} color={colors.accent}/>
              <View style={{flex:1}}>
                <Text style={{color:colors.ink,fontWeight:'700'}}>{name}</Text>
                <Text style={{color:colors.muted}}>{formatBytes(size)}</Text>
              </View>
            </View>

            <Text style={{color:colors.ink,fontWeight:'700'}}>Choose a destination</Text>
            {loading?<ActivityIndicator/>:
              [{id:null,label:'Your files'},...destinations].map(folder=>
                <Pressable key={folder.id??'root'} accessibilityRole="radio"
                  accessibilityState={{checked:destination===folder.id}}
                  disabled={busy} onPress={()=>setDestination(folder.id)}
                  style={{
                    flexDirection:'row',alignItems:'center',gap:10,
                    padding:12,minHeight:48,borderRadius:10,
                    backgroundColor:destination===folder.id?colors.soft:colors.panel
                  }}>
                  <Ionicons name="folder-outline" size={20} color={colors.accent}/>
                  <Text style={{color:colors.ink,flex:1}}>{folder.label}</Text>
                  {destination===folder.id&&<Ionicons name="checkmark-circle" size={22} color={colors.accent}/>}
                </Pressable>
              )}
          </>}

        {!!failure&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{failure}</Text>}

        {busy?<Text accessibilityLiveRegion="polite" style={{color:colors.ink}}>
          {progress>=1?'Saving file…':`Uploading… ${Math.round(progress*100)}%`}
        </Text>:null}

        {supported&&button('Upload file',()=>void upload(),true,busy||loading||!ready)}
        {button('Cancel',dismiss,false,busy)}
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
