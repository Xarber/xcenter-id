import {requireNativeView} from 'expo';
import {Platform,View,Text,type ViewStyle} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import type {ComponentType} from 'react';

type Event<T>={nativeEvent:T};
type Props={style?:ViewStyle;maxBytes:number;onFile:(event:Event<{uri:string;name:string}>)=>void;onFailure:(event:Event<{message:string}>)=>void};
let Drop:ComponentType<Props>|undefined;
if(Platform.OS==='ios'||Platform.OS==='android'){
  try{Drop=requireNativeView<Props>('XIDFileDrop');}catch{}
}
export default function NativeFileDrop({maxBytes,accept,report,color,line}:{maxBytes:number;accept:(uri:string,name:string)=>void;report:(message:string)=>void;color:string;line:string}){
  if(!Drop)return null;
  return <View style={{borderWidth:1,borderStyle:'dashed',borderColor:line,borderRadius:9,minHeight:45,alignItems:'center',justifyContent:'center'}}>
    <View pointerEvents="none" style={{flexDirection:'row',alignItems:'center',gap:7}}><Ionicons name="cloud-upload-outline" size={17} color={color}/><Text style={{color,fontSize:13}}>Drop files here</Text></View>
    <Drop style={{position:'absolute',top:0,left:0,right:0,bottom:0}} maxBytes={maxBytes} onFile={event=>accept(event.nativeEvent.uri,event.nativeEvent.name)} onFailure={event=>report(event.nativeEvent.message)}/>
  </View>;
}
