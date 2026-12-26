import {accountMessage} from './account-locale';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Image,PanResponder,Pressable,Text,useWindowDimensions,View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {useVideoPlayer,VideoView} from 'expo-video';
import {useEvent} from 'expo';
import {accountHost} from './native-account';
import {nativePhotoRendition} from './native-files';
import {durationLabel,entireCrop,type Crop,type MediaEdit} from './media-library';
import {applyAspectPreset,clampTrimRange,presetRatio,updateCropByHandle,updateTrimHandle,type AspectPreset,type CropHandle,type TrimHandle,type TrimRange} from './media-editor';

const presets:AspectPreset[]=['free','original','1:1','4:3','16:9'];
const handles:Array<{id:CropHandle;label:()=>string;left:(w:number)=>number;top:(h:number)=>number}>=[
  {id:'nw',label:()=>accountMessage('uiResizeTopLeft',"Resize top-left crop corner"),left:()=>0,top:()=>0},
  {id:'n',label:()=>accountMessage('uiResizeTop',"Resize top crop edge"),left:w=>w/2,top:()=>0},
  {id:'ne',label:()=>accountMessage('uiResizeTopRight',"Resize top-right crop corner"),left:w=>w,top:()=>0},
  {id:'e',label:()=>accountMessage('uiResizeRight',"Resize right crop edge"),left:w=>w,top:h=>h/2},
  {id:'se',label:()=>accountMessage('uiResizeBottomRight',"Resize bottom-right crop corner"),left:w=>w,top:h=>h},
  {id:'s',label:()=>accountMessage('uiResizeBottom',"Resize bottom crop edge"),left:w=>w/2,top:h=>h},
  {id:'sw',label:()=>accountMessage('uiResizeBottomLeft',"Resize bottom-left crop corner"),left:()=>0,top:h=>h},
  {id:'w',label:()=>accountMessage('uiResizeLeft',"Resize left crop edge"),left:()=>0,top:h=>h/2},
];

