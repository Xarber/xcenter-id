// SPDX-License-Identifier: AGPL-3.0-only

import {issuer} from './navigation.mjs';

import {
  validBundlePath,
  verifyBundleAsset
} from './web-bundle.mjs';

// Explicit SPA routes confirmed against the account
// server's existing web page routing policy.
//
// Authentication entry points deliberately remain
// hosted during this initial integration.
const dashboardPages=new Set([
  '/offline-downloads',
  '/',
  '/index.html',
  '/dashboard',
  '/profile',
  '/profile/visibility',
  '/profile/username',
  '/profile/developer',
  '/security',
  '/permissions',
  '/settings',
  '/developer',
  '/apps',
  '/devices',
  '/storage',
  '/files',
  '/items','/friends',
  '/calendar',
  '/contacts',
  '/mail',
  '/mail-clients',
  '/admin',
  '/support',
  '/changelog',
  '/docs',
  '/docs/encryption'
]);

const mimeTypes=new Map([
  ['html','text/html; charset=utf-8'],
  ['js','text/javascript; charset=utf-8'],
  ['mjs','text/javascript; charset=utf-8'],
  ['css','text/css; charset=utf-8'],
  ['json','application/json; charset=utf-8'],
  ['webmanifest','application/manifest+json'],
  ['svg','image/svg+xml'],
  ['png','image/png'],
  ['jpg','image/jpeg'],
  ['jpeg','image/jpeg'],
  ['gif','image/gif'],
  ['webp','image/webp'],
  ['avif','image/avif'],
  ['ico','image/x-icon'],
  ['woff','font/woff'],
  ['woff2','font/woff2'],
  ['ttf','font/ttf'],
  ['otf','font/otf'],
  ['wasm','application/wasm'],
  ['mp3','audio/mpeg'],
  ['ogg','audio/ogg'],
  ['wav','audio/wav'],
  ['mp4','video/mp4'],
  ['webm','video/webm']
]);

function exactURL(value){
  if(typeof value!=='string'||
     value.length>16384||
     !value.startsWith(issuer+'/')||
     /[\u0000-\u0020\u007f\\]/.test(value))
    return null;

  try{
    const url=new URL(value);

    if(url.origin!==issuer||
       url.username||
       url.password||
       url.hash)
      return null;

    // Reject raw paths that URL parsing would normalize.
    const rawPath=value.slice(issuer.length)
      .split('?')[0];

    if(rawPath!==url.pathname)
      return null;

    return url;
  }catch{
    return null;
  }
}

function pagePath(path){
  return dashboardPages.has(path)||
    /^\/apps\/[A-Za-z0-9_-]{1,100}\/backups$/.test(path)||
    /^\/docs\/sdk(?:\/[a-z0-9-]{1,60})?$/.test(path)||
    /^\/changelog\/(?:authnjs-)?\d+\.\d+\.\d+$/.test(path)||
    /^\/developer\/storage\/[0-9a-f-]{36}$/.test(path)||
    /^\/permissions\/[A-Za-z0-9_-]{1,100}$/.test(path)||
    /^\/mail\/[0-9a-f-]{36}$/.test(path)||
    /^\/admin\/users\/[a-z0-9._-]{3,24}$/.test(path);
}

function safePageQuery(url){
  if(!url.search)return true;

  // Preserve ordinary Files navigation parameters.
  // Never consume unknown callback or proof parameters.
  if(url.pathname!=='/files')return false;

  for(const key of url.searchParams.keys()){
    if(!['folder','app'].includes(key)||
       url.searchParams.getAll(key).length!==1||
       !/^[A-Za-z0-9_-]{1,160}$/.test(
         url.searchParams.get(key)??''
       ))
      return false;
  }

  return true;
}

function localPageURL(url){
  return !!url&&
    pagePath(url.pathname)&&
    safePageQuery(url);
}

function staticAssetPath(url){
  if(!url||url.search)return null;

  // Expo asset paths may contain a literal or encoded @.
  // Other percent encodings are intentionally refused.
  const path=url.pathname.slice(1)
    .replace(/%40/g,'@');

  if(!validBundlePath(path))
    return null;

  // Build metadata, revision markers and the service
  // worker are not ordinary locally served resources.
  if(path==='manifest.webmanifest'||
     /^authnjs-[\w-]+\.(?:svg|png)$/.test(path)||
     /^(?:_expo|assets)\/.+$/.test(path))
    return path;

  return null;
}

