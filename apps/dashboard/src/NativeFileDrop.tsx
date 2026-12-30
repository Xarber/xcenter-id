import {accountMessage} from './account-locale';
import {requireNativeView} from 'expo';
import {Platform,View,Text,type ViewStyle} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useState,type ComponentType,type ReactNode} from 'react';

type Event<T>={nativeEvent:T};
type Props={children?:ReactNode;style?:ViewStyle;maxBytes:number;onFile:(event:Event<{uri:string;name:string}>)=>void;onFailure:(event:Event<{message:string}>)=>void;onDrag:(event:Event<{active:boolean}>)=>void};
let Drop:ComponentType<Props>|undefined;
if(Platform.OS==='ios'||Platform.OS==='android'){
  try{Drop=requireNativeView<Props>('XIDFileDrop');}catch{}
}
export default function NativeFileDrop({maxBytes,accept,report,color,line,children,enabled=true}:{children?:ReactNode;enabled?:boolean;maxBytes:number;accept:(uri:string,name:string)=>void;report:(message:string)=>void;color:string;line:string}){
  const [dragging,setDragging]=useState(false);
  if(!Drop||!enabled)return <>{children}</>;
  const content=<>
    {children}
    {dragging&&<View pointerEvents="none" style={{minHeight:45,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:7}}><Ionicons name="cloud-upload-outline" size={17} color={color}/><Text style={{color,fontSize:13}}>{accountMessage('uiDropFilesHere',"Drop files here")}</Text></View>}
  </>;
  return <Drop style={{borderWidth:dragging?1:0,borderStyle:'dashed',borderColor:dragging?line:'transparent',borderRadius:9}} maxBytes={maxBytes} onDrag={event=>setDragging(event.nativeEvent.active)} onFile={event=>accept(event.nativeEvent.uri,event.nativeEvent.name)} onFailure={event=>report(event.nativeEvent.message)}>
    {/* Keep one native child on Android so the drop view cannot lay out the rows side by side. */}
    {Platform.OS==='android'?<View collapsable={false}>{content}</View>:content}
  </Drop>;
}
