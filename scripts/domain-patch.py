"""Preview provider and SDK endpoint changes without editing or deploying either tree."""
# SPDX-License-Identifier: AGPL-3.0-only
import argparse
import difflib
import json
from pathlib import Path
import re
import subprocess
import sys

root = Path(__file__).resolve().parents[1]
base = json.loads((root / "config/service-domains.json").read_text())
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("target", type=Path, nargs="?", help="JSON with the domains to change")
parser.add_argument("--identity", help="New public login and API hostname")
parser.add_argument("--mail", help="Primary mailbox domain")
parser.add_argument("--masked", help="Hide My Email domain")
parser.add_argument("--mail-root", dest="mailRoot", help="Root domain for support and verification")
parser.add_argument("--sdk", type=Path, help="Local SDK repository")
parser.add_argument("--plan", type=Path, help="Write both proposed patches and deployment values into a new directory")
args = parser.parse_args()
changes = json.loads(args.target.read_text()) if args.target else {}
if not isinstance(changes, dict) or changes.keys()-base.keys():
    parser.error("Use only identity, mail, masked and mailRoot.")
changes.update({k:vars(args)[k] for k in base if vars(args).get(k) is not None})
if not changes:
    parser.error("Provide a target JSON or at least one host.")
target = {**base, **changes}
label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
if any(not isinstance(host,str) or len(host)>253 or not re.fullmatch(rf"(?:{label}\.)+[a-z]{{2,63}}",host)
       for host in target.values()) or target["masked"] in (target["mail"],target["mailRoot"]):
    parser.error("Provide lowercase DNS hostnames and keep masked and primary mail distinct.")
substitutions = {}
# Never perform a global substitution of the root. It can name unrelated
# services, contact addresses, or a separately managed certificate.
for k in ("identity","mail","masked"):
    for dot in (".",r"\.",r"\\."):
        old = base[k].replace(".",dot)
        replacement = target[k].replace(".",dot)
        if substitutions.setdefault(old,replacement)!=replacement:
            parser.error("Splitting two previously identical hostnames needs a per-service review.")
pattern = re.compile(r"(?<![A-Za-z0-9.-])(?:"+"|".join(map(re.escape,substitutions))+r")(?![A-Za-z0-9-]|\.[A-Za-z0-9])")
suffixes = {".ts",".tsx",".mjs",".js",".cjs",".html",".json",".md",".py",".swift",".kt",".dart",".m",".sh",".yml",".yaml",".xml",".plist",".conf",".webmanifest",".entitlements"}

def generate(repo, provider):
    files = subprocess.check_output(["git","ls-files","-z"],cwd=repo).decode().split("\0")
    for name in files:
        path=repo/name
        if not name or path.is_symlink() or not path.is_file(): continue
        if name.startswith(("docs/reports/","archive/","legacy/")) or path.name in {
            "ACTIVE_TASKS.md","TASKS_ARCHIVE.md","CHANGELOG.md","release-commits.json","package-lock.json","UADS.md"}: continue
        if path.suffix not in suffixes: continue
        old=path.read_text()
        if provider and name=="config/service-domains.json":
            new=json.dumps(target,indent=2)+"\n"
        else:
            new=pattern.sub(lambda m:substitutions[m.group()],old)
            if provider and name=="services/api/service-domains.mjs":
                new=re.sub(r"export const mailRoot='[^']+';", "export const mailRoot='"+target['mailRoot']+"';",new)
            if provider and name=="deploy/xcenter/production-cutover.sh":
                # Keep the repository template path stable, only change the appliance's site path.
                for folder in ("sites-available/","sites-enabled/"):
                    new=new.replace(folder+base['identity']+".conf",folder+target['identity']+".conf")
        if old!=new:
            for line in difflib.unified_diff(old.splitlines(True),new.splitlines(True),"a/"+name,"b/"+name):
                yield line if line.endswith("\n") else line+"\n\\ No newline at end of file\n"

sdk=args.sdk.resolve() if args.sdk else None
if sdk and not (sdk/"packages/client/index.js").is_file():
    parser.error("Point --sdk at the X-Center ID SDK checkout.")
if args.plan:
    patches={"provider.patch":"".join(generate(root,True))}
    if sdk: patches["sdk.patch"]="".join(generate(sdk,False))
    for file,patch in patches.items():
        if patch:
            subprocess.run(["git","apply","--check","-"],input=patch,text=True,check=True,
                           cwd=root if file=="provider.patch" else sdk)
    args.plan.mkdir(mode=0o700,parents=True,exist_ok=False)
    for file,patch in patches.items():
        (args.plan/file).write_text(patch)
    (args.plan/"service-domains.json").write_text(json.dumps(target,indent=2)+"\n")
    (args.plan/"origin.env.example").write_text("".join(
        name+"=https://"+target["identity"]+"\n" for name in ("AUTHNJS_ISSUER","AUTHNJS_ACCOUNT_ORIGIN")))
    print("Validated source patches only. Read docs/SERVICE_DOMAINS.md before changing DNS, keys or running clients.")
else:
    sys.stdout.writelines(generate(sdk or root,not sdk))
