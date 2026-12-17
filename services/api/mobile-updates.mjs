import {identityDomain} from './service-domains.mjs';
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  randomUUID,
  sign,
  verify,
  X509Certificate
} from 'node:crypto';

import {
  constants,
  createReadStream
} from 'node:fs';

import {
  open,
  chmod,
  link,
  readdir,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile
} from 'node:fs/promises';

import {
  basename,
  dirname,
  join,
  resolve,
  sep
} from 'node:path';

import {pipeline} from 'node:stream/promises';

const origin='https://'+identityDomain;
const prefix='/mobile-updates';

const runtimePattern=/^[a-f0-9]{40,64}$/;

const assetPattern=
  /^[a-f0-9]{64}\.[a-z0-9]{1,12}$/;

const uuidPattern=
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const platforms=new Set(['ios','android']);

const maxAssetBytes=128*1024*1024;
const maxUpdateBytes=512*1024*1024;
const maxManifestBytes=4*1024*1024;
const maxAssets=4096;

const mimeTypes={
  bundle:'application/javascript',
  hbc:'application/javascript',
  js:'application/javascript',
  png:'image/png',
  jpg:'image/jpeg',
  jpeg:'image/jpeg',
  gif:'image/gif',
  webp:'image/webp',
  svg:'image/svg+xml',
  avif:'image/avif',
  json:'application/json',
  ttf:'font/ttf',
  otf:'font/otf',
  woff:'font/woff',
  woff2:'font/woff2',
  mp3:'audio/mpeg',
  wav:'audio/wav',
  m4a:'audio/mp4',
  mp4:'video/mp4',
  pdf:'application/pdf',
  bin:'application/octet-stream'
};

function requireValue(condition,message){
  if(!condition)throw new Error(message);
}

function hash(bytes,encoding='hex'){
  return createHash('sha256')
    .update(bytes)
    .digest(encoding);
}

function contentType(extension){
  return mimeTypes[extension]||
    'application/octet-stream';
}

async function safeFile(root,relative,maxBytes){
  requireValue(
    typeof relative==='string'&&
    relative.length<=512&&
    !relative.includes('\\')&&
    !relative.startsWith('/')&&
    relative.split('/').every(part=>
      /^[A-Za-z0-9._@-]+$/.test(part)&&
      part!=='.'&&part!=='..'
    ),
    'Unsafe update file path'
  );

  const base=await realpath(root);

  let path=base;
  let observed;

  const parts=relative.split('/');

  for(let index=0;index<parts.length;index++){
    path=join(path,parts[index]);

    const info=await lstat(path);
    observed=info;

    requireValue(
      !info.isSymbolicLink()&&
      (index===parts.length-1
        ?info.isFile()
        :info.isDirectory()),
      'Invalid update filesystem entry'
    );
  }

  requireValue(
    (await realpath(path)).startsWith(base+sep),
    'Update path escapes root'
  );

  const handle=await open(
    path,
    constants.O_RDONLY|
      (constants.O_NOFOLLOW||0)
  );

  try{
    const info=await handle.stat();

    requireValue(
      info.isFile()&&
      info.dev===observed.dev&&
      info.ino===observed.ino&&
      info.size===observed.size&&
      info.size>=0&&
      info.size<=maxBytes,
      'Update file size is invalid'
    );

    return {handle,size:info.size};

  }catch(error){
    await handle.close();
    throw error;
  }
}

async function readBounded(root,relative,maxBytes){
  const file=await safeFile(
    root,relative,maxBytes
  );

  try{
    const bytes=await file.handle.readFile();

    requireValue(
      bytes.length===file.size,
      'Update file changed during read'
    );

    return bytes;

  }finally{
    await file.handle.close();
  }
}

