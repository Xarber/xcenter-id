import MediaPlayer from './MediaPlayer.web';
import SavedPreviewView from './SavedPreviewView';
import {renderedMime,type SavedPreview} from './saved-preview';
import LocalDocument from './LocalDocument';
// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState} from 'react';
import {offlineMusicSource,offlineFileSource} from './offline-music.web';
import {scheduleOfflineExpiry} from './offline-file-index';
import {accountMessage} from './account-locale';
import {Download,X} from 'lucide-react';

type Item={id:string;name:string;mime:string;sha256?:string};
export default function LocalFilePreview({item,owner,folder,music,close}:{
  item:Item;owner:string;folder:string|null;music:boolean;close:()=>void;
}){
  const [view,setView]=useState<{url:string;text?:string;preview?:SavedPreview}>();
  const [immersive,setImmersive]=useState(false);
  const [failed,setFailed]=useState(false);
  useEffect(()=>{
    let live=true;
    let dispose=()=>{};
    void (async()=>{
      const source=await (music&&folder?offlineMusicSource(owner,folder,item.id):offlineFileSource(owner,folder,item.id));
      if(!source)throw new Error();
      const url=URL.createObjectURL(source.blob.slice(0,source.blob.size,item.mime));
      source.dispose();
      try{
        const text=item.mime.startsWith('text/')?await source.blob.text():undefined;
        if(!live||source.expires<=Date.now()||item.sha256&&source.sha256!==item.sha256)throw new Error();
        const cancel=scheduleOfflineExpiry(source.expires,close);
        dispose=()=>{cancel();URL.revokeObjectURL(url);};
        setView({url,text,preview:source.preview});
      }catch(error){URL.revokeObjectURL(url);throw error;}
    })().catch(()=>{if(live)setFailed(true);});
    return ()=>{live=false;dispose();};
  },[owner,folder,item,music,close]);
  return <dialog className="xc-single-preview" aria-label={item.name} onCancel={close}
    ref={element=>{if(element&&!element.open)element.showModal();}}>
    {!immersive&&<div className="xc-actions">
      <button className="xc-button xc-secondary" onClick={close} aria-label={accountMessage('closeViewer','Close')}><X size={18}/></button>
      <strong style={{overflowWrap:'anywhere',flex:1}}>{item.name}</strong>
      {view&&<a href={view.url} download={item.name} className="xc-button xc-secondary" aria-label={accountMessage('saveCopy','Save a copy')}><Download size={18}/></a>}
    </div>}
    {failed?<p role="alert">{accountMessage('localUnavailable','Preview unavailable.')}</p>:!view?<progress/>:
      item.mime===renderedMime?(view.preview?<SavedPreviewView name={item.name} preview={view.preview}
        colors={{ink:'currentColor',muted:'var(--muted)',accent:'var(--accent)',panel:'var(--panel)',line:'var(--line)',danger:'var(--danger)'}}/>:
        <p role="alert">{accountMessage('localUnavailable','Preview unavailable.')}</p>):
      view.text!==undefined?<LocalDocument text={view.text} mime={item.mime} ink="currentColor" line="#788395"/>:
      item.mime==='application/pdf'?<iframe title={item.name} src={view.url} style={{width:'100%',height:'78dvh',border:0}}/>:
      item.mime.startsWith('image/')?<img onError={()=>setFailed(true)} alt={item.name} src={view.url} style={{width:'100%',height:'76dvh',objectFit:'contain'}}/>:
      <div className="xc-photo-slide" style={{position:"relative",height:"76dvh",background:"black"}}><MediaPlayer id={item.id} name={item.name} localUri={view.url} immersive={immersive} onToggleChrome={()=>setImmersive(value=>!value)} onTime={()=>{}} onDuration={()=>{}}/></div>}
  </dialog>;
}
