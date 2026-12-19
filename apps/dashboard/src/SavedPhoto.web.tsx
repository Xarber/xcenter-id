// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState} from 'react';
import {offlineFileSource} from './offline-music.web';
import {scheduleOfflineExpiry} from './offline-file-index';
import {localPreview} from './local-preview';
import MediaPlayer from './MediaPlayer.web';
import {accountMessage} from './account-locale';

export default function SavedPhoto({owner,folder,file,immersive,toggle}:{
  owner:string;folder:string|null; file:{id:string;name:string;size:number;sha256?:string};
  immersive:boolean;toggle:()=>void;
}){
  const [url,setURL]=useState<string>();
  const [failed,fail]=useState(false);
  const mime=localPreview('photos',file.name,file.size);
  useEffect(()=>{
    let live=true;
    let dispose=()=>{};
    void offlineFileSource(owner,folder,file.id).then(source=>{
      if(!source)throw Error();
      try{
        if(!live||!mime||source.expires<=Date.now()||source.sha256!==file.sha256)throw Error();
        const address=URL.createObjectURL(source.blob.slice(0,source.blob.size,mime));
        const expire=()=>{URL.revokeObjectURL(address);if(live)fail(true);};
        const cancel=scheduleOfflineExpiry(source.expires,expire);
        dispose=()=>{cancel();expire();};
        setURL(address);
      }finally{source.dispose();}
    }).catch(()=>{if(live)fail(true);});
    return ()=>{live=false;dispose();};
  },[owner,folder,file.id,file.sha256,mime]);
  if(failed)return <p role="alert">{accountMessage('fiSavedOpenFailed','Could not open this saved photo or video.')}</p>;
  if(!url)return <progress aria-label={accountMessage('fiOpeningSaved','Opening saved file')}/>;
  if(mime?.startsWith('video/'))return <MediaPlayer id={file.id} name={file.name} localUri={url}
    immersive={immersive} onToggleChrome={toggle} onTime={()=>{}} onDuration={()=>{}}/>;
  return <button className="xc-photo-media-surface" onClick={toggle} aria-label={immersive?accountMessage('fiShowControls','Show preview controls'):accountMessage('fiHideControls','Hide preview controls')}>
    <span className="xc-photo-preview"><img alt={file.name} src={url} onError={()=>fail(true)}/></span>
  </button>;
}
