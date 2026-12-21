"""Bind a partial retry to each producer's latest completed job in this run.

Input is the paginated, authenticated Actions jobs response with filter=all.
A newer failed, skipped or ambiguous attempt may never fall back to an older
successful build. Consumers still independently verify artifact contents.
"""
# SPDX-License-Identifier: AGPL-3.0-only
import json
import re
import sys
from pathlib import Path

NATIVE_JOBS = {
    "ios-device": "native / ios (device)",
    "ios-simulator": "native / ios (simulator)",
    "android-apk": "native / android (apk)",
    "android-aab": "native / android (aab)",
}
DASHBOARD = "desktop / canonical-dashboard"
SIGNING = "sign-mobile"


def latest_jobs(jobs, names, run, revision, attempt):
    if not re.fullmatch(r"[a-f0-9]{40}", revision) or not all(
        re.fullmatch(r"[1-9][0-9]*", str(value)) for value in (run, attempt)
    ):
        raise ValueError("Invalid run metadata")
    selected = {}
    seen = set()
    for job in jobs:
        name = job["name"]
        if name not in names:
            continue
        number = job["run_attempt"]
        if (type(number) is not int or not 1 <= number <= int(attempt)
                or str(job["run_id"]) != str(run) or job["head_sha"] != revision):
            raise ValueError(f"Unrelated or invalid job {name}")
        if (name, number) in seen:
            raise ValueError(f"Duplicate job {name} in attempt {number}")
        seen.add((name, number))
        if name not in selected or selected[name]["run_attempt"] < number:
            selected[name] = job
    for name in names:
        job = selected.get(name)
        if not job or job["status"] != "completed" or job["conclusion"] != "success":
            raise ValueError(f"Latest job was missing or unsuccessful: {name}")
    return selected


def attempts(jobs, run, revision, attempt, stage):
    if stage == "dashboard":
        required = {"dashboard": DASHBOARD}
    else:
        required = dict(NATIVE_JOBS)
        if stage in ("signing", "matrix"):
            required["signing"] = SIGNING
        if stage == "matrix":
            required["dashboard"] = DASHBOARD
        if stage not in ("native", "signing", "matrix"):
            raise ValueError("Unexpected release stage")
    selected = latest_jobs(jobs, set(required.values()), run, revision, attempt)
    result = {key: str(selected[name]["run_attempt"]) for key, name in required.items()}
    if "signing" in result and any(int(result[key]) > int(result["signing"]) for key in NATIVE_JOBS):
        raise ValueError("Native installers changed after signing")
    return result


if __name__ == "__main__":
    _, path, run_id, sha, number, stage = sys.argv
    print(json.dumps(attempts(json.loads(Path(path).read_text())["jobs"], run_id, sha, number, stage)))
