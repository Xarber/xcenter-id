import {useAppArtwork} from './use-app-artwork';
import {useState} from 'react';
import {Grid2X2} from 'lucide-react';

export default function AppIcon({icon,compact=false}:{icon?:string|null;compact?:boolean}){
  const [failed,setFailed]=useState<string|null>(null);
  const cached=useAppArtwork(icon);
  const size=compact?18:32;
  const content=icon&&cached!==null&&(cached??icon)!==failed?<img width={size} height={size} style={{borderRadius:compact?3:8}} src={cached??(icon.startsWith('/')?icon:'data:image/png;base64,'+icon)} alt="" onError={()=>setFailed(cached??icon)}/>:<Grid2X2 size={compact?18:22} aria-hidden="true"/>;
  return compact?content:<span className="xc-symbol xc-lavender">{content}</span>;
}
