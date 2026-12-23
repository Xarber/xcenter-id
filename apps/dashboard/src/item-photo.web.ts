// SPDX-License-Identifier: AGPL-3.0-only
import {profilePhoto} from './web-account';

export const pickItemPhoto=()=>pickPortrait(128);
export function pickPortrait(size:number){
  return new Promise<string|null>((resolve,reject)=>{
    const input=document.createElement('input');
    input.type='file';
    input.accept='image/jpeg,image/png,image/webp,image/avif';
    input.oncancel=()=>resolve(null);
    input.onchange=()=>{
      const file=input.files?.[0];
      if(!file)return resolve(null);
      profilePhoto(file,size).then(resolve,reject);
    };
    input.click();
  });
}
