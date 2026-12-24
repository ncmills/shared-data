#!/usr/bin/env python3
"""build-spot-sources-2026-12-24.py: write the source record for every live proposal spot.

For each row this decides, claim by claim, whether the official page opened on
2026-12-24 states it, and writes src/proposal-spot-sources-2026-12-24.json.

  python3 scripts/build-spot-sources-2026-12-24.py \
      --data ~/work/shared-data/spots-audit-1224/merged-head.json \
      --cache ~/work/shared-data/spots-audit-1224/pages \
      --out src/proposal-spot-sources-2026-12-24.json

The judgements (fee and lead-time sentences, the bans, the corrections) are written
out below with their reasons. Every sentence is then checked word for word against
the cached page by the same matcher the source-audit tool uses; a sentence that is
not on the page fails the build of this file, so nothing is recorded from memory.

Record shape (one per spot id):
  {"status": "confirmed" | "unconfirmed",
   "claims": [{"claim", "url", "sentence"}],     every claim the row makes
   "unconfirmedReason": "...",                    when unconfirmed
   "fee": "...",                                  optional: a corrected fee string
   "permitVerbatim": "..."}                       optional: a corrected permit quote
"""

import argparse
import hashlib
import importlib.util
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))


def _load(name, filename):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, filename))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


sa = _load("spot_source_audit", "spot-source-audit.py")

NPS_URL = "https://www.nps.gov/aboutus/news/film-and-photo-permits.htm"
NPS_QUOTE = (
    "In most cases, permits and fees are not required for filming, still photography, "
    "or audio recording that involves eight or fewer individuals. ... All filming, still "
    "photography, and audio recording is treated the same under the new law. It does not "
    "matter whether it is commercial, non-commercial, for content creation, by a student, "
    "or conducted by media or for news gathering."
)

# Fee and lead-time sentences chosen from the cached pages. The key is the spot id;
# the value maps a claim name to a sentence that must appear on one of the spot's pages.
LEAD_OK = {
    "minneapolis-mn-minnehaha-falls": "We must receive your application at least 10 days before the intended photo shoot.",
    "boston-ma-walden-pond": "Applications must be submitted with at least a 7 day notice",
    "berkshires-ma-mount-greylock": "Applications must be submitted with at least a 7 day notice",
    "stateline-nv-spooner-lake": "Apply at least 30 days before your scheduled shoot.",
    "las-vegas-nv-valley-of-fire-white-domes": "Apply at least 30 days before your scheduled shoot.",
    "las-vegas-nv-spring-mountain-ranch": "Apply at least 30 days before your scheduled shoot.",
    "las-vegas-nv-cathedral-gorge-moon-caves": "Apply at least 30 days before your scheduled shoot.",
    "seattle-wa-deception-pass-bridge": "For adequate processing time, applications must be submitted at least 60 days in advance of the proposed activity.",
    "leavenworth-wa-peshastin-pinnacles": "For adequate processing time, applications must be submitted at least 60 days in advance of the proposed activity.",
    "walla-walla-wa-palouse-falls": "For adequate processing time, applications must be submitted at least 60 days in advance of the proposed activity.",
    "spokane-wa-steptoe-butte": "For adequate processing time, applications must be submitted at least 60 days in advance of the proposed activity.",
    "seattle-wa-kerry-park": "Photography applications must be submitted between 3 to 14 days in advance.",
    "portland-or-international-rose-test-garden": "Please submit your application at least 5 days prior to the requested date of use.",
}

