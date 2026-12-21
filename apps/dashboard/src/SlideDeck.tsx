// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,useState} from 'react';
import {View,Text,Pressable,Image,ScrollView,Platform,Animated,AccessibilityInfo} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import type {Presentation} from './library-document';
import {accountMessage as t} from './account-locale';

function Page({page,width}:{page:Presentation;width:number}){
 const height=width/page.aspect;
 const [heading,...lines]=page.paragraphs;
 return <View style={{width,height,overflow:'hidden',backgroundColor:page.background??'#fff'}}>
 {page.rectangles.length?page.rectangles.map((r,i)=>{
   const size=Math.min(height*(r.font??.052),height*r.h/Math.max(1,(r.text??'').split('\n').length)/1.2);
   return <View key={i} style={{position:'absolute',left:r.x*width,top:r.y*height,width:r.w*width,height:r.h*height,overflow:'hidden',backgroundColor:r.fill,justifyContent:'center',
     borderRadius:r.ellipse?Math.min(r.w*width,r.h*height)/2:0,
     ...(r.cell?{borderWidth:.5,borderColor:'#9baac0',paddingHorizontal:r.w*width*.04}:{})}}>
     {r.preview?<Image source={{uri:'data:image/png;base64,'+r.preview}} style={{width:'100%',height:'100%'}} resizeMode="contain"/>:
     <Text allowFontScaling={false} style={{fontWeight:r.bold?'700':'400',textAlign:r.align??'left',fontSize:size,color:r.ink??'#162338'}}>{r.text}</Text>}
   </View>;
 }):<View style={{padding:width*.065,gap:height*.04}}>
   <Text allowFontScaling={false} style={{fontWeight:'700',fontSize:height*.08,color:'#152337'}}>{heading}</Text>
   <Text allowFontScaling={false} style={{fontSize:height*.05,color:'#243041'}}>{lines.join('\n')}</Text>
 </View>}
 </View>;
}
export default function SlideDeck({slide,neighbors,go,showFrom,failed}:{failed:boolean;showFrom:(n:number)=>void;slide:Presentation;neighbors:Presentation[];go:(n:number)=>void}){
 const [width,measure]=useState(0);
 const strip=useRef<React.ComponentRef<typeof ScrollView>>(null),start=useRef(0);
 const offset=useRef(new Animated.Value(0)).current;
 const reduced=useRef(false);
 useEffect(()=>{void AccessibilityInfo.isReduceMotionEnabled().then(v=>reduced.current=v);},[]);
 const index=slide.slide;
 const find=(i:number)=>i===index?slide:neighbors.find(p=>p.slide===i);
 function jump(n:number){if(n>=0&&n<slide.count&&n!==index){if(failed)offset.setValue(0);go(n);}}
 useEffect(()=>{
   offset.stopAnimation();offset.setValue(0);
   strip.current?.scrollTo({x:Math.max(0,index*108-width/2+54),animated:!reduced.current});
 },[index,width]);
 useEffect(()=>{if(failed)offset.setValue(0);},[failed,offset]);
 const canvas=useRef<React.ComponentRef<typeof View>>(null);
 function begin(x:number){start.current=x;offset.stopAnimation();}
 function drag(x:number){offset.setValue(Math.max(-width,Math.min(width,x-start.current)));}
 function end(x:number){
   const dx=x-start.current;
   const next=index+(Math.abs(dx)>Math.min(width*.18,65)?-Math.sign(dx):0);
   const shift=find(next)?(index-next)*width:0;
   Animated.timing(offset,{toValue:shift,duration:reduced.current?0:160,useNativeDriver:Platform.OS!=='web'})
     .start(({finished})=>{if(finished){if(!shift)offset.setValue(0);jump(next);}});
 }
 const release=useRef(end);
 release.current=end;
 useEffect(()=>{
   if(Platform.OS!=='web')return;
   const node=canvas.current as unknown as HTMLElement;
   let active:number|undefined;
   function swipe(e:PointerEvent){
     if(e.type==='pointerdown'){
       if(active!==undefined||e.button!==0)return;
       active=e.pointerId;
       if(e.isTrusted)node.setPointerCapture(active);
       begin(e.clientX);
     }else if(active===e.pointerId){
       if(e.type==='pointermove')return drag(e.clientX);
       active=undefined;
       if(e.type==='pointerup')release.current(e.clientX);
       else offset.setValue(0);
     }
   }
   const events=['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'] as const;
   for(const name of events)node.addEventListener(name,swipe);
   return ()=>{for(const name of events)node.removeEventListener(name,swipe);};
 },[width]);
 const ref=useRef<React.ComponentRef<typeof View>>(null);
 useEffect(()=>{
   if(Platform.OS!=='web')return;
   const node=ref.current as unknown as HTMLElement;
   function keys(e:KeyboardEvent){if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();jump(index+(e.key==='ArrowLeft'?-1:1));}}
   node.addEventListener('keydown',keys);
   return ()=>node.removeEventListener('keydown',keys);
 },[index,slide.count]);
 return <View ref={ref} style={{gap:10,width:'100%',minWidth:0}} onLayout={e=>measure(e.nativeEvent.layout.width)}>
  <View style={{overflow:'hidden',borderRadius:10,backgroundColor:'#111827',paddingBottom:52}}>
   <View style={{height:width/slide.aspect,overflow:'hidden',...Platform.OS==='web'?{touchAction:'pan-y',userSelect:'none'} as any:{}}}
    ref={canvas}
    {...(Platform.OS==='web'?{}:{
     onStartShouldSetResponder:()=>true,
     onResponderGrant:e=>begin(e.nativeEvent.pageX),
     onResponderMove:e=>drag(e.nativeEvent.pageX),
     onResponderTerminate:()=>offset.setValue(0),
     onResponderRelease:e=>end(e.nativeEvent.pageX)
    })}>
    <Animated.View pointerEvents="none" style={{flexDirection:'row',width:width*3,marginLeft:-width,transform:[{translateX:offset}]}}>
     {[index-1,index,index+1].map(n=>{const p=find(n);return p?<Page key={n} page={p} width={width}/>:<View key={n} style={{width}}/>;})}
    </Animated.View>
   </View>
   <View style={{position:'absolute',bottom:6,alignSelf:'center',flexDirection:'row',alignItems:'center',borderRadius:22,backgroundColor:'#30394a'}}>
   {([-1,1] as const).map(d=><View key={d} style={{flexDirection:'row',alignItems:'center'}}>
    {d===1&&<Text accessibilityLiveRegion="polite" style={{color:'#fff',fontWeight:'600',fontVariant:['tabular-nums']}}>{index+1} / {slide.count}</Text>}
    <Pressable accessibilityRole="button" accessibilityLabel={d===1?t('ldNextSlide','Next slide'):t('ldPrevSlide','Previous slide')} disabled={index+d<0||index+d>=slide.count} onPress={()=>jump(index+d)} style={{padding:10,opacity:index+d<0||index+d>=slide.count ? .3 : 1}}><Ionicons name={d===1?'chevron-forward':'chevron-back'} color="white" size={20}/></Pressable>
   </View>)}
   </View>
  </View>
  <ScrollView horizontal ref={strip} scrollEventThrottle={120} onScroll={e=>showFrom(Math.max(0,Math.floor(e.nativeEvent.contentOffset.x/108)))} showsHorizontalScrollIndicator={false} accessibilityLabel={t('ldThumbnails','Slide thumbnails')}>
   {Array.from({length:slide.count},(_,n)=>{const p=find(n);return <Pressable key={n} accessibilityRole="button" accessibilityLabel={t('ldSlide','Slide {number}').replace('{number}',String(n+1))} accessibilityState={{selected:n===index}} onPress={()=>jump(n)}
    style={{width:102,height:68,marginRight:6,borderRadius:8,borderWidth:2,borderColor:n===index?'#5289ff':'#8395b044',backgroundColor:'#182234',alignItems:'center',justifyContent:'center',overflow:'hidden'}}>
     {p&&<Page page={p} width={Math.min(98,64*p.aspect)}/>}
     <Text style={{position:'absolute',bottom:2,left:2,fontSize:10,color:'white',backgroundColor:'#142237cc',paddingHorizontal:4,borderRadius:4}}>{n+1}</Text>
   </Pressable>})}
  </ScrollView>
 </View>;
}
