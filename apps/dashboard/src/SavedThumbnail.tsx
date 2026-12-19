// SPDX-License-Identifier: AGPL-3.0-only
import {useEffect,useState,type ReactNode} from 'react';
import {Image} from 'react-native';

export default function SavedThumbnail({owner,id,checksum,load,large,children}:{
  owner:string;id:string;checksum:string;load:()=>Promise<any>;large?:boolean;children:ReactNode;
}){
  const [image,setImage]=useState('');
  useEffect(()=>{
    let live=true;
    setImage('');
    void load().then(row=>{
      if(live&&row?.checksum===checksum&&row.expires>Date.now()&&typeof row.jpeg==='string')
        setImage('data:image/jpeg;base64,'+row.jpeg);
    }).catch(()=>{});
    return ()=>{live=false;};
  },[owner,id,checksum]);
  if(!image)return <>{children}</>;
  return <Image accessible={false} resizeMode="cover" source={{uri:image}} onError={()=>setImage('')}
    style={large?{width:'100%',height:'100%'}:{width:38,height:38,borderRadius:6}}/>;
}
