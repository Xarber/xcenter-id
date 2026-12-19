"""Generate a reviewable source patch for a future domain migration. Never deploy."""
# SPDX-License-Identifier: AGPL-3.0-only
import argparse, difflib, json, pathlib, re, subprocess, sys
P = pathlib.Path
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("target", type=P)
parser.add_argument("--sdk", type=P)
args = parser.parse_args()
root = P(__file__).resolve().parents[1]
repo = args.sdk.resolve() if args.sdk else root
base = json.loads((root / "config/service-domains.json").read_text())
target = json.loads(args.target.read_text())
label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
if target.keys()!=base.keys() or target["mail"]==target["masked"] or any(
    not isinstance(host,str) or len(host)>253 or not re.fullmatch(rf"(?:{label}\.)+[a-z]{{2,63}}",host)
    for host in target.values()):
    sys.exit("Provide DNS hostnames and keep masked and primary mail distinct.")
substitutions = {}
for k,v in base.items():
    for dot in (".",r"\.",r"\\."):
        substitutions[v.replace(".",dot)] = target[k].replace(".",dot)
pattern = re.compile(r"(?<![A-Za-z0-9.-])(?:"+"|".join(map(re.escape,substitutions))+r")(?![A-Za-z0-9-]|\.[A-Za-z0-9])")
files = subprocess.check_output(["git","ls-files","-z"],cwd=repo).decode().split("\0")
for name in files:
    path=repo/name
    if not name or path.is_symlink() or not path.is_file(): continue
    if name.startswith(("docs/reports/","archive/","legacy/")) or path.name in {
        "ACTIVE_TASKS.md","TASKS_ARCHIVE.md","CHANGELOG.md","release-commits.json","package-lock.json","UADS.md"}: continue
    if path.suffix not in {".ts",".tsx",".mjs",".js",".cjs",".html",".json",".md",".py",".swift",".kt",".dart",".m",".sh",".yml",".xml",".plist",".conf"}: continue
    old=path.read_text()
    new=pattern.sub(lambda m:substitutions[m.group()],old)
    if old!=new:
        for line in difflib.unified_diff(old.splitlines(True),new.splitlines(True),"a/"+name,"b/"+name):
            sys.stdout.write(line if line.endswith("\n") else line+"\n\\ No newline at end of file\n")
