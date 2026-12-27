# SPDX-License-Identifier: AGPL-3.0-only
"""Run against the loopback dashboard (--metro) or the signed web root."""
import argparse
import mimetypes
import os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright, expect

parser = argparse.ArgumentParser(description=__doc__)
source = parser.add_mutually_exclusive_group(required=True)
source.add_argument('--metro', action='store_true')
source.add_argument('--export', type=Path)
parser.add_argument('--capture', type=Path)
args = parser.parse_args()
origin = 'http://127.0.0.1:8137' if args.metro else 'https://id.example.test'
folder = '12345678-1234-4234-8234-123456789012'
fixture = """
const owner='12345678-1234-4234-8234-123456789019';
const folder=new URL(location.href).searchParams.get('folder');
const entries=Array.from({length:250},(_,i)=>({
 id:'22345678-1234-4234-8234-'+String(i).padStart(12,'0'),
 name:kind==='photos'?'Photo '+(i+1)+'.jpg':'Minutes from session '+(i+1)+'.txt',
 size:3200,created:1760000000000,favorite:i%6===0
}));
const profile={username:'synthetic',givenName:'Sample',surname:'Account',hasPicture:false};
const transport=window.fetch.bind(window);
const canvas=document.createElement('canvas');
canvas.width=160;canvas.height=120;
const colors=['#547da2','#315c54','#bd7e63'].map(color=>{
 const ctx=canvas.getContext('2d');
 ctx.fillStyle=color;ctx.fillRect(0,0,160,120);
 ctx.fillStyle='#ffde99';ctx.beginPath();ctx.arc(105,33,18,0,2*Math.PI);ctx.fill();
 ctx.fillStyle='#17355a';ctx.beginPath();ctx.moveTo(0,100);ctx.lineTo(41,36);ctx.lineTo(160,115);
 ctx.lineTo(160,120);ctx.lineTo(0,120);ctx.fill();
 return canvas.toDataURL('image/jpeg').split(',')[1];
});
window.renders=[];
window.fetch=async (input,init={})=>{
 const u=new URL(input.url||input,location.origin);
 if(!u.pathname.startsWith('/account/'))return transport(input,init);
 const path=u.pathname.slice(9);
 if(path==='me')return Response.json({account:{id:owner,profile,passkeys:[],emails:[]},sessionExpiresAt:Date.now()+180000});
 if(path==='switcher')return Response.json({accounts:[{...profile,slot:0,current:true}]});
 if(path==='files')return Response.json({files:entries,folders:[],breadcrumbs:[{id:folder,kind,
   name:kind==='photos'?'Summer holiday':'Studio notes'}]});
 if(path.startsWith('files/')&&u.searchParams.has('text'))return Response.json({content:'Minutes of the meeting'});
 if(path.startsWith('files/')&&(u.searchParams.has('preview')||u.searchParams.has('thumbnail'))){
   window.renders.push(path);
   return Response.json({preview:colors[Number(path.slice(-3))%3]});
 }
 return Response.json({ok:true,apps:[],items:[],folders:[],files:[],messages:[],friends:[],entries:[]});
};
localStorage.setItem('authnjs.dashboard.onboarding.v1','complete');
localStorage.setItem('authnjs.dashboard.lastRelease','99.0.0');
"""

def serve(route):
    url = urlsplit(route.request.url)
    if url.scheme+'://'+url.netloc != origin:
        return route.abort()
    if args.metro:
        return route.continue_()
    root = args.export.resolve()
    path = (root/('index.html' if url.path == '/files' else url.path.lstrip('/'))).resolve()
    if not path.is_relative_to(root) or not path.is_file():
        return route.fulfill(status=404, body='')
    return route.fulfill(content_type=mimetypes.guess_type(str(path))[0] or 'application/octet-stream', path=path)

def check(browser, kind, width):
    context = browser.new_context(viewport={'width':width,'height':814}, locale='en-GB',
        service_workers='block',color_scheme='dark' if width<600 else 'light',
        has_touch=width<600,is_mobile=width<600,reduced_motion='reduce')
    context.route('**/*',serve)
    context.add_init_script("(()=>{const kind='"+kind+"';"+fixture+"})();")
    page = context.new_page()
    page.set_default_timeout(6000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(origin+'/files?folder='+folder, wait_until='domcontentloaded',timeout=90000)
    rows = page.locator('.xc-photo-tile' if kind=='photos' else '.xc-library-list > li > button')
    expect(rows).to_have_count(250, timeout=18000)
    expect(rows.first.locator('img')).to_have_count(1)
    page.wait_for_timeout(800)
    count = page.evaluate('window.renders.length')
    assert 0 < count < 90 and not rows.last.locator('img').count(),count
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    if args.capture:
        args.capture.mkdir(parents=True,exist_ok=True)
        page.screenshot(path=args.capture/f'{kind}-{width}.png',animations='disabled')
    rows.last.scroll_into_view_if_needed()
    expect(rows.last.locator('img')).to_have_count(1)
    rows.last.click()
    if kind=='photos':
        viewer = page.get_by_role('dialog', name='Photo preview')
        expect(viewer).to_be_visible()
        current = viewer.locator('.xc-photo-strip [aria-current=true]')
        expect(current).to_be_in_viewport()
        expect(current.locator('img')).to_have_count(1)
        expect(viewer.locator('.xc-photo-slide[aria-hidden=false] img')).to_have_count(1)
        page.keyboard.press('ArrowLeft')
        expect(current).to_have_attribute('aria-label','View Photo 249.jpg')
        page.set_viewport_size({'width':814,'height':390})
        expect(current).to_be_in_viewport()
        page.set_viewport_size({'width':width,'height':814})
        viewer.get_by_role('button',name='Back',exact=True).click()
        rows.first.click(button='right')
        menu = page.get_by_role('dialog')
        menu.get_by_role('button',name='Select',exact=True).click()
        expect(rows.first).to_have_attribute('aria-pressed','true')
        expect(rows.first.locator('img')).to_have_count(1)
        page.get_by_role('button',name='Select All',exact=True).click()
        expect(page.get_by_text('250 selected',exact=True)).to_be_visible()
        page.get_by_role('button',name='Cancel',exact=True).click()
        page.get_by_role('button',name='Favorites only').click()
        expect(rows).to_have_count(42)
    else:
        expect(page.locator('.xc-library-stage-head strong')).to_have_text('Minutes from session 250.txt')
        expect(page.locator('.xc-note-view')).to_have_text('Minutes of the meeting')
    assert not errors,errors[:1]
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    print(kind,width,'first requests',count,'total after navigation',page.evaluate('window.renders.length'),flush=True)
    context.close()

with sync_playwright() as runtime:
    browser = runtime.chromium.launch(executable_path=os.environ.get('CHROME_BIN','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),
        args=['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--use-mock-keychain','--disable-sync'])
    for kind in ('photos','notes'):
        for width in (1280,390,320):
            check(browser,kind,width)
    browser.close()
