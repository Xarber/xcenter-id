"""Render the actual sign-in background, without sign-in UI, at 1x and 2x."""
from pathlib import Path
import re
from playwright.sync_api import sync_playwright
here=Path(__file__).resolve().parent
css=(here.parents[1]/"dashboard/src/account-web.css").read_text()
guide=(here/"dmg-install-guide.svg").read_text()
rules=[]
for selector in [".xc-auth-night",".xc-auth-night::before",".xc-auth-night::after"]:
    match=re.search(re.escape(selector)+r"\{[^}]+\}",css)
    if not match: raise RuntimeError(f"Missing {selector}")
    rules.append(match.group())
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    for scale,suffix in [(1,""),(2,"@2x")]:
        page=browser.new_page(viewport={"width":600,"height":400},device_scale_factor=scale)
        page.set_content("<style>html,body{margin:0;height:100%;}"+ "".join(rules)+".xc-auth-night::after{animation:none;opacity:.8;}body>svg{position:fixed;inset:0;}</style><div class='xc-auth-night'></div>"+guide)
        page.screenshot(path=str(here/("dmg-background"+suffix+".png")))
        page.close()
    browser.close()
