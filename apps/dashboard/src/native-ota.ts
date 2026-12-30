// SPDX-License-Identifier: AGPL-3.0-only
// Scheduling only. expo-updates owns trust, native compatibility, storage and recovery.
export type OtaPreferences={automatic:boolean;download:boolean;wifiOnly:boolean};
export const defaultOtaPreferences:OtaPreferences={automatic:true,download:true,wifiOnly:true};
export function otaPreferences(raw:string|null):OtaPreferences{
  try {
    const input=JSON.parse(raw??'null');
    return {automatic:input?.automatic!==false,download:input?.download!==false,wifiOnly:input?.wifiOnly!==false};
  }catch{return {...defaultOtaPreferences};}
}
type Result='available'|'pending'|'current'|'skipped'|'offline'|'failed';
type Request='automatic'|'check'|'download';
type Environment={
  now:()=>number;
  network:()=>Promise<'offline'|'wifi'|'other'>;
  preferences:()=>OtaPreferences;
  active:()=>boolean;
  check:()=>Promise<{isAvailable:boolean;isRollBackToEmbedded:boolean}>;
  download:()=>Promise<{isNew:boolean;isRollBackToEmbedded:boolean}>;
};
export const otaRecheckMs=30*60*1000;
const retryMs=60*1000;
export function createOtaScheduler(env:Environment){
  let pending:Promise<Result>|undefined;
  let previous:number|undefined;
  let next:number|undefined;
  let available=false;
  async function run(kind:Request):Promise<Result>{
    const auto=kind==='automatic';
    const enabled=()=>!auto||env.active()&&env.preferences().automatic;
    if(!enabled())return 'skipped';
    if(auto&&next!==undefined&&previous!==undefined&&env.now()>=previous&&env.now()<next&&!available)
      return 'skipped';
    const network=await env.network();
    if(network==='offline')return 'offline';
    if(!enabled())return 'skipped';
    const mayDownload=()=>!auto||env.preferences().download&&
      (!env.preferences().wifiOnly||network==='wifi');
    if(auto&&available&&!mayDownload()&&next!==undefined&&env.now()<next)
      return 'skipped';
    const result=await env.check();
    previous=env.now();
    next=previous+otaRecheckMs;
    available=result.isAvailable||result.isRollBackToEmbedded;
    if(!available)return 'current';
    if(kind==='check'||!enabled()||!mayDownload())return 'available';
    if(auto&&env.preferences().wifiOnly&&await env.network()!=='wifi')return 'available';
    if(!enabled()||!mayDownload())return 'available';
    const downloaded=await env.download();
    if(!downloaded.isNew&&!downloaded.isRollBackToEmbedded)throw new Error('No update fetched');
    available=false;
    return 'pending';
  }
  return (kind:Request):Promise<Result>=>{
    if(pending)return pending;
    pending=run(kind).catch(():Result=>{
      previous=env.now();next=previous+retryMs;available=false;
      return 'failed';
    }).finally(()=>{pending=undefined;});
    return pending;
  };
}

export function otaRelease(manifest:unknown){
  if(!manifest||typeof manifest!=='object'||!('extra' in manifest))return null;
  const meta=(manifest.extra as {xcenterRelease?:any}|undefined)?.xcenterRelease;
  if(!meta||typeof meta.version!=='string'||!/^\d+\.\d+\.\d+$/.test(meta.version)||
    !Number.isSafeInteger(meta.bytes)||meta.bytes<=0||meta.bytes>512*1024*1024||
    !Array.isArray(meta.features)||meta.features.length<1||meta.features.length>3||
    !meta.features.every((row:unknown)=>Array.isArray(row)&&row.length===3&&
      row.every(v=>typeof v==='string'&&v.trim()&&v.length<=500)))return null;
  return {version:meta.version as string,bytes:meta.bytes as number,features:meta.features as string[][]};
}
