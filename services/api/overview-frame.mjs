// SPDX-License-Identifier: AGPL-3.0-only
// Only the issuer renders the account name. An eligible parent learns that
// the card is available, then gets a single-use selection on an actual tap.
const html=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function overviewFrame({username,group,choice,linked,receipt},origin,nonce){
  const literal=value=>JSON.stringify(value).replaceAll('<','\\u003c');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1"><title>X-Center ID account</title>
  <style nonce="${nonce}">
  :root{color-scheme:light dark;background:#e9f0ff;font:16px/1.35 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#14233b;--muted:#465977;--panel:#fff;--accent:#2456cc;--primary:white;--outline:#496de0}
  @media(prefers-color-scheme:dark){:root{background:#23355d;color:#f4f7ff;--muted:#c0cfea;--panel:#192438;--accent:#bad2ff;--primary:#112a57;--outline:#d8e6ff}}
  *{box-sizing:border-box}body{margin:0}main{display:grid;gap:15px;padding:4px}header{display:flex;align-items:center;gap:12px}
  .avatar{display:grid;place-items:center;flex:none;width:50px;height:50px;border-radius:50%;background:var(--panel);color:var(--accent);font-size:21px;font-weight:650}
  h1,p{margin:0;overflow-wrap:anywhere}h1{font-size:1.16rem;font-weight:660;letter-spacing:-.02em}p{font-size:.875rem;color:var(--muted);margin-top:2px}
  footer{display:flex;gap:8px;flex-wrap:wrap}button{flex:auto;border:0;border-radius:13px;font:inherit;font-weight:600;letter-spacing:-.01em;min-height:45px;padding:9px 13px;font-size:.94rem;color:var(--accent);background:var(--panel);cursor:pointer}
  button:first-child{color:var(--primary);background:var(--accent)}
  button:focus-visible{outline:2px solid var(--outline);outline-offset:2px}
  @media(prefers-reduced-motion:no-preference){button{transition:transform .14s ease,opacity .14s ease}button:active{transform:scale(.976);opacity:.85}}
  @media(max-width:302px){button{flex-basis:100%}}
  </style><main><header><span aria-hidden="true" class="avatar">${html(Array.from(username)[0].toUpperCase())}</span>
  <div><h1>Are you @${html(username)}?</h1><p>${html(group)} · Shared sign-in</p></div></header>
  <footer><button id="use">${linked?'Use this account':'Link app'}</button><button id="switch">Switch account</button></footer></main>
  <script nonce="${nonce}">
  if(window.parent!==window&&window.parent===window.top){
    const send=(action,extra={})=>parent.postMessage({type:'xid.overview',action,...extra},${literal(origin)});
    let tapped=false;
    const main=document.querySelector('main');
    const ready=()=>send('ready',{height:Math.ceil(main.getBoundingClientRect().height)});
    new ResizeObserver(ready).observe(main);
    ready();
    for(const button of document.querySelectorAll('button'))button.onclick=event=>{
      if(!event.isTrusted||tapped)return;
      tapped=true;
      send(button.id,button.id==='use'?${literal({choice,linked,receipt})}:{});
      setTimeout(()=>{tapped=false;},1200);
    };
    setTimeout(()=>{main.replaceChildren();send('expired');},110000);
  }
  </script></html>`;
}
