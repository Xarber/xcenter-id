import {useEffect, useRef, useState,type ReactNode} from 'react';
import {BackHandler, ScrollView, ActivityIndicator, Pressable, Text, View, Modal, TextInput, Image, KeyboardAvoidingView, Platform, useWindowDimensions} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {destinationLabels,type FolderDestination} from './file-destinations';
import {accountHost} from './native-account';
import {ScreenStack, ScreenStackItem} from 'react-native-screens';
import NativeSections, {type NativeSectionsProps} from './NativeSections';
import AppFileContainer from './AppFileContainer';
import LibraryViewer, {type LibraryPreviewArgs,type NativeLibraryEntry} from './LibraryViewer';
import type {AppFileContainer as Container} from './account-file-containers';
import {useFileTransfers} from './file-transfers';
import {pushFileScreen} from './native-navigation';
import {nativeRequest} from './native-account';

type Route = {key:string;title:string;folder:string|null;app?:Container;collection?:string;preview?:LibraryPreviewArgs};
const root:Route = {key:'files',title:'Your files',folder:null};

export default function NativeFileStack(props:Omit<NativeSectionsProps,'section'|'fileNavigation'>&{onDepthChange?:(depth:number)=>void}){
  const [screens,setScreens]=useState([root]);
  const [previewAction,setPreviewAction]=useState<{
    key:string;
    kind:'share'|'move';
    item:NativeLibraryEntry;
  }|null>(null);
  const [scopeReady,setScopeReady]=useState(false);
  const [scopeError,setScopeError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const transfers=useFileTransfers();
  const pop=(key:string,count=1)=>setScreens(current=>{
    if(current.at(-1)?.key!==key)return current;
    return current.slice(0,Math.max(1,current.length-count));
  });
  const current=screens.at(-1)!;
  useEffect(()=>{
    setPreviewAction(action=>action&&action.key!==current.key?null:action);
  },[current.key]);
  useEffect(()=>{props.onDepthChange?.(screens.length);},[screens.length,props.onDepthChange]);
  useEffect(()=>()=>props.onDepthChange?.(1),[props.onDepthChange]);
  const previousFolder=useRef<string|null>(null);
  const [refreshRevision,setRefreshRevision]=useState(0);
  useEffect(()=>{
    const from=previousFolder.current;
    previousFolder.current=current.folder;
    if(!from||from===current.folder)return;
    void nativeRequest('files/secure/leave',props.token,{from,target:current.folder})
      .then(()=>setRefreshRevision(value=>value+1)).catch(()=>{});
  },[current.folder,props.token]);
  useEffect(()=>{
    let active=true;
    setScopeReady(false);setScopeError('');
    void nativeRequest('files/secure/reset',props.token,{}).then(()=>{if(active)setScopeReady(true);})
      .catch(()=>{if(active)setScopeError('Could not reset secure folder access.');});
    return ()=>{
      active=false;
      void nativeRequest('files/secure/reset',props.token,{}).catch(()=>{});
    };
  },[props.token,attempt]);
  useEffect(()=>{
    if(screens.length<2)return;
    const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{
      pop(current.key);
      return true;
    });
    return ()=>subscription.remove();
  },[current.key,screens.length]);
  if(!scopeReady)return <View style={{flex:1,alignItems:'center',justifyContent:'center',gap:12}}>
    {scopeError?<><Text style={{color:props.colors.ink}}>{scopeError}</Text><Pressable accessibilityRole="button" onPress={()=>setAttempt(value=>value+1)}><Text style={{color:props.colors.accent}}>Try again</Text></Pressable></>:<ActivityIndicator accessibilityLabel="Opening files"/>}
  </View>;
  return <ScreenStack style={{flex:1}}>{screens.map((screen,index)=>
    <ScreenStackItem key={screen.key} screenId={screen.key} stackPresentation="push"
      gestureEnabled={index>0} fullScreenSwipeEnabled={index>0&&screen.preview?.kind!=='pdfs'}
      onDismissed={({nativeEvent})=>pop(screen.key,nativeEvent.dismissCount)}
      headerConfig={{title:screen.title,backgroundColor:props.colors.panel,color:props.colors.accent,titleColor:props.colors.ink}}
      contentStyle={{backgroundColor:props.colors.background}}>
      <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS==='ios'?'padding':undefined} enabled={!!screen.preview}>
      <FileScreenSurface
        nativePdf={screen.preview?.kind==='pdfs'}
        preview={!!screen.preview}
      >
        {screen.preview?<LibraryViewer mode="preview" initialFileId={screen.preview.item.id} kind={screen.preview.kind} items={screen.preview.items}
          token={screen.preview.token} mediaPathPrefix={screen.preview.mediaPathPrefix} apiPathPrefix={screen.preview.apiPathPrefix}
          request={screen.preview.request} canEdit={screen.preview.canEdit} onDownload={screen.preview.onDownload}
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
          onShare={screen.preview.onShare?item=>setPreviewAction({key:screen.key,kind:'share',item}):undefined}
          onMove={screen.preview.onMove?item=>setPreviewAction({key:screen.key,kind:'move',item}):undefined}
          onDelete={screen.preview.onDelete} onRefresh={screen.preview.onRefresh} colors={props.colors}/> :
        screen.app?<AppFileContainer app={screen.app} token={props.token} colors={props.colors} initialCollection={screen.collection}
          openCollection={collection=>setScreens(items=>pushFileScreen(items,{...screen,key:JSON.stringify(['collection',screen.app!.client,collection]),title:collection,collection}))}
          openPreview={preview=>setScreens(items=>pushFileScreen(items,{key:'preview:'+preview.item.id,title:preview.item.name,folder:screen.folder,app:screen.app,preview:{...preview,token:props.token}}))}/> :
          <NativeSections {...props} section="files" fileNavigation={{
            folder:screen.folder,transfers,active:current.key===screen.key,refreshRevision,
            openFolder:(folder,name)=>setScreens(items=>pushFileScreen(items,folder?{key:'folder:'+folder,title:name??'Folder',folder}:root)),
            openContainer:app=>setScreens(items=>pushFileScreen(items,{key:'app:'+app.client,title:app.name,folder:null,app})),
            openPreview:preview=>setScreens(items=>pushFileScreen(items,{key:'preview:'+preview.item.id,title:preview.item.name,folder:screen.folder,preview})),
          }}/>}
      </FileScreenSurface>
      </KeyboardAvoidingView>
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
  const [target,setTarget]=useState<string|null>(folder);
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
        if(active)setError(error instanceof Error?error.message:'Could not load destinations.');
      })
      .finally(()=>{
        if(active)setLoading(false);
      });
    return ()=>{active=false;};
  },[kind,preview.request]);

  async function submit(friend?:string){
    if(busy||loading)return;
    setBusy(true);
    setError('');
    try{
      if(kind==='share'){
        if(!friend)return;
        await preview.request('files/shared',{file:item.id,friend});
        close();
      }else{
        if(target===folder)return;
        await preview.request('files/'+item.id,{folder:target},'PATCH');
        moved();
      }
    }catch(error){
      setError(error instanceof Error?error.message:'Could not complete the action.');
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
              {kind==='share'?'Share with a friend':'Move file'}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close dialog"
              disabled={busy}
              onPress={close}
            >
              <Ionicons name="close-outline" size={26} color={colors.ink}/>
            </Pressable>
          </View>
          <Text numberOfLines={2} style={{color:colors.muted}}>{item.name}</Text>
          {kind==='share'&&<TextInput
            accessibilityLabel="Search friends"
            placeholder="Search friends"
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
                ):<Text style={{color:colors.muted}}>No matching friends.</Text>
              ):(
                [{id:null,label:'Your files'},...destinationLabels(destinations)].map(destination=>
                  <Pressable
                    key={destination.id??'root'}
                    accessibilityRole="radio"
                    accessibilityState={{checked:target===destination.id}}
                    disabled={busy}
                    onPress={()=>setTarget(destination.id)}
                    style={rowStyle}
                  >
                    <Ionicons name="folder-outline" size={22} color={colors.accent}/>
                    <Text style={{flex:1,color:colors.ink}}>{destination.label}</Text>
                    {target===destination.id&&<Ionicons name="checkmark-circle" size={22} color={colors.accent}/>}
                  </Pressable>
                )
              )}
            </ScrollView>}
          {!!error&&<Text accessibilityRole="alert" style={{color:colors.danger}}>{error}</Text>}
          {busy&&<ActivityIndicator/>}
          {kind==='move'&&<Pressable
            accessibilityRole="button"
            disabled={busy||loading||target===folder}
            onPress={()=>void submit()}
            style={{padding:14,alignItems:'center',borderRadius:10,backgroundColor:colors.accent,opacity:busy||loading||target===folder?0.6:1}}
          >
            <Text style={{color:'#fff',fontWeight:'700'}}>Move</Text>
          </Pressable>}
          <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={{padding:12,alignItems:'center'}}>
            <Text style={{color:colors.accent}}>Cancel</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}


function FileScreenSurface({nativePdf,preview,children}:{
  nativePdf:boolean;
  preview:boolean;
  children:ReactNode;
}){
  if(nativePdf){
    return <SafeAreaView edges={['bottom','left','right']} style={{flex:1,minHeight:0}}>
      {children}
    </SafeAreaView>;
  }

  return <ScrollView
    contentInsetAdjustmentBehavior="automatic"
    keyboardShouldPersistTaps="handled"
    keyboardDismissMode="interactive"
    contentContainerStyle={{
      padding:preview?0:18,
      gap:12,
      flexGrow:preview?1:undefined
    }}
  >
    {children}
  </ScrollView>;
}
