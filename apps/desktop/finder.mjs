import {spawn, execFile} from 'node:child_process';
import {randomBytes, timingSafeEqual} from 'node:crypto';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {promisify} from 'node:util';
import {issuer} from './navigation.mjs';

const run = promisify(execFile);
const sessionName = '__Host-authnjs';
const methods = 'OPTIONS, PROPFIND, HEAD, GET';
const fileId = /^[a-f0-9-]{36}$/;
const root = {directory: true, name: 'X-Center ID Files'};
const escape = text => String(text).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
})[character]);

function directoryEntries(listing) {
  const valid = entry => fileId.test(entry.id) && typeof entry.name === 'string'
    && !/[\/\\\x00-\x1f]/u.test(entry.name) && entry.name !== '.' && entry.name !== '..';
  const entries = [
    ...listing.folders.filter(entry => !entry.secure && valid(entry)).map(entry => ({...entry, directory: true})),
    ...listing.files.filter(valid).map(entry => ({...entry, directory: false})),
  ];
  const reserved = new Set(entries.map(entry => entry.name.normalize('NFC').toLowerCase()));
  const seen = new Set();
  return entries.map(entry => {
    const key = entry.name.normalize('NFC').toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      return entry;
    }
    let name = entry.name + ' (' + entry.id + ')';
    while (reserved.has(name.normalize('NFC').toLowerCase())) name += '_';
    reserved.add(name.normalize('NFC').toLowerCase());
    return {...entry, name};
  });
}

function propertyRow(entry, path) {
  const href = '/' + path.map(encodeURIComponent).join('/') + (entry.directory && path.length ? '/' : '');
  const created = new Date(entry.created || 0);
  return '<D:response><D:href>' + escape(href) + '</D:href><D:propstat><D:prop>' +
    '<D:displayname>' + escape(entry.name) + '</D:displayname>' +
    '<D:resourcetype>' + (entry.directory ? '<D:collection/>' : '') + '</D:resourcetype>' +
    '<D:creationdate>' + created.toISOString() + '</D:creationdate>' +
    '<D:getlastmodified>' + created.toUTCString() + '</D:getlastmodified>' +
    (entry.directory ? '' : '<D:getcontentlength>' + entry.size + '</D:getcontentlength>' +
      '<D:getcontenttype>application/octet-stream</D:getcontenttype>' +
      (entry.sha256 ? '<D:getetag>&quot;' + escape(entry.sha256) + '&quot;</D:getetag>' : '')) +
    '</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>';
}

function fileRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2]) || size <= 0) return false;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return Number.isSafeInteger(start) && start <= end ? {start, end} : false;
}

async function* ranged(chunks, {start, end}) {
  let offset = 0;
  for await (const chunk of chunks) {
    const length = chunk.byteLength;
    if (offset + length > start) yield chunk.subarray(Math.max(start - offset, 0), end + 1 - offset);
    offset += length;
    if (offset > end) break;
  }
}

export function finderHandler({password, list, download}) {
  const expected = Buffer.from('Basic ' + Buffer.from('xcenter:' + password).toString('base64'));
  return async (request, response) => {
    const send = (status, headers = {}, body) => response.writeHead(status, {'Cache-Control': 'no-store', ...headers}).end(body);
    if (request.headers.host !== '127.0.0.1:' + request.socket.localPort || request.headers.origin) return send(403);
    const authorization = Buffer.from(request.headers.authorization || '');
    if (authorization.length !== expected.length || !timingSafeEqual(authorization, expected)) {
      return send(401, {'WWW-Authenticate': 'Basic realm="X-Center ID Files"'});
    }
    if (request.method === 'OPTIONS') return send(200, {DAV: '1', Allow: methods, 'MS-Author-Via': 'DAV'});
    if (!methods.split(', ').includes(request.method)) return send(405, {Allow: methods});
    let path;
    try {
      if (!request.url.startsWith('/') || request.url.includes('?')) return send(404);
      path = request.url.split('/').filter(Boolean).map(decodeURIComponent);
      if (path.length > 9 || path.some(name => /[\/\\\x00-\x1f]/u.test(name) || name === '.' || name === '..')) return send(404);
    } catch {
      return send(404);
    }
    const controller = new AbortController();
    response.once('close', () => controller.abort());
    try {
      let entry = root;
      for (const name of path) {
        if (!entry.directory) return send(404);
        const children = await list(entry.id, controller.signal);
        entry = directoryEntries(children).find(child => child.name === name);
        if (!entry) return send(404);
      }
      if (request.method === 'PROPFIND') {
        request.resume();
        const depth = request.headers.depth;
        if (depth !== '0' && depth !== '1') return send(403);
        const children = depth === '1' && entry.directory ? directoryEntries(await list(entry.id, controller.signal)) : [];
        const xml = '<?xml version="1.0" encoding="utf-8"?><D:multistatus xmlns:D="DAV:">' +
          propertyRow(entry, path) + children.map(child => propertyRow(child, [...path, child.name])).join('') + '</D:multistatus>';
        return send(207, {'Content-Type': 'application/xml; charset=utf-8'}, xml);
      }
      if (entry.directory) return send(200);
      const range = fileRange(request.headers.range, entry.size);
      if (range === false) return send(416, {'Content-Range': 'bytes */' + entry.size});
      const headers = {'Content-Type': 'application/octet-stream', 'Content-Length': entry.size, 'Accept-Ranges': 'bytes'};
      if (range) {
        headers['Content-Length'] = range.end - range.start + 1;
        headers['Content-Range'] = 'bytes ' + range.start + '-' + range.end + '/' + entry.size;
      }
      if (request.method === 'HEAD') return send(range ? 206 : 200, headers);
      const upstream = await download(entry.id, controller.signal);
      const source = Readable.fromWeb(upstream.body);
      response.writeHead(range ? 206 : 200, {'Cache-Control': 'no-store', ...headers});
      await pipeline(range ? ranged(source, range) : source, response);
    } catch (error) {
      if (response.headersSent || response.destroyed) response.destroy();
      else send(error.status || 503);
    }
  };
}

