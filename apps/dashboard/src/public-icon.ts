// SPDX-License-Identifier: AGPL-3.0-only
import {File,Paths} from 'expo-file-system';
import {accountHost} from './native-account';
export async function loadPublicIcon(path:string){
  const file=new File(Paths.cache,'xid-art-'+path.split('/').pop()!.replace('?v=','-')+'.png');
  if(!file.exists){
    const response=await fetch(accountHost+path,{credentials:'omit',redirect:'error'});
    if(!response.ok||response.headers.get('content-type')!=='image/png')return;
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(!bytes.length||bytes.length>524288)return;
    if(!file.exists)file.write(bytes);
  }
  return file.uri;
}
