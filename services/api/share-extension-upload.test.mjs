import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {test} from 'node:test';
import {createAccountFiles} from './account-files.mjs';

test('share extension can upload but cannot access ordinary account operations',async t=>{
  const origin='https://id.example.test';

  const firstToken='a'.repeat(43);
  const secondToken='b'.repeat(43);

  const identities={
    [firstToken]:{
      owner:'first',
      hash:'first-session',
      expires:Date.now()+30*86400000
    },
    [secondToken]:{
      owner:'second',
      hash:'second-session',
      expires:Date.now()+30*86400000
    }
  };

  const disabled=new Set();

  const nativeCurrent=req=>{
    if(req.headers.cookie||
       req.headers.origin||
       req.headers['x-authnjs-native']!=='account-manager')
      return null;

    const identity=identities[
      req.headers.authorization?.slice(7)
    ];

    return identity&&!disabled.has(identity.hash)
      ?identity:null;
  };

  const accounts={
    current:req=>nativeCurrent(req),
    nativeCurrent,
    allowsMutation:req=>!!nativeCurrent(req),
    shareUploadSessionActive:(owner,hash)=>
      !disabled.has(hash)&&
      Object.values(identities).some(
        identity=>identity.owner===owner&&
          identity.hash===hash
      )
  };

  const handle=createAccountFiles({
    database:':memory:',
    key:randomBytes(32),
    accounts,
    origin
  });

  const server=createServer((req,res)=>{
    void handle(
      req,res,new URL(req.url,origin).pathname
    ).catch(error=>{
      if(!res.headersSent)res.writeHead(500);
      res.end();
      throw error;
    });
  }).listen(0,'127.0.0.1');

  await once(server,'listening');

  t.after(()=>new Promise(
    resolve=>server.close(resolve)
  ));

  const root='http://127.0.0.1:'+
    server.address().port+'/account/files';

  const prefix='/share-extension';

  const nativeHeaders=token=>({
    Authorization:'Bearer '+token,
    'X-AuthNJS-Native':'account-manager',
    'X-AuthNJS-Request':'account-consent',
    'X-AuthNJS-Device-Platform':'ios'
  });

  const shareHeaders=credential=>({
    'X-XID-Share-Upload':credential
  });

  const call=(path,headers,method='GET',body)=>
    fetch(root+path,{
      method,
      headers:{
        'Content-Type':'application/json',
        ...headers
      },
      ...(body===undefined?{}:{
        body:JSON.stringify(body)
      })
    });

  const native=(path,method='GET',body,token=firstToken)=>
    call(path,nativeHeaders(token),method,body);

  assert.equal(
    (await call(prefix+'/credential',{},'POST',{})).status,
    403
  );

  const folderResponse=await native(
    '/folders','POST',{name:'Destination'}
  );

  assert.equal(folderResponse.status,201);

  const folder=(await folderResponse.json()).id;

  const otherFolderResponse=await native(
    '/folders','POST',{name:'Other account'},secondToken
  );

  assert.equal(otherFolderResponse.status,201);

  const otherFolder=(await otherFolderResponse.json()).id;

  const provision=await native(
    prefix+'/credential','POST',{}
  );

  assert.equal(provision.status,200);

  const {credential,expires}=await provision.json();

  assert.match(credential,/^[A-Za-z0-9_-]{43}$/);
  assert.ok(expires>Date.now());

  const share=(path,method='GET',body)=>
    call(prefix+path,shareHeaders(credential),method,body);

  const listed=await share('/destinations');

  assert.equal(listed.status,200);

  assert.deepEqual(
    (await listed.json()).folders,
    [{
      id:folder,
      name:'Destination',
      parent:null,
      kind:null
    }]
  );

  const emptyLibrary=(await (await native('/folders','POST',{name:'Empty library',kind:'library'})).json()).id;
  const jpeg={name:'camera.jpg',header:Buffer.from([255,216,255,224,0,16,74,70,73,70,0,1]).toString('base64')};
  const ipa={name:'preview.ipa',header:Buffer.from('PK\x03\x04').toString('base64')};
  const pictures=await (await share('/destinations','POST',{files:[jpeg,jpeg,jpeg]})).json();
  assert.equal(pictures.selectionLabel,'3 pictures');
  assert.ok(pictures.folders.some(item=>item.id===emptyLibrary));
  const mixed=await (await share('/destinations','POST',{files:[jpeg,ipa]})).json();
  assert.equal(mixed.selectionLabel,'Mixed');
  assert.deepEqual(mixed.folders.map(item=>item.id),[folder]);

  const archive=Buffer.alloc(512*1024,255);
  archive.write('PK\x03\x04',0,'binary');
  for(const target of [null,emptyLibrary]){
    const started=await share('/uploads','POST',{name:'preview.ipa',size:archive.length,folder:target});
    assert.equal(started.status,201);
    const {id}=await started.json();
    const escaped=JSON.stringify({position:0,content:archive.toString('base64')}).replaceAll('/','\\/');
    const uploaded=await fetch(root+prefix+'/uploads/'+id,{
      method:'PUT',headers:{...shareHeaders(credential),'Content-Type':'application/json'},body:escaped
    });
    assert.equal(uploaded.status,200);
    assert.equal((await share('/uploads/'+id,'POST',{})).status,201);
    const original=await native('/'+id);
    assert.deepEqual(Buffer.from(await original.arrayBuffer()),archive);
  }
  const packages=await (await share('/destinations','POST',{files:[ipa]})).json();
  assert.equal(packages.selectionLabel,'1 app package');
  assert.ok(packages.folders.some(item=>item.id===emptyLibrary&&item.kind==='apps'));
  const photosAfterPackage=await (await share('/destinations','POST',{files:[jpeg]})).json();
  assert.ok(!photosAfterPackage.folders.some(item=>item.id===emptyLibrary));

  const renewed=await native(
    prefix+'/credential','POST',{credential}
  );

  assert.equal(renewed.status,200);

  const renewal=await renewed.json();
  assert.equal(renewal.credential,credential);
  assert.ok(renewal.expires>=expires);

  assert.equal(
    (await share('/uploads','POST',{
      name:'foreign.txt',size:4,folder:otherFolder
    })).status,
    404
  );

  assert.equal(
    (await share('/uploads','POST',{
      name:'oversized.bin',size:512*1024*1024+1,folder
    })).status,
    413
  );

  assert.equal(
    (await share('/uploads','POST',{
      name:'replace.txt',size:4,folder,replace:folder
    })).status,
    422
  );

  const started=await share('/uploads','POST',{
    name:'shared.txt',
    folder,
    size:4
  });

  assert.equal(started.status,201);

  const {id}=await started.json();

  assert.match(id,/^[a-f0-9-]{36}$/);

  assert.equal(
    (await share('/uploads/'+id,'POST',{})).status,
    409
  );

  assert.equal(
    (await native('/uploads/'+id)).status,
    404
  );

  const chunk={
    position:0,
    content:Buffer.from('test').toString('base64')
  };

  for(let i=0;i<2;i++){
    const response=await share('/uploads/'+id,'PUT',chunk);

    assert.equal(response.status,200);
    assert.equal((await response.json()).received,4);
  }

  const interrupted=await share('/uploads/'+id);

  assert.equal(interrupted.status,200);

  const resumed=await interrupted.json();

  assert.equal(resumed.id,id);
  assert.equal(resumed.size,4);
  assert.equal(resumed.received,4);
  assert.equal(resumed.committed,false);

  assert.ok(
    Number.isSafeInteger(resumed.chunkSize)&&
    resumed.chunkSize>0
  );

  const other=await native(
    prefix+'/credential','POST',{},secondToken
  );

  assert.equal(other.status,200);

  const otherCredential=(await other.json()).credential;

  assert.equal(
    (await call(
      prefix+'/uploads/'+id,
      shareHeaders(otherCredential)
    )).status,
    404
  );

  const committed=await share('/uploads/'+id,'POST',{});

  assert.equal(committed.status,201);

  assert.equal((await committed.json()).id,id);

  const confirmed=await share('/uploads/'+id);

  assert.equal(confirmed.status,200);

  const saved=await confirmed.json();

  assert.equal(saved.id,id);
  assert.equal(saved.size,4);
  assert.equal(saved.received,4);
  assert.equal(saved.committed,true);

  // Exact commit replay is idempotent.
  const repeated=await share('/uploads/'+id,'POST',{});

  assert.equal(repeated.status,200);
  assert.equal((await repeated.json()).id,id);


  // The actual saved file must exist and have exact bytes.
  const stored=await native('/'+id);

  assert.equal(stored.status,200);
  assert.equal(await stored.text(),'test');

  assert.equal(
    (await call('/'+id,shareHeaders(credential))).status,
    401
  );

  assert.equal(
    (await call(
      '/'+id,shareHeaders(credential),'DELETE',{}
    )).status,
    401
  );

  assert.equal(
    (await share('/uploads/'+id,'DELETE')).status,
    409
  );

  assert.equal((await native('/'+id)).status,200);

  assert.equal(
    (await call(
      prefix+'/destinations',
      {
        ...shareHeaders(credential),
        ...nativeHeaders(firstToken)
      }
    )).status,
    403
  );

  assert.equal(
    (await share('/destinations?unexpected=1')).status,
    403
  );

  // A protected destination remains unavailable to
  // the extension even if the main app unlocks it.

  const protectedResponse=await native(
    '/folders','POST',{
      name:'Protected fixture',
      secure:{method:'pin',pin:'473920'}
    }
  );

  assert.equal(
    protectedResponse.status,201,
    await protectedResponse.clone().text()
  );

  const protectedFolder=(await protectedResponse.json()).id;

  assert.equal(
    (await native('/secure/unlock','POST',{
      folder:protectedFolder,pin:'473920'
    })).status,
    200
  );

  const nestedResponse=await native(
    '/folders','POST',{
      name:'Nested fixture',
      folder:protectedFolder
    }
  );

  assert.equal(
    nestedResponse.status,201,
    await nestedResponse.clone().text()
  );

  const nested=(await nestedResponse.json()).id;

  const accessible=await (
    await share('/destinations')
  ).json();

  assert.ok(
    accessible.folders.every(
      entry=>entry.id!==protectedFolder&&entry.id!==nested
    )
  );

  for(const target of [protectedFolder,nested]){
    assert.equal(
      (await share('/uploads','POST',{
        folder:target,
        name:'blocked.txt',
        size:4
      })).status,
      404
    );
  }

  // An expired credential must not remain usable
  // merely because its parent session is still active.

  const realNow=Date.now;

  try{
    Date.now=()=>renewal.expires+1;

    assert.equal(
      (await share('/destinations')).status,
      401
    );

    assert.equal(
      (await share('/uploads','POST',{
        name:'expired.txt',size:4
      })).status,
      401
    );

  }finally{
    Date.now=realNow;
  }

  disabled.add('first-session');

  assert.equal(
    (await share('/destinations')).status,
    401
  );

  disabled.delete('first-session');

  const revoked=await native(
    prefix+'/credential','DELETE'
  );

  assert.equal(revoked.status,200);

  assert.equal(
    (await share('/destinations')).status,
    401
  );

  // Revoking authorization must not delete saved files.
  assert.equal((await native('/'+id)).status,200);

  assert.equal(
    (await call(
      prefix+'/destinations',
      shareHeaders(otherCredential)
    )).status,
    200
  );
});