export async function mountFinderVolume(url, password) {
  const process = spawn('/usr/bin/osascript', ['-'], {stdio: ['pipe', 'pipe', 'ignore']});
  process.stdout.setEncoding('utf8');
  let result = '';
  process.stdout.on('data', chunk => { result += chunk; });
  process.stdin.on('error', () => undefined);
  const completed = once(process, 'close');
  process.stdin.end('with timeout of 30 seconds\nset diskAlias to mount volume "' + url +
    '" as user name "xcenter" with password "' + password + '"\nPOSIX path of diskAlias\nend timeout\n');
  const [code] = await completed;
  if (code !== 0 || !result.trim().startsWith('/Volumes/')) throw new Error('Finder could not mount your account files.');
  return result.trim().replace(/\/$/, '');
}

export function createFinderIntegration(session, openPath) {
  let active;
  let mounting;
  const getCookie = async () => (await session.cookies.get({name: sessionName, url: issuer}))[0]?.value;
  async function disconnect() {
    const current = active;
    if (!current) return;
    active = undefined;
    current.server.close();
    current.server.closeAllConnections();
    if (current.volume) await run('/usr/sbin/diskutil', ['unmount', current.volume], {timeout: 5000})
      .catch(() => undefined);
  }

  session.cookies.on('changed', (_event, cookie) => {
    if (active && cookie.name === sessionName && cookie.domain === new URL(issuer).hostname) {
      void getCookie().then(value => {
        if (active && value !== active.cookie) return disconnect();
      }).catch(() => disconnect());
    }
  });

  async function start() {
    if (active?.volume) {
      const wasMounted = await openPath(active.volume);
      if (!wasMounted) return;
      await disconnect();
    }
    const cookie = await getCookie();
    if (!cookie || !/^[A-Za-z0-9._~-]+$/.test(cookie)) throw new Error('Sign in to X-Center ID before connecting Finder.');
    const password = randomBytes(32).toString('base64url');
    async function request(path, signal) {
      if (await getCookie() !== cookie) throw Object.assign(new Error('Account changed'), {status: 401});
      const response = await fetch(issuer + path, {redirect: 'error', signal, headers: {Cookie: sessionName + '=' + cookie}});
      if (!response.ok) {
        await response.body?.cancel();
        throw Object.assign(new Error('Account files unavailable'), {status: response.status === 401 ? 401 : response.status === 404 ? 404 : 503});
      }
      return response;
    }
    async function list(id, signal) {
      const response = await request('/account/files?view=finder' + (id ? '&folder=' + id : ''), signal);
      const data = await response.json();
      if (data.finder !== true) throw new Error('Finder access is unavailable in this version.');
      return data;
    }
    await list(undefined, AbortSignal.timeout(10000));
    const server = createServer(finderHandler({
      password, list, download: (id, signal) => request('/account/files/' + id + '?view=finder', signal),
    }));
    const current = {server, cookie};
    active = current;
    server.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      if (active !== current) throw new Error('Your account changed while connecting Finder.');
      current.volume = await mountFinderVolume('http://127.0.0.1:' + server.address().port + '/', password);
      if (active !== current) {
        await run('/usr/sbin/diskutil', ['unmount', current.volume], {timeout: 5000}).catch(() => undefined);
        throw new Error('Your account changed while connecting Finder.');
      }
      if (await openPath(current.volume)) throw new Error('Finder could not open the mounted volume.');
    } catch (error) {
      if (active === current) await disconnect();
      throw error;
    }
  }

  return {mount: () => mounting ??= start().finally(() => { mounting = undefined; }), disconnect};
}
