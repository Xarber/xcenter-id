import {useEffect,useMemo,useRef,useState} from 'react';
import {shadeMaterial,type Surface} from './model-material';
import {Image} from 'expo-image';
import {AppState,PanResponder,Pressable,Text,View} from 'react-native';

export type ModelDocument={format:string;textured?:boolean;dimensions:number[];faces:number;triangles:number[][][];colors?:(number[]|null)[];surfaces?:(Surface|null)[];animation?:{duration:number;frames:number[][][][]}};

const initial={yaw:.75,pitch:-.42,zoom:1,x:0,y:0};
type Camera=typeof initial;

function modelImage(model:ModelDocument,camera:Camera,frame:number){
  const cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw);
  const cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch);
  const triangles=model.animation?.frames[frame]??model.triangles;
  const faces=triangles.map((triangle,index)=>{
    const vectors=triangle.map(([x,y,z])=>{
      const rx=x*cy-z*sy,rz=x*sy+z*cy;
      return [rx,y*cp-rz*sp,y*sp+rz*cp];
    });
    const [a,b,c]=vectors;
    const u=b.map((value,i)=>value-a[i]),v=c.map((value,i)=>value-a[i]);
    const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const light=Math.abs((normal[0]*.2+normal[1]*.45+normal[2]*.86)/(Math.hypot(...normal)||1));
    const shade=Math.round(70+Math.min(1,light)*100);
    const points=vectors.map(([x,y])=>
      (200+camera.x+x*122*camera.zoom).toFixed(1)+','+(150+camera.y-y*122*camera.zoom).toFixed(1)
    ).join(' ');
    const material=model.colors?.[index];
    const rgb=material?shadeMaterial(material,model.surfaces?.[index],normal,light):[shade,shade+23,shade+39];
    return {points,depth:(a[2]+b[2]+c[2])/3,rgb,opacity:material?.[3]??1};
  }).sort((a,b)=>a.depth-b.depth);
  const paths=faces.map(({points,rgb,opacity})=>
    '<polygon points="'+points+'" fill="rgb('+rgb.join(',')+')" opacity="'+opacity+'" stroke="'+(model.textured?'rgb('+rgb.join(',')+')':'#162b39')+'" stroke-width=".5"/>').join('');
  return 'data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">'+paths+'</svg>');
}

export default function LibraryModel({model,ink='#26384b',accent='#176c97'}:{
  model:ModelDocument;ink?:string;accent?:string;
}){
  const [camera,setCamera]=useState<Camera>(initial);
  const [panning,setPanning]=useState(false);
  const [playing,setPlaying]=useState(false);
  const [frame,setFrame]=useState(-1);
  const animation=model.animation;
  useEffect(()=>{
    setPlaying(false);setFrame(-1);
  },[animation]);
  useEffect(()=>{
    if(!playing||!animation)return;
    const last=animation.frames.length-1;
    const startFrame=frame>=0&&frame<last?frame:0;
    setFrame(startFrame);
    const started=Date.now()-startFrame/Math.max(1,last)*animation.duration*1000;
    const timer=setInterval(()=>{
      const index=Math.min(animation.frames.length-1,Math.floor((Date.now()-started)/1000/animation.duration*(animation.frames.length-1)));
      setFrame(index);
      if(index===animation.frames.length-1)setPlaying(false);
    },100);
    const subscription=AppState.addEventListener('change',state=>{if(state!=='active')setPlaying(false);});
    return ()=>{clearInterval(timer);subscription.remove();};
  },[animation,playing]);
  const current=useRef(camera);
  current.current=camera;
  const pan=useRef(panning);
  pan.current=panning;
  const responder=useMemo(()=>{
    let start=initial;
    return PanResponder.create({
      onMoveShouldSetPanResponder:(_event,gesture)=>Math.hypot(gesture.dx,gesture.dy)>4,
      onPanResponderGrant:()=>{start=current.current;},
      onPanResponderMove:(_event,gesture)=>{
        if(pan.current)setCamera({...start,x:start.x+gesture.dx,y:start.y+gesture.dy});
        else setCamera({...start,yaw:start.yaw+gesture.dx*.015,pitch:start.pitch+gesture.dy*.015});
      },
    });
  },[]);
  const image=useMemo(()=>modelImage(model,camera,frame),[model,camera,frame]);
  function action(label:string,press:()=>void,selected?:boolean){
    return <Pressable key={label} accessibilityRole="button" accessibilityState={{selected}} onPress={press}>
      <Text style={{color:accent,padding:8,fontWeight:selected?'700':'400'}}>{label}</Text>
    </Pressable>;
  }
  return <View style={{gap:8}}>
    <View {...responder.panHandlers} style={{width:'100%',aspectRatio:4/3,maxHeight:440,backgroundColor:'#eef4f7',borderRadius:8}}>
      <Image source={{uri:image}} contentFit="contain" accessibilityLabel="3D model preview" style={{width:'100%',height:'100%'}}/>
    </View>
    <View style={{flexDirection:'row',flexWrap:'wrap'}}>
      {animation&&action(playing?'Pause animation':'Play animation',()=>setPlaying(!playing))}
      {action('Orbit',()=>setPanning(false),!panning)}
      {action('Pan',()=>setPanning(true),panning)}
      {action('Rotate left',()=>setCamera(value=>({...value,yaw:value.yaw-.28})))}
      {action('Rotate right',()=>setCamera(value=>({...value,yaw:value.yaw+.28})))}
      {action('Zoom in',()=>setCamera(value=>({...value,zoom:Math.min(5,value.zoom*1.25)})))}
      {action('Zoom out',()=>setCamera(value=>({...value,zoom:Math.max(.25,value.zoom/1.25)})))}
      {action('Reset view',()=>{setCamera(initial);setPanning(false);setPlaying(false);setFrame(-1);})}
    </View>
    <Text style={{color:ink}}>{model.format} · {model.faces.toLocaleString()} faces · {model.dimensions.map(value=>Number(value.toPrecision(4))).join(' × ')}</Text>
    {model.triangles.length<model.faces&&<Text style={{color:ink}}>Preview displays a subset of the original faces.</Text>}
  </View>;
}
