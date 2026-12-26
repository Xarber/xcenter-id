"""Read the complete Actions job history before accepting release inputs."""
# SPDX-License-Identifier: AGPL-3.0-only
import json
import re
import subprocess
import sys
import time

# A full page of 100 jobs with installer logs can exceed GitHub's response
# deadline. Smaller pages also bound the cost of retrying a transient failure.
PAGE_SIZE = 25
MAX_JOBS = 5000
REPOSITORY = re.compile(r"[A-Za-z0-9_-]+/[A-Za-z0-9_.-]+")


def fetch(path, run=subprocess.run, pause=time.sleep):
    for delay in (1, 3, 0):
        try:
            result = run(["gh", "api", path], capture_output=True, timeout=30, check=False)
        except subprocess.TimeoutExpired:
            if not delay:
                raise RuntimeError("Actions job history timed out") from None
        else:
            if result.returncode == 0:
                return json.loads(result.stdout)
            transient = re.search(rb"\(HTTP 50[0234]\)", result.stderr)
            if not delay or not transient:
                # Do not log request headers, partial job history or CLI output.
                raise RuntimeError("Cannot retrieve authenticated Actions job history")
        pause(delay)


def history(repo, run_id, request=fetch):
    if not REPOSITORY.fullmatch(repo) or not re.fullmatch(r"[1-9][0-9]*", run_id):
        raise ValueError("Invalid repository or workflow run")
    endpoint = f"repos/{repo}/actions/runs/{run_id}/jobs?filter=all&per_page={PAGE_SIZE}"
    jobs = []
    identifiers = set()
    total = None
    page = 1
    while total is None or len(jobs) < total:
        response = request(f"{endpoint}&page={page}")
        count = response.get("total_count")
        batch = response.get("jobs")
        if type(count) is not int or count < 1 or count > MAX_JOBS or total not in (None, count):
            raise ValueError("Invalid or changing Actions job count")
        total = count
        if not isinstance(batch, list) or len(batch) != min(PAGE_SIZE, total - len(jobs)):
            raise ValueError("Incomplete Actions job page")
        for job in batch:
            identifier = job.get("id")
            if (type(identifier) is not int or identifier <= 0 or identifier in identifiers
                    or str(job.get("run_id")) != run_id):
                raise ValueError("Duplicate or unrelated Actions job")
            identifiers.add(identifier)
        jobs.extend(batch)
        page += 1
    return {"jobs": jobs}


if __name__ == "__main__":
    _, repository, workflow_run = sys.argv
    # Nothing reaches stdout until all pages pass consistency checks.
    json.dump(history(repository, workflow_run), sys.stdout)
