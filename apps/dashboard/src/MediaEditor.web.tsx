import {useEffect,useState} from 'react';
import {api} from './web-account';
import {entireCrop,type Crop,type MediaEdit} from './media-library';
export default function MediaEditor({duration,video,onSave,busy,id}:{duration:number;video:boolean;onSave:(edit:MediaEdit)=>void;busy:boolean;id:string}){
  const [crop,setCrop]=useState<Crop>(entireCrop),[start,setStart]=useState(0),[end,setEnd]=useState(duration);
  const [preview,setPreview]=useState('');
  useEffect(()=>{const controller=new AbortController();void api('files/'+id+'?preview=full',undefined,'GET',controller.signal).then(result=>setPreview(result.preview)).catch(()=>{});return ()=>controller.abort();},[id]);
  const valid=crop.x+crop.width<=1.000001&&crop.y+crop.height<=1.000001&&crop.width>0&&crop.height>0&&(!video||end>start&&end<=duration);
  return <div className="xc-stack">
    <div className="xc-crop-preview">{preview&&<img src={'data:image/jpeg;base64,'+preview} alt="Crop preview"/>}<span style={{left:crop.x*100+'%',top:crop.y*100+'%',width:crop.width*100+'%',height:crop.height*100+'%'}}/></div>
    {video&&<><label>Start (seconds)<input type="number" min={0} max={duration} step=".1" value={start} onChange={e=>setStart(Number(e.target.value))}/></label><label>End (seconds)<input type="number" min={0} max={duration} step=".1" value={end} onChange={e=>setEnd(Number(e.target.value))}/></label></>}
    {(['x','y','width','height'] as const).map(key=><label key={key}>{({x:'Left',y:'Top',width:'Width',height:'Height'})[key]} · {Math.round(crop[key]*100)}%<input type="range" min={(key==='width'||key==='height')?0.01:0} max={1} step=".01" value={crop[key]} onChange={e=>setCrop(c=>({...c,[key]:Number(e.target.value)}))}/></label>)}
    <button disabled={busy||!valid} onClick={()=>onSave(video?{kind:'trim',start,end,crop}:{kind:'crop',crop})}>Save edited copy</button>
  </div>;
}
