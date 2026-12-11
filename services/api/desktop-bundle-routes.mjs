// SPDX-License-Identifier: AGPL-3.0-only

import {lstat,open} from 'node:fs/promises';
import {constants} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';

// Increment when the dashboard API contract changes
// incompatibly. Do not derive this from web versions.
export const dashboardApiProtocol=1;

const namespace='/desktop-bundles';

const limits=Object.freeze({
  manifest:4*1024*1024,
  asset:64*1024*1024,
  files:10000,
  concurrent:4
});

function digest(bytes){
  return createHash('sha256')
    .update(bytes)
    .digest('hex');
}

function validDigest(value){
  return typeof value==='string'&&
    /^[a-f0-9]{64}$/.test(value);
}

function validAsset(path){
  if(typeof path!=='string'||
     !path||
     path.length>512||
     !/^[A-Za-z0-9_@./-]+$/.test(path))
    return false;

  if(path.split('/').some(part=>
    !part||
    part==='.'||
    part==='..'||
    part.length>255||
    part.endsWith('.')||
    /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:[.]|$)/i.test(part)
  ))return false;

  return [
    'index.html',
    'offline.html',
    'revision.txt',
    'manifest.webmanifest',
    'metadata.json',
    'service-worker.js'
  ].includes(path)||
    /^authnjs-[\w-]+[.](?:svg|png)$/.test(path)||
    /^(?:_expo|assets)\/.+$/.test(path);
}

async function safeDirectory(path){
  const info=await lstat(path);

  if(!info.isDirectory()||info.isSymbolicLink())
    throw new Error('Unsafe release directory');
}

async function readReleaseFile(root,parts,limit){
  await safeDirectory(root);

  let parent=root;

  for(const part of parts.slice(0,-1)){
    parent=join(parent,part);
    await safeDirectory(parent);
  }

  const file=join(parent,parts.at(-1));

  const info=await lstat(file);

  if(!info.isFile()||
     info.isSymbolicLink()||
     info.size>limit)
    throw new Error('Invalid release file');

  const handle=await open(
    file,
    constants.O_RDONLY|
      (constants.O_NOFOLLOW??0)
  );

  try{
    const stat=await handle.stat();

    if(!stat.isFile()||
       stat.size>limit||
       stat.dev!==info.dev||
       stat.ino!==info.ino||
       stat.size!==info.size)
      throw new Error('Invalid release file');

    const bytes=Buffer.alloc(stat.size+1);

    let offset=0;

    while(offset<bytes.length){
      const {bytesRead}=await handle.read(
        bytes,
        offset,
        bytes.length-offset,
        offset
      );

      if(!bytesRead)break;

      offset+=bytesRead;
    }

    if(offset!==stat.size)
      throw new Error('Release file changed');

    return bytes.subarray(0,offset);
  }finally{
    await handle.close();
  }
}

function parseManifest(bytes){
  const manifest=JSON.parse(bytes.toString('utf8'));

  if(manifest?.format!==2||
     !Array.isArray(manifest.files)||
     manifest.files.length<1||
     manifest.files.length>limits.files)
    throw new Error('Invalid published manifest');

  return manifest;
}

function answer(req,res,status,bytes,options={}){
  if(res.destroyed||res.writableEnded)
    return;
  const {
    json=false,
    immutable=false
  }=options;

  const headers={
    'Content-Type':json
      ?'application/json'
      :'application/octet-stream',
    'Content-Length':bytes?.length??0,
    'X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY',
    'X-Robots-Tag':'noindex, nofollow',
    'Content-Security-Policy':
      "sandbox; default-src 'none'; frame-ancestors 'none'",
    'Cache-Control':immutable&&status===200
      ?'public, max-age=31536000, immutable, no-transform'
      :'no-store, no-transform'
  };

  // Release assets are binary download resources,
  // never executable documents at their update URLs.
  if(!json)
    headers['Content-Disposition']='attachment';

  if(status===405)
    headers.Allow='GET, HEAD';

  if(status===503)
    headers['Retry-After']='1';

  res.writeHead(status,headers);

  res.end(req.method==='HEAD'?undefined:bytes);
}

export function desktopBundleNamespace(path){
  return path===namespace||
    path.startsWith(namespace+'/');
}

