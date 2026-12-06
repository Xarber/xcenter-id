import {useEffect, useState} from 'react';
import {BackHandler, ScrollView} from 'react-native';
import {ScreenStack, ScreenStackItem} from 'react-native-screens';
import NativeSections, {type NativeSectionsProps} from './NativeSections';
import AppFileContainer from './AppFileContainer';
import type {AppFileContainer as Container} from './account-file-containers';
import {useFileTransfers} from './file-transfers';
import {pushFileScreen} from './native-navigation';

type Route = {key:string;title:string;folder:string|null;app?:Container;collection?:string};
const root:Route = {key:'files',title:'Your files',folder:null};

export default function NativeFileStack(props:Omit<NativeSectionsProps,'section'|'fileNavigation'>){
  const [screens,setScreens]=useState([root]);
  const transfers=useFileTransfers();
  const pop=(key:string,count=1)=>setScreens(current=>{
    if(current.at(-1)?.key!==key)return current;
    return current.slice(0,Math.max(1,current.length-count));
  });
  const current=screens.at(-1)!;
  useEffect(()=>{
    if(screens.length<2)return;
    const subscription=BackHandler.addEventListener('hardwareBackPress',()=>{
      pop(current.key);
      return true;
    });
    return ()=>subscription.remove();
  },[current.key,screens.length]);
  return <ScreenStack style={{flex:1}}>{screens.map((screen,index)=>
    <ScreenStackItem key={screen.key} screenId={screen.key} stackPresentation="push"
      gestureEnabled={index>0} fullScreenSwipeEnabled={index>0}
      onDismissed={({nativeEvent})=>pop(screen.key,nativeEvent.dismissCount)}
      headerConfig={{title:screen.title,backgroundColor:props.colors.panel,color:props.colors.accent,titleColor:props.colors.ink}}
      contentStyle={{backgroundColor:props.colors.background}}>
      <ScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" contentContainerStyle={{padding:18,gap:12}}>
        {screen.app?<AppFileContainer app={screen.app} token={props.token} colors={props.colors} initialCollection={screen.collection}
          openCollection={collection=>setScreens(items=>pushFileScreen(items,{...screen,key:JSON.stringify(['collection',screen.app!.client,collection]),title:collection,collection}))}/> :
          <NativeSections {...props} section="files" fileNavigation={{
            folder:screen.folder,transfers,
            openFolder:(folder,name)=>setScreens(items=>pushFileScreen(items,folder?{key:'folder:'+folder,title:name??'Folder',folder}:root)),
            openContainer:app=>setScreens(items=>pushFileScreen(items,{key:'app:'+app.client,title:app.name,folder:null,app})),
          }}/>}
      </ScrollView>
    </ScreenStackItem>)}</ScreenStack>;
}
