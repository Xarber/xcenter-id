import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer, request} from 'node:http';
import test from 'node:test';
import {finderHandler} from './finder.mjs';
import {desktopNavigation, externalNavigation} from './navigation.mjs';

test('desktop content stays on the exact HTTPS issuer', () => {
  assert.equal(desktopNavigation('https://id.xcenter.it/device?code=123456'), true);
  for (const url of ['https://id.xcenter.it.example/', 'https://id.xcenter.it@elsewhere.example/',
    'https://guest@id.xcenter.it/', 'http://id.xcenter.it/', 'https://id.xcenter.it:444/', 'file:///tmp/test']) {
    assert.equal(desktopNavigation(url), false);
  }
  assert.equal(externalNavigation('https://example.net/'), 'https://example.net/');
  assert.equal(externalNavigation('mailto:hello@example.net'), 'mailto:hello@example.net');
  assert.ok(externalNavigation('mailto:hello@example.net?body=Code%0A123'));
  for (const url of ['mailto:hello@example.net?subject=a%0ab', 'javascript:1', 'file:///tmp/test', 'xid://action']) {
    assert.equal(externalNavigation(url), null);
  }
});

test('Finder accepts only authenticated local reads and conceals protected folders', async t => {
  const folder = {id: '11111111-1111-1111-1111-111111111111', name: 'Private', secure: true};
  const file = {id: '22222222-2222-2222-2222-222222222222', name: 'File & photo.txt', size: 6};
  const requests = [];
  const server = createServer(finderHandler({
    password: 'synthetic-only',
    list: async id => { requests.push(id); return {folders: [folder], files: [file]}; },
    download: async id => { assert.equal(id, file.id); return new Response('sample'); },
  })).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  const authorization = 'Basic ' + Buffer.from('xcenter:synthetic-only').toString('base64');
  const get = (path, method, headers = {}) => fetch(base + path, {method, headers: {authorization, ...headers}});
  assert.equal((await fetch(base, {method: 'PROPFIND', headers: {Depth: '1'}})).status, 401);
  assert.equal((await get('/', 'PROPFIND', {Depth: '1', Origin: 'https://external.example'})).status, 403);
  const wrongHost = request(base, {method: 'PROPFIND', headers: {authorization, Depth: '1', Host: 'external.example'}});
  wrongHost.end();
  const [rejected] = await once(wrongHost, 'response');
  rejected.resume();
  assert.equal(rejected.statusCode, 403);
  assert.deepEqual(requests, []);
  assert.equal((await get('/', 'OPTIONS')).headers.get('dav'), '1');
  const response = await get('/', 'PROPFIND', {Depth: '1'});
  assert.equal(response.status, 207);
  const xml = await response.text();
  assert.match(xml, /File &amp; photo\.txt/);
  assert.doesNotMatch(xml, /Private/);
  assert.equal((await get('/Private/', 'PROPFIND', {Depth: '0'})).status, 404);
  assert.equal((await get('/File%20%26%20photo.txt', 'DELETE')).status, 405);
  const content = await get('/File%20%26%20photo.txt', 'GET', {Range: 'bytes=1-3'});
  assert.equal(content.status, 206);
  assert.equal(await content.text(), 'amp');
  assert.equal((await get('/File%20%26%20photo.txt', 'HEAD')).headers.get('content-length'), '6');
});
