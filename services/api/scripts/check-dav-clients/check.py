# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise hosted DAV with real third-party clients.

Runs the python-caldav library and vdirsyncer (the sync engine behind khal and
khard) against a loopback hosted DAV server holding a synthetic account, then
checks the dashboard view of the same data. Nothing leaves the machine.

    python3 -m venv /tmp/davenv && /tmp/davenv/bin/pip install caldav vdirsyncer
    /tmp/davenv/bin/python services/api/scripts/check-dav-clients/check.py

For the separate Apple networking check on macOS, use the installed Swift
interpreter with the system frameworks, without third-party packages.

    python3 services/api/scripts/check-dav-clients/check.py --apple-transport

Exits non-zero on the first failed expectation.
"""
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request


HERE = os.path.dirname(os.path.abspath(__file__))
API = os.path.normpath(os.path.join(HERE, '..', '..'))
VDIRSYNCER = shutil.which('vdirsyncer', path=os.path.dirname(sys.executable)) or shutil.which('vdirsyncer')
checks = 0


def expect(condition, message):
    global checks
    if not condition:
        sys.exit('FAIL ' + message)
    checks += 1
    print('ok  ', message)


def main():
    work = tempfile.mkdtemp(prefix='xid-dav-clients-')
    conn = os.path.join(work, 'conn.json')
    server = subprocess.Popen(['node', os.path.join(HERE, 'serve.mjs'), API, conn],
                              env={**os.environ, 'TMPDIR': work},
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(100):
            if os.path.exists(conn) and os.path.getsize(conn):
                break
            time.sleep(0.05)
        if sys.argv[1:] == ['--apple-transport']:
            subprocess.run(['swift', os.path.join(HERE, 'apple-transport.swift'), conn], check=True, timeout=90)
            return
        with open(conn, encoding='utf-8') as file:
            c = json.load(file)
        caldav_library(c)
        if VDIRSYNCER:
            vdirsyncer(c, work)
        else:
            print('skip vdirsyncer: not installed')
        print(f'{checks} checks passed')
    finally:
        server.terminate()
        server.wait(timeout=10)
        shutil.rmtree(work, ignore_errors=True)


def dashboard(c, kind):
    return json.load(urllib.request.urlopen(f"{c['url']}/__dashboard?kind={kind}"))


def save(c, kind, body):
    request = urllib.request.Request(f"{c['url']}/__save?kind={kind}", data=json.dumps(body).encode(), method='POST')
    return int(urllib.request.urlopen(request).read())


def caldav_library(c):
    import caldav
    client = caldav.DAVClient(url=c['url'] + '/.well-known/caldav', username=c['user'], password=c['password'])
    calendars = client.principal().calendars()
    expect([x.url.path for x in calendars] == ['/dav/calendar/default/'], 'caldav: discovery through .well-known')
    cal = calendars[0]
    utc = dt.timezone.utc
    cal.save_event(dtstart=dt.datetime(2026, 12, 21, 9, tzinfo=utc), dtend=dt.datetime(2026, 12, 21, 10, tzinfo=utc),
                   summary='Standup', location='Room 2', uid='client-standup')
    cal.save_event(dtstart=dt.datetime(2026, 11, 2, 9, tzinfo=utc), dtend=dt.datetime(2026, 11, 2, 10, tzinfo=utc),
                   summary='November', uid='client-november')
    cal.save_event(dtstart=dt.datetime(2026, 1, 5, 8, tzinfo=utc), dtend=dt.datetime(2026, 1, 5, 9, tzinfo=utc),
                   summary='Weekly', uid='client-weekly', rrule={'FREQ': 'WEEKLY'})
    found = sorted(str(e.icalendar_component['summary'])
                   for e in cal.search(start=dt.datetime(2026, 12, 1, tzinfo=utc), end=dt.datetime(2027, 1, 1, tzinfo=utc), event=True))
    expect(found == ['Standup', 'Weekly'], 'caldav: date-range search returns December and recurring events only')
    expanded = cal.search(start=dt.datetime(2026, 12, 1, tzinfo=utc), end=dt.datetime(2027, 1, 1, tzinfo=utc), event=True, expand=True)
    expect(len(expanded) == 5, 'caldav: expanded search yields the standup and four weekly instances')
    event = cal.event_by_uid('client-standup')
    event.icalendar_component['summary'] = 'Standup (moved)'
    event.save()
    titles = {x['title'] for x in dashboard(c, 'calendar')}
    expect('Standup (moved)' in titles, 'caldav: client edit appears on the dashboard')
    entry = next(x for x in dashboard(c, 'calendar') if x['title'] == 'November')
    expect(save(c, 'calendar', {'action': 'update', 'id': entry['id'], 'tag': entry['tag'], 'title': 'November review'}) == 204,
           'dashboard: event edit accepted')
    expect(str(cal.event_by_uid('client-november').icalendar_component['summary']) == 'November review',
           'caldav: dashboard edit visible to the client')
    cal.event_by_uid('client-november').delete()
    expect(all(x['title'] != 'November review' for x in dashboard(c, 'calendar')), 'caldav: client delete leaves the dashboard')
    for e in cal.events():
        e.delete()


def vdirsyncer(c, work):
    book = os.path.join(work, 'book')
    subprocess.run([sys.executable, os.path.join(HERE, 'fixtures.py'), book, '300', '30'], check=True, stdout=subprocess.DEVNULL)
    password = os.path.join(work, 'password')
    open(password, 'w').write(c['password'])
    storages = ''
    for kind, remote, ext in [('contacts', 'carddav', '.vcf'), ('calendar', 'caldav', '.ics')]:
        storages += f'''
[pair {kind}]
a = "{kind}_local"
b = "{kind}_remote"
collections = null
conflict_resolution = "a wins"

[storage {kind}_local]
type = "filesystem"
path = "{book}/{kind}/"
fileext = "{ext}"

[storage {kind}_remote]
type = "{remote}"
url = "{c['url']}/dav/{'contacts' if kind == 'contacts' else 'calendar'}/default/"
username = "{c['user']}"
password.fetch = ["command", "cat", "{password}"]
'''
    config = os.path.join(work, 'vdirsyncer.conf')
    open(config, 'w').write(f'[general]\nstatus_path = "{work}/status/"\n' + storages)

    def sync(*args):
        result = subprocess.run([VDIRSYNCER, '-c', config, *args], input='y\n' * 8, capture_output=True, text=True)
        expect(result.returncode == 0, 'vdirsyncer: ' + ' '.join(args) + ' succeeds' + ('' if result.returncode == 0 else '\n' + result.stderr[-2000:]))
        return result.stderr

    sync('discover')
    local = lambda kind: sorted(os.listdir(os.path.join(book, kind)))
    started = time.time()
    sync('sync')
    print(f'      initial upload of {len(local("contacts")) + len(local("calendar"))} items took {time.time() - started:.1f}s')
    people = dashboard(c, 'contacts')
    expect(len(people) == len(local('contacts')) - 1, 'dashboard: every card listed except the contact group')
    expect(all(x['email'] for x in people), 'dashboard: grouped item1.EMAIL addresses shown')
    expect(len(dashboard(c, 'calendar')) == len(local('calendar')), 'dashboard: every event listed')
    expect(not re.search(r'Copying|Deleting', sync('sync')), 'vdirsyncer: second sync transfers nothing')

    read = lambda name: open(os.path.join(book, 'contacts', name), newline='').read()
    by_id = {x['id']: x for x in people}
    apple = next(x for x in people if 'item1.EMAIL' in read(x['id']))
    old = next(x for x in people if 'VERSION:2.1' in read(x['id']))
    photo = next(x for x in people if 'PHOTO' in read(x['id']))
    victim = people[-1]
    expect(save(c, 'contacts', {'action': 'update', 'id': apple['id'], 'tag': apple['tag'], 'email': 'new@example.com'}) == 204, 'dashboard: grouped email edited')
    expect(save(c, 'contacts', {'action': 'update', 'id': old['id'], 'tag': old['tag'], 'phone': '+39 02 1234'}) == 204, 'dashboard: vCard 2.1 phone edited')
    expect(save(c, 'contacts', {'action': 'update', 'id': photo['id'], 'tag': photo['tag'], 'title': 'Renamed Person'}) == 204, 'dashboard: photo card renamed')
    expect(save(c, 'contacts', {'action': 'create', 'title': 'Dashboard Made', 'email': 'made@example.com'}) == 201, 'dashboard: contact created')
    expect(save(c, 'contacts', {'action': 'delete', 'id': victim['id'], 'tag': victim['tag']}) == 204, 'dashboard: contact deleted')
    expect(save(c, 'contacts', {'action': 'update', 'id': apple['id'], 'tag': apple['tag'], 'email': 'x@example.com'}) == 412, 'dashboard: stale edit refused')
    sync('sync')
    lines = lambda text: text.replace('\r\n', '\n').split('\n')
    emails = [l for l in lines(read(apple['id'])) if 'EMAIL' in l]
    expect(emails == ['item1.EMAIL;type=INTERNET;type=pref:new@example.com'], 'client: grouped email replaced, not duplicated')
    expect('item1.X-ABLabel' in read(apple['id']), 'client: Apple label kept')
    expect(re.search(r'(?m)^TEL;TYPE=CELL;TYPE=VOICE;TYPE=pref:\+39 02 1234$', read(old['id']).replace('\r', '')), 'client: 2.1 phone replaced in place')
    renamed = read(photo['id'])
    expect('FN:Renamed Person' in renamed and 'PHOTO' in renamed, 'client: rename kept the photo')
    expect(max(len(l.encode()) for l in lines(renamed)) <= 75, 'client: edited card folded at 75 octets')
    expect(not os.path.exists(os.path.join(book, 'contacts', victim['id'])), 'client: dashboard delete synced')
    expect(any('Dashboard Made' in read(n) for n in local('contacts')), 'client: dashboard contact synced')

    path = os.path.join(book, 'contacts', photo['id'])
    open(path, 'w', newline='').write(renamed.replace('END:VCARD', 'NOTE:edited locally\nEND:VCARD'))
    os.remove(os.path.join(book, 'calendar', local('calendar')[0]))
    sync('sync')
    expect(len(dashboard(c, 'calendar')) == len(local('calendar')), 'client: local delete synced')
    expect(save(c, 'contacts', {'action': 'update', 'id': photo['id'], 'tag': by_id[photo['id']]['tag'], 'title': 'Stale'}) == 412,
           'dashboard: edit against a version the client replaced is refused')


if __name__ == '__main__':
    main()
