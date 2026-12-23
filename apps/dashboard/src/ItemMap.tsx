// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useMemo,useRef,useState} from 'react';
import {Image,Linking,PanResponder,Platform,Pressable,Text,View,type GestureResponderEvent} from 'react-native';
import {requireNativeView} from 'expo';
import {requireOptionalNativeModule} from 'expo-modules-core';
import {Ionicons} from '@expo/vector-icons';
import {accountMessage} from './account-locale';
import {cameraFor,onScreen,translate,visibleTiles,zoomCamera,type Camera,type Point} from './item-map-model';

export type Pin=Point&{id:string;name:string;icon:React.ComponentProps<typeof Ionicons>['name'];photo?:string};
type MapProps={pins:Pin[];height:number;selected:string;choose:(id:string)=>void};
type AppleMapProps={markers:string;onChoose:(e:{nativeEvent:{id:string}})=>void;style:{height:number}};
const apple=Platform.OS==='ios'&&requireOptionalNativeModule('XIDItemMap');
const AppleMap=apple?.supportsPins?requireNativeView<AppleMapProps>('XIDItemMap'):null;
const tiles='https://tile.openstreetmap.org/';
const tileHeaders=Platform.OS==='web'?undefined:{'User-Agent':'X-Center ID (account dashboard, https://id.xcenter.it)'};

export default function ItemMap(props:MapProps){
  const {height,pins,selected,choose}=props;
  return <View testID="item-map" style={{height,overflow:'hidden',borderRadius:20,backgroundColor:'#cadfe9'}}>
    {AppleMap?<AppleMap style={{height}} markers={JSON.stringify({pins,selected})} onChoose={e=>choose(e.nativeEvent.id)}/>:
      <TileMap {...props}/>}
  </View>;
}

