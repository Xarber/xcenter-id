import {useEffect, useRef, useState} from 'react';
import {BackHandler, ScrollView, ActivityIndicator, Pressable, Text, View} from 'react-native';
import {ScreenStack, ScreenStackItem} from 'react-native-screens';
import NativeSections, {type NativeSectionsProps} from './NativeSections';
import AppFileContainer from './AppFileContainer';
import LibraryViewer, {type LibraryPreviewArgs} from './LibraryViewer';
import type {AppFileContainer as Container} from './account-file-containers';
import {useFileTransfers} from './file-transfers';
import {pushFileScreen} from './native-navigation';
import {nativeRequest} from './native-account';

type Route = {key:string;title:string;folder:string|null;app?:Container;collection?:string;preview?:LibraryPreviewArgs};
const root:Route = {key:'files',title:'Your files',folder:null};

export default function NativeFileStack(props:Omit<NativeSectionsProps,'section'|'fileNavigation'>&{onDepthChange?:(depth:number)=>void}){
  const [screens,setScreens]=useState([root]);
  const [scopeReady,setScopeReady]=useState(false);
  const [scopeError,setScopeError]=useState('');
  const [attempt,setAttempt]=useState(0);
  const transfers=useFileTransfers();
  const pop=(key:string,count=1)=>setScreens(current=>{
    if(current.at(-1)?.key!==key)return current;
    return current.slice(0,Math.max(1,current.length-count));
  });
  const current=screens.at(-1)!;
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
      gestureEnabled={index>0} fullScreenSwipeEnabled={index>0}
      onDismissed={({nativeEvent})=>pop(screen.key,nativeEvent.dismissCount)}
      headerConfig={{title:screen.title,backgroundColor:props.colors.panel,color:props.colors.accent,titleColor:props.colors.ink}}
      contentStyle={{backgroundColor:props.colors.background}}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:screen.preview?0:18,gap:12,flexGrow:screen.preview?1:undefined}}>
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
          onShare={screen.preview.onShare} onMove={screen.preview.onMove}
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
      </ScrollView>
    </ScreenStackItem>)}</ScreenStack>;
}