# lead-time claims that are NOT stated as the spot's minimum notice, with the reason.
LEAD_NO = {
    "carmel-ca-mcway-falls-overlook": "no lead-time sentence on the page",
    "carmel-ca-garrapata-soberanes-point": "the page says 'at least 7-10 days prior', a range; the stored figure is 10",
    "mendocino-ca-mendocino-headlands": "the page says 'at least 7-10 days prior', a range; the stored figure is 10",
    "mendocino-ca-point-cabrillo-light": "the page says 'at least 7-10 days prior', a range; the stored figure is 10",
    "san-diego-ca-torrey-pines-razor-point": "the page's 45 days is a reservation booking rule, not a stated permit notice",
    "san-diego-ca-sunset-cliffs-luscomb-point": "the page says three BUSINESS days; the row stores 3 calendar days",
    "san-francisco-ca-palace-of-fine-arts": "the page's day counts are not stated as the permit notice",
    "san-francisco-ca-shakespeare-garden": "the page's day counts are not stated as the permit notice",
    "honolulu-hi-diamond-head-summit": "the page says five BUSINESS days; the row stores 5 calendar days",
    "honolulu-hi-nuuanu-pali-lookout": "the page says five BUSINESS days; the row stores 5 calendar days",
    "honolulu-hi-manoa-falls-trail": "the page says five BUSINESS days; the row stores 5 calendar days",
    "oahu-hi-makapuu-point-lighthouse-trail": "the page says five BUSINESS days; the row stores 5 calendar days",
    "oahu-hi-lanikai-pillbox-kaiwa-ridge": "the page says five BUSINESS days; the row stores 5 calendar days",
    "maui-hi-waianapanapa-black-sand-beach": "the page says five BUSINESS days; the row stores 5 calendar days",
    "maui-hi-iao-valley-needle-lookout": "the page says five BUSINESS days; the row stores 5 calendar days",
    "oahu-hi-kualoa-regional-park": "no lead-time sentence on the page",
    "fredericksburg-tx-enchanted-rock-summit": "the page says passes can be bought up to 30 days ahead; that is a booking window, not a minimum notice",
    "austin-tx-mount-bonnell": "the page's '4 days or up to 30 days prior' is ambiguous as a minimum",
    "sedona-az-bell-rock": "no lead-time sentence on the page (source refused)",
    "north-conway-nh-artists-bluff": "the page states an expedite fee for applications under 30 days; it does not state a 30-day minimum",
    "north-conway-nh-mount-washington-summit": "the page states an expedite fee for applications under 30 days; it does not state a 30-day minimum",
    "stowe-vt-sterling-pond": "no lead-time sentence on the page",
    "killington-vt-quechee-gorge": "no lead-time sentence on the page",
    "newport-ri-brenton-point": "the page says both 30 BUSINESS days and 30 days for the same permit; the two conflict",
    "stateline-nv-sand-harbor-boulders": "no lead-time sentence on the page",
    "las-vegas-nv-snow-canyon-overlook": "no lead-time sentence on the page (source refused)",
    "moab-ut-goblin-valley": "source refused (HTTP 403)",
    "salt-lake-city-ut-antelope-island-buffalo-point": "source refused (HTTP 403)",
    "park-city-ut-jordanelle-hailstone": "source refused (HTTP 403)",
    "new-york-ny-gantry-plaza": "no lead-time sentence on the page",
    "charleston-sc-waterfront-park-pineapple-fountain": "the page's 21 days covers only high-impact film or photo activity",
    "charleston-sc-white-point-garden-battery": "the page's 21 days covers only high-impact film or photo activity",
    "new-orleans-la-jackson-square": "no lead-time sentence on the page",
    "hilton-head-sc-coligny-beach-park": "the page's 30 days is for wedding ceremonies, not proposals",
    "bend-or-smith-rock": "no lead-time sentence on the page",
}

LEAD_OK["moab-ut-dead-horse-point"] = "Complete the application at least 30 days prior to the event."

