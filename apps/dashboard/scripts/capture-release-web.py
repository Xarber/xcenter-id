"""Exercise and capture the exported dashboard with a localhost-only account fixture."""
import argparse
import functools
import hashlib
import json
import os
import re
from datetime import date
import subprocess
import struct
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("web_export", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--include-media", action="store_true", help="Exercise and include both media libraries and editors")
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
repo = Path(__file__).resolve().parents[3]
# Attribute a signed export to its actual revision, even from a later checkout.
revision_file = args.web_export / "revision.txt"
revision = revision_file.read_text().strip() if revision_file.is_file() else ""
if revision:
    if not re.fullmatch(r"[a-f0-9]{40}", revision) or f'name="xid-web-revision" content="{revision}"' not in (args.web_export / "index.html").read_text():
        raise ValueError("Mismatched web export identity")

def source_json(name):
    if revision:
        return json.loads(subprocess.check_output(["git", "show", revision + ":apps/dashboard/" + name], cwd=repo))
    return json.loads((repo / "apps/dashboard" / name).read_text())

version = source_json("app.json")["expo"]["version"]
history_count = sum(not release.get("nativeOnly") for release in source_json("src/release-history.json"))
app = {"client": "garden-journal", "label": "Garden Journal", "name": "Garden Journal",
       "verified": True, "description": "Keep a record of what you grow."}
fixtures = {
    "/account/me": {"account": {"name": "Robin Green", "verified": True,
        "mailbox": "robin@example.test", "canReceiveMail": True,
        "profile": {"username": "robingreen", "givenName": "Robin", "surname": "Green", "hasPicture": False},
        "passkeys": [{"id": "sample", "label": "Laptop", "created": 1750000000000}], "emails": []}},
    "/account/apps": {"apps": [app]},
    "/account/mail/aliases": {"aliases": [], "premium": False},
    "/account/inbox": {
        "folders": [{"name": folder, "total": 3 if folder == "INBOX" else 0,
                     "unread": 1 if folder == "INBOX" else 0}
                    for folder in ("INBOX", "Archive", "Sent", "Drafts", "Junk", "Trash")],
        "messages": [
            {"id": f"12345678-1234-4234-8234-12345678901{index}", "folder": "INBOX",
             "from": sender, "to": "robin@example.test", "subject": subject,
             "preview": preview, "size": 1391,
             "flags": ([], [r"\Seen", r"\Flagged"], [r"\Seen"])[index],
             "received": int(time.time() * 1000) - (index + 1) * 3600000, "hasAttachments": False}
            for index, (sender, subject, preview) in enumerate((
                ("avery@example.test", "Saturday at the greenhouse", "I can bring the new seedlings."),
                ("team@example.test", "Garden workshop", "Here’s the spring schedule."),
                ("river@example.test", "Herb garden", "The rosemary is ready to cut."),
            ))
        ],
        "total": 3, "nextOffset": None,
    },
    "/account/switcher": {"accounts": [
        {"slot": 0, "current": True, "username": "robingreen", "givenName": "Robin", "surname": "Green", "hasPicture": False},
        {"slot": 1, "current": False, "username": "rowanavery", "givenName": "Rowan", "surname": "Avery-Montgomery-Wellington",
         "hasPicture": False},
    ]},
    "/account/connected-apps": {"apps": [app]},
    "/account/connected-apps/" + app["client"] + "/permissions": {"permissions": [
        {"scope": key, "required": key in ("profile", "app_data"), "enabled": True, "canEnable": True}
        for key in ("profile", "app_data", "tracked_read", "tracked_write")
    ]},
    "/account/calendar": {"items": [
        {"id": "garden.ics", "tag": '"1"', "title": "Community garden",
         "start": date.today().strftime("%Y%m%d") + "T093000", "location": "Greenhouse"},
    ]},
    "/account/reminders": {"items": [
        {"id": "seeds.ics", "tag": '"2"', "title": "Pick up seeds", "due": date.today().strftime("%Y%m%d"), "completed": False},
        {"id": "notes.ics", "tag": '"3"', "title": "Check the watering schedule", "due": date.today().strftime("%Y%m%d"), "completed": True},
        {"id": "plan.ics", "tag": '"4"', "title": "Plan next season", "completed": False},
    ]},
    "/account/contacts": {"items": [
        {"id": "river.vcf", "tag": '"1"', "title": "River Jordan", "email": "river@example.test",
         "phone": "+1 202 555 0119", "company": "Greenhouse",
         "attributes": [
             {"id": 2, "kind": "email", "label": "Office", "value": "office@example.test"},
             {"id": 3, "kind": "phone", "label": "Studio", "value": "+1 202 555 0117"},
             {"id": 4, "kind": "custom", "label": "Project", "value": "Garden plan"},
         ]},
        {"id": "rowan.vcf", "tag": '"1"', "title": "Rowan Avery", "email": "rowan@example.test"},
    ]},
    "/account/friends": {"friends": [], "requests": []},
    "/account/friends/contact-links": {"collection": "contacts", "links": []},
    "/account/data-grants": {"grants": []},
    "/account/app-data-permissions": {"permissions": [
        {"source": "greenhouse", "destination": app["client"], "collection": collection, "label": label,
         "sourceName": "Greenhouse", "destinationName": app["name"], "enabled": enabled}
        for collection, label, enabled in (("plants", "Read plants", True), ("notes", "Read notes", False))
    ] + [
        {"source": "greenhouse", "destination": app["client"], "collection": "@" + permission,
         "sourceName": "Greenhouse", "destinationName": app["name"], "tracked": permission, "enabled": enabled}
        for permission, enabled in (("tracked_read", True), ("tracked_write", False))
    ]},
}

registration = {
    "id": "18b0cb52-e0c5-4a97-9ac6-ecb51cb85669", "name": "Garden Journal", "status": "active",
    "client": app["client"], "description": "Keep a record of what you grow.", "verified": True,
    "callback": "https://garden.example.test/callback", "callbacks": ["https://garden.example.test/callback"],
    "icon": None, "requirements": {"email": False, "age_range": False},
}
configuration_path = "/account/developer/apps/" + registration["id"] + "/configuration"
app_storage_path = "/account/app-storage/" + registration["id"]
configuration = {
    "version": 1,
    "profile": {key: registration[key] for key in ("name", "description", "callbacks", "icon")} | {"repository": ""},
    "requirements": registration["requirements"],
    "access": {"private": False, "allowRequests": False, "readerTrust": "secure"},
    "storage": {"shared": [], "requests": [], "showInFiles": False},
}
folder_path = "/account/files/folders/08518242-bc8a-4842-a888-dea54dd47db4"
fixtures.update({
    "/account/developer/apps": {"apps": [registration]},
    "/account/developer/apps/" + registration["id"] + "/access": {"members": [], "private": False, "requests": False, "readerTrust": "secure"},
    configuration_path: {"configuration": configuration, "revision": "fixture-revision"},
    app_storage_path: {
        "name": app["name"], "verified": True, "used": 0, "records": 0, "capacity": 10 * 1024 ** 2, "shared": [], "requests": [],
        "sources": [{"name": "Greenhouse", "client": "greenhouse", "collections": ["plants", "notes"]}],
    },
    "/account/session/access": {"confirmed": True},
    "/account/username-change": {"request": None},
    "/account/files": {"files": [], "folders": [{"name": "Archive", "id": folder_path.rsplit("/", 1)[-1]}],
                       "breadcrumbs": [], "categories": {}, "used": 0, "total": 0, "limit": 10 * 1024 ** 2},
})


class Preview(SimpleHTTPRequestHandler):
    apps_delay = 0
    def do_GET(self):
        path = urlsplit(self.path).path
        if path.startswith("/account/"):
            if path in ("/account/apps", "/account/connected-apps") and self.apps_delay:
                time.sleep(self.apps_delay)
            self.send_response(200 if path in fixtures else 404)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            payload=fixtures.get(path, {})
            if path == "/account/files" and parse_qs(urlsplit(self.path).query).get("folder")==[folder_path.rsplit("/",1)[-1]]:
                payload={**payload,"folders":[],"breadcrumbs":[{"id":folder_path.rsplit("/",1)[-1],"name":"Archive","secure":True,"method":"pin"}]}
            self.wfile.write(json.dumps(payload).encode())
        else:
            if path in ("/", "/dashboard", "/apps", "/permissions", "/contacts", "/calendar", "/mail", "/docs", "/settings", "/changelog") or path.startswith(("/changelog/", "/permissions/")) or path in ("/signin", "/signup", "/developer", "/files", "/profile/username") or path.startswith("/developer/storage/"):
                self.path = "/index.html" if path != "/" else "/"
            super().do_GET()

    def log_message(self, *_):
        pass


def button(page, title):
    return page.get_by_role("button", name=title, exact=True)


def heading(page, title):
    return page.get_by_role("heading", name=title, exact=True)


server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Preview, directory=args.web_export))
threading.Thread(target=server.serve_forever, daemon=True).start()
origin = f"http://127.0.0.1:{server.server_port}"
shots = []