async function verifyAssetIntegrity(file,expectedDigest){
  const before=await file.handle.stat();

  requireValue(
    before.size===file.size,
    'Published asset size changed'
  );

  const digest=createHash('sha256');

  const buffer=Buffer.allocUnsafe(
    1024*1024
  );

  let position=0;

  while(position<file.size){
    const count=Math.min(
      buffer.length,
      file.size-position
    );

    const {bytesRead}=await file.handle.read(
      buffer,0,count,position
    );

    requireValue(
      bytesRead>0,
      'Published asset ended unexpectedly'
    );

    digest.update(
      buffer.subarray(0,bytesRead)
    );

    position+=bytesRead;
  }

  const after=await file.handle.stat();

  requireValue(
    before.dev===after.dev&&
    before.ino===after.ino&&
    before.size===after.size&&
    before.mtimeMs===after.mtimeMs&&
    before.ctimeMs===after.ctimeMs,
    'Published asset changed during verification'
  );

  requireValue(
    digest.digest('hex')===expectedDigest,
    'Published asset integrity mismatch'
  );
}

function signatureHeader(signature){
  return `sig="${signature.toString('base64')}", `+
    'keyid="main", alg="rsa-v1_5-sha256"';
}

function trustedCertificate(bytes){
  const certificate=new X509Certificate(bytes);

  const key=certificate.publicKey;

  requireValue(
    key.asymmetricKeyType==='rsa'&&
    key.asymmetricKeyDetails.modulusLength>=2048,
    'Invalid mobile signing certificate'
  );

  requireValue(
    Date.parse(certificate.validFrom)<=Date.now()&&
    Date.parse(certificate.validTo)>Date.now(),
    'Mobile signing certificate is not currently valid'
  );

  return certificate;
}

function manifestAsset(bytes,extension,launch=false){
  const digest=hash(bytes);

  return {
    hash:hash(bytes,'base64url'),

    // Expo/Metro identifies ordinary exported assets
    // using the MD5 content key. SHA-256 provides
    // integrity verification, not MD5.
    key:createHash('md5')
      .update(bytes)
      .digest('hex'),

    contentType:launch
      ?'application/javascript'
      :contentType(extension),

    ...(launch?{}:{
      fileExtension:'.'+extension
    }),

    url:origin+prefix+'/assets/'+
      digest+'.'+extension
  };
}

function validateManifest(manifest,platform,runtime){
  requireValue(
    uuidPattern.test(manifest.id)&&
    manifest.runtimeVersion===runtime&&
    manifest.metadata?.platform===platform&&
    typeof manifest.metadata?.revision==='string'&&
    /^[a-f0-9]{40}$/.test(
      manifest.metadata.revision
    )&&
    Number.isFinite(
      Date.parse(manifest.createdAt)
    )&&
    Array.isArray(manifest.assets)&&
    manifest.assets.length<=maxAssets,
    'Invalid mobile update manifest'
  );

  for(const item of [
    manifest.launchAsset,
    ...manifest.assets
  ]){
    requireValue(
      item&&
      /^[A-Za-z0-9_-]{43}$/.test(item.hash)&&
      /^[a-f0-9]{32}$/.test(item.key)&&
      typeof item.contentType==='string'&&
      typeof item.url==='string'&&
      item.url.startsWith(
        origin+prefix+'/assets/'
      ),
      'Invalid manifest asset'
    );

    const filename=item.url.slice(
      (origin+prefix+'/assets/').length
    );

    requireValue(
      assetPattern.test(filename)&&
      Buffer.from(item.hash,'base64url')
        .toString('hex')===filename.split('.')[0],
      'Manifest asset identity mismatch'
    );
  }

  return manifest;
}


function validatePublication(record,platform,runtime){
  if(record?.type!=='rollBackToEmbedded')
    return validateManifest(record,platform,runtime);

  const identity=record.extra?.xcenterPublication;

  requireValue(
    identity&&
    uuidPattern.test(identity.id)&&
    identity.platform===platform&&
    identity.runtimeVersion===runtime&&
    /^[a-f0-9]{40}$/.test(identity.revision)&&
    Number.isFinite(
      Date.parse(record.parameters?.commitTime)
    ),
    'Invalid mobile rollback directive'
  );

  return {
    id:identity.id,
    createdAt:record.parameters.commitTime,
    rollback:true
  };
}

async function syncDirectory(path){
  const handle=await open(path,constants.O_RDONLY);

  try{
    await handle.sync();
  }finally{
    await handle.close();
  }
}

