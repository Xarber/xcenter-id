import test from 'node:test';
import assert from 'node:assert/strict';
import {openFinderClient} from './finder-client.mjs';

const chunkSize=512*1024;

async function* fragments(bytes){
  const step=91*1024;

  for(let offset=0;offset<bytes.length;offset+=step){
    yield bytes.subarray(offset,offset+step);
  }
}

function fixture({advertise=true,badOffset=false}={}){
  const expectedId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const submitted=[];
  const requestSizes=[];

  let total=0;
  let declaredSize=0;
  let cancelled=false;
  let committed=false;

  const response=(body,status=200)=>
    Response.json(body,{status});

  const request=async(path,options={})=>{
    if(path==='/account/files/finder'){
      return response({token:'fixture-mount',ok:true});
    }

    assert.equal(options.mount,'fixture-mount');

    if(
      path==='/account/files/uploads'&&
      options.method==='POST'
    ){
      declaredSize=options.body.size;

      return response({
        id:expectedId,
        chunkSize,
        ...(advertise?{maxBatchChunks:4}:{})
      },201);
    }

    assert.equal(
      path,
      '/account/files/uploads/'+expectedId
    );

    if(options.method==='PUT'){
      const chunks=options.body.chunks??[options.body];

      assert.ok(chunks.length>=1);
      assert.ok(chunks.length<=(advertise?4:1));

      assert.ok(
        Buffer.byteLength(JSON.stringify(options.body))
          <3*1024*1024
      );

      requestSizes.push(chunks.length);

      for(const chunk of chunks){
        assert.equal(chunk.position,total);

        const bytes=Buffer.from(
          chunk.content,'base64'
        );

        assert.equal(
          bytes.length,
          Math.min(chunkSize,declaredSize-total)
        );

        submitted.push(bytes);
        total+=bytes.length;
      }

      return response({
        received:badOffset?total-1:total
      });
    }

    if(options.method==='DELETE'){
      cancelled=true;

      return response({ok:true});
    }

    assert.equal(options.method,'POST');
    assert.equal(total,declaredSize);

    committed=true;

    return response({id:expectedId},201);
  };

  return {
    request,
    expectedId,
    submitted,
    requestSizes,
    get cancelled(){return cancelled;},
    get committed(){return committed;}
  };
}

for(const advertise of [true,false]){
  test(
    'Finder '+(advertise?'batched':'legacy')+
      ' upload preserves bytes and offsets',
    async()=>{
      const f=fixture({advertise});
      const client=await openFinderClient(f.request,{});

      const bytes=Buffer.alloc(
        chunkSize*9+17
      );

      for(let i=0;i<bytes.length;i++)
        bytes[i]=i%251;

      const result=await client.write.put(
        null,
        'fixture.bin',
        undefined,
        bytes.length,
        fragments(bytes)
      );

      assert.equal(result.id,f.expectedId);
      assert.deepEqual(
        Buffer.concat(f.submitted),bytes
      );

      assert.deepEqual(
        f.requestSizes,
        advertise
          ?[4,4,2]
          :Array(10).fill(1)
      );

      assert.equal(f.committed,true);
      assert.equal(f.cancelled,false);

      await client.close();
    }
  );
}

test(
  'Finder refuses incorrect server upload acknowledgements',
  async()=>{
    const f=fixture({badOffset:true});
    const client=await openFinderClient(f.request,{});

    const bytes=Buffer.alloc(chunkSize*4);

    await assert.rejects(
      client.write.put(
        null,
        'fixture.bin',
        undefined,
        bytes.length,
        fragments(bytes)
      ),
      {status:502}
    );

    assert.equal(f.committed,false);
    assert.equal(f.cancelled,true);

    await client.close();
  }
);

test(
  'Finder never commits an interrupted upload',
  async()=>{
    const f=fixture();
    const client=await openFinderClient(f.request,{});

    await assert.rejects(
      client.write.put(
        null,
        'fixture.bin',
        undefined,
        chunkSize*2,
        fragments(Buffer.alloc(chunkSize))
      ),
      {status:400}
    );

    assert.equal(f.committed,false);
    assert.equal(f.cancelled,true);

    await client.close();
  }
);

test(
  'Finder batching does not enable writes to app containers',
  async()=>{
    const f=fixture();
    const client=await openFinderClient(f.request,{});

    await assert.rejects(
      client.write.put(
        'app:xid-fixture',
        'fixture.bin',
        undefined,
        1,
        fragments(Buffer.alloc(1))
      ),
      {status:403}
    );

    assert.equal(f.committed,false);

    await client.close();
  }
);
