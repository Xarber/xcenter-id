// SPDX-License-Identifier: AGPL-3.0-only
import {createServer} from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';

export async function openProviderBroker(domain) {
  const credential = randomBytes(32).toString('base64url');
  const expected = Buffer.from('Bearer ' + credential);
  const lifetime = new AbortController();
  const server = createServer(async (req,res) => {
    const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
    const json = (status, data) => res.writeHead(status, {...headers,'Content-Type':'application/json'}).end(JSON.stringify(data));
    const supplied = Buffer.from(req.headers.authorization ?? '');
    if (req.headers.host !== '127.0.0.1:' + server.address()?.port || req.headers.origin ||
        supplied.length !== expected.length || !timingSafeEqual(supplied,expected)) return json(401,{});
    if (!req.url?.startsWith('/')) return json(400,{});
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const signal = AbortSignal.any([controller.signal,lifetime.signal]);
    try {
      const url = new URL(req.url,'http://127.0.0.1');
      if (url.origin !== 'http://127.0.0.1') return json(400,{});
      const id = url.searchParams.get('id') ?? '';
      if (!id || id.length > 315) return json(400,{});
      if (req.method !== 'GET') {
        const version = url.searchParams.get('version');
        const metadata = url.searchParams.get('metadata');
        const name = url.searchParams.get('name');
        const parent = url.searchParams.get('parent');
        const size = Number(req.headers['content-length'] ?? 0);
        if (!Number.isSafeInteger(size) || size < 0 || req.headers['transfer-encoding']) return json(411,{});
        if (req.method === 'POST' && url.pathname === '/create') {
          return json(200,await domain.create(id,name,url.searchParams.get('directory') === '1',req,size,signal));
        }
        if (req.method === 'PUT' && url.pathname === '/content') {
          return json(200,await domain.replace(id,version,metadata,req,size,signal));
        }
        if (req.method === 'PATCH' && url.pathname === '/item') {
          return json(200,await domain.move(id,version,metadata,parent,name,signal));
        }
        if (req.method === 'DELETE' && url.pathname === '/item') {
          await domain.remove(id,version,metadata,signal);
          return json(200,{});
        }
        return json(405,{});
      }
      switch (url.pathname) {
        case '/snapshot': return json(200,await domain.snapshot(id,signal));
        case '/changes': return json(200,await domain.changes(id,url.searchParams.get('anchor'),signal));
        case '/item': return json(200,await domain.item(id,signal));
        case '/content': {
          const content = await domain.download(id,url.searchParams.get('version'),signal);
          res.writeHead(200,{...headers,'Content-Type':'application/octet-stream',
            ...(content.headers.has('content-length') ? {'Content-Length':content.headers.get('content-length')} : {})});
          if (content.body) await pipeline(Readable.fromWeb(content.body),res,{signal});
          else res.end();
          return;
        }
        default: return json(404,{});
      }
    } catch (error) {
      if (res.destroyed || res.headersSent) { res.destroy(); return; }
      return json(Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 503,{});
    }
  });
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(0,'127.0.0.1',() => {
      server.removeListener('error',reject);
      resolve();
    });
  });
  return {
    port:server.address().port,
    credential,
    close() {
      lifetime.abort();
      domain.close();
      server.close();
      server.closeAllConnections();
    },
  };
}
