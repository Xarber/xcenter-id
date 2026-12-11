import {useMemo,useRef,useState} from 'react';
import {Image} from 'expo-image';
import {PanResponder,Pressable,Text,View} from 'react-native';

export type ModelDocument={format:string;dimensions:number[];faces:number;triangles:number[][][]};

const initial={yaw:.75,pitch:-.42,zoom:1,x:0,y:0};
type Camera=typeof initial;

function modelImage(model:ModelDocument,camera:Camera){
  const cy=Math.cos(camera.yaw),sy=Math.sin(camera.yaw);
  const cp=Math.cos(camera.pitch),sp=Math.sin(camera.pitch);
  const faces=model.triangles.map(triangle=>{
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
    return {points,depth:(a[2]+b[2]+c[2])/3,shade};
  }).sort((a,b)=>a.depth-b.depth);
  const paths=faces.map(face=>'<polygon points="'+face.points+'" fill="rgb('+face.shade+','+(face.shade+23)+','+
    (face.shade+39)+')" stroke="#162b39" stroke-width=".5"/>').join('');
  return 'data:image/svg+xml;base64,'+btoa('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">'+paths+'</svg>');
}

export default function LibraryModel({model,ink='#26384b',accent='#176c97'}:{
  model:ModelDocument;ink?:string;accent?:string;
}){
  const [camera,setCamera]=useState<Camera>(initial);
  const [panning,setPanning]=useState(false);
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
  const image=useMemo(()=>modelImage(model,camera),[model,camera]);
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
      {action('Orbit',()=>setPanning(false),!panning)}
      {action('Pan',()=>setPanning(true),panning)}
      {action('Rotate left',()=>setCamera(value=>({...value,yaw:value.yaw-.28})))}
      {action('Rotate right',()=>setCamera(value=>({...value,yaw:value.yaw+.28})))}
      {action('Zoom in',()=>setCamera(value=>({...value,zoom:Math.min(5,value.zoom*1.25)})))}
      {action('Zoom out',()=>setCamera(value=>({...value,zoom:Math.max(.25,value.zoom/1.25)})))}
      {action('Reset view',()=>{setCamera(initial);setPanning(false);})}
    </View>
    <Text style={{color:ink}}>{model.format} · {model.faces.toLocaleString()} faces · {model.dimensions.map(value=>Number(value.toPrecision(4))).join(' × ')}</Text>
    {model.triangles.length<model.faces&&<Text style={{color:ink}}>Preview displays a subset of the original faces.</Text>}
  </View>;
}
