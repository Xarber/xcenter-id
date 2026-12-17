import SavedPreviewView from './SavedPreviewView';
import {renderedMime,type SavedPreview} from './saved-preview';
import LocalDocument from './LocalDocument';
// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState} from 'react';
import {ActivityIndicator,Image,Modal,Pressable,Text,View} from 'react-native';
import {SafeAreaView} from 'react-native-safe-area-context';
import {Ionicons} from '@expo/vector-icons';
import {useVideoPlayer,VideoView} from 'expo-video';
import {File} from 'expo-file-system';
import {accountMessage} from './account-locale';
import {scheduleOfflineExpiry} from './offline-file-index';
import {readNativeDashboardRead,localPreviewFile,exportNativeOfflineFile,type DeviceOfflineTrack} from './native-offline-music';
import NativePdfPreview from './NativePdfPreview';
import type {DashboardTheme} from './native-surfaces';

function LocalPlayer({uri,fail}:{uri:string;fail:(value:boolean)=>void}){
  const player=useVideoPlayer({uri,useCaching:false});
  useEffect(()=>{
    const subscription=player.addListener('statusChange',({status})=>{
      if(status==='error')fail(true);
    });
    if(player.status==='error')fail(true);
    return ()=>subscription.remove();
  },[player,fail]);
  return <VideoView style={{flex:1}} player={player} nativeControls contentFit="contain"/>;
}

export default function LocalFilePreview({item,token,colors,close}:{
  item:{track:DeviceOfflineTrack;mime:string};token:string;colors:DashboardTheme;close:()=>void;
}){
  const {track,mime}=item;
  const [view,setView]=useState<{uri:string;text?:string;preview?:SavedPreview}>();
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let live=true;
    const cancel=scheduleOfflineExpiry(track.leaseExpiresAt,close);
    void (async()=>{
      const file=await localPreviewFile(track,token);
      const text=mime.startsWith('text/')?await file.text():undefined;
      const cached=mime===renderedMime?await readNativeDashboardRead(track.owner,token,'preview/'+track.id):null;
      if(live&&track.leaseExpiresAt>Date.now())setView({uri:file.uri,text,
        preview:cached?.checksum===track.sha256?cached.rendered:undefined});
    })().catch(()=>{if(live)setFailed(true);});
    return ()=>{live=false;cancel();};
  },[track,token,mime,close]);
  const save=()=>void exportNativeOfflineFile(track,token,new AbortController().signal).catch(()=>setFailed(true));
  return <Modal visible onRequestClose={close}>
    <SafeAreaView style={{flex:1,backgroundColor:colors.background}}>
      <View style={{flexDirection:'row',alignItems:'center',paddingHorizontal:16,gap:12,minHeight:52}}>
        <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('closeViewer','Close')} hitSlop={12} onPress={close}>
          <Ionicons name="close" size={26} color={colors.accent}/>
        </Pressable>
        <Text numberOfLines={1} style={{flex:1,color:colors.ink,fontWeight:'600'}}>{track.name}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('saveCopy','Save a copy')} hitSlop={12} onPress={save}>
          <Ionicons name="share-outline" size={24} color={colors.accent}/>
        </Pressable>
      </View>
      {failed?<Text accessibilityRole="alert" style={{padding:16,color:colors.danger}}>{accountMessage('localUnavailable','Preview unavailable.')}</Text>:
        !view?<ActivityIndicator/>:mime===renderedMime?(view.preview?
          <SavedPreviewView name={track.name} preview={view.preview} colors={colors}/>:
          <Text accessibilityRole="alert" style={{color:colors.danger}}>{accountMessage('localUnavailable','Preview unavailable.')}</Text>):
        view.text!==undefined?
        <LocalDocument text={view.text} mime={mime} ink={colors.ink} line={colors.line}/>:
        mime==='application/pdf'?<NativePdfPreview localUri={view.uri} token={token} colors={colors} path="" onDownload={save}/>:
        mime.startsWith('image/')?<Image onError={()=>setFailed(true)} accessibilityLabel={track.name} style={{flex:1}} source={{uri:view.uri}} resizeMode="contain"/>:
        <LocalPlayer fail={setFailed} uri={view.uri}/>}
    </SafeAreaView>
  </Modal>;
}