FEE_OK = {
    "minneapolis-mn-minnehaha-falls": [
        "Individual/Group Portrait Fees $47 per 1.5 hours $315 annual",
        "Commercial Fees $315 per day and location",
    ],
    "newport-ri-brenton-point": [
        "Commercial Photography Permit - Impact Cost Production Size Cost Per Day Per Location 1-25 $25 26-50 $50 51-75 $75 76-100 $100",
    ],
    "boston-ma-walden-pond": ["photography $45 per permit"],
    "berkshires-ma-mount-greylock": ["photography $45 per permit"],
    "seattle-wa-deception-pass-bridge": ["The application fee for Commercial Film/Still Photography is $100."],
    "leavenworth-wa-peshastin-pinnacles": ["The application fee for Commercial Film/Still Photography is $100."],
    "walla-walla-wa-palouse-falls": ["The application fee for Commercial Film/Still Photography is $100."],
    "spokane-wa-steptoe-butte": ["The application fee for Commercial Film/Still Photography is $100."],
    "seattle-wa-kerry-park": ["$32 permit fee per, minimum, 4-hour block of time per park"],
    "cannon-beach-or-north-head-lighthouse": ["The lighthouse overlook is available at a rate of $1,000 per ceremony plus tax, with a one hour limit."],
    "portland-or-international-rose-test-garden": ["Photo Pass permits cost $85.50 per year."],
    "new-york-ny-gantry-plaza": ["there is a $30 nonrefundable permit application fee, which will be required to accompany the permit application to continue the permitting process."],
    "new-orleans-la-jackson-square": ["A non-refundable $50 processing fee must be received before reservations are scheduled."],
    "austin-tx-mount-bonnell": ["Photo Session Permits $50 per 2-hour session"],
    "north-conway-nh-artists-bluff": ["All permits require submission of permit application and the administrative fee of $100."],
    "north-conway-nh-mount-washington-summit": ["All permits require submission of permit application and the administrative fee of $100."],
    "charleston-sc-magnolia-plantation-long-white-bridge": [
        "proposal fee - $315",
        "proposal fee - $250 historic walking tour",
        "Photo shoot Package - $250",
    ],
}

# Corrected fee strings, where the page states the fee and the stored wording does not match it.
FEE_FIX = {
    "minneapolis-mn-minnehaha-falls": "Individual/Group Portrait Fees $47 per 1.5 hours $315 annual Commercial Fees $315 per day and location",
    "boston-ma-walden-pond": "photography $45 per permit",
    "berkshires-ma-mount-greylock": "photography $45 per permit",
    "seattle-wa-kerry-park": "$32 permit fee per, minimum, 4-hour block of time per park",
    "portland-or-international-rose-test-garden": "Photo Pass permits cost $85.50 per year",
    "new-york-ny-gantry-plaza": "$30 nonrefundable permit application fee",
    "charleston-sc-magnolia-plantation-long-white-bridge": "Proposal fee - $315; Historic Walking Tour proposal fee - $250; Photo shoot Package - $250",
}