export default function MediaEditor({duration,video,onSave,onCancel,onExportFrame,busy,id,token}:{id:string;token:string;duration:number;video:boolean;onSave:(edit:MediaEdit)=>void;onCancel?:()=>void;onExportFrame?:(time:number)=>void;busy:boolean}){
  const {height:windowHeight}=useWindowDimensions();
  const compact=windowHeight<500;
  const [crop,setCrop]=useState<Crop>(entireCrop);
  const [preset,setPreset]=useState<AspectPreset>('free');
  const [aspect,setAspect]=useState(16/9);
  const [stage,setStage]=useState({width:280,height:240});
  const [trackWidth,setTrackWidth]=useState(260);
  const [trim,setTrim]=useState<TrimRange>(()=>clampTrimRange({start:0,end:duration||1},duration||1));
  const [playhead,setPlayhead]=useState(0);
  const [preview,setPreview]=useState('');

  const safeDuration=duration>0?duration:1;
  const lockedRatio=presetRatio(preset,aspect);

  const player=useVideoPlayer(video?{uri:accountHost+'/account/files/'+id+'?media=1',headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'},useCaching:false}:null,p=>{p.timeUpdateEventInterval=.15;});
  const {isPlaying}=useEvent(player,'playingChange',{isPlaying:player.playing});
  const {currentTime}=useEvent(player,'timeUpdate',{currentTime:0,currentLiveTimestamp:null,currentOffsetFromLive:null,bufferedPosition:0});

  useEffect(()=>{
    setTrim(clampTrimRange({start:0,end:safeDuration},safeDuration));
    setPlayhead(0);setCrop(entireCrop);setPreset('free');
    const controller=new AbortController();
    void nativePhotoRendition(id,token,true,controller.signal).then(result=>{
      if(!controller.signal.aborted){
        const uri='data:image/jpeg;base64,'+result.preview;
        setPreview(uri);
        void Image.getSize(uri,(w,h)=>{if(w&&h)setAspect(w/h);},()=>{});
      }
    }).catch(()=>{});
    return ()=>controller.abort();
  },[id,token,safeDuration]);

  useEffect(()=>{
    if(!video)return;
    if(isPlaying&&currentTime>=trim.end){
      player.pause();
      player.currentTime=trim.start;
      setPlayhead(trim.start);
    }else if(isPlaying){
      setPlayhead(currentTime);
    }
  },[video,isPlaying,currentTime,trim.end,trim.start,player]);

  const availW=Math.max(96,stage.width-32);
  const availH=Math.max(96,stage.height-32);
  const frameW=Math.max(80,Math.min(availW,availH*aspect));
  const frameH=Math.max(80,frameW/aspect);

  const stateRef=useRef({crop,lockedRatio,frameW,frameH,trim,playhead,safeDuration,trackWidth});
  stateRef.current={crop,lockedRatio,frameW,frameH,trim,playhead,safeDuration,trackWidth};
  const dragCropRef=useRef<Crop>(entireCrop);
  const dragTrimRef=useRef<{range:TrimRange;playhead:number}>({range:trim,playhead});

  const makeCropResponder=(handle:CropHandle)=>PanResponder.create({
    onStartShouldSetPanResponder:()=>true,
    onStartShouldSetPanResponderCapture:()=>true,
    onMoveShouldSetPanResponder:()=>true,
    onMoveShouldSetPanResponderCapture:()=>true,
    onPanResponderTerminationRequest:()=>false,
    onPanResponderGrant:()=>{dragCropRef.current=stateRef.current.crop;},
    onPanResponderMove:(_e,g)=>{
      const {lockedRatio:ratio,frameW:fw,frameH:fh}=stateRef.current;
      setCrop(updateCropByHandle(dragCropRef.current,handle,g.dx/fw,g.dy/fh,ratio));
    },
  });

  const cropResponders=useMemo(()=>({
    move:makeCropResponder('move'),
    nw:makeCropResponder('nw'),n:makeCropResponder('n'),ne:makeCropResponder('ne'),e:makeCropResponder('e'),
    se:makeCropResponder('se'),s:makeCropResponder('s'),sw:makeCropResponder('sw'),w:makeCropResponder('w'),
  }),[]);

  const makeTrimResponder=(handle:TrimHandle)=>PanResponder.create({
    onStartShouldSetPanResponder:()=>true,
    onStartShouldSetPanResponderCapture:()=>true,
    onMoveShouldSetPanResponder:()=>true,
    onPanResponderTerminationRequest:()=>false,
    onPanResponderGrant:()=>{
      if(video)player.pause();
      dragTrimRef.current={range:stateRef.current.trim,playhead:stateRef.current.playhead};
    },
    onPanResponderMove:(_e,g)=>{
      const {safeDuration:dur,trackWidth:tw}=stateRef.current;
      const next=updateTrimHandle(dragTrimRef.current.range,handle,(g.dx/Math.max(1,tw))*dur,dur,dragTrimRef.current.playhead);
      setTrim(next.range);setPlayhead(next.playhead);
      if(video)player.currentTime=next.playhead;
    },
  });

  const trimResponders=useMemo(()=>({
    start:makeTrimResponder('start'),
    end:makeTrimResponder('end'),
    playhead:makeTrimResponder('playhead'),
  }),[video,player]);

  const valid=crop.x+crop.width<=1.000001&&crop.y+crop.height<=1.000001&&crop.width>0&&crop.height>0&&(!video||(duration>0&&trim.end>trim.start&&trim.end<=duration));
  const boxL=crop.x*frameW,boxT=crop.y*frameH,boxW=crop.width*frameW,boxH=crop.height*frameH;
  const startX=(trim.start/safeDuration)*trackWidth,endX=(trim.end/safeDuration)*trackWidth,playX=(playhead/safeDuration)*trackWidth;

  return <View style={{flex:1,gap:compact?6:10,padding:compact?8:12,backgroundColor:'#0b1220'}}>
    <View style={{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8}}>
      <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('dpCancelEditing',"Cancel editing")} onPress={onCancel} style={{width:44,height:44,borderRadius:14,backgroundColor:'#202b3c',alignItems:'center',justifyContent:'center'}}><Ionicons name="close" size={22} color="#edf3ff"/></Pressable>
      <Text selectable={false} style={{color:'#edf3ff',fontWeight:'700',fontSize:16}}>{accountMessage('lvEdit',"Edit")}</Text>
      <View style={{flexDirection:'row',gap:8}}>
        <Pressable accessibilityRole="button" accessibilityLabel={accountMessage('uiResetEdits',"Reset edits")} onPress={()=>{setCrop(entireCrop);setPreset('free');const reset=clampTrimRange({start:0,end:safeDuration},safeDuration);setTrim(reset);setPlayhead(0);if(video)player.currentTime=0;}} style={{width:44,height:44,borderRadius:14,backgroundColor:'#202b3c',alignItems:'center',justifyContent:'center'}}><Ionicons name="refresh" size={20} color="#edf3ff"/></Pressable>
        <Pressable accessibilityRole="button" disabled={busy||!valid} onPress={()=>onSave(video?{kind:'trim',start:trim.start,end:trim.end,crop}:{kind:'crop',crop})} style={{paddingHorizontal:14,height:44,borderRadius:14,backgroundColor:'#214fbe',flexDirection:'row',alignItems:'center',gap:6,opacity:(busy||!valid)?0.5:1}}><Ionicons name="checkmark" size={20} color="#fff"/><Text selectable={false} style={{color:'#fff',fontWeight:'600'}}>{accountMessage('uiSaveEditedCopy',"Save edited copy")}</Text></Pressable>
      </View>
    </View>
    <View style={{flex:1,minHeight:compact?96:140,alignItems:'center',justifyContent:'center'}} onLayout={e=>setStage({width:Math.max(120,e.nativeEvent.layout.width),height:Math.max(120,e.nativeEvent.layout.height)})}>
      <View style={{width:frameW,height:frameH,position:'relative'}}>
        <View style={{position:'absolute',inset:0,backgroundColor:'#101828',overflow:'hidden'}}>
          {video?<VideoView player={player} style={{width:'100%',height:'100%'}} nativeControls={false} contentFit="contain" surfaceType="textureView"/>:
            preview?<Image source={{uri:preview}} style={{width:'100%',height:'100%'}} resizeMode="contain"/>:<Text selectable={false} style={{color:'#b6c5df',padding:12}}>{accountMessage('uiLoadingCropPreview',"Loading crop preview…")}</Text>}
          <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:0,height:boxT,backgroundColor:'rgba(0,0,0,0.55)'}}/>
          <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:boxT+boxH,bottom:0,backgroundColor:'rgba(0,0,0,0.55)'}}/>
          <View pointerEvents="none" style={{position:'absolute',left:0,width:boxL,top:boxT,height:boxH,backgroundColor:'rgba(0,0,0,0.55)'}}/>
          <View pointerEvents="none" style={{position:'absolute',left:boxL+boxW,right:0,top:boxT,height:boxH,backgroundColor:'rgba(0,0,0,0.55)'}}/>
        </View>
        <View {...cropResponders.move.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={accountMessage('uiMoveCropRegion',"Move crop region")} accessibilityActions={[{name:'increment'},{name:'decrement'}]} onAccessibilityAction={e=>setCrop(c=>updateCropByHandle(c,'move',e.nativeEvent.actionName==='increment'?0.05:-0.05,0,lockedRatio))}
          style={{position:'absolute',left:boxL,top:boxT,width:boxW,height:boxH,borderWidth:2,borderColor:'#fff',zIndex:2}}>
          <View pointerEvents="none" style={{position:'absolute',top:0,bottom:0,left:'33.3%',width:1,backgroundColor:'rgba(255,255,255,0.4)'}}/>
          <View pointerEvents="none" style={{position:'absolute',top:0,bottom:0,left:'66.6%',width:1,backgroundColor:'rgba(255,255,255,0.4)'}}/>
          <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:'33.3%',height:1,backgroundColor:'rgba(255,255,255,0.4)'}}/>
          <View pointerEvents="none" style={{position:'absolute',left:0,right:0,top:'66.6%',height:1,backgroundColor:'rgba(255,255,255,0.4)'}}/>
        </View>
        {handles.map(h=><View key={h.id} {...cropResponders[h.id].panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={h.label()} accessibilityActions={[{name:'increment'},{name:'decrement'}]}
          onAccessibilityAction={e=>{const step=e.nativeEvent.actionName==='increment'?0.05:-0.05;setCrop(c=>updateCropByHandle(c,h.id,h.id.includes('w')?-step:h.id.includes('e')?step:0,h.id.includes('n')?-step:h.id.includes('s')?step:0,lockedRatio));}}
          style={{position:'absolute',left:boxL+h.left(boxW)-20,top:boxT+h.top(boxH)-20,width:40,height:40,zIndex:10,alignItems:'center',justifyContent:'center'}}><View pointerEvents="none" style={{width:14,height:14,borderRadius:4,backgroundColor:'#fff',borderWidth:2,borderColor:'#183d95'}}/></View>)}
      </View>
    </View>
    <View style={{flexDirection:'row',flexWrap:'wrap',justifyContent:'center',gap:6}}>
      {presets.map(item=><Pressable key={item} accessibilityRole="button" accessibilityState={{selected:preset===item}} onPress={()=>{setPreset(item);setCrop(c=>applyAspectPreset(c,presetRatio(item,aspect)));}}
        style={{paddingHorizontal:12,paddingVertical:compact?6:8,borderRadius:999,borderWidth:1,borderColor:preset===item?'#b9d0ff':'#34445b',backgroundColor:preset===item?'#b9d0ff':'#1a2436'}}>
        <Text selectable={false} style={{color:preset===item?'#101828':'#d6e2ff',fontWeight:'600',fontSize:12}}>{item==='free'?accountMessage('dxFree',"Free"):item==='original'?accountMessage('uiOriginal',"Original"):item}</Text>
      </Pressable>)}
    </View>
    {video&&<View style={{backgroundColor:'#162033',borderRadius:14,borderWidth:1,borderColor:'#34445b',padding:compact?7:10,gap:compact?6:8}}>
      <View style={{flexDirection:'row',alignItems:'center',gap:10}}>
        <Pressable accessibilityRole="button" accessibilityLabel={isPlaying?accountMessage('uiPauseSegment',"Pause segment"):accountMessage('uiPlaySegment',"Play segment")} onPress={()=>{if(isPlaying)player.pause();else{if(player.currentTime<trim.start||player.currentTime>=trim.end-0.02)player.currentTime=trim.start;player.play();}}} style={{width:38,height:38,borderRadius:10,backgroundColor:'#202b3c',alignItems:'center',justifyContent:'center'}}>
          <Ionicons name={isPlaying?'pause':'play'} size={18} color="#fff"/>
        </Pressable>
        <Text selectable={false} style={{color:'#edf3ff',fontSize:13}}>{durationLabel(trim.start)} – {durationLabel(trim.end)}</Text>
        {onExportFrame&&<Pressable accessibilityRole="button" disabled={busy||duration<=0} onPress={()=>onExportFrame(playhead)} style={{marginLeft:'auto',paddingHorizontal:10,height:36,borderRadius:10,backgroundColor:'#202b3c',borderWidth:1,borderColor:'#34445b',justifyContent:'center'}}><Text selectable={false} style={{color:'#edf3ff',fontSize:12}}>{accountMessage('fiExportFrame',"Export current frame")}</Text></Pressable>}
      </View>
      <View style={{height:compact?38:48,borderRadius:8,backgroundColor:'#0d1422',overflow:'visible'}} onLayout={e=>setTrackWidth(Math.max(80,e.nativeEvent.layout.width))}>
        <View style={{position:'absolute',inset:0,flexDirection:'row',borderRadius:8,overflow:'hidden'}}>
          {preview?Array.from({length:6},(_v,i)=><Image key={i} source={{uri:preview}} style={{flex:1,height:'100%'}} resizeMode="cover"/>):null}
        </View>
        <View pointerEvents="none" style={{position:'absolute',left:0,width:startX,top:0,bottom:0,backgroundColor:'rgba(7,12,22,0.7)'}}/>
        <View pointerEvents="none" style={{position:'absolute',left:endX,right:0,top:0,bottom:0,backgroundColor:'rgba(7,12,22,0.7)'}}/>
        <View pointerEvents="none" style={{position:'absolute',left:startX,width:Math.max(0,endX-startX),top:0,bottom:0,borderTopWidth:2,borderBottomWidth:2,borderColor:'#b9d0ff'}}/>
        <View {...trimResponders.playhead.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={accountMessage('uiTrimPlayhead',"Trim playhead")} style={{position:'absolute',left:playX-8,top:-4,bottom:-4,width:16,alignItems:'center'}}><View style={{width:3,height:'100%',backgroundColor:'#fff',borderRadius:2}}/></View>
        <View {...trimResponders.start.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={accountMessage('uiTrimStart',"Trim start")} style={{position:'absolute',left:startX-8,top:-2,bottom:-2,width:16,borderRadius:5,backgroundColor:'#b9d0ff',alignItems:'center',justifyContent:'center'}}><View style={{width:2,height:18,backgroundColor:'#101828'}}/></View>
        <View {...trimResponders.end.panHandlers} accessible accessibilityRole="adjustable" accessibilityLabel={accountMessage('uiTrimEnd',"Trim end")} style={{position:'absolute',left:endX-8,top:-2,bottom:-2,width:16,borderRadius:5,backgroundColor:'#b9d0ff',alignItems:'center',justifyContent:'center'}}><View style={{width:2,height:18,backgroundColor:'#101828'}}/></View>
      </View>
    </View>}
  </View>;
}
