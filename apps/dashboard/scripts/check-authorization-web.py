"""Exercise an exported dashboard with delayed scripts and a synthetic issuer."""
# SPDX-License-Identifier: AGPL-3.0-only
import argparse
from pathlib import Path
from urllib.parse import parse_qs, urlencode, urlsplit

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("export", type=Path)
parser.add_argument("--browser", help="Path to an existing Chromium executable")
parser.add_argument("--captures", type=Path)
args = parser.parse_args()
origin = "https://id.example.test"
approval = "/interaction/example-transaction"
callback = "https://app.example.test/return?error=access_denied&state=fixture"
account = {"id": "test", "profile": {"givenName": "Test", "surname": "User",
           "username": "sample", "hasPicture": False}, "passkeys": [], "emails": []}


def scenario(browser, name, entry, width, signed_in, cancel=False):
    context = browser.new_context(viewport={"width": width, "height": 720},
                                  service_workers="block", locale="en-US",
                                  reduced_motion="reduce" if width < 500 else "no-preference")
    page = context.new_page()
    page.set_default_timeout(6000)
    errors, requests, pending = [], [], {}
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text)
            if message.text == "unexpected dashboard" else None)
    page.add_init_script("""
        if (window.PublicKeyCredential)
          PublicKeyCredential.isConditionalMediationAvailable = async () => false;
        new MutationObserver(records => {
          for (const record of records) for (const node of record.addedNodes) {
            if (node.matches?.('.xc-shell') || node.querySelector?.('.xc-shell'))
              console.error('unexpected dashboard');
          }
        }).observe(document, {childList:true, subtree:true});
    """)
    if name == "passkey":
        # Exercise the app's post-login routing without touching a password manager.
        page.add_init_script("""
            PublicKeyCredential.signalAllAcceptedCredentials = undefined;
            navigator.credentials.get = async () => {
              const bytes = new Uint8Array([0]).buffer;
              return {id:'sample', rawId:bytes, type:'public-key',
                response:{authenticatorData:bytes, clientDataJSON:bytes, signature:bytes},
                getClientExtensionResults:() => ({})};
            };
        """)

    def handle(route):
        request = route.request
        url = urlsplit(request.url)
        if request.url == callback:
            return route.fulfill(content_type="text/html", body="<h1>Back in app</h1>")
        if url.hostname != "id.example.test":
            return route.abort()
        if request.is_navigation_request():
            requests.append((url.path, request.method))
        if url.path == entry:
            return route.fulfill(path=args.export / "index.html")
        if url.path.startswith("/_expo/static/js/web/index-"):
            pending["script"] = (route, args.export / url.path[1:])
            return
        if url.path == "/account/me":
            if "me" in pending:
                errors.append("Unexpected second dashboard session load")
                return route.fulfill(json={"account": account})
            pending["me"] = route
            return
        if url.path == "/account/login/options":
            return route.fulfill(json={"challenge": "AAAA", "rpId": url.hostname})
        if url.path == "/account/login/finish":
            return route.fulfill(json={"ok": True})
        if url.path == "/account/switcher":
            return route.fulfill(json={"accounts": []})
        if url.path == approval:
            if url.query == "qr=info":
                return route.fulfill(json={"name": "Demo app", "canApproveRemotely": True})
            if url.query == "cancel=1":
                assert request.method == "POST" and request.headers["origin"] == origin
                assert parse_qs(request.post_data) == {"action": ["deny"]}
                return route.fulfill(status=303, headers={"Location": callback})
            return route.fulfill(content_type="text/html", body="<h1>Consent</h1>")
        file = args.export / url.path[1:]
        if file.is_file() and file.resolve().is_relative_to(args.export.resolve()):
            return route.fulfill(path=file)
        return route.fulfill(status=404, body="")

    page.route("**/*", handle)
    page.goto(origin + entry + "?" + urlencode({"continue": approval}), wait_until="commit")
    expect(page.locator("#xc-authorization-boot")).to_be_visible()
    script, source = pending["script"]
    script.fulfill(path=source)
    loading = page.locator(".xc-authorization-loading")
    expect(loading).to_be_visible()
    expect(page.locator(".xc-shell")).to_have_count(0)
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    if args.captures:
        args.captures.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=args.captures / (name + ".png"))
    pending["me"].fulfill(json={"account": account if signed_in else None})
    if cancel:
        page.get_by_role("button", name="Cancel", exact=True).click()
        expect(page).to_have_url(callback)
        expect(page.get_by_role("heading", name="Back in app")).to_be_visible()
    else:
        if name == "passkey":
            page.get_by_role("button", name="Sign in with a passkey", exact=True).click()
        expect(page.get_by_role("heading", name="Consent")).to_be_visible()
    assert requests == [(entry, "GET"), (approval, "POST" if cancel else "GET")], requests
    assert not errors, errors
    context.close()
    print(name, "passed")


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=args.browser)
    scenario(browser, "phone", "/signin", 375, False, cancel=True)
    scenario(browser, "existing-session", "/signin", 1280, True)
    scenario(browser, "resume", "/dashboard", 390, True)
    scenario(browser, "profile-complete", "/profile", 390, True)
    scenario(browser, "passkey", "/signin", 1024, False)
    browser.close()
