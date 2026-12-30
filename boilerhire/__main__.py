"""Check for new Purdue student jobs: python -m boilerhire [--dry-run]"""
import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

from . import match, notify, scrape

ROOT = Path(__file__).resolve().parent.parent


class CheckError(Exception):
    """Something looks wrong, so the saved data must stay as it is."""


def load(path):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None


def save(path, state):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, indent=1, ensure_ascii=False) + "\n",
                   encoding="utf-8", newline="\n")
    tmp.replace(path)


def collect(old, config, fetch=scrape.fetch, pause=1.0, force=False, now=None):
    """Return the new state. Each job's `alert` is none, baseline, pending or sent."""
    now = now or datetime.now(timezone.utc).isoformat(timespec="seconds")
    listed = scrape.parse_sitemap(fetch(scrape.SITEMAP_URL))
    wanted = [j for j in listed if scrape.is_candidate(j["url"], config)]
    if not wanted:
        raise CheckError(f"No student jobs found among {len(listed)} listings")
    if old and not force and len(listed) < old["sitemap_count"] / 2:
        raise CheckError(f"Listings fell from {old['sitemap_count']} to {len(listed)}; "
                         "use --force if that is real")

    known = {j["id"]: j for j in old["jobs"]} if old else {}
    gone = dict(old["gone"]) if old else {}
    jobs, attempted, failed = [], 0, 0
    for item in wanted:
        job = known.pop(item["id"], None)
        if job is None:
            if attempted:
                time.sleep(pause)
            attempted += 1
            try:
                details = scrape.parse_job(fetch(item["url"]))
            except OSError as err:
                print(f"Could not read {item['url']}: {err}", file=sys.stderr)
                details = None
            if details is None:  # closed or unreadable: try again next run
                failed += 1
                continue
            job = {"id": item["id"], "url": item["url"], **details,
                   "first_seen": now, "alert": None}
            job.update(gone.pop(item["id"], {}))
        job["categories"] = match.categorize(job["title"], job["description"], config)
        job["staff"] = match.is_staff_job(job["title"], config)
        if job["alert"] is None:
            alerting = any(config["categories"][c]["alert"] for c in job["categories"])
            job["alert"] = ("baseline" if old is None else
                            "pending" if alerting and not job["staff"] else "none")
        jobs.append(job)
    if failed >= 5 and failed > attempted / 2:
        raise CheckError(f"{failed} of {attempted} job pages were unreadable; "
                         "the site's layout may have changed")

    for job in known.values():
        gone[job["id"]] = {"first_seen": job["first_seen"], "alert": job["alert"]}
    jobs.sort(key=lambda j: (j["posted"] or j["first_seen"][:10], j["id"]), reverse=True)
    return {"checked_at": now, "sitemap_date": max(j["lastmod"] for j in listed),
            "sitemap_count": len(listed), "jobs": jobs, "gone": gone}


def send_alerts(state, first_run, send=notify.send):
    """Push alerts, marking each job sent only once accepted. Returns failures."""
    if first_run:
        send("boilerHire is running",
             f"Tracking {sum(not j['staff'] for j in state['jobs'])} student jobs. "
             "You'll hear about new matches from now on.")
        return 0
    failures = 0
    for job in state["jobs"]:
        if job["alert"] != "pending":
            continue
        try:
            send(job["title"], ", ".join(job["categories"]) or "New student job", job["url"])
            job["alert"] = "sent"
        except OSError as err:
            failures += 1
            print(f"Alert failed for {job['id']}: {err}", file=sys.stderr)
    return failures


def main(argv=None):
    parser = argparse.ArgumentParser(prog="boilerhire", description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="print alerts, save and send nothing")
    parser.add_argument("--force", action="store_true", help="accept a sharp drop in listings")
    parser.add_argument("--data", type=Path, default=ROOT / "docs" / "jobs.json")
    args = parser.parse_args(argv)
    sys.stdout.reconfigure(encoding="utf-8")
    if not args.dry_run and not os.environ.get("NTFY_TOPIC"):
        parser.error("set NTFY_TOPIC, or use --dry-run")

    config = json.loads((ROOT / "config.json").read_text(encoding="utf-8"))
    old = load(args.data)
    try:
        state = collect(old, config, force=args.force)
        if args.dry_run:
            for job in state["jobs"]:
                if old is None or job["alert"] == "pending":
                    print(f"{job['title']} | {', '.join(job['categories']) or '-'}"
                          f"{' | STAFF' if job['staff'] else ''} | {job['url']}")
            return 0
        failures = send_alerts(state, first_run=old is None)
    except (CheckError, OSError, scrape.ET.ParseError) as err:
        print(f"Check failed, saved data unchanged: {err}", file=sys.stderr)
        return 1
    save(args.data, state)
    print(f"{len(state['jobs'])} jobs saved; "
          f"{sum(j['alert'] == 'pending' for j in state['jobs'])} alerts still pending")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
