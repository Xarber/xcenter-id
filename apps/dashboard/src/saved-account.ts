// SPDX-License-Identifier: AGPL-3.0-only
import type {StoredAccount} from './native-account';
import type {Account} from './web-account';
import {validOfflineExpiry} from './reset-file-scope.ts';

type Snapshot={account?:Account;locked?:boolean;sessionExpiresAt?:number};
type ReadSnapshot=(owner:string,token:string,path:'me')=>Promise<Snapshot|null>;

/** Opening a different account offline needs a complete, unexpired snapshot.
 * A saved row in the chooser is never enough to grant access by itself. */
export async function savedAccount(
  entry:StoredAccount,read:ReadSnapshot,now=Date.now,
){
  if(!entry.id||!entry.token||!validOfflineExpiry(entry.sessionExpiresAt,now()))return null;
  const saved=await read(entry.id,entry.token,'me').catch(()=>null);
  if(saved?.locked||saved?.account?.id!==entry.id)return null;
  const time=now();
  if(!validOfflineExpiry(entry.sessionExpiresAt,time)||!validOfflineExpiry(saved.sessionExpiresAt,time))return null;
  return {account:saved.account,expires:Math.min(entry.sessionExpiresAt,saved.sessionExpiresAt)};
}

// Inline portraits from /me are private. Never pass a request header to an
// arbitrary URI or consult a shared URL cache for a different account.
export function savedPortrait(avatar?:string){
  return typeof avatar==='string'&&avatar.length<=65536&&
    /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(avatar)?avatar:undefined;
}

export function portraitSource(avatar:string|undefined,origin:string,token:string,offline=false){
  const uri=savedPortrait(avatar);
  if(uri)return {uri};
  if(offline)return undefined;
  return {uri:origin+'/account/avatar',cache:'reload' as const,
    headers:{Authorization:'Bearer '+token,'X-AuthNJS-Native':'account-manager'}};
}
