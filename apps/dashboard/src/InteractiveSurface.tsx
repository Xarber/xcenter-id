// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useRef,type ReactNode} from 'react';
import {Platform,View,type GestureResponderEvent,type StyleProp,type ViewStyle} from 'react-native';

type Point={x:number;y:number};
export default function InteractiveSurface({children,move,style,label}:{
 children:ReactNode;move:(dx:number,dy:number,ratio:number,pan:boolean)=>void;style:StyleProp<ViewStyle>;label:string;
}){
 const ref=useRef<React.ComponentRef<typeof View>>(null),update=useRef(move);
 update.current=move;
 const last=useRef<{x:number;y:number;distance:number;count:number}|null>(null);
 function track(points:Point[],pan=false){
   const [a,b]=points;
   if(!a){last.current=null;return;}
   const next={count:points.length,x:b?(a.x+b.x)/2:a.x,y:b?(a.y+b.y)/2:a.y,distance:b?Math.hypot(a.x-b.x,a.y-b.y):0};
   const prev=last.current;
   last.current=next;
   if(prev&&prev.count===next.count)update.current(next.x-prev.x,next.y-prev.y,
     prev.distance>1&&next.distance>1?next.distance/prev.distance:1,pan||!!b);
 }
 function touch(e:GestureResponderEvent){track(e.nativeEvent.touches.map(t=>({x:t.pageX,y:t.pageY})));}
 useEffect(()=>{
   if(Platform.OS!=='web')return;
   const node=ref.current as unknown as HTMLElement;
   const points=new Map<number,Point>();
   function pointer(e:PointerEvent){
     if(e.type==='pointerdown'){if(e.button>1)return;if(e.isTrusted)node.setPointerCapture(e.pointerId);}
     else if(!points.has(e.pointerId))return;
     if(e.type==='pointerdown'||e.type==='pointermove')points.set(e.pointerId,{x:e.clientX,y:e.clientY});
     else points.delete(e.pointerId);
     track([...points.values()],e.shiftKey||e.buttons===4);
   }
   function wheel(e:WheelEvent){
     e.preventDefault();
     update.current(0,0,Math.exp(Math.max(-1,Math.min(1,-e.deltaY*(e.deltaMode?0.05:e.ctrlKey ? .012 : .002)))),false);
   }
   const events=['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'] as const;
   for(const event of events)node.addEventListener(event,pointer);
   node.addEventListener('wheel',wheel,{passive:false});
   return ()=>{for(const event of events)node.removeEventListener(event,pointer);node.removeEventListener('wheel',wheel);};
 },[]);
 return <View ref={ref} accessibilityLabel={label} style={[{overflow:'hidden'},style,Platform.OS==='web'?{touchAction:'none',cursor:'grab',userSelect:'none'} as unknown as ViewStyle:null]}
  {...(Platform.OS==='web'?{}:{onStartShouldSetResponder:()=>true,onResponderTerminationRequest:()=>false,onResponderGrant:touch,onResponderStart:touch,onResponderMove:touch,onResponderEnd:touch,onResponderRelease:()=>track([]),onResponderTerminate:()=>track([])})}>
   <View pointerEvents="none" style={{width:'100%',height:'100%'}}>{children}</View>
 </View>;
}
