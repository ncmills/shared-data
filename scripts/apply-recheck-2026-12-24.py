#!/usr/bin/env python3
"""apply-recheck-2026-12-24.py — the hand re-read decisions, written into the data.

Run once, after scripts/recheck-proposal-spots.py. Every quote below was copied
from the authority's live page on 2026-12-24 (the page text is in the recheck
cache). Nothing here comes from memory. Rows not listed keep their stored
quote, and rows the recheck could not confirm get NO verifiedOn.

    python3 scripts/apply-recheck-2026-12-24.py [--data src/proposal-spots-ingested.json]
        [--recheck data/proposal-spot-research/recheck-2026-12-24.json] [--date 2026-12-24]

It edits the data in place, then re-runs the recheck to a -verify file and sets
verifiedOn on the rows that are MATCH there: rows that matched as found, and
corrected rows that now match. A corrected row that still does not match gets
no date, and the script says so.
"""

import argparse
import datetime
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)

NPS_URL = "https://www.nps.gov/aboutus/news/film-and-photo-permits.htm"
NPS_QUOTE = (
    "In most cases, permits and fees are not required for filming, still photography, "
    "or audio recording that involves eight or fewer individuals. ... All filming, still "
    "photography, and audio recording is treated the same under the new law. It does not "
    "matter whether it is commercial, non-commercial, for content creation, by a student, "
    "or conducted by media or for news gathering."
)

# (row id, field, new verbatim quote). field: "permit" -> permit.fact, else a top-level field.
CORRECTIONS = [
    ("sedona-az-bell-rock", "permit",
     "Permits are not required for a wedding when: Fewer than 75 people are in attendance "
     "with no paid service providers (planners, ministers, musicians, equipment vendors, etc.), "
     "and no sound equipment."),
    ("new-orleans-la-jackson-square", "permit",
     "All commercial, professional, staged, planned, or formal photography must be scheduled "
     "and permitted."),
    ("new-orleans-la-jackson-square", "privacy",
     "Jackson Square is a public park and may be used as a backdrop for photography, whether "
     "professional, planned, formal, or staged."),
    ("stateline-nv-sand-harbor-boulders", "privacy",
     "Asking users to move from an area on the beach is strictly prohibited and will result in "
     "immediate revocation of the group area."),
    ("seattle-wa-kerry-park", "permit",
     "A Photography Permit is required from the Event Scheduling Office if you have hired or "
     "plan to hire a photographer."),
    ("boston-ma-public-garden", "permit",
     "unless under a lease or concession granted under Chapter 365 of the Acts of 1897, and "
     "unless a written permit be on their person or prominently displayed, engage in any "
     "commercial enterprise or solicit business or display or distribute any commercial "
     "advertising matter"),
    ("austin-tx-hamilton-pool-preserve", "crowdWindow",
     "Reservations Required to Enter Preserve Every Day Morning Reservation Period 9:00 am - "
     "12:30 pm Afternoon Reservation Period 2:00 pm - 5:30 pm"),
]
# Rows whose stored NPS quote is the spliced one (sentences out of page order).
NPS_SPLICE_PREFIX = "All filming, still photography, and audio recording is treated the same"


def set_fact(row, field, text):
    if field == "permit":
        fact = row["permit"].get("fact")
        if not fact:
            raise SystemExit(f"{row['id']}: no permit fact to correct")
        fact["verbatim"] = text
    else:
        fact = row.get(field)
        if not fact:
            raise SystemExit(f"{row['id']}: no {field} to correct")
        fact["verbatim"] = text


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=os.path.join(ROOT, "src/proposal-spots-ingested.json"))
    ap.add_argument("--recheck", default=os.path.join(ROOT, "data/proposal-spot-research/recheck-2026-12-24.json"))
    ap.add_argument("--date", default="2026-12-24")
    args = ap.parse_args(argv)

    with open(args.data, encoding="utf-8") as fh:
        rows = json.load(fh)
    by_id = {r["id"]: r for r in rows}
    with open(args.recheck, encoding="utf-8") as fh:
        as_found = {r["id"]: r for r in json.load(fh)["rows"]}

    confirmed = set()
    # 1. NPS rows whose stored quote splices two sentences out of page order.
    for r in rows:
        f = (r.get("permit") or {}).get("fact")
        if f and f["sourceUrl"] == NPS_URL and f["verbatim"].startswith(NPS_SPLICE_PREFIX):
            f["verbatim"] = NPS_QUOTE
            confirmed.add(r["id"])
    # 2. Explicit hand re-reads.
    for rid, field, text in CORRECTIONS:
        set_fact(by_id[rid], field, text)
        confirmed.add(rid)

    with open(args.data, "w", encoding="utf-8") as fh:
        json.dump(rows, fh, indent=2, ensure_ascii=False)
        fh.write("\n")

    verify_out = args.recheck.replace(".json", "-verify.json")
    subprocess.run(
        [sys.executable, os.path.join(HERE, "recheck-proposal-spots.py"),
         "--data", args.data, "--out", verify_out, "--date", args.date],
        check=True,
    )
    with open(verify_out, encoding="utf-8") as fh:
        verified = {r["id"]: r for r in json.load(fh)["rows"]}

    dated, not_dated = [], []
    for r in rows:
        rid = r["id"]
        ok_as_found = as_found.get(rid, {}).get("result") == "MATCH"
        ok_after = rid in confirmed and verified.get(rid, {}).get("result") == "MATCH"
        if ok_as_found or ok_after:
            r["verifiedOn"] = args.date
            dated.append(rid)
        elif rid in confirmed:
            not_dated.append(rid)
    with open(args.data, "w", encoding="utf-8") as fh:
        json.dump(rows, fh, indent=2, ensure_ascii=False)
        fh.write("\n")

    print(f"corrected rows: {len(confirmed)}")
    print(f"verifiedOn set: {len(dated)}")
    if not_dated:
        print("corrected but still not MATCH after the edit (no date):")
        for rid in not_dated:
            print("  ", rid)
    return 0


if __name__ == "__main__":
    sys.exit(main())
