import assert from 'node:assert/strict';
import test from 'node:test';
import {configureLyricsCatalog} from './lyrics-catalog.mjs';

const settings={
  XID_LYRICS_CATALOG_URL:'https://catalog.example.test/lyrics',
  XID_LYRICS_CATALOG_NAME:'Catalog fixture',
  XID_LYRICS_CATALOG_DISPLAY_APPROVED:'1',
  XID_LYRICS_CATALOG_TOKEN:'test-token'
};

test('licensed lyrics lookup shares only requested track tags and refuses unapproved providers',async()=>{
  let requests=0;
  const fetcher=async(url,request)=>{
    requests++;
    assert.equal(url.href,settings.XID_LYRICS_CATALOG_URL);
    assert.deepEqual(JSON.parse(request.body),{title:'Track',artist:'Artist'});
    assert.equal(request.redirect,'error');
    return Response.json({title:'track',artist:'Artist',format:'lrc',content:'[00:02.30]Test line'});
  };
  assert.equal(configureLyricsCatalog({...settings,XID_LYRICS_CATALOG_DISPLAY_APPROVED:'0'},fetcher),null);
  const catalog=configureLyricsCatalog(settings,fetcher);
  assert.equal(await catalog.lookup({title:'Track'}),null);
  assert.equal(requests,0);
  assert.deepEqual(await catalog.lookup({title:'Track',artist:'Artist',id:'file-id'}),{
    lines:[{start:2.3,text:'Test line'}],timing:'line',source:'catalog',provider:'Catalog fixture',
  });
  assert.equal(requests,1);
});

test('lyrics catalog rejects mismatched or oversized results',async()=>{
  const result={title:'Other track',artist:'Artist',format:'text',content:'Fixture'};
  const mismatch=configureLyricsCatalog(settings,async()=>Response.json(result));
  assert.equal(await mismatch.lookup({title:'Track',artist:'Artist'}),null);
  const oversized=configureLyricsCatalog(settings,async()=>new Response('x'.repeat(270000),{
    headers:{'content-type':'application/json'},
  }));
  await assert.rejects(oversized.lookup({title:'Track',artist:'Artist'}),/limit/);
});
