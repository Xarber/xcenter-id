// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState,type ReactNode} from 'react';
import {Image} from 'react-native';

// Bound work across a long list and discard pending previews on navigation.
let tail=Promise.resolve();
export default function LibraryThumbnail({path,request,children}:{
  path:string;request:(path:string)=>Promise<any>;children?:ReactNode;
}){
  const [uri,setUri]=useState('');
  useEffect(()=>{
    let live=true;
    setUri('');
    tail=tail.then(async()=>{
      if(!live||!path)return;
      const data=await request(path+'?thumbnail=1');
      if(live&&data?.preview)setUri('data:image/jpeg;base64,'+data.preview);
    }).catch(()=>{});
    return ()=>{live=false;};
  },[path]);
  return uri?<Image accessible={false} source={{uri}} style={{width:38,height:38,borderRadius:6}}/>:<>{children}</>;
}
