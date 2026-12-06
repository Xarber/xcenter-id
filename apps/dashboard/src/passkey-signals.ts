// SPDX-License-Identifier: AGPL-3.0-only
// These are advisory WebAuthn signals, not confirmed local credential erasure.
type SignalManager = Pick<typeof PublicKeyCredential,'signalUnknownCredential'|'signalAllAcceptedCredentials'>;

export async function signalRevokedCredentials(manager:Partial<SignalManager>|undefined,rpId:string,ids:readonly string[]){
  if(!ids.length)return true;
  if(!manager?.signalUnknownCredential)return false;
  const results=await Promise.allSettled([...new Set(ids)].map(async credentialId=>
    manager.signalUnknownCredential!({rpId,credentialId})));
  return results.every(result=>result.status==='fulfilled');
}

export async function signalAcceptedLoginCredentials(manager:Partial<SignalManager>|undefined,rpId:string,
    account:{id?:string;passkeys?:{id:string}[]}|null,authenticatedId:string){
  // Never reconcile another user or an incomplete listing.
  if(!manager?.signalAllAcceptedCredentials||!account?.id||
     !account.passkeys?.some(key=>key.id===authenticatedId))return false;
  try{
    const userId=btoa(account.id).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
    await manager.signalAllAcceptedCredentials({rpId,userId,allAcceptedCredentialIds:account.passkeys.map(key=>key.id)});
    return true;
  }catch{return false;}
}
