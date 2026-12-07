import {useEffect,useState} from 'react';
import {Text,TextInput,View,Pressable,Image} from 'react-native';
import {nativePhotoRendition} from './native-files';
import {entireCrop,type Crop,type MediaEdit} from './media-library';
export default function MediaEditor({duration,video,onSave,busy,id,token}:{id:string;token:string;duration:number;video:boolean;onSave:(edit:MediaEdit)=>void;busy:boolean}){
  const [crop,setCrop]=useState<Crop>(entireCrop),[start,setStart]=useState('0'),[end,setEnd]=useState(String(duration));
  const [preview,setPreview]=useState(''),[aspect,setAspect]=useState(1);
  useEffect(()=>{const controller=new AbortController();void nativePhotoRendition(id,token,true,controller.signal).then(result=>{if(!controller.signal.aborted){const uri='data:image/jpeg;base64,'+result.preview;setPreview(uri);void Image.getSize(uri).then(size=>setAspect(size.width/size.height)).catch(()=>{});}}).catch(()=>{});return ()=>controller.abort();},[id,token]);
  const valid=crop.x+crop.width<=1.000001&&crop.y+crop.height<=1.000001&&crop.width>0&&crop.height>0&&(!video||Number(end)>Number(start)&&Number(start)>=0&&Number(end)<=duration);
  const inputStyle={color:'white',padding:10,borderWidth:1,borderColor:'#536783',borderRadius:8};
  return <View style={{gap:10}}>
    {video&&<>{[['Start (seconds)',start,setStart],['End (seconds)',end,setEnd]].map(([label,value,change])=><View key={String(label)}><Text style={{color:'white'}}>{String(label)}</Text><TextInput accessibilityLabel={String(label)} keyboardType="decimal-pad" value={String(value)} onChangeText={change as (value:string)=>void} style={inputStyle}/></View>)}</>}
    <View style={{width:Math.min(240,160*aspect),aspectRatio:aspect,alignSelf:'center',borderWidth:1,borderColor:'#536783',backgroundColor:'#101522'}}>{preview&&<Image source={{uri:preview}} style={{width:'100%',height:'100%'}} resizeMode="contain"/>}<View style={{position:'absolute',left:`${crop.x*100}%`,top:`${crop.y*100}%`,width:`${crop.width*100}%`,height:`${crop.height*100}%`,borderWidth:2,borderColor:'white'}}/></View>
    {(['x','y','width','height'] as const).map(key=><View key={key}><Text style={{color:'white'}}>{({x:'Left',y:'Top',width:'Width',height:'Height'})[key]} (%)</Text><TextInput accessibilityLabel={key} keyboardType="decimal-pad" value={String(Math.round(crop[key]*100))} onChangeText={text=>{const value=Number(text)/100;if(Number.isFinite(value)&&value>=0&&value<=1)setCrop(c=>({...c,[key]:value}));}} style={inputStyle}/></View>)}
    <Pressable accessibilityRole="button" disabled={busy||!valid} onPress={()=>onSave(video?{kind:'trim',start:Number(start),end:Number(end),crop}:{kind:'crop',crop})} style={{padding:12,backgroundColor:'#3c5db1',borderRadius:10,opacity:(busy||!valid)?0.5:1}}><Text style={{color:'white'}}>Save edited copy</Text></Pressable>
  </View>;
}
