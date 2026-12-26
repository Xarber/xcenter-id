// SPDX-License-Identifier: AGPL-3.0-only
import {createPublicKey} from 'node:crypto';
import {dirname} from 'node:path';
import {issuer} from './navigation.mjs';
import {createBundleStore} from './web-bundle-store.mjs';
import {selectLocalBundle} from './web-bundle-selection.mjs';
import {inspectPackagedDashboard} from './web-bundle-packaged.mjs';
import {createDashboardResponder} from './web-bundle-serving.mjs';
import {prepareDashboardSession} from './web-bundle-session.mjs';

export const offlineDownloadsURL=issuer+'/offline-downloads';

const offlinePolicy=[
  "default-src 'self' data: blob:",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'none'",
].join('; ');

export function createOfflineDashboardHandler(candidate){
  const responder=createDashboardResponder({candidate});
  return async request=>{
    const normalized={
      url:request.url,
      method:request.method,
      mode:request.headers.get('sec-fetch-mode')??request.mode,
      destination:request.headers.get('sec-fetch-dest')??request.destination,
      referrer:request.referrer,
      headers:request.headers,
    };
    // Electron's HTTPS handler supplies Chromium's navigation hint
    // even when Fetch does not preserve the request mode and destination.
    if(request.headers.get('upgrade-insecure-requests')==='1'){
      normalized.mode='navigate';
      normalized.destination='document';
    }
    const decision=responder.classify(normalized);
    if(decision.kind!=='local')
      return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});

    const response=await responder.respond(normalized);
    if(decision.asset==='index.html')response.headers.set('Content-Security-Policy',offlinePolicy);
    return response;
  };
}

// The API is unreachable. Use the embedded protocol as a local compatibility
// constraint, never as proof that any server is safe to contact.
export async function selectOfflineDashboard({packagedRoot,expectedVersion,root,publicKey}){
  const packaged=await inspectPackagedDashboard({
    root:packagedRoot,publicKey,expectedVersion,
  });
  if(!root)return packaged;
  const runtime=packaged.manifest.compatibility;
  const store=createBundleStore({root,publicKey,runtime});
  try{
    // Do not recover, stage or confirm a trial while offline.
    const {active,trial}=await store.state();
    if(!active||active===trial)return packaged;
    const cached=await store.inspect(active);
    const verified=await inspectPackagedDashboard({
      root:dirname(cached.directory),publicKey,runtime,expectedDigest:active,
    });
    const selection=selectLocalBundle([packaged,{...verified,source:'active'}],runtime);
    return selection.conflict?packaged:selection.selected??packaged;
  }catch{
    // Corrupt local state or a damaged asset cannot displace the package.
    return packaged;
  }
}

export async function openOfflineDashboard({
  packagedRoot,expectedVersion,root,trust,accountSession,isOnline,onSelected=()=>{},
}){
  if(trust?.enabled!==true||!trust.publicKey||isOnline())return null;
  try{
    const key=createPublicKey(trust.publicKey);
    if(key.asymmetricKeyType!=='ed25519')return null;
    const candidate=await selectOfflineDashboard({
      packagedRoot,publicKey:key,expectedVersion,root:trust.updatesEnabled?root:null,
    });
    await prepareDashboardSession(accountSession);
    if(isOnline())return null;
    const handler=createOfflineDashboardHandler(candidate);
    onSelected(candidate);
    accountSession.protocol.handle('https',handler);
    return ()=>{
      accountSession.protocol.unhandle('https');
    };
  }catch{
    return null;
  }
}