async function ensurePublicDirectory(path){
  try{
    await mkdir(path,{mode:0o755});
  }catch(error){
    if(error.code!=='EEXIST')throw error;
  }

  const info=await lstat(path);

  requireValue(
    info.isDirectory()&&!info.isSymbolicLink(),
    'Invalid publication directory'
  );

  await chmod(path,0o755);
  await syncDirectory(dirname(path));
}

async function writeDurable(path,bytes){
  const handle=await open(path,'wx',0o600);

  try{
    await handle.writeFile(bytes);
    await handle.chmod(0o644);
    await handle.sync();
  }finally{
    await handle.close();
  }
}

async function writeImmutable(path,bytes){
  const parent=dirname(path);

  const temporary=join(
    parent,'.asset-'+randomUUID()
  );

  try{
    await writeDurable(temporary,bytes);

    try{
      await link(temporary,path);
    }catch(error){
      if(error.code!=='EEXIST')throw error;

      const existing=await readBounded(
        parent,basename(path),maxAssetBytes
      );

      requireValue(
        existing.equals(bytes),
        'Immutable update asset conflict'
      );
    }

    await syncDirectory(parent);

  }finally{
    await rm(temporary,{force:true});
  }
}

async function readReleaseHistory(
  root,platform,runtime,key
){
  const entries=await readdir(
    root,{withFileTypes:true}
  );

  requireValue(
    entries.length<=4096,
    'Mobile release history exceeds limit'
  );

  const timestamps=new Set();

  let newest=-Infinity;

  for(const entry of entries){
    if(!uuidPattern.test(entry.name))continue;

    requireValue(
      entry.isDirectory()&&!entry.isSymbolicLink(),
      'Invalid release history entry'
    );

    const bytes=await readBounded(
      root,
      entry.name+'/manifest.json',
      maxManifestBytes
    );

    const signature=await readBounded(
      root,
      entry.name+'/manifest.sig',
      16384
    );

    requireValue(
      verify('RSA-SHA256',bytes,key,signature),
      'Invalid historical release signature'
    );

    const manifest=validatePublication(
      JSON.parse(bytes),platform,runtime
    );

    requireValue(
      manifest.id===entry.name,
      'Historical release identity mismatch'
    );

    const timestamp=Date.parse(manifest.createdAt);

    requireValue(
      !timestamps.has(timestamp),
      'Conflicting historical release timestamp'
    );

    timestamps.add(timestamp);

    newest=Math.max(newest,timestamp);
  }

  return newest;
}

