// SPDX-License-Identifier: AGPL-3.0-only
import {createPublicKey} from 'node:crypto';
import {issuer} from './navigation.mjs';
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
    if(request.url===offlineDownloadsURL&&request.headers.get('upgrade-insecure-requests')==='1'){
      normalized.mode='navigate';
      normalized.destination='document';
    }
    const decision=responder.classify(normalized);
    if(decision.kind!=='local'||decision.asset==='index.html'&&request.url!==offlineDownloadsURL)
      return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});

    const response=await responder.respond(normalized);
    if(decision.asset==='index.html')response.headers.set('Content-Security-Policy',offlinePolicy);
    return response;
  };
}

export async function openOfflineDashboard({
  packagedRoot,expectedVersion,trust,accountSession,isOnline,
}){
  if(trust?.enabled!==true||!trust.publicKey||isOnline())return null;
  try{
    const key=createPublicKey(trust.publicKey);
    if(key.asymmetricKeyType!=='ed25519')return null;
    const candidate=await inspectPackagedDashboard({
      root:packagedRoot,publicKey:key,expectedVersion,
    });
    await prepareDashboardSession(accountSession);
    if(isOnline())return null;
    const handler=createOfflineDashboardHandler(candidate);
    accountSession.protocol.handle('https',handler);
    return ()=>{
      accountSession.protocol.unhandle('https');
    };
  }catch{
    return null;
  }
}
