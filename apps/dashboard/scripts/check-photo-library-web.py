"""Capture actual exported dashboard with isolated photo and account fixtures."""
import subprocess
import json
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit, parse_qs
from playwright.sync_api import sync_playwright, expect


assets=Path(sys.argv[1])
version=sys.argv[3] if len(sys.argv)>3 else json.loads((Path(__file__).resolve().parents[1]/'package.json').read_text())['version']
output=Path(sys.argv[2])
output.mkdir(parents=True,exist_ok=True)
folder='12345678-1234-1234-1234-123456789012'
account={'id':'fixture','profile':{'username':'fixture','givenName':'Sample','surname':'Account','hasPicture':False},'passkeys':[],'emails':[]}
accounts=[{'slot':0,'current':True,'username':'fixture','givenName':'Sample','surname':'Account','hasPicture':False},
          {'slot':1,'current':False,'username':'second','givenName':'Second','surname':'Account','hasPicture':False}]
photos=json.loads(subprocess.check_output(['node','--input-type=module','-e',"""
import {createRequire} from 'node:module'; const sharp=createRequire(import.meta.url)('./services/api/node_modules/sharp');
const colors=[['#8ba7d2','#425777','#e1c694'],['#d4a481','#925e57','#ffe6a6'],['#688c77','#304d42','#e3e9cd']];
const photos=await Promise.all(colors.map(async ([sky,hill,sun])=>
  (await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="140"><rect width="220" height="140" fill="'+sky+'"/><circle cx="160" cy="34" r="20" fill="'+sun+'"/><path d="M0 104L48 45L104 99L147 61L220 112V140H0Z" fill="'+hill+'"/><path d="M0 120L56 88L112 118L184 93L220 122V140H0Z" fill="'+sun+'" opacity=".6"/></svg>')).jpeg().toBuffer()).toString('base64')));
console.log(JSON.stringify(photos));
"""],text=True))
entries=[{'id':f'12345678-1234-1234-1234-12345678901{i}','name':f'Photo {i+1}.jpg','size':3200,'created':1760000000000} for i in range(3)]
native='/native-session?challenge='+'x'*43+'&state='+'y'*43
media_fixture=subprocess.check_output(["ffmpeg","-v","error","-f","lavfi","-i","color=c=blue:s=64x48:r=10:d=2","-c:v","libx264","-pix_fmt","yuv420p","-movflags","frag_keyframe+empty_moov","-f","mp4","pipe:1"])
video_id="12345678-1234-1234-1234-123456789019"
edits=[]
uploads=[]
shares=[]
mutations=[]
def handle(route):
    url=urlsplit(route.request.url)
    if url.hostname!='id.example.test':return route.abort()
    if url.path.startswith('/account/'):
        if url.path=='/account/files/uploads':
            uploads.append(('start',route.request.post_data_json))
            data={'id':'fixture-upload','chunkSize':1024}
        elif url.path=='/account/files/uploads/fixture-upload':
            uploads.append((route.request.method,route.request.post_data_json))
            data={'ok':True}
        elif url.path=='/account/friends':data={'friends':[{'id':'friend-fixture','username':'friend'}]}
        elif url.path=='/account/files/shared':
            shares.append(route.request.post_data_json)
            data={'ok':True}
        elif url.path=='/account/files/destinations':data={'folders':[{'id':folder,'name':'Photo library','parent':None}]}
        elif url.path.startswith('/account/files/') and route.request.method=='DELETE':
            mutations.append(('DELETE',url.path.split('/')[-1]))
            data={'ok':True}
        elif url.path.startswith('/account/files/') and route.request.method=='PATCH':
            entry=next(item for item in entries if item['id']==url.path.split('/')[-1])
            if 'mediaEdit' in route.request.post_data_json:edits.append(route.request.post_data_json['mediaEdit'])
            elif 'folder' in route.request.post_data_json:mutations.append(('MOVE',entry['id']))
            else:entry.update(route.request.post_data_json)
            data={'ok':True}
        elif url.path=='/account/me':data={'account':account}
        elif url.path=='/account/switcher':data={'accounts':accounts}
        elif url.path=='/account/files':
            data={'files':entries if parse_qs(url.query).get('folder') else [],'folders':[],'breadcrumbs':[{'id':folder,'name':'Photo library','kind':'photos'}] if parse_qs(url.query).get('folder') else [],'categories':{},'used':9600,'total':3,'limit':1000000,'secureFolders':True}
        elif url.path=='/account/files/'+video_id and url.query=='media=1':return route.fulfill(body=media_fixture,content_type='video/mp4')
        elif url.path=='/account/files/'+video_id and url.query in ['preview=1','preview=full']:data={'preview':photos[0],'duration':2}
        elif url.path.startswith('/account/files/') and url.query in ['preview=1','preview=full']:data={'preview':photos[int(url.path[-1])],'shootTime':'2026-12-07 09:12:34','location':'45.50000°, 9.25000°'}
        else:data={}
        return route.fulfill(json=data)
    file=assets/url.path.lstrip('/')
    return route.fulfill(path=file if file.is_file() else assets/'index.html')