export async function publishMobileUpdate({
  root,
  exportRoot,
  platform,
  runtime,
  revision,
  certificate,
  privateKey,
  expoClient,
  rollbackToEmbedded=false,
  createdAt=new Date().toISOString()
}){
  requireValue(
    platforms.has(platform)&&
    runtimePattern.test(runtime)&&
    /^[a-f0-9]{40}$/.test(revision)&&
    Number.isFinite(Date.parse(createdAt)),
    'Invalid platform, runtime or release identity'
  );

  const cert=trustedCertificate(certificate);

  const key=createPrivateKey(privateKey);

  requireValue(
    createPublicKey(key).export({
      format:'der',type:'spki'
    }).equals(
      cert.publicKey.export({
        format:'der',type:'spki'
      })
    ),
    'Mobile signing key does not match certificate'
  );

  requireValue(
    typeof rollbackToEmbedded==='boolean',
    'Invalid publication mode'
  );

  const source=rollbackToEmbedded
    ?null
    :await realpath(exportRoot);

  await mkdir(root,{
    recursive:true,
    mode:0o755
  });

  const rootInfo=await lstat(root);

  requireValue(
    rootInfo.isDirectory()&&
    !rootInfo.isSymbolicLink(),
    'Invalid publication root'
  );

  root=await realpath(root);

  let selected;

  if(!rollbackToEmbedded){
    requireValue(
      root!==source&&
      !root.startsWith(source+sep)&&
      !source.startsWith(root+sep),
      'Publication and export roots overlap'
    );

    const metadata=JSON.parse(
      await readBounded(
        source,'metadata.json',maxManifestBytes
      )
    );

    selected=metadata.fileMetadata?.[platform];

    requireValue(
      selected&&
      typeof selected.bundle==='string'&&
      Array.isArray(selected.assets)&&
      selected.assets.length<=maxAssets,
      'Unsupported Expo export metadata'
    );
  }

  const assetsRoot=join(root,'assets');

  const runtimeRoot=join(
    root,'runtimes',platform,runtime
  );

  await ensurePublicDirectory(root);
  await ensurePublicDirectory(assetsRoot);
  await ensurePublicDirectory(join(root,'runtimes'));
  await ensurePublicDirectory(
    join(root,'runtimes',platform)
  );
  await ensurePublicDirectory(runtimeRoot);

  const lock=join(runtimeRoot,'.publication-lock');

  await mkdir(lock,{mode:0o700});

  let stage;

  try{
    const highWater=await readReleaseHistory(
      runtimeRoot,platform,runtime,cert.publicKey
    );

    requireValue(
      Date.parse(createdAt)>highWater,
      'Publication timestamp must advance'
    );

    let current=null;

    try{
      const currentId=(
        await readBounded(
          runtimeRoot,'current',128
        )
      ).toString('utf8').trim();

      requireValue(
        uuidPattern.test(currentId),
        'Invalid current update identity'
      );

      const old=await readBounded(
        runtimeRoot,
        currentId+'/manifest.json',
        maxManifestBytes
      );

      const signature=await readBounded(
        runtimeRoot,
        currentId+'/manifest.sig',
        16384
      );

      requireValue(
        verify(
          'RSA-SHA256',old,cert.publicKey,signature
        ),
        'Current update signature is invalid'
      );

      current=validatePublication(
        JSON.parse(old),platform,runtime
      );

      requireValue(
        current.id===currentId,
        'Current update identity mismatch'
      );

      requireValue(
        Date.parse(createdAt)>
          Date.parse(current.createdAt),
        'Publication timestamp must advance'
      );

    }catch(error){
      if(error.code!=='ENOENT')throw error;

      // A dangling pointer is not a new publication.
      try{
        await lstat(join(runtimeRoot,'current'));
        throw new Error('Dangling current update');
      }catch(inner){
        if(inner.code!=='ENOENT')throw inner;
      }
    }

    let total=0;

    async function prepareAsset(path,extension,launch){
      requireValue(
        /^[a-z0-9]{1,12}$/.test(extension),
        'Invalid exported asset extension'
      );

      const bytes=await readBounded(
        source,path,maxAssetBytes
      );

      total+=bytes.length;

      requireValue(
        total<=maxUpdateBytes,
        'Mobile update exceeds total size limit'
      );

      const item=manifestAsset(
        bytes,extension,launch
      );

      const filename=item.url.split('/').at(-1);

      await writeImmutable(
        join(assetsRoot,filename),bytes
      );

      return item;
    }

    const assets=[];
    let record;

    if(rollbackToEmbedded){
      requireValue(
        current!==null,
        'Cannot roll back a runtime with no publication'
      );

      record={
        type:'rollBackToEmbedded',
        parameters:{
          commitTime:createdAt
        },
        extra:{
          xcenterPublication:{
            id:randomUUID(),
            platform,
            runtimeVersion:runtime,
            revision
          }
        }
      };
    }else{
      const launchAsset=await prepareAsset(
        selected.bundle,'bundle',true
      );


      const keys=new Map();

      for(const entry of selected.assets){
        const asset=await prepareAsset(
          entry.path,
          String(entry.ext)
            .replace(/^\./,'')
            .toLowerCase(),
          false
        );

        if(keys.has(asset.key)){
          requireValue(
            keys.get(asset.key).hash===asset.hash,
            'Export contains conflicting asset keys'
          );
          continue;
        }

        keys.set(asset.key,asset);
        assets.push(asset);
      }

      record=validateManifest({
        id:randomUUID(),
        createdAt,
        runtimeVersion:runtime,
        launchAsset,
        assets,
        metadata:{
          platform,
          revision
        },
        extra:{
          expoClient
        }
      },platform,runtime);

    }

    const manifest=validatePublication(
      record,platform,runtime
    );

    const bytes=Buffer.from(
      JSON.stringify(record)
    );

    requireValue(
      bytes.length<=maxManifestBytes,
      'Mobile manifest exceeds size limit'
    );

    const signature=sign(
      'RSA-SHA256',bytes,key
    );

    requireValue(
      verify(
        'RSA-SHA256',
        bytes,
        cert.publicKey,
        signature
      ),
      'Generated mobile signature is invalid'
    );

    stage=await mkdtemp(
      join(runtimeRoot,'.pending-')
    );

    await writeDurable(
      join(stage,'manifest.json'),bytes
    );

    await writeDurable(
      join(stage,'manifest.sig'),signature
    );

    // mkdtemp creates a private directory.
    // The finalized public release must be readable
    // by the unprivileged delivery service.
    await chmod(stage,0o755);
    await syncDirectory(stage);

    await rename(
      stage,join(runtimeRoot,manifest.id)
    );

    stage=null;
    await syncDirectory(runtimeRoot);

    const pointer=join(
      runtimeRoot,'.current-'+randomUUID()
    );

    await writeDurable(
      pointer,manifest.id+'\n'
    );

    await rename(
      pointer,join(runtimeRoot,'current')
    );

    await syncDirectory(runtimeRoot);

    return {
      id:manifest.id,
      platform,
      runtimeVersion:runtime,
      revision,
      assets:assets.length,
      bytes:total,
      createdAt,
      rollback:rollbackToEmbedded
    };

  }finally{
    if(stage)
      await rm(stage,{
        recursive:true,force:true
      });

    await rm(lock,{recursive:true,force:true});
  }
}

