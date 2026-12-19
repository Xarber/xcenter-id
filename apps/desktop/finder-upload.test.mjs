import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {Readable} from 'node:stream';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import {finderHandler} from './finder.mjs';

test(
  'Finder provisional locks, chunked writes and library rejection',
  async t=>{
    const folders=[
      {id:randomUUID(),name:'Notes',kind:'notes'},
      {id:randomUUID(),name:'Music',kind:'music'},
      {id:randomUUID(),name:'Photos',kind:'photos'},
      {id:randomUUID(),name:'Regular',kind:'regular'}
    ];

    const stored=new Map(
      folders.map(folder=>[folder.id,[]])
    );

    let committed=0;
    let attempted=0;

    const server=createServer(finderHandler({
      password:'synthetic-fixture',

      list:async id=>id
        ?{
          folders:[],
          files:stored.get(id)??[]
        }
        :{folders,files:[]},

      download:async id=>{
        for(const files of stored.values()){
          const file=files.find(item=>item.id===id);

          if(file)return new Response(file.body);
        }

        return new Response('',{status:404});
      },

      write:{
        async put(folder,name,entry,size,stream){
          attempted++;

          const chunks=[];

          for await(const chunk of stream)
            chunks.push(Buffer.from(chunk));

          const body=Buffer.concat(chunks);

          assert.equal(body.length,size);

          const target=folders.find(
            item=>item.id===folder
          );

          // Mock backend policy. Actual server content
          // classification is outside this protocol test.
          if(target.kind==='photos'&&name.endsWith('.md'))
            throw Object.assign(
              new Error('Incompatible file type.'),
              {status:422}
            );

          assert.ok(size>0);
          assert.ok(!entry?.probe);

          const file={
            id:entry?.id??randomUUID(),
            name,
            size,
            body,
            revision:randomUUID()
          };

          stored.get(folder).push(file);

          committed++;

          return {id:file.id};
        }
      }
    }));

    server.listen(0,'127.0.0.1');
    await once(server,'listening');

    t.after(async()=>{
      server.closeAllConnections();

      await new Promise(
        resolve=>server.close(resolve)
      );
    });

    const base=
      'http://127.0.0.1:'+server.address().port;

    const authorization='Basic '+Buffer.from(
      'xcenter:synthetic-fixture'
    ).toString('base64');

    async function call(path,method,headers={},body){
      const response=await fetch(base+path,{
        method,
        headers:{
          authorization,
          ...headers
        },
        ...(body===undefined?{}:{body}),
        ...(body instanceof Readable?{duplex:'half'}:{})
      });

      return {
        status:response.status,
        headers:response.headers,
        text:await response.text()
      };
    }

    async function provisionalSequence(path){
      const before=committed;

      const initial=await call(
        path,'PUT',{},Buffer.alloc(0)
      );

      assert.equal(initial.status,201);
      assert.equal(committed,before);

      const firstLock=await call(
        path,'LOCK',{Depth:'0'}
      );

      assert.equal(firstLock.status,200);

      const token=firstLock.headers.get('lock-token');

      const unlock=await call(
        path,'UNLOCK',{'Lock-Token':token}
      );

      assert.equal(unlock.status,204);
      assert.equal(committed,before);

      const nextLock=await call(
        path,'LOCK',{Depth:'0'}
      );

      assert.equal(nextLock.status,200);

      return nextLock.headers.get('lock-token');
    }

    // Reproduce the actual failed Notes library copy.

    const notes='/Notes/test.md';

    const notesToken=await provisionalSequence(notes);

    const written=await call(
      notes,
      'PUT',
      {If:'('+notesToken+')'},
      Readable.from([
        Buffer.from('# Example\n'),
        Buffer.from('Test document.')
      ])
    );

    assert.equal(written.status,204);
    assert.equal(committed,1);

    assert.equal(
      (
        await call(
          notes,'UNLOCK',{'Lock-Token':notesToken}
        )
      ).status,
      204
    );

    const read=await call(notes,'GET');

    assert.equal(read.status,200);

    assert.equal(
      read.text,
      '# Example\nTest document.'
    );

    // Reproduce the Music library write sequence.

    const music='/Music/test.mp3';

    const musicToken=await provisionalSequence(music);

    const musicWrite=await call(
      music,'PUT',
      {If:'('+musicToken+')'},
      Readable.from([
        Buffer.from('ID3'),
        Buffer.from('Synthetic protocol fixture')
      ])
    );

    assert.equal(musicWrite.status,204);
    assert.equal(committed,2);

    assert.equal(
      (
        await call(
          music,'UNLOCK',{'Lock-Token':musicToken}
        )
      ).status,
      204
    );

    // An incompatible upload must fail and must not
    // leave a resource pretending to be committed.

    const bad='/Photos/rejected.md';

    const badToken=await provisionalSequence(bad);

    const rejected=await call(
      bad,'PUT',
      {If:'('+badToken+')'},
      Readable.from([
        Buffer.from('# Not a photo')
      ])
    );

    assert.equal(rejected.status,422);
    assert.equal(committed,2);

    assert.equal(
      (await call(bad,'HEAD')).status,
      404
    );

    assert.equal(
      (
        await call(
          bad,'UNLOCK',{'Lock-Token':badToken}
        )
      ).status,
      204
    );

    // Unknown-length ordinary folder upload.

    const regular=await call(
      '/Regular/example.md',
      'PUT',
      {},
      Readable.from([
        Buffer.from('Chunk one.'),
        Buffer.from('Chunk two.')
      ])
    );

    assert.equal(regular.status,201);
    assert.equal(committed,3);

    // AppleDouble metadata must stay local.

    const sidecar=await call(
      '/Regular/._example.md',
      'PUT',
      {},
      Readable.from([
        Buffer.from('Synthetic metadata')
      ])
    );

    assert.equal(sidecar.status,201);
    assert.equal(committed,3);

    assert.equal(attempted,4);

    // Duplicate an existing library file through COPY.

    const copied=await call(
      notes,
      'COPY',
      {
        Destination:base+'/Notes/duplicate.md',
        Overwrite:'F'
      }
    );

    assert.equal(copied.status,201);
    assert.equal(committed,4);

    const duplicate=await call(
      '/Notes/duplicate.md','GET'
    );

    assert.equal(duplicate.status,200);
    assert.equal(duplicate.text,read.text);

    const archive='/Regular/Test.library';
    const archiveLock=await provisionalSequence(archive);
    assert.equal((await call(archive,'PUT',{If:'('+archiveLock+')'},Buffer.from('fixture'))).status,204);
    assert.equal(committed,5);

    console.log(
      'Verified provisional writes, chunked upload, '+
      'library rejection, metadata isolation and duplication.'
    );
  }
);