function header(request,name){
  return request.headers?.get?.(name)??null;
}

function documentNavigation(request){
  // The actual Electron adapter must verify that
  // Chromium supplies trustworthy navigation metadata.
  // A generic fetch or an iframe is not a top-level
  // dashboard document navigation.
  return request.mode==='navigate'&&
    request.destination==='document';
}

function workerRequest(request){
  return request.destination==='serviceworker'||
    header(request,'service-worker')==='script';
}

function localResponse(
  request,
  status,
  bytes,
  contentType
){
  const headers={
    'Content-Type':contentType,
    'Content-Length':String(bytes.length),
    'Cache-Control':'no-store',
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY'
  };

  if(contentType.startsWith('text/html')){
    // Match the existing frame-denial policy without
    // changing Expo's existing inline-script behavior.
    headers['Content-Security-Policy']=
      "frame-ancestors 'none'";
  }

  return new Response(
    request.method==='HEAD'?null:bytes,
    {status,headers}
  );
}

function errorResponse(request,status,message){
  return localResponse(
    request,
    status,
    Buffer.from(message,'utf8'),
    'text/plain; charset=utf-8'
  );
}

export function createDashboardResponder({
  candidate
}){
  if(!candidate||
     typeof candidate.readAsset!=='function'||
     !Array.isArray(candidate.manifest?.files)||
     !/^[a-f0-9]{64}$/.test(candidate.digest??''))
    throw new Error('Missing verified dashboard candidate');

  const files=new Map();

  for(const entry of candidate.manifest.files){
    if(!validBundlePath(entry.path)||
       files.has(entry.path))
      throw new Error('Invalid verified dashboard asset inventory');

    files.set(
      entry.path,
      Object.freeze({...entry})
    );
  }

  if(!files.has('index.html'))
    throw new Error('Missing verified dashboard entry point');

  function localReferrer(request){
    const referrer=exactURL(
      request.referrer||
      header(request,'referer')||
      ''
    );

    if(localPageURL(referrer))
      return true;

    const path=staticAssetPath(referrer);

    return path!==null&&files.has(path);
  }

  function classify(request){
    const url=exactURL(request?.url);

    if(!url||
       !['GET','HEAD'].includes(request.method))
      return {kind:'network'};

    // Never serve or register a service worker from
    // the local bundle. Existing registrations must
    // be handled separately by the Electron adapter.
    if(url.pathname==='/service-worker.js')
      return {kind:'blocked-worker'};

    if(header(request,'authorization'))
      return {kind:'network'};

    if(documentNavigation(request)&&
       request.method==='GET'&&
       localPageURL(url))
      return {
        kind:'local',
        asset:'index.html'
      };

    if(request.mode==='navigate'||
       ['document','iframe','frame'].includes(
         request.destination
       ))
      return {kind:'network'};

    const path=staticAssetPath(url);

    if(!path)
      return {kind:'network'};

    if(workerRequest(request))
      return {kind:'blocked-worker'};

    if(files.has(path))
      return {
        kind:'local',
        asset:path
      };

    // An identified local dashboard must not silently
    // mix in missing assets from the hosted release.
    if(localReferrer(request))
      return {kind:'missing-asset'};

    // Hosted authentication pages may legitimately
    // reference their own fingerprinted assets.
    return {kind:'network'};
  }

  return Object.freeze({
    digest:candidate.digest,

    classify,

    async respond(request){
      const decision=classify(request);

      if(decision.kind==='network')
        return null;

      if(decision.kind==='blocked-worker')
        return errorResponse(
          request,
          404,
          'Dashboard service worker unavailable'
        );

      if(decision.kind==='missing-asset')
        return errorResponse(
          request,
          404,
          'Verified dashboard asset unavailable'
        );

      const entry=files.get(decision.asset);

      try{
        const bytes=await candidate.readAsset(
          decision.asset
        );

        // Verify even if the candidate already provides
        // its own integrity-checking asset reader.
        verifyBundleAsset(entry,bytes);

        const extension=entry.path
          .split('.').at(-1).toLowerCase();

        return localResponse(
          request,
          200,
          bytes,
          mimeTypes.get(extension)??
            'application/octet-stream'
        );
      }catch{
        // Never replace a failed signed asset with
        // unrelated hosted bytes.
        return errorResponse(
          request,
          503,
          'Verified dashboard integrity failure'
        );
      }
    }
  });
}
