"""Exercise a hostname migration entirely inside a disposable fixture."""
# SPDX-License-Identifier: AGPL-3.0-only
from pathlib import Path
import json
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as output:
    fixture = Path(output)
    target = fixture / "target.json"
    target.write_text(json.dumps(dict(identity="identity.example.org",
                                      mailRoot="example.org", mail="mail.example.org", masked="relay.example.org")))
    patch = subprocess.check_output([sys.executable, root / "scripts/domain-patch.py", target])
    files = ("apps/dashboard/src/service-domains.ts", "apps/dashboard/src/mail-client-settings.ts",
             "services/api/service-domains.mjs", "apps/dashboard/app.json")
    for name in files:
        dest = fixture / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes((root / name).read_bytes())
    subprocess.run(["git", "apply", *["--include="+name for name in files]], input=patch,
                   cwd=fixture, check=True)
    subprocess.run(["node", "--input-type=module"], cwd=fixture, check=True, text=True, input="""
import assert from 'node:assert/strict';
import {aliasAddress,aliasRoute,primaryAddress,verificationSender,identityDomain} from './services/api/service-domains.mjs';
import {identityOrigin} from './apps/dashboard/src/service-domains.ts';
import {mailClientSettings,hostedDavClientSettings} from './apps/dashboard/src/mail-client-settings.ts';
import config from './apps/dashboard/app.json' with {type:'json'};
assert.equal(identityOrigin,'https://identity.example.org');
assert.equal(new URL(config.expo.updates.url).host,identityDomain);
assert.equal(identityOrigin,'https://'+identityDomain);
assert.equal(mailClientSettings('user')[1][1],'user@mail.example.org');
assert.ok(hostedDavClientSettings.every(([,url])=>new URL(url).origin===identityOrigin));
assert.ok(aliasAddress.test('user@relay.example.org'));
assert.ok(aliasRoute.test('/account/mail/aliases/user@relay.example.org'));
assert.ok(primaryAddress.test('user@mail.example.org'));
assert.ok(!primaryAddress.test('user@mailXexample.org'));
assert.ok(verificationSender.test('verify@mail.example.org'));
assert.ok(verificationSender.test('verify@management.example.org'));
assert.ok(verificationSender.test('verify@example.org'));
assert.ok(!verificationSender.test('verify@exampleXorg'));
assert.ok(!verificationSender.test('verify@management.invalid'));
assert.ok(!verificationSender.test('verify@management.xcenter.it'));
console.log('Isolated domain checks passed');
""")
