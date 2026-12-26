# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise the protection pilot against an isolated, memory-only loopback origin."""
import os
import re
import subprocess
import sys
import traceback
from pathlib import Path
from playwright.sync_api import sync_playwright


def require(result):
    if not result:
        raise AssertionError("Unexpected device state")


def press(page, name):
    page.get_by_role("button", name=re.compile("^" + re.escape(name) + r"(?:$|\s)")).click()


def view(page, heading):
    page.get_by_role("heading", level=1, name=heading, exact=True).wait_for()
    require(page.evaluate("""() => {
        const d=document.documentElement;
        const top=document.querySelector('h1').getBoundingClientRect();
        return top.top >= 0 && top.bottom <= innerHeight && d.scrollWidth <= d.clientWidth &&
            !document.querySelector('sample') &&
            [...document.querySelectorAll('button')].every(b=>b.offsetHeight>=44);
    }"""))


def home(page):
    page.get_by_role("heading", level=2, name="Requests", exact=True).wait_for()
    view(page, "Protected storage")
    require(page.locator("code,input").count() == 0)
    # Optional visual review only. Never capture pairing codes, keys or active requests.
    capture = os.environ.get("XID_REVIEW_DIR")
    if capture and page.get_by_role("button", name="Check for requests", exact=True).count():
        output = Path(capture) / ("panel-%s.png" % page.viewport_size["width"])
        if not output.exists():
            page.screenshot(path=str(output), full_page=True)


def enter(page, value):
    field = page.locator("input")
    field.fill(value)
    field.press("Enter")


def mismatched(page, value):
    enter(page, value)
    page.locator('[role="alert"]:not(:empty)').wait_for()
    require(page.locator("input").input_value() == "")


def saved_key(page):
    view(page, "Save your recovery key")
    secret = page.locator("code.trusted-secret").inner_text()
    require(re.fullmatch(r"[a-zA-Z0-9_-]{43}", secret))
    press(page, "I saved my key")
    view(page, "Confirm your key")
    mismatched(page, "not-a-key")
    enter(page, secret)
    home(page)
    return secret


def approve(page, code, web=False):
    press(page, "Check for requests")
    press(page, "Temporary browser access" if web else "New device")
    view(page, "Allow temporary access?" if web else "Trust a new device?")
    require(page.locator(".trusted-print").inner_text() == code[:-4] + "••••")
    mismatched(page, "nope")
    enter(page, code[-4:])
    home(page)
    page.get_by_text("Access approved.", exact=True).wait_for()


def exercise(browser, origin):
    errors = []

    def device(width, large=False):
        context = browser.new_context(viewport={"width": width, "height": 615 if width < 500 else 900},
                                      color_scheme="dark" if width < 500 else "light", reduced_motion="reduce")
        context.set_default_timeout(4800)
        context.route("**/*", lambda route: route.continue_() if route.request.url.startswith(origin + "/")
                      else (errors.append("external request"), route.abort()))
        page = context.new_page()
        page.on("pageerror", lambda _: errors.append("script error"))
        page.goto(origin + ("/large" if large else "/"))
        view(page, "Protected storage")
        require(page.evaluate("sameOriginDenied()"))
        return page

    first = device(1180)
    first.evaluate("window.wrongAccount=true")
    press(first, "Continue")
    first.get_by_text("Confirm the selected account to continue.", exact=True).wait_for()
    first.evaluate("window.wrongAccount=false")
    press(first, "Continue")
    view(first, "Set up protected storage")
    press(first, "Create recovery key")
    view(first, "Save your recovery key")
    first.evaluate("""() => {window.old=document.querySelector('code');dispatchEvent(new Event('pagehide'))}""")
    view(first, "Protected storage")
    require(first.evaluate("!window.old.textContent && !document.querySelector('code')"))
    press(first, "Continue")
    press(first, "Create recovery key")
    saved = saved_key(first)
    require(first.evaluate("prepareSample()"))
    first.reload()
    press(first, "Continue")
    home(first)
    first.keyboard.press("Escape")
    view(first, "Protected storage")
    press(first, "Continue")
    home(first)
    require(first.evaluate("canRead()"))
    press(first, "Device code")
    view(first, "Device code")
    pin = first.locator(".trusted-print").inner_text()
    press(first, "Done")
    home(first)

    other = device(320, True)
    press(other, "Continue")
    view(other, "Restore access")
    press(other, "Use a trusted device")
    view(other, "Connect a trusted device")
    mismatched(other, "bad-device")
    enter(other, pin)
    view(other, "Compare both devices")
    comparison = other.locator(".trusted-print").inner_text()
    press(other, "Check approval")
    other.get_by_text("No approval yet.", exact=False).wait_for()
    approve(first, comparison)
    press(other, "Check approval")
    home(other)
    require(other.evaluate("canRead()"))

    approve(first, first.evaluate("startWeb()"), web=True)
    require(first.evaluate("finishWeb()"))
    first.evaluate("startWeb()")
    press(first, "Check for requests")
    press(first, "Temporary browser access")
    press(first, "Decline")
    home(first)
    require(not first.evaluate("finishWeb()"))
    press(first, "Device ·")
    view(first, "Remove this device?")
    press(first, "Remove device")
    home(first)
    require(not other.evaluate("canRead()"))
    other.reload()
    press(other, "Continue")
    view(other, "Restore access")
    require(other.get_by_role("button", name="Use a trusted device").count() == 0)

    replacement = device(390)
    press(replacement, "Continue")
    press(replacement, "Use recovery key")
    view(replacement, "Recover access")
    mismatched(replacement, "invalid")
    enter(replacement, saved)
    view(replacement, "Replace trusted devices?")
    press(replacement, "Replace trusted devices")
    home(replacement)
    require(replacement.evaluate("canRead()") and not first.evaluate("canRead()"))
    press(replacement, "Replace recovery key")
    view(replacement, "Replace recovery key?")
    press(replacement, "Create replacement key")
    require(saved_key(replacement) != saved)
    require(replacement.evaluate("canRead()"))
    replacement.evaluate("""() => {const t=Date.now();Date.now=()=>t+241000;}""")
    press(replacement, "Check for requests")
    replacement.get_by_role("button", name="Continue", exact=True).wait_for()
    view(replacement, "Protected storage")
    replacement.evaluate("window.trust.close()")
    require(replacement.locator("main > *").count() == 0 and not errors)


def main():
    with subprocess.Popen(["node", str(Path(__file__).with_name("trusted-panel-fixture.mjs"))],
                          stdout=subprocess.PIPE, stdin=subprocess.PIPE, text=True) as server:
        try:
            origin = server.stdout.readline().strip()
            require(re.fullmatch(r"http://127\.0\.0\.1:\d+", origin))
            with sync_playwright() as p:
                executable = os.getenv("CHROME_BIN", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
                                       if sys.platform == "darwin" else "google-chrome")
                browser = p.chromium.launch(executable_path=executable, headless=True)
                try:
                    exercise(browser, origin)
                finally:
                    browser.close()
        finally:
            server.stdin.close()
            try:
                server.wait(timeout=5)
            except subprocess.TimeoutExpired:
                server.terminate()
            require(server.wait(timeout=5) == 0)
    print("Chrome passed isolated enrollment, pairing, refusal, temporary read, removal, recovery, rotation and lock.")


if __name__ == "__main__":
    try:
        main()
    except Exception as failure:
        # Never print secret-bearing Playwright logs or document snapshots.
        print("Fixture failed:", type(failure).__name__,
              [f.lineno for f in traceback.extract_tb(failure.__traceback__) if f.filename == __file__])
        sys.exit(1)
