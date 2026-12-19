// SPDX-License-Identifier: AGPL-3.0-only
import {useState} from 'react';
import {Image} from 'expo-image';
import {Pressable,Text,View,useWindowDimensions} from 'react-native';
import InteractiveSurface from './InteractiveSurface';
import {accountMessage} from './account-locale';
import type {VectorPreview} from './media-library';
const start={zoom:1,x:0,y:0};
export default function VectorSurface({data,name,accent}:{data:VectorPreview;name:string;accent:string}){
 const [view,set]=useState(start);
 const {height}=useWindowDimensions();
 function move(dx:number,dy:number,ratio:number){
   set(v=>{
     const zoom=Math.max(1,Math.min(10,v.zoom*ratio));
     return zoom===1?start:{zoom,x:v.x*zoom/v.zoom+dx,y:v.y*zoom/v.zoom+dy};
   });
 }
 return <View style={{gap:8}}>
   <InteractiveSurface label={name} move={move} style={{width:'100%',height:Math.min(height*.62,680),borderRadius:12,backgroundColor:'#edf1f7'}}>
     <Image source={{uri:'data:'+data.mime+';base64,'+data.data}} contentFit="contain" style={{width:'100%',height:'100%',transform:[{translateX:view.x},{translateY:view.y},{scale:view.zoom}]}}/>
   </InteractiveSurface>
   <View style={{flexDirection:'row',justifyContent:'center',alignItems:'center'}}>
     {([['−',accountMessage('lvZoomOut','Zoom out'),.67],[Math.round(view.zoom*100)+'%',accountMessage('lvResetZoom','Reset zoom'),0],['+',accountMessage('lvZoomIn','Zoom in'),1.5]] as const).map(([text,label,factor])=>
       <Pressable key={label} accessibilityLabel={label} accessibilityRole="button" onPress={()=>factor?move(0,0,factor):set(start)}><Text style={{padding:12,fontWeight:'600',color:accent}}>{text}</Text></Pressable>)}
   </View>
 </View>;
}