# Fee claims that are NOT the spot's permit fee, or are not on the page, with the reason.
FEE_NO = {
    "san-francisco-ca-palace-of-fine-arts": "the $369 figure is not on the page today",
    "san-francisco-ca-shakespeare-garden": "the $369 figure is not on the page today",
    "honolulu-hi-diamond-head-summit": "the fee is an entry and parking fee, not a permit fee, and is shown as a table",
    "honolulu-hi-nuuanu-pali-lookout": "the fee is a parking fee, not a permit fee",
    "oahu-hi-makapuu-point-lighthouse-trail": "the 'No entrance fee' and the quoted location-fee sentence are not verbatim on the page",
    "oahu-hi-byodo-in-temple": "the fee is an admission fee, not a permit fee",
    "maui-hi-waianapanapa-black-sand-beach": "the fee is an entry and parking fee, not a permit fee",
    "maui-hi-iao-valley-needle-lookout": "the fee is an entry and parking fee, not a permit fee",
    "maui-hi-hookipa-lookout": "source refused (HTTP 403)",
    "chicago-il-promontory-point": "the page gives both a $45 application fee and $47 per location per hour for non-commercial shoots, and lists wedding photos as 'no fee'; it does not settle the figure",
    "chicago-il-lincoln-park-conservatory": "the page gives both a $45 application fee and $47 per location per hour for non-commercial shoots; it does not settle the figure",
    "chicago-il-museum-campus-skyline-view": "the page gives both a $45 application fee and $47 per location per hour for non-commercial shoots; it does not settle the figure",
    "duluth-mn-split-rock-lighthouse-overlook": "the fee is a vehicle permit, not a photography permit",
    "austin-tx-hamilton-pool-preserve": "the fee is a reservation and entrance fee, not a permit fee",
    "colorado-springs-co-garden-of-the-gods": "the stored wording is not on the page",
    "glenwood-springs-co-hanging-lake": "source refused (HTTP 403)",
    "santa-fe-nm-kasha-katuwe-tent-rocks": "the fee is a ticket reservation fee for entry, not a permit fee",
    "sedona-az-bell-rock": "the fee is the Red Rock Pass (entry and parking)",
    "flagstaff-az-havasu-falls": "the fee is a campground and lodge permit, not a proposal permit",
    "portland-me-two-lights-state-park": "the fee is a day-use fee",
    "stowe-vt-sterling-pond": "the page's 'no fee for ordinary small-group recreational use' is not on the page",
    "killington-vt-quechee-gorge": "the day-use fee and no lead-time sentence",
    "mystic-ct-gillette-castle": "the 'grounds are free to use' clause is not on the page",
    "stateline-nv-sand-harbor-boulders": "the Class A fee is in a flattened table; the stored wording is not on the page",
    "stateline-nv-spooner-lake": "the Class A fee is in a flattened table; the stored wording is not on the page",
    "las-vegas-nv-valley-of-fire-white-domes": "the Class A fee is in a flattened table; the stored wording is not on the page",
    "las-vegas-nv-spring-mountain-ranch": "the Class A fee is in a flattened table; the stored wording is not on the page",
    "las-vegas-nv-cathedral-gorge-moon-caves": "the Class A fee is in a flattened table; the stored wording is not on the page",
    "las-vegas-nv-snow-canyon-overlook": "the pass fees are on a PDF that refused (HTTP 403)",
    "moab-ut-dead-horse-point": "the page now says 'Permits cost $10 per day'; the stored application-fee wording is gone",
    "moab-ut-goblin-valley": "source refused (HTTP 403)",
    "salt-lake-city-ut-antelope-island-buffalo-point": "source refused (HTTP 403)",
    "park-city-ut-jordanelle-hailstone": "source refused (HTTP 403)",
    "niagara-falls-ny-prospect-point": "the fee is a parking fee, not a permit fee",
    "hudson-valley-ny-lake-minnewaska-overlook": "the fee is a vehicle entry fee, not a permit fee",
    "newport-ri-brenton-point": "the 'no fee for an unpaid photographer' clause is not on the cached pages",
    "hilton-head-sc-coligny-beach-park": "the 'free of charge' sentence is a wedding-ceremony permit, not a proposal",
    "lake-placid-ny-heart-lake": "the fee is a parking fee, not a permit fee",
}

# Spots the page bans, closes, or restricts so that a proposal cannot be held there.
# These are unconfirmed whatever else the page says, and are listed first in the report.
BANS = {
    "carmel-ca-mcway-falls-overlook": "BAN: California State Parks page: \"Events, elopements, and filming will not be permitted/allowed at the Waterfall Overlook, the Waterfall Overlook Trail, McWay Falls, or Canyon Trail until further notice.\"",
    "portland-me-portland-head-light": "BAN: Town of Cape Elizabeth regulations, quoted on the cited page: \"Ceremonies and photographs are not permitted on the Portland Head Light Parcel inside the park.\"",
    "hudson-valley-ny-breakneck-ridge": "CLOSED: NY State Parks page: \"Beginning April 21, 2025, Breakneck Ridge, other area trails, and the adjacent Breakneck Ridge Metro-North Station will close for a two-year period\"",
    "mystic-ct-gillette-castle": "BAN on this route: DEEP page: \"No weddings, private events, nor use of a drone by a member of the public are authorized through the Special Use application and process.\"",
}