function distance({nativeEvent:{touches:t}}:GestureResponderEvent){
  return t.length<2?0:Math.hypot(t[1].pageX-t[0].pageX,t[1].pageY-t[0].pageY);
}
function TileMap({pins,height,selected,choose}:MapProps){
  const [width,measure]=useState(0);
  const [custom,setCamera]=useState<Camera>();
  const [unavailable,fail]=useState(false);
  const current=pins.find(p=>p.id===selected);
  const fit=cameraFor(current?[current]:pins,width,height);
  const camera=custom??fit;
  const signature=pins.map(p=>[p.id,p.latitude,p.longitude].join(',')).join('|');
  useEffect(()=>{setCamera(undefined);},[signature,width,height,selected]);
  const surface=useRef<React.ComponentRef<typeof View>>(null);
  const state=useRef(camera);
  state.current=camera;
  const handlers=useMemo(()=>{
    let origin:Camera,startDistance=0;
    return PanResponder.create({
      onMoveShouldSetPanResponder:(_,g)=>Math.abs(g.dx)+Math.abs(g.dy)>3||g.numberActiveTouches>1,
      onPanResponderGrant:e=>{origin=state.current;startDistance=distance(e);},
      onPanResponderMove:(e,g)=>{
        const d=distance(e);
        if(d>0){
          if(!startDistance){origin=state.current;startDistance=d;}
          setCamera(zoomCamera(origin,Math.round(Math.log2(d/startDistance))));
        }else if(!startDistance)setCamera(translate(origin,g.dx,g.dy));
      }
    }).panHandlers;
  },[]);
  useEffect(()=>{
    if(Platform.OS!=='web'||!surface.current)return;
    const element=surface.current as unknown as HTMLElement;
    element.style.touchAction='none';
    element.style.cursor='grab';
    let wheel=0,last=0;
    function scroll(e:WheelEvent){
      if(!e.deltaY)return;
      e.preventDefault();
      if(e.timeStamp-last>200)wheel=0;
      last=e.timeStamp;
      wheel+=e.deltaY*(e.deltaMode===0?1:40)*(e.ctrlKey?8:1);
      if(Math.abs(wheel)<45)return;
      const rect=element.getBoundingClientRect();
      setCamera(zoomCamera(state.current,-Math.sign(wheel),e.clientX-rect.x-rect.width/2,e.clientY-rect.y-rect.height/2));
      wheel=0;
    }
    element.addEventListener('wheel',scroll,{passive:false});
    return ()=>element.removeEventListener('wheel',scroll);
  },[]);
  const buttons=[
    ['add',accountMessage('itemZoomIn','Zoom in'),()=>setCamera(zoomCamera(camera,1))],
    ['remove',accountMessage('itemZoomOut','Zoom out'),()=>setCamera(zoomCamera(camera,-1))],
    ['expand-outline',accountMessage('itemFit','Show all items'),()=>setCamera(cameraFor(pins,width,height))]
  ] as const;
  const plotted=pins.map(pin=>({...pin,...onScreen(pin,camera,width,height)}));
  // Fan out identical locations to keep overlapping items independently selectable.
  const groups=new Map<string,typeof plotted>();
  for(const p of plotted){
    const key=p.left+','+p.top;
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(p);
  }
  return <View ref={surface} {...handlers} onLayout={e=>measure(e.nativeEvent.layout.width)}
    style={{height}}>
    {width>0&&visibleTiles(camera,width,height).map(({left,top,key,path})=>
      <Image key={key} accessible={false} pointerEvents="none" source={{uri:tiles+path,headers:tileHeaders}}
        onError={()=>fail(true)} onLoad={()=>fail(false)} fadeDuration={0}
        style={{position:'absolute',left,top,width:256,height:256}}/>)}
    {width>0&&Array.from(groups.values()).map(group=>group.map((p,i)=>{
      const active=selected===p.id;
      const angle=Math.PI*2*i/group.length,radius=group.length===1?0:Math.max(24,group.length*8);
      return <Pressable key={p.id} accessibilityRole="button" accessibilityLabel={p.name}
        accessibilityState={{selected:active}} testID={'item-pin-'+p.id} onPress={()=>choose(p.id)}
        style={({pressed})=>({position:'absolute',left:p.left-22+radius*Math.cos(angle),top:p.top-22+radius*Math.sin(angle),
          zIndex:active?2:1,alignItems:'center',justifyContent:'center',width:44,height:44,borderRadius:22,
          borderColor:active?'#174dcc':'#fff',borderWidth:3,backgroundColor:'#fff',
          boxShadow:'0px 2px 6px rgba(0,0,0,0.3)',transform:[{scale:pressed?.94:active?1.13:1}]})}>
        {p.photo?<Image source={{uri:'data:image/jpeg;base64,'+p.photo}} style={{width:38,height:38,borderRadius:19}}/>:
          <Ionicons name={p.icon} size={24} color="#204dbe"/>}
      </Pressable>;
    }))}
    <View style={{position:'absolute',top:10,right:10,zIndex:3,backgroundColor:'#ffffffef',borderRadius:15,
      boxShadow:'0px 2px 7px rgba(0,0,0,0.16)'}}>
      {buttons.map(([icon,label,onPress],i)=><Pressable accessibilityRole="button" accessibilityLabel={label} key={icon}
        onPress={onPress} style={({pressed})=>({width:44,height:44,alignItems:'center',justifyContent:'center',opacity:pressed?.56:1,
          borderTopWidth:i?1:0,borderColor:'#ccd4df'})}><Ionicons name={icon} size={20} color="#17315e"/></Pressable>)}
    </View>
    {unavailable&&<Text pointerEvents="none" style={{position:'absolute',left:8,top:8,fontSize:12,color:'#24364a',backgroundColor:'#ffffffed',padding:5,borderRadius:6}}>
      {accountMessage('itemMapUnavailable','Map tiles unavailable')}</Text>}
    <Pressable accessibilityRole="link" onPress={()=>void Linking.openURL('https://www.openstreetmap.org/copyright')}
      style={{position:'absolute',bottom:0,right:0,zIndex:3,paddingHorizontal:7,paddingVertical:4,backgroundColor:'#ffffffe8',borderTopLeftRadius:8}}>
      <Text style={{fontSize:12,color:'#1a4877'}}>© OpenStreetMap contributors</Text>
    </Pressable>
  </View>;
}
