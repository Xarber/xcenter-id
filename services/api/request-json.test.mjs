// SPDX-License-Identifier: AGPL-3.0-only
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {test} from 'node:test';
import {HttpError,readJson} from './request-json.mjs';
import {readJson as legacyRead} from './server.mjs';

function request(parts,type='application/json'){
  const req=Readable.from(parts.map(value=>Buffer.from(value)));
  req.headers={'content-type':type};
  return req;
}

test('the public API and native vault share a single bounded JSON reader',async()=>{
  assert.equal(legacyRead,readJson);
  const input='{"task":"📌"}';
  const bytes=Buffer.from(input);
  const req=request([bytes.subarray(0,10),bytes.subarray(10)],'Application/JSON; charset=utf-8');
  assert.deepEqual(await legacyRead(req,bytes.length),{task:'📌'});
  const tooBig=request([bytes.subarray(0,10),bytes.subarray(10)]);
  await assert.rejects(readJson(tooBig,bytes.length-1),
    err=>err instanceof HttpError&&err.status===413&&err.message==='payload_too_large');
  assert.deepEqual(await readJson(request(['{',' '.repeat(8190),'}'])),{});
  await assert.rejects(readJson(request(['{',' '.repeat(8191),'}'])),{status:413});
});

test('the request reader rejects invalid types and non-object JSON with the original status',async()=>{
  for(const type of ['','text/plain','application/jsonp']){
    await assert.rejects(readJson(request(['{}'],type)),{status:415,message:'expected_json'});
  }
  for(const json of ['', '{', '[]','null','"task"', '1']){
    await assert.rejects(readJson(request([json])),{status:400,message:'invalid_json'});
  }
});