export function createDesktopBundleRoutes({
  root
}={}){
  // No fallback to user files, database storage or
  // the ordinary hosted dashboard export.
  root=typeof root==='string'&&root
    ?resolve(root)
    :null;

  let concurrent=0;

  async function publishedManifest(releaseDigest){
    const bytes=await readReleaseFile(
      root,
      ['releases',releaseDigest,'manifest.json'],
      limits.manifest
    );

    if(digest(bytes)!==releaseDigest)
      throw new Error('Published release identity mismatch');

    const manifest=parseManifest(bytes);

    return {bytes,manifest};
  }

  return async function handleDesktopBundle(req,res){
    if(req.method!=='GET'&&req.method!=='HEAD')
      return answer(req,res,405);

    // Check the raw URL, rather than a normalized
    // pathname which could hide traversal or aliases.
    const path=req.url;

    if(typeof path!=='string'||
       path.length>2048||
       path.includes('?')||
       path.includes('#')||
       !desktopBundleNamespace(path))
      return answer(req,res,404);

    if(path===namespace+'/compatibility.json'){
      return answer(
        req,
        res,
        200,
        Buffer.from(JSON.stringify({
          format:1,
          apiProtocol:dashboardApiProtocol
        })),
        {json:true}
      );
    }

    if(!root)
      return answer(req,res,404);

    if(concurrent>=limits.concurrent)
      return answer(req,res,503);

    concurrent++;

    // Keep admission reserved until both filesystem
    // work and response transmission have settled.
    //
    // Releasing as soon as res.end() is called could
    // allow slow clients to retain many large buffers.
    let workFinished=false;
    let responseFinished=false;
    let released=false;

    function release(){
      if(released||
         !workFinished||
         !responseFinished)
        return;

      released=true;
      concurrent--;

      res.removeListener('finish',onResponseFinished);
      res.removeListener('close',onResponseFinished);
    }

    function onResponseFinished(){
      responseFinished=true;
      release();
    }

    res.once('finish',onResponseFinished);
    res.once('close',onResponseFinished);

    try{
      if(path===namespace+'/current/manifest.json'){
        const current=await readReleaseFile(
          root,
          ['current','manifest.json'],
          limits.manifest
        );

        const releaseDigest=digest(current);

        const published=await publishedManifest(
          releaseDigest
        );

        if(!published.bytes.equals(current))
          throw new Error('Current release is inconsistent');

        const signature=await readReleaseFile(
          root,
          ['releases',releaseDigest,'manifest.sig'],
          64
        );

        if(signature.length!==64)
          throw new Error('Invalid published signature');

        return answer(req,res,200,current);
      }

      const match=/^\/desktop-bundles\/releases\/([a-f0-9]{64})\/(.+)$/.exec(
        path
      );

      if(!match)
        return answer(req,res,404);

      const [,releaseDigest,resource]=match;

      if(!validDigest(releaseDigest))
        return answer(req,res,404);

      if(resource==='manifest.sig'){
        await publishedManifest(releaseDigest);

        const signature=await readReleaseFile(
          root,
          ['releases',releaseDigest,'manifest.sig'],
          64
        );

        if(signature.length!==64)
          throw new Error('Invalid published signature');

        return answer(req,res,200,signature,{
          immutable:true
        });
      }

      if(!resource.startsWith('web/'))
        return answer(req,res,404);

      const encoded=resource.slice(4);

      const pathParts=encoded.split('/').map(
        part=>decodeURIComponent(part)
      );

      const asset=pathParts.join('/');

      // Require exactly the encoding produced by
      // the trusted desktop transport.
      if(pathParts.map(encodeURIComponent).join('/')!==encoded||
         !validAsset(asset))
        return answer(req,res,404);

      const {manifest}=await publishedManifest(
        releaseDigest
      );

      const matches=manifest.files.filter(
        entry=>entry?.path===asset
      );

      if(matches.length!==1)
        return answer(req,res,404);

      const entry=matches[0];

      if(!Number.isSafeInteger(entry.size)||
         entry.size<0||
         entry.size>limits.asset||
         !validDigest(entry.sha256))
        throw new Error('Invalid published asset metadata');

      const bytes=await readReleaseFile(
        root,
        [
          'releases',
          releaseDigest,
          'web',
          ...pathParts
        ],
        entry.size
      );

      if(bytes.length!==entry.size||
         digest(bytes)!==entry.sha256)
        throw new Error('Published asset integrity failure');

      return answer(req,res,200,bytes,{
        immutable:true
      });
    }catch{
      if(!res.headersSent)
        answer(req,res,404);
      else
        res.destroy();
    }finally{
      workFinished=true;

      if(res.destroyed||res.writableFinished)
        responseFinished=true;

      release();
    }
  };
}
