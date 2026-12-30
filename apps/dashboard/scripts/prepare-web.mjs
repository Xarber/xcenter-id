import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { authorizationEntry, interactionReturn, nativeReturn } from '../src/authorization-route.ts';

const root = process.argv[2] ?? 'dist';
const [release] = JSON.parse(await readFile(new URL('../src/release-history.json', import.meta.url), 'utf8'));
// Include small release notes in the signed file list without changing the
// manifest format understood by older desktop shells.
await mkdir(join(root,'assets'),{recursive:true});
await writeFile(join(root,'assets/xid-update.json'),JSON.stringify({
  version:release.version,features:release.features.slice(0,3),fixes:release.fixes.slice(0,1)
}));
const paths = (await readdir(root, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile())
  .map((entry) => join(entry.parentPath, entry.name).slice(root.length).replace(/^\/?/, '/'));
const assets = paths.filter((path) => path.startsWith('/_expo/') || path.startsWith('/assets/') ||
  path === '/manifest.webmanifest' || path === '/offline.html' || /^\/authnjs-[\w-]+\.(svg|png)$/.test(path)).sort();
const htmlPath = join(root, 'index.html');
const original = await readFile(htmlPath, 'utf8');
const revision = process.env.GITHUB_SHA ?? '';
if (revision && !/^[a-f0-9]{40}$/.test(revision)) throw Error('Invalid web revision');
const hashes = {};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
for (const path of assets) hashes[path] = sha256(await readFile(join(root, path.slice(1))));
// Display only static content while the app bundle is in flight. No query value
// becomes markup, and React takes over this same root when the bundle starts.
const authorizationBoot = `<script>
(()=>{
  const path=location.pathname;
  if(!${authorizationEntry}.test(path))return;
  const next=path==='/native-session'?path+location.search:new URLSearchParams(location.search).get('continue');
  if(!${interactionReturn}.test(next)&&!${nativeReturn}.test(next))return;
  const root=document.getElementById('root');
  const status=document.createElement('div');
  status.id='xc-authorization-boot';
  status.setAttribute('role','status');
  status.textContent='Loading authorization…';
  root.replaceChildren(status);
})();
</script>`;
const bootStyle = `<style>
#xc-authorization-boot{position:fixed;inset:0;display:grid;place-content:center;justify-items:center;gap:14px;background:radial-gradient(ellipse at 75% 8%,#202e4d,transparent 68%),linear-gradient(145deg,#11192d,#0c1325);color:#e3edff;font:500 1rem/1.5 system-ui}
#xc-authorization-boot::before{content:'';width:24px;height:24px;border:3px solid #e3edff44;border-top-color:currentColor;border-radius:50%}
@media(prefers-reduced-motion:no-preference){#xc-authorization-boot::before{animation:xc-auth-spin .85s linear infinite}}
@keyframes xc-auth-spin{to{transform:rotate(360deg)}}
</style>`;
const shell = sha256(JSON.stringify([original, hashes, revision, release.version, authorizationBoot, bootStyle])).slice(0, 20);
const head = `<meta name="xid-web-revision" content="${revision}"><meta name="xid-shell" content="${shell}">` + '<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/assets/branding/xcenter-id-icon.svg"><link rel="apple-touch-icon" href="/assets/branding/xcenter-id-192.png"><meta name="theme-color" content="#264eb5">';
const registration = "<script>if('serviceWorker' in navigator&&!navigator.userAgent.includes('XCenterIDDesktop/'))window.addEventListener('load',()=>navigator.serviceWorker.register('/service-worker.js',{updateViaCache:'none'}).catch(()=>{}));</script>";
if (!original.includes('</head>') || !original.includes('</body>')) throw new Error('Expo HTML template is missing');
const html = original
  .replace(/<style id="expo-reset">[\s\S]*?<\/style>/, '')
  .replace('initial-scale=1, shrink-to-fit=no', 'initial-scale=1, viewport-fit=cover')
  .replace('<div id="root"></div>', '<div id="root"></div>' + authorizationBoot)
  .replace('</head>', head + bootStyle + '</head>').replace('</body>', registration + '</body>');
await writeFile(htmlPath, html);
hashes['/'] = sha256(html);
const cache = 'authnjs-static-' + sha256(JSON.stringify(hashes)).slice(0, 20);
await writeFile(join(root, 'service-worker.js'), `
const CACHE = ${JSON.stringify(cache)};
const HASHES = ${JSON.stringify(hashes)};
const ASSETS = Object.keys(HASHES);
const VERSION = ${JSON.stringify({type:'xid-shell',shell,version:release.version,features:release.features.slice(0,3).map(([,title])=>title)})};
const ACCOUNT_PAGE = /^\\/(?:dashboard|profile|devices|security|apps|permissions|storage|files|friends|items|calendar|contacts|mail|mail-clients|settings|developer|admin|support|signin|signup)(?:\\/|$)/;
self.addEventListener('push',event=>event.waitUntil(self.registration.showNotification('X-Center ID',{
  body:'You have an account or tracked item update. Open your dashboard for details.',icon:'/assets/branding/xcenter-id-192.png'
})));
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/dashboard'));
});
// A failed or mixed-version fetch must never retire the working shell.
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    await cache.addAll(ASSETS.map(path => new Request(new URL(path, self.location.origin), {
      cache:'reload', credentials:'omit', redirect:'error'
    })));
    for (const path of ASSETS) {
      const response = await cache.match(path);
      if (!response?.ok) throw Error('Incomplete dashboard');
      const hash = new Uint8Array(await self.crypto.subtle.digest('SHA-256', await response.arrayBuffer()));
      if (Array.from(hash, byte => byte.toString(16).padStart(2,'0')).join('') !== HASHES[path])
        throw Error('Inconsistent dashboard');
    }
  } catch (error) {
    await caches.delete(CACHE);
    throw error;
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  // Existing tabs retain their in-memory work and can still load hashed chunks.
  const prior = (await caches.keys()).filter(key => key.startsWith('authnjs-static-') && key !== CACHE);
  if ((await self.clients.matchAll({type:'window',includeUncontrolled:true})).length) prior.pop();
  await Promise.all(prior.map(key => caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('message', event => {
  if (event.data?.type === 'xid-check-shell' && event.ports[0]) event.ports[0].postMessage(VERSION);
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Never wait on an unresponsive origin before painting an installed shell.
  // The account API independently revalidates the session and refreshes data.
  if (event.request.mode === 'navigate' && (
    ACCOUNT_PAGE.test(url.pathname) || url.pathname === '/' ||
    (url.pathname === '/offline-downloads' && !url.search) ||
    /^\\/(?:docs|changelog)(?:\\/|$)/.test(url.pathname)
  )) {
    const auth = /^\\/(?:signin|signup)(?:\\/|$)/.test(url.pathname) ||
      ['continue','addAccount','request'].some(key => url.searchParams.has(key)) ||
      (url.pathname === '/' && !!url.search);
    if (auth) return;
    event.respondWith((async () => {
      const cache = await caches.open(CACHE).catch(() => null);
      const shell = await cache?.match('/').catch(() => null);
      if (shell) return shell;
      try { return await fetch(event.request); }
      catch { return await cache?.match('/offline.html') ?? Response.error(); }
    })());
    return;
  }
  if (url.search) return;
  if (!ASSETS.includes(url.pathname)) {
    if (/^\\/(?:_expo|assets)\\/.*[a-f0-9]{32,}[^/]*$/.test(url.pathname)) {
      event.respondWith((async () => {
        for (const key of await caches.keys()) {
          if (!key.startsWith('authnjs-static-') || key === CACHE) continue;
          const previous = await caches.match(url.pathname, {cacheName:key});
          if (previous) return previous;
        }
        return fetch(event.request);
      })());
    }
    return;
  }
  event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(hit => hit || fetch(event.request)));
});
`);