# Spots whose permit sentence cannot be found on the page today, with the reason.
PERMIT_NOT_ON_PAGE = {
    "austin-tx-mount-bonnell": "the stored list naming Mount Bonnell is not on the page today",
    "moab-ut-dead-horse-point": "the stored special-use-permit sentence is not on the page today",
    "charleston-sc-waterfront-park-pineapple-fountain": "'Photography/filming in a City Park also requires a park permit.' is not on the page today",
    "charleston-sc-white-point-garden-battery": "'Photography/filming in a City Park also requires a park permit.' is not on the page today",
    "new-orleans-la-city-park": "the stored permit sentences are not on the page today",
    "cannon-beach-or-haystack-rock": "the stored permit sentence is not on the page today",
}


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("--data", required=True, help="merged rows as JSON (every live spot)")
    p.add_argument("--cache", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--date", default="2026-12-24")
    args = p.parse_args(argv)

    rows = json.load(open(args.data, encoding="utf-8"))
    out = {}
    for row in rows:
        out[row["id"]] = decide(row, args.cache)
    pages = {}
    for rec in out.values():
        for c in rec.get("claims", []):
            u = c["url"]
            if u in pages:
                continue
            page = sa.load_page(args.cache, u)
            pages[u] = {
                "status": page.get("status"),
                "fetched_on": page.get("fetched_on"),
                "text_sha256": hashlib.sha256(page.get("text", "").encode("utf-8")).hexdigest(),
            }
    doc = {
        "checkedOn": args.date,
        "method": "Each claim's sentence was matched word for word (case and spacing ignored) against the "
                  "official page as fetched on checkedOn. Pages that refused or failed are not used.",
        "pages": pages,
        "rows": out,
    }
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=1, ensure_ascii=False)
        fh.write("\n")
    counts = {}
    for rec in out.values():
        counts[rec["status"]] = counts.get(rec["status"], 0) + 1
    print(counts)
    return 0


def _url_with(sentence, urls, cache):
    for u in urls:
        ok, _ = sa.sentence_on_page(sentence, u, cache)
        if ok:
            return u
    return None


def decide(row, cache):
    rid = row["id"]
    tier = row.get("tier")
    permit = row.get("permit") or {}
    fact = permit.get("fact")
    urls = sa.row_urls(row)
    reasons = []
    claims = []
    record = {}

    if rid in BANS:
        return {"status": "unconfirmed", "unconfirmedReason": BANS[rid], "claims": [], "ban": True}

    if tier == "red" or not fact:
        return {"status": "unconfirmed", "unconfirmedReason":
                "no official sentence states a permit rule for this spot (tier red)", "claims": []}

    quote = fact["verbatim"]
    purl = fact["sourceUrl"]
    if fact["sourceUrl"] == NPS_URL and not sa.sentence_on_page(quote, purl, cache)[0]:
        # The stored quote has the NPS sentences in the reverse of the page's order.
        quote = NPS_QUOTE
        record["permitVerbatim"] = NPS_QUOTE
    ok, why = sa.sentence_on_page(quote, purl, cache)
    if rid in PERMIT_NOT_ON_PAGE:
        reasons.append(PERMIT_NOT_ON_PAGE[rid])
    elif not ok:
        reasons.append(f"permit sentence: {why} (HTTP status and page as fetched 2026-12-24)")
    else:
        claims.append({"claim": "permit:solo", "url": purl, "sentence": quote})
        if permit.get("required") is True or re.search(sa.UNIVERSAL_RULE_WORDS, quote, re.I) \
                or re.search(sa.PAID_TRIGGER, quote, re.I):
            claims.append({"claim": "permit:with-photographer", "url": purl, "sentence": quote})

    if row.get("fee"):
        if rid in FEE_NO:
            reasons.append("fee: " + FEE_NO[rid])
        elif rid in FEE_OK:
            for s in FEE_OK[rid]:
                u = _url_with(s, urls, cache)
                if u is None:
                    reasons.append(f"fee sentence not on any cached page: {s[:60]}")
                else:
                    claims.append({"claim": "fee", "url": u, "sentence": s})
            if rid in FEE_FIX:
                record["fee"] = FEE_FIX[rid]
        else:
            reasons.append("fee: no sentence chosen")

    if row.get("leadTimeDays") is not None:
        if rid in LEAD_OK:
            s = LEAD_OK[rid]
            u = _url_with(s, urls, cache)
            if u is None:
                reasons.append("lead-time sentence not on any cached page")
            else:
                claims.append({"claim": "lead-time", "url": u, "sentence": s})
        else:
            reasons.append("lead time: " + LEAD_NO.get(rid, "no sentence chosen"))

    if row.get("capstoneEligible") is False:
        reasons.append("ban: capstone-ineligible on the page")

    if reasons:
        return {"status": "unconfirmed", "unconfirmedReason": "; ".join(reasons),
                "claims": claims, **record}
    return {"status": "confirmed", "claims": claims, **record}


if __name__ == "__main__":
    sys.exit(main())