with sync_playwright() as browser_tools:
    browser = browser_tools.chromium.launch(executable_path=os.environ.get("CHROME_BIN"))
    for kind, width, height in (("desktop", 1280, 800), ("mobile", 390, 844)):
        context = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce", service_workers="block")
        def capture(feature):
            page.evaluate("document.fonts.ready")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), feature
            expect(page.get_by_text("This action could not be completed.")).to_have_count(0)
            name = f"{kind}-{feature}.png"
            page.screenshot(path=args.output / name, animations="disabled")
            shots.append({"file": name, "platform": "web", "deviceClass": kind,
                          "feature": feature, "width": width, "height": height,
                          "environment": "Chromium with isolated fixture"})

        signed_in = False
        mutations = []
        def route_fixture(route):
            path = urlsplit(route.request.url).path
            if route.request.url.startswith(origin+"/") and route.request.method in ("POST", "PUT", "DELETE"):
                mutations.append((path, route.request.post_data_json if route.request.post_data else None))
                if path == "/account/login/username":
                    route.fulfill(json={"method": "passkey"})
                elif path == "/account/signup/options":
                    route.fulfill(status=422, json={"error": "Fixture stopped before passkey creation."})
                elif path == configuration_path:
                    route.fulfill(json={"configuration": mutations[-1][1]["configuration"], "revision": "saved"})
                else:
                    route.fulfill(json={"ok": True})
                return
            if not route.request.url.startswith(origin+"/"):
                route.abort()
            elif route.request.url == origin+"/account/me" and not signed_in:
                route.fulfill(json={"account": None})
            elif route.request.url == origin+"/account/switcher" and not signed_in:
                route.fulfill(json={"accounts": []})
            else:
                route.continue_()
        context.route("**/*", route_fixture)
        page = context.new_page()
        page.set_default_timeout(7000)
        page.goto(origin)
        expect(heading(page, "Sign in to X-Center ID")).to_be_visible()
        expect(page.get_by_role("dialog")).to_have_count(0)
        expect(button(page, "Pause animation")).to_have_count(0)
        constell = page.locator(".xc-auth-desktop-art")
        if kind == "desktop":
            expect(constell).to_be_visible()
            distances = page.locator(".xc-constellation").evaluate("""(orbit) => {
                const bounds = orbit.getBoundingClientRect();
                return Array.from(orbit.querySelectorAll(".xc-service"), tile => {
                    const icon = tile.getBoundingClientRect();
                    return Math.hypot(icon.x + icon.width / 2 - bounds.x - bounds.width / 2,
                        icon.y + icon.height / 2 - bounds.y - bounds.height / 2) / bounds.width;
                });
            }""")
            assert len(distances) == 6 and all(abs(distance - .305) < .003 for distance in distances)
        else:
            expect(constell).to_be_hidden()
        assert page.locator(".xc-auth-night").evaluate("(e)=>getComputedStyle(e,'::after').animationName") == 'none'
        page.emulate_media(reduced_motion="no-preference")
        assert page.locator(".xc-auth-night").evaluate("(e)=>getComputedStyle(e,'::after').animationName") == 'xc-star-shimmer'
        assert page.locator(".xc-auth-night").evaluate("(e)=>getComputedStyle(e,'::before').position") == 'fixed'
        page.emulate_media(reduced_motion="reduce")
        username = "3.a_b-c"
        page.get_by_label("X-Center username").fill(username)
        button(page,"Continue").click()
        expect(button(page,"Use passkey")).to_be_visible()
        assert mutations[-1][1]["username"] == username
        page.goto(origin+"/signup")
        page.get_by_label("X-Center username").fill(username)
        assert page.get_by_label("X-Center username").evaluate("(field) => field.checkValidity()")
        signed_in = True
        page.goto(origin)
        expect(heading(page, "Your X-Center ID")).to_be_visible()
        button(page, "Continue").click()
        expect(heading(page, "Connect your apps")).to_be_visible()
        button(page, "Back").click()
        expect(heading(page, "Your X-Center ID")).to_be_visible()
        page.reload()
        expect(heading(page, "Your X-Center ID")).to_be_visible()
        button(page, "Skip").click()
        expect(page.get_by_role("dialog")).to_have_count(0)
        page.reload()
        expect(page.get_by_role("dialog")).to_have_count(0)

        # Same-document dashboard navigation must keep the signed-in shell
        # and show a visible section placeholder during a slow Apps request.
        expect(heading(page, "Hello, Robin")).to_be_visible()
        page.evaluate("window.__xidNavigationSentinel = 917; window.__xidShell = document.querySelector('.xc-shell')")
        Preview.apps_delay = 1.5
        apps_nav = page.locator('nav[aria-label="Account sections"]' if kind == "desktop" else 'nav[aria-label="Main screens"]')
        apps_nav.get_by_role("link", name="Apps", exact=True).click()
        expect(page.locator(".xc-main .xc-skeleton:visible").first).to_be_visible()
        assert page.evaluate("window.__xidNavigationSentinel === 917 && window.__xidShell === document.querySelector('.xc-shell')")
        expect(page.get_by_text("Opening your account…", exact=True)).to_have_count(0)
        name = f"{kind}-navigation-loading.png"
        page.screenshot(path=args.output / name, animations="disabled")
        shots.append({"file":name,"platform":"web","deviceClass":kind,"feature":"navigation-loading",
                      "width":width,"height":height,"environment":"Chromium with delayed isolated Apps fixture"})
        Preview.apps_delay = 0
        expect(page.get_by_text("Garden Journal", exact=True).first).to_be_visible()
        page.go_back()
        expect(heading(page, "Hello, Robin")).to_be_visible()
        assert page.evaluate("window.__xidNavigationSentinel === 917")
        page.go_forward()
        expect(page.get_by_text("Garden Journal", exact=True).first).to_be_visible()
        assert page.evaluate("window.__xidNavigationSentinel === 917")
        page.get_by_role("link", name="Manage data access").click()
        expect(page.locator(".xc-permission-heading")).to_contain_text("Garden Journal")
        assert page.evaluate("window.__xidNavigationSentinel === 917")
        page.goto(origin+"/files?folder="+folder_path.rsplit("/",1)[-1])
        expect(heading(page,"Your private files")).to_be_visible()
        page.evaluate("window.__xidNavigationSentinel = 918")
        apps_nav.get_by_role("link", name="Apps", exact=True).click()
        expect(page.get_by_text("Garden Journal", exact=True).first).to_be_visible()
        assert page.evaluate("window.__xidNavigationSentinel === 918")
        assert any(path == "/account/files/secure/leave" and body.get("target") is None for path, body in mutations)

        for feature, path, title in (
            ("overview", "dashboard", "Hello, Robin"),
            ("apps", "apps", "Apps using X-Center ID"),
            ("permissions", "permissions", "Permissions"),
            ("developers", "docs", "Develop with X-Center ID"),
        ):
            page.goto(origin+"/"+path)
            if feature == "overview":
                expect(heading(page, title)).to_be_visible()
            elif feature == "developers":
                expect(page.locator("h1")).to_be_visible()
            else:
                expect(heading(page, title).first).to_be_visible()
            if feature in ("apps", "permissions"):
                expect(page.get_by_text("Garden Journal", exact=True).first).to_be_visible()
            if feature == "permissions":
                link = page.locator(".xc-permission-link").bounding_box()
                chevron = page.locator(".xc-permission-chevron").bounding_box()
                assert 15 <= link["x"] + link["width"] - chevron["x"] - chevron["width"] <= 19
            capture(feature)

        page.goto(origin+"/dashboard")
        if kind == "mobile":
            button(page, "Open page sidebar").click()
        opener = button(page, "@robingreen")
        opener.click()
        expect(opener).to_have_attribute("aria-expanded", "true")
        expect(opener).to_have_attribute("aria-controls", "xc-other-accounts")
        switcher = page.locator("#xc-other-accounts")
        add_account = switcher.get_by_role("link", name="Add another account")
        expect(add_account).to_be_visible()
        expect(switcher.get_by_role("button", name="@robingreen")).to_have_count(0)
        sidebar=page.locator(".xc-side").bounding_box()
        popup=switcher.bounding_box()
        # A floating desktop menu can extend over the main column. A sheet
        # inside the mobile drawer must stay inside the drawer.
        right_edge = sidebar["x"] + sidebar["width"] if kind == "mobile" else width
        assert popup["x"] >= sidebar["x"] and popup["x"] + popup["width"] <= right_edge + 1
        assert popup["y"] >= 0 and popup["y"] + popup["height"] <= height
        assert switcher.evaluate("""panel => {
            const box = panel.getBoundingClientRect();
            return panel.scrollWidth <= panel.clientWidth &&
                [box.left + 12, box.right - 12].every(x =>
                    panel.contains(document.elementFromPoint(x, box.top + box.height / 2)));
        }""")
        capture("account-switcher")
        page.keyboard.press("Escape")
        expect(opener).to_be_focused()
        expect(switcher).to_have_count(0)
        opener.click()
        add_account.click()
        expect(heading(page,"Sign in to X-Center ID")).to_be_visible()
        page.goto(origin+"/permissions/"+app["client"])
        expect(heading(page,"Greenhouse")).to_have_count(1)
        expect(page.get_by_role("switch",name="Read plants · Greenhouse")).to_have_attribute("aria-checked","true")
        expect(page.get_by_role("switch",name="Read notes · Greenhouse")).to_have_attribute("aria-checked","false")
        for label in ("Read plants", "Read notes"):
            expect(page.get_by_role("switch", name=f"{label} · Greenhouse").locator("span")).to_be_visible()
        expect(page.get_by_text("No outgoing data access.")).to_be_visible()
        read_items = page.get_by_role("switch", name="Read tracked items · Greenhouse")
        write_items = page.get_by_role("switch", name="Update tracked items · Greenhouse")
        expect(read_items).to_have_attribute("aria-checked", "true")
        expect(write_items).to_have_attribute("aria-checked", "false")
        expect(page.get_by_text("Private app storage", exact=True)).to_be_visible()
        write_items.evaluate("element => element.scrollIntoView({block: 'center', behavior: 'instant'})")
        expect(write_items).to_be_in_viewport(ratio=1)
        capture("tracked-permissions")
        writes = len(mutations)
        write_items.click()
        expect(page.get_by_role("dialog")).to_contain_text("Allow tracked item updates?")
        button(page, "Cancel").click()
        expect(write_items).to_have_attribute("aria-checked", "false")
        assert len(mutations) == writes
        page.goto(origin+"/calendar")
        expect(page.get_by_text("Community garden", exact=True)).to_be_visible()
        first = page.get_by_role("checkbox", name="Pick up seeds")
        last = page.get_by_role("checkbox", name="Check the watering schedule")
        expect(first).to_have_attribute("aria-checked", "false")
        expect(last).to_have_attribute("aria-checked", "true")
        expect(page.get_by_role("checkbox", name="Community garden")).to_have_count(0)
        events = page.get_by_role("heading", name="Events", exact=True)
        expect(events).to_be_visible()
        assert first.bounding_box()["y"] < events.bounding_box()["y"], "Reminders must appear above Events"
        if kind == "mobile":
            first.evaluate("el => el.scrollIntoView({block: 'center', behavior: 'instant'})")
        capture("calendar")
        page.goto(origin+"/contacts")
        expect(page.get_by_text("River Jordan", exact=True)).to_be_visible()
        expect(page.get_by_text("+2", exact=True)).to_be_visible()
        expect(page.get_by_text("office@example.test", exact=True)).to_have_count(0)
        capture("contacts")
        page.get_by_text("River Jordan", exact=True).click()
        card = page.locator("#xc-contact-card")
        expect(card).to_contain_text("office@example.test")
        expect(card).to_contain_text("Studio")
        expect(card.locator("input, textarea")).to_have_count(0)
        capture("contact-card")
        page.goto(origin+"/mail")
        expect(page.locator(".xc-mail-row")).to_have_count(3)
        page.locator(".xc-mail-selection input").check()
        actions = page.locator(".xc-message-tools")
        expect(actions).to_be_visible()
        assert actions.evaluate("""el => [...el.querySelectorAll('button')].every(button =>
          button.offsetWidth >= 44 && button.offsetHeight >= 44 && button.ariaLabel)""")
        capture("mail-selection")
        for action in ("readState", "flagState", "move"):
            trigger = actions.locator(f'button[data-action="{action}"]')
            trigger.click()
            options = page.locator("dialog.xc-mail-options[open]")
            expect(options).to_be_visible()
            assert options.evaluate("el => el.scrollWidth <= el.clientWidth")
            if action == "move":
                capture("mail-move")
            page.keyboard.press("Escape")
            expect(options).to_have_count(0)
            expect(trigger).to_be_focused()
        page.goto(origin+"/profile/username")
        page.get_by_label("New username").fill(username)
        button(page,"Request change").click()
        page.wait_for_function("() => !document.querySelector('.xc-inline-form button')?.disabled")
        assert mutations[-1] == ("/account/username-change", {"action": "request", "username": username})

        page.goto(origin+"/files")
        remove = button(page, "Actions for Archive" if kind == "mobile" else "Remove folder Archive")
        def request_removal():
            remove.click()
            if kind == "mobile":
                button(page, "Delete").click()
        request_removal()
        dialog = page.get_by_role("dialog")
        expect(dialog).to_contain_text("Archive")
        expect(dialog.get_by_role("button",name="Cancel")).to_be_focused()
        page.keyboard.press("Escape")
        expect(dialog).to_have_count(0)
        expect(remove).to_be_focused()
        assert not any(path == folder_path for path, _ in mutations)
        request_removal()
        dialog.get_by_role("button",name="Confirm").click()
        expect(page.get_by_text("Item removed." if kind == "mobile" else "Folder and contents removed.")).to_be_visible()
        assert mutations[-1][0] == folder_path

        page.goto(origin+"/developer/storage/"+registration["id"])
        button(page,"Edit database settings").click()
        button(page,"Add permission").click()
        page.get_by_label("Source app").select_option("greenhouse")
        page.get_by_label("Collection",exact=True).select_option("plants")
        page.get_by_label("Permission name").fill("read_plants")
        page.get_by_label("Title",exact=True).fill("Read plants")
        page.get_by_label("Description").fill("Show your plants in the journal")
        page.get_by_label("Icon",exact=True).select_option("folder")
        page.evaluate("window.scrollTo(0, 0)")
        name = f"{kind}-sharing-editor.png"
        page.screenshot(path=args.output / name, animations="disabled")
        shots.append({"file": name, "platform": "web", "deviceClass": kind, "feature": "sharing-editor",
                      "width": width, "height": height, "environment": "Chromium with isolated fixture"})
        button(page,"Save sharing settings").click()
        expect(page.get_by_text("Saved.",exact=True)).to_be_visible()
        assert mutations[-1][0] == app_storage_path
        assert mutations[-1][1]["requests"] == [{
            "source":"greenhouse", "collection":"plants", "label":"Read plants",
            "name":"read_plants", "description":"Show your plants in the journal", "icon":"folder",
        }]
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")

        page.goto(origin+"/developer?app="+registration["id"])
        button(page,"App configuration").click()
        editor = page.get_by_label("Configuration JSON")
        expect(editor).to_be_visible()
        expect(button(page,"Copy app configuration")).to_be_visible()
        editor.fill("{")
        button(page,"Format JSON").click()
        expect(page.get_by_text("Enter a valid JSON object.")).to_be_visible()
        updated = json.loads(json.dumps(configuration))
        updated["profile"]["callbacks"].append("https://garden.example.test/second")
        editor.fill(json.dumps(updated))
        button(page,"Format JSON").click()
        button(page,"Apply configuration").click()
        dialog = page.get_by_role("dialog",name="Apply this configuration?")
        dialog.get_by_role("button",name="Apply configuration").click()
        expect(page.get_by_text("Configuration saved.")).to_be_visible()
        assert mutations[-1] == (configuration_path, {"configuration":updated,"revision":"fixture-revision","confirmUnsecure":False})
        context.grant_permissions(["clipboard-read", "clipboard-write"], origin=origin)
        button(page,"Copy app configuration").click()
        page.wait_for_function("async () => (await navigator.clipboard.readText()).includes('/second')")
        page.evaluate("window.scrollTo(0, 0)")
        name = f"{kind}-app-configuration.png"
        page.screenshot(path=args.output / name, animations="disabled")
        shots.append({"file": name, "platform": "web", "deviceClass": kind, "feature": "app-configuration",
                      "width": width, "height": height, "environment": "Chromium with isolated fixture"})
        page.evaluate("localStorage.setItem('authnjs.dashboard.lastRelease','0.11.0')")
        page.goto(origin+"/dashboard")
        expect(heading(page, f"What’s new in {version}")).to_be_visible()
        expect(page.get_by_role("dialog").get_by_role("listitem")).to_have_count(3)
        page.reload()
        expect(heading(page, f"What’s new in {version}")).to_be_visible()
        button(page, "Read all changes").click()
        expect(heading(page, "Changes since 0.11.0")).to_be_visible()
        expect(page.locator(".xc-release-entry h1").first).to_contain_text(version)
        page.goto(origin+"/dashboard")
        expect(page.get_by_role("dialog")).to_have_count(0)
        page.goto(origin+"/changelog/0.10.0")
        expect(page.locator(".xc-release-rows li")).to_have_count(4)
        expect(button(page, "Developer notes")).to_have_count(0)
        page.goto(origin+"/settings")
        expect(page.get_by_role("switch", name="Developer Mode")).to_have_count(0)
        for _ in range(3):
            button(page, version).click()
        page.get_by_role("switch", name="Developer Mode").check()
        button(page, "Open Developer Options").click()
        expect(heading(page, "Developer Options")).to_be_visible()
        button(page, "Back to Settings").click()
        expect(page.get_by_role("switch", name="Developer Mode")).to_have_count(0)
        page.get_by_role("link", name="View changelog").click()
        expect(page.locator(".xc-release-entry")).to_have_count(history_count)
        page.locator(".xc-release-entry").filter(has_text="0.10.0").get_by_role("link", name="Full changelog").click()
        button(page, "Developer notes").click()
        expect(heading(page, "Developer notes for 0.10.0")).to_be_visible()
        expect(page.get_by_role("button",name="Copy source revision")).to_be_visible()
        page.get_by_role("link", name="Back", exact=True).click()
        expect(heading(page, "Version history")).to_be_visible()
        brand=page.locator(".xc-changelog .xc-brand").bounding_box()
        back=page.get_by_role("link", name="Back", exact=True).bounding_box()
        assert back["y"] >= brand["y"] + brand["height"] + 10
        page.get_by_role("link", name="Back", exact=True).click()
        expect(heading(page, "Settings")).to_be_visible()
        page.get_by_role("link", name="View changelog").click()
        expect(heading(page, "Version history")).to_be_visible()
        context.close()
        # Exercise the actual production worker separately, without any API
        # interception. The test server itself still serves synthetic data.
        context = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page = context.new_page()
        page.goto(origin+"/changelog")
        expect(heading(page, "Version history")).to_be_visible()
        page.wait_for_function("() => !!navigator.serviceWorker.controller", timeout=20000)
        context.set_offline(True)
        page.goto(origin+"/changelog/0.10.0")
        expect(page.locator("h1")).to_contain_text("0.10.0")
        context.close()
    browser.close()

if args.include_media:
    subprocess.run([sys.executable, Path(__file__).with_name("check-photo-library-web.py"),
                    args.web_export.resolve(), args.output.resolve(), version], check=True, cwd=repo)
    for kind, width, height in (("desktop", 1280, 800), ("mobile", 390, 844)):
        for feature in ("add-account", "photo-library", "photo-viewer", "video-viewer",
                        "media-editor-photo", "media-editor-video"):
            shots.append({"file": f"{kind}-{feature}.png", "platform": "web", "deviceClass": kind,
                          "feature": feature, "width": width, "height": height,
                          "environment": "Chromium with isolated media fixture"})

assert len({shot["file"] for shot in shots}) == len(shots)
for shot in shots:
    image = (args.output / shot["file"]).read_bytes()
    assert image[:8] == b"\x89PNG\r\n\x1a\n" and struct.unpack(">II", image[16:24]) == (shot["width"], shot["height"]), shot["file"]
    shot["sha256"] = hashlib.sha256(image).hexdigest()

(args.output / "manifest.json").write_text(json.dumps({
    "version": version, "sourceRevision": revision or None, "browser": browser.version, "capture": "isolated web fixture", "capturedOn": date.today().isoformat(), "screenshots": shots,
}, indent=2) + "\n")