with sync_playwright() as p:
    mac_chrome=Path('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
    browser=p.chromium.launch(executable_path=os.environ.get('CHROME_BIN') or (str(mac_chrome) if mac_chrome.is_file() else None))
    for kind,width,height in [('desktop',1280,800),('mobile',390,844)]:
        context=browser.new_context(viewport={'width':width,'height':height},service_workers='block')
        context.add_init_script("localStorage.setItem('authnjs.dashboard.onboarding.v1','complete');localStorage.setItem('authnjs.dashboard.lastRelease',"+json.dumps(version)+");")
        context.route('**/*',handle)
        page=context.new_page()
        page.goto('https://id.example.test/files?folder='+folder)
        expect(page.locator('.xc-photo-preview img')).to_have_count(3)
        assert page.get_by_role('navigation',name='Main screens').inner_text().splitlines()==['Home','Devices','Apps','Files','Mail']
        if kind=='desktop':
            footer=page.locator('.xc-sidebar-account').bounding_box()
            sidebar=page.locator('.xc-side').bounding_box()
            assert abs((sidebar['y']+sidebar['height'])-(footer['y']+footer['height'])-8)<2

        assert page.locator('input[type=file]').get_attribute('accept')=='image/*,video/mp4,video/quicktime,video/webm'
        assert not page.get_by_role('button',name='New folder',exact=True).count()
        page.screenshot(path=output/f'{kind}-photo-library.png',animations='disabled')
        page.get_by_role('button',name='Select',exact=True).click()
        mark_box=page.locator('.xc-photo-tile .xc-file-selection-mark').first.bounding_box()
        assert mark_box is not None
        hit_mark=page.evaluate("""({x,y})=>{const el=document.elementFromPoint(x,y);return !!el?.closest('.xc-file-selection-mark');}""",{'x':mark_box['x']+mark_box['width']/2,'y':mark_box['y']+mark_box['height']/2})
        assert hit_mark,'Selection checkbox must stay above loaded thumbnail'
        page.get_by_role('button',name='Select All',exact=True).click()
        expect(page.get_by_text('3 selected',exact=True)).to_be_visible()
        expect(page.get_by_role('button',name='Deselect All',exact=True)).to_be_visible()
        page.get_by_role('button',name='Deselect All',exact=True).click()
        expect(page.get_by_text('0 selected',exact=True)).to_be_visible()
        page.get_by_role('button',name='Select All',exact=True).click()
        page.get_by_role('button',name='Photo 3.jpg',exact=True).click()
        expect(page.get_by_text('2 selected',exact=True)).to_be_visible()
        page.get_by_role('button',name='Cancel',exact=True).click()
        expect(page.get_by_text('2 selected',exact=True)).to_have_count(0)
        page.get_by_role('button',name='Select',exact=True).click()
        mark_box=page.locator('.xc-photo-tile .xc-file-selection-mark').first.bounding_box()
        assert mark_box is not None
        hit_mark=page.evaluate("""({x,y})=>{const el=document.elementFromPoint(x,y);return !!el?.closest('.xc-file-selection-mark');}""",{'x':mark_box['x']+mark_box['width']/2,'y':mark_box['y']+mark_box['height']/2})
        assert hit_mark,'Selection checkbox must stay above loaded thumbnail'
        page.get_by_role('button',name='Select All',exact=True).click()
        shares.clear()
        page.get_by_role('button',name='Share',exact=True).click()
        share=page.get_by_role('dialog',name='Share selected files')
        share.get_by_role('button',name='@friend',exact=True).click()
        expect(share).to_have_count(0)
        assert [grant['file'] for grant in shares]==[entry['id'] for entry in entries]
        for action in ['Move','Delete']:
            mutations.clear()
            page.get_by_role('button',name='Select',exact=True).click()
            page.get_by_role('button',name='Select All',exact=True).click()
            page.get_by_role('button',name=action,exact=True).click()
            if action=='Move':
                picker=page.get_by_role('dialog',name='Move selected items')
                picker.get_by_role('button',name='Your files',exact=True).click()
                expect(picker.locator('.xc-destination-current')).to_contain_text('Your files')
                picker.get_by_role('button',name='Move here',exact=True).click()
            else:
                page.get_by_role('button',name='Confirm',exact=True).click()
            expect(page.get_by_role('button',name='Select',exact=True)).to_be_visible()
            assert mutations==[(action.upper(),entry['id']) for entry in entries]


        page.get_by_role('button',name='View Photo 1.jpg').click(button='right')
        expect(page.get_by_role('button',name='Rename',exact=True).last).to_be_visible()
        page.get_by_role('button',name='Select',exact=True).last.click()
        expect(page.get_by_text('1 selected',exact=True)).to_be_visible()
        page.get_by_role('button',name='Cancel',exact=True).click()
        uploads.clear()
        page.locator('section:has(.xc-photo-preview)').first.evaluate("""el=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array([255,216,255,217])],'drop.jpg',{type:'image/jpeg'}));el.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt}));}""")
        page.wait_for_timeout(1000)
        assert uploads[0][1]['folder']==folder,uploads
        assert uploads[-1][0]=='POST',uploads
        page.get_by_role('button',name='View Photo 1.jpg').click()
        expect(page.get_by_role('dialog',name='Photo preview')).to_be_visible()
        expect(page.locator('.xc-photo-slide[aria-hidden=false] img')).to_have_count(1)
        expect(page.get_by_text('2026-12-07 09:12:34')).to_be_visible()
        expect(page.get_by_text('45.50000°, 9.25000°')).to_be_visible()
        page.screenshot(path=output/f'{kind}-photo-viewer.png',animations='disabled')
        page.get_by_role('button',name='Favorite',exact=True).click()
        expect(page.get_by_role('button',name='Unfavorite',exact=True)).to_be_visible()
        page.get_by_role('button',name='Back',exact=True).click()
        expect(page.locator('.xc-photo-star')).to_have_count(1)
        page.get_by_role('button',name='Favorites only').click()
        expect(page.locator('.xc-photo-tile')).to_have_count(1)
        page.get_by_role('button',name='All photos').click()
        expect(page.locator('.xc-photo-tile')).to_have_count(3)
        page.get_by_role('button',name='View Photo 1.jpg').click()
        page.get_by_role('button',name='Unfavorite',exact=True).click()
        expect(page.get_by_role('button',name='Favorite',exact=True)).to_be_visible()
        page.get_by_role('button',name='Photo options').click()
        page.get_by_role('button',name='Share with friend',exact=True).click()
        page.get_by_role('button',name='@friend').click()
        expect(page.locator('.xc-photo-actions-panel')).to_have_count(0)
        expect(page.get_by_role('dialog',name='Photo preview')).to_be_visible()
        expect(page.get_by_role('button',name='Photo options')).to_be_visible()
        page.keyboard.press('ArrowRight')
        expect(page.get_by_role('dialog',name='Photo preview').get_by_text('Photo 2.jpg')).to_be_visible()
        page.get_by_role('button',name='Next',exact=True).click()
        expect(page.get_by_role('dialog',name='Photo preview').get_by_text('Photo 3.jpg')).to_be_visible()
        page.locator('.xc-photo-carousel').evaluate('(el) => el.scrollLeft=0')
        expect(page.get_by_role('dialog',name='Photo preview').get_by_text('Photo 1.jpg')).to_be_visible()
        page.get_by_role('button',name='Photo options').click()
        page.get_by_role('button',name='Edit media').click()
        expect(page.get_by_role('button',name='Save edited copy')).to_be_enabled()
        expect(page.get_by_alt_text('Crop preview')).to_be_visible()
        expect(page.get_by_role('slider',name='Move crop region')).to_be_visible()
        corner_box=page.get_by_role('slider',name='Resize bottom-right crop corner').bounding_box()
        assert corner_box is not None
        page.mouse.move(corner_box['x']+corner_box['width']/2,corner_box['y']+corner_box['height']/2)
        page.mouse.down()
        page.mouse.move(corner_box['x']-24,corner_box['y']-24)
        page.mouse.up()
        page.get_by_role('button',name='1:1',exact=True).click()
        page.screenshot(path=output/f'{kind}-media-editor-photo.png',animations='disabled')
        edits.clear()
        page.get_by_role('button',name='Save edited copy').click()
        expect(page.locator('.xc-media-editor-sheet')).to_have_count(0)
        assert edits[-1]['kind']=='crop'
        page.get_by_role('button',name='Back',exact=True).click()
        expect(page.locator('.xc-photo-selected')).to_have_count(0)
        expect(page.get_by_role('dialog',name='Photo preview')).to_have_count(0)
        entries.append({'id':video_id,'name':'Movie.mp4','size':len(media_fixture),'created':1760000000000})
        page.goto('https://id.example.test/files?folder='+folder)
        expect(page.get_by_role('button',name='View Movie.mp4').get_by_text('0:02')).to_be_visible()
        page.get_by_role('button',name='View Movie.mp4').click()
        expect(page.locator('video')).to_be_visible()
        expect(page.get_by_role('button',name='Play',exact=True)).to_be_visible()
        page.wait_for_function("document.querySelector('video')?.readyState >= 1")
        seek_style=page.locator('.xc-media-seek').evaluate("""el=>{const s=getComputedStyle(el);return {pad:s.paddingTop,border:s.borderTopWidth,fill:el.style.getPropertyValue('--seek-fill')};}""")
        assert seek_style['pad']=='0px' and seek_style['border']=='0px',seek_style
        page.locator('.xc-media-seek').fill('1')
        page.wait_for_timeout(150)
        updated_fill=page.locator('.xc-media-seek').evaluate("el=>el.style.getPropertyValue('--seek-fill')")
        assert '(100% - 14px) + 7px' in updated_fill,updated_fill
        page.screenshot(path=output/f'{kind}-video-viewer.png',animations='disabled')
        page.get_by_role('button',name='Photo options').click()
        expect(page.get_by_role('button',name='Export current frame')).to_be_enabled()
        edits.clear()
        page.get_by_role('button',name='Export current frame').click()
        expect(page.locator('.xc-photo-actions-panel')).to_have_count(0)
        assert edits[-1]['kind']=='frame'
        page.get_by_role('button',name='Photo options').click()
        page.get_by_role('button',name='Edit media').click()
        expect(page.get_by_role('button',name='Save edited copy')).to_be_enabled()
        expect(page.get_by_role('slider',name='Trim start')).to_be_visible()
        expect(page.get_by_role('slider',name='Trim end')).to_be_visible()
        start_box=page.get_by_role('slider',name='Trim start').bounding_box()
        end_box=page.get_by_role('slider',name='Trim end').bounding_box()
        track_box=page.locator('.xc-trim-track').bounding_box()
        assert start_box is not None and end_box is not None and track_box is not None
        page.mouse.move(start_box['x']+start_box['width']/2,start_box['y']+start_box['height']/2)
        page.mouse.down()
        page.mouse.move(track_box['x']+track_box['width']*0.25,start_box['y']+start_box['height']/2)
        page.mouse.up()
        page.mouse.move(end_box['x']+end_box['width']/2,end_box['y']+end_box['height']/2)
        page.mouse.down()
        page.mouse.move(track_box['x']+track_box['width']*0.75,end_box['y']+end_box['height']/2)
        page.mouse.up()
        page.screenshot(path=output/f'{kind}-media-editor-video.png',animations='disabled')
        edits.clear()
        page.get_by_role('button',name='Save edited copy').click()
        expect(page.locator('.xc-media-editor-sheet')).to_have_count(0)
        assert edits[-1]['kind']=='trim' and 0.2<edits[-1]['start']<edits[-1]['end']<1.8,edits[-1]
        entries.pop()
        page.goto('https://id.example.test/signin?addAccount=1&returnTo=%2Fsettings')
        expect(page.get_by_role('button',name='Cancel adding account')).to_be_visible()
        page.screenshot(path=output/f'{kind}-add-account.png',animations='disabled')
        page.get_by_role('button',name='Cancel adding account').click()
        expect(page).to_have_url('https://id.example.test/settings')
        page.goto('https://id.example.test'+native)
        expect(page.get_by_role('button',name='Switch account')).to_be_visible()
        page.get_by_role('button',name='Switch account').click()
        expect(page.get_by_role('link',name='Add another account')).to_be_visible()
        expect(page.get_by_text('@second',exact=True)).to_be_visible()
        page.get_by_role('link',name='Add another account').click()
        expect(page.get_by_role('button',name='Cancel adding account')).to_be_visible()
        page.get_by_role('button',name='Cancel adding account').click()
        expect(page).to_have_url('https://id.example.test'+native)
        print(f'{kind}: gallery, multi-image picker, cancel to Settings and native approval continuation passed')
        context.close()
    browser.close()