export function mobileUpdateNamespace(path){
  return path===prefix||
    path.startsWith(prefix+'/');
}

export function createMobileUpdateRoutes({
  root,
  certificate,
  maximumConcurrent=8
}={}){
  const key=certificate
    ?trustedCertificate(certificate).publicKey
    :null;

  let concurrent=0;

  return async function handle(req,res){
    const headers={
      'Cache-Control':'private, no-store, no-transform',
      'X-Content-Type-Options':'nosniff',
      'X-Frame-Options':'DENY',
      'Content-Security-Policy':"sandbox; default-src 'none'"
    };

    const answer=(status,extra={},body)=>
      res.writeHead(status,{
        ...headers,...extra
      }).end(body);

    if(!root||!key)return answer(404);

    if(!['GET','HEAD'].includes(req.method))
      return answer(405,{Allow:'GET, HEAD'});

    if(req.url.includes('?')||
       req.url.includes('#')||
       req.url.includes('%'))
      return answer(404);

    if(concurrent>=maximumConcurrent)
      return answer(503,{'Retry-After':'1'});

    concurrent++;

    let file;
    let workFinished=false;
    let responseFinished=false;
    let released=false;

    function releaseAdmission(){
      if(
        released||
        !workFinished||
        !responseFinished
      )return;

      released=true;

      res.removeListener('finish',finishResponse);
      res.removeListener('close',finishResponse);

      concurrent--;
    }

    function finishResponse(){
      responseFinished=true;
      releaseAdmission();
    }

    res.once('finish',finishResponse);
    res.once('close',finishResponse);

    try{
      if(req.url===prefix+'/manifest'){
        if(req.method!=='GET')
          return answer(405,{Allow:'GET'});

        const protocol={
          'expo-protocol-version':'1',
          'expo-sfv-version':'0',
          Vary:'Accept, Expo-Platform, Expo-Runtime-Version, Expo-Channel-Name'
        };

        if(req.headers['expo-protocol-version']!=='1')
          return answer(406,protocol);

        const platform=req.headers['expo-platform'];

        const runtime=req.headers['expo-runtime-version'];

        if(!platforms.has(platform)||
           typeof runtime!=='string'||
           !runtimePattern.test(runtime))
          return answer(400,protocol);

        // Always return a signed manifest.
        // Never allow unsigned fallback.
        if(typeof req.headers['expo-expect-signature']!=='string')
          return answer(400,protocol);

        // Existing binaries use the stable feed without a channel header.
        // Never answer a request for another channel with the stable update.
        if((req.headers['expo-channel-name']??'stable')!=='stable')
          return answer(204,protocol);

        const accept=String(
          req.headers.accept||'*/*'
        ).toLowerCase();

        const multipart=accept.includes('multipart/mixed');

        const expoJson=accept.includes('application/expo+json');

        const json=accept.includes('application/json')||
          accept.includes('*/*');

        if(!multipart&&!expoJson&&!json)
          return answer(406,protocol);

        const path='runtimes/'+platform+'/'+runtime;

        let id;

        try{
          id=(
            await readBounded(
              root,path+'/current',128
            )
          ).toString('utf8').trim();

        }catch(error){
          if(error.code==='ENOENT')
            return answer(204,protocol);

          throw error;
        }

        requireValue(
          uuidPattern.test(id),
          'Invalid update pointer'
        );

        const manifestBytes=await readBounded(
          root,path+'/'+id+'/manifest.json',
          maxManifestBytes
        );

        const signature=await readBounded(
          root,path+'/'+id+'/manifest.sig',
          16384
        );

        requireValue(
          verify(
            'RSA-SHA256',
            manifestBytes,
            key,
            signature
          ),
          'Invalid published manifest signature'
        );

        const manifest=validatePublication(
          JSON.parse(manifestBytes),
          platform,
          runtime
        );

        requireValue(
          manifest.id===id,
          'Manifest pointer identity mismatch'
        );

        if(manifest.rollback){
          if(!multipart)
            return answer(406,protocol);

          const embedded=req.headers[
            'expo-embedded-update-id'
          ];

          const current=req.headers[
            'expo-current-update-id'
          ];

          if(
            typeof embedded!=='string'||
            !uuidPattern.test(embedded.toLowerCase())
          )return answer(400,protocol);

          if(
            typeof current==='string'&&
            current.toLowerCase()===embedded.toLowerCase()
          )return answer(204,protocol);

        }else if(
          typeof req.headers['expo-current-update-id']==='string'&&
          req.headers['expo-current-update-id'].toLowerCase()===id
        ){
          return answer(204,protocol);
        }

        if(multipart){
          const boundary='xid-'+randomUUID();

          const body=Buffer.concat([
            Buffer.from(
              '--'+boundary+'\r\n'+
              'Content-Disposition: form-data; name="'+
              (manifest.rollback?'directive':'manifest')+'"\r\n'+
              'Content-Type: application/json\r\n'+
              'expo-signature: '+signatureHeader(signature)+
              '\r\n\r\n'
            ),
            manifestBytes,
            Buffer.from(
              '\r\n--'+boundary+'--\r\n'
            )
          ]);

          return answer(200,{
            ...protocol,
            'Content-Type':
              'multipart/mixed; boundary='+boundary,
            'Content-Length':body.length
          },body);
        }

        return answer(200,{
          ...protocol,
          'Content-Type':expoJson
            ?'application/expo+json'
            :'application/json',
          'Content-Length':manifestBytes.length,
          'expo-signature':signatureHeader(signature)
        },manifestBytes);
      }

      const match=
        /^\/mobile-updates\/assets\/([^/]+)$/
          .exec(req.url);

      if(!match||!assetPattern.test(match[1]))
        return answer(404);

      const name=match[1];

      file=await safeFile(
        root,'assets/'+name,maxAssetBytes
      );

      await verifyAssetIntegrity(
        file,name.split('.')[0]
      );

      if(res.destroyed)return;

      res.writeHead(200,{
        ...headers,
        'Cache-Control':
          'public, max-age=31536000, immutable, no-transform',
        'Content-Type':contentType(
          name.split('.').at(-1)
        ),
        'Content-Length':file.size
      });

      if(req.method==='HEAD'){
        res.end();
        return;
      }

      // Streaming avoids loading every concurrent
      // large asset into server memory.
      await pipeline(
        file.handle.createReadStream({
          autoClose:false,
          start:0
        }),
        res
      );

    }catch(error){
      if(!res.headersSent&&!res.destroyed){
        answer(
          error.code==='ENOENT'?404:503,
          error.code==='ENOENT'
            ?{}:{'Retry-After':'1'}
        );
      }else if(!res.destroyed){
        res.destroy();
      }

    }finally{
      if(file)
        await file.handle.close().catch(()=>{});

      workFinished=true;

      if(res.destroyed||res.writableFinished)
        responseFinished=true;

      releaseAdmission();
    }
  };
}
