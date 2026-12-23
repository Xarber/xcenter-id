// SPDX-License-Identifier: AGPL-3.0-only
import {profilePhoto} from './web-account';

export function pickItemPhoto(){
  return new Promise<string|null>((resolve,reject)=>{
    const input=document.createElement('input');
    input.type='file';
    input.accept='image/jpeg,image/png,image/webp,image/avif';
    input.oncancel=()=>resolve(null);
    input.onchange=()=>{
      const file=input.files?.[0];
      if(!file)return resolve(null);
      profilePhoto(file,128).then(resolve,reject);
    };
    input.click();
  });
}
