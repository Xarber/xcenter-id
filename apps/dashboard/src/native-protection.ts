// SPDX-License-Identifier: AGPL-3.0-only
// Only a one-use challenge leaves the native host. The server independently
// checks the session and recent confirmation when binding it.
export type ProtectionHost={
  supported():boolean;
  challenge():Promise<string>;
  present():Promise<boolean>;
  lock():void;
};
type Endpoint=(path:string,data?:{challenge:string})=>Promise<unknown>;

export async function openProtectedScreen(host:ProtectionHost,request:Endpoint,confirm:()=>Promise<boolean>,signal:AbortSignal){
  if(signal.aborted||!host.supported())return false;
  const session=await request('session/access') as {confirmed?:boolean}|null;
  if(signal.aborted)return false;
  if(session?.confirmed!==true&&!(await confirm()))return false;
  if(signal.aborted)return false;
  try{
    const challenge=await host.challenge();
    if(signal.aborted)return false;
    if(!/^[a-zA-Z0-9_-]{43}$/.test(challenge))throw Error('Invalid challenge');
    const bound=await request('protected-vault/bind',{challenge}) as {ok?:boolean}|null;
    if(signal.aborted)return false;
    if(bound?.ok!==true||!await host.present())throw Error('Cannot open protected storage');
    return !signal.aborted;
  }catch(error){
    if(signal.aborted)return false;
    host.lock();
    throw error;
  }
}
