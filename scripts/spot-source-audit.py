#!/usr/bin/env python3
"""spot-source-audit.py: fetch the official pages behind the proposal spots, and
check each claim a spot makes against the page text.

Stdlib only, no AI. Reuses the matcher and HTML-to-text code in
scripts/recheck-proposal-spots.py (loaded by path), with two differences:

  * the user agent names this tool instead of imitating a browser. A host that
    refuses an automated client (HTTP 403, a challenge page) is reported as
    UNREACHABLE and the spot is left unconfirmed. Nothing here works round a block.
  * the page cache lives in the folder you pass (never in the repo), and every
    cached page records the date it was fetched.

Subcommands:

  urls   --data FILE --out FILE
         Write the unique http(s) source URLs of every row, one per line.

  fetch  --urls FILE --cache DIR [--date YYYY-MM-DD]
         Fetch each URL once (cached as JSON: status, final URL, text, error).

  check  --data FILE --claims FILE --cache DIR [--date YYYY-MM-DD] --out FILE
         Verify a claims file (one entry per spot id) against the cached pages.
         A claim passes only if its sentence is on the page, in the stored order.
         Writes a verdict per spot: CONFIRMED, UNCONFIRMED (with reasons).
"""

import argparse
import datetime
import hashlib
import importlib.util
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

USER_AGENT = "SpotsCheck/1.0 (official-source data verification; automated, no contact)"


def _load_recheck():
    path = os.path.join(HERE, "recheck-proposal-spots.py")
    spec = importlib.util.spec_from_file_location("recheck_proposal_spots", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    mod.USER_AGENT = USER_AGENT
    return mod


rc = _load_recheck()


def row_urls(row):
    """Every official URL a row's claims could rest on."""
    out = []
    permit = (row.get("permit") or {}).get("fact")
    if permit:
        out.append(permit["sourceUrl"])
    if row.get("sourceUrl"):
        out.append(row["sourceUrl"])
    out.extend(row.get("citations") or [])
    for field in ("crowdWindow", "privacy"):
        f = row.get(field)
        if f:
            out.append(f["sourceUrl"])
    for f in row.get("disputed") or []:
        out.append(f["sourceUrl"])
    kept = [u for u in out if isinstance(u, str) and u.startswith(("http://", "https://"))]
    return list(dict.fromkeys(kept))


def cache_key(url):
    return hashlib.sha256(url.encode("utf-8")).hexdigest()[:24]


def load_rows(path):
    with open(path, encoding="utf-8") as fh:
        return json.load(fh)


PAID_TRIGGER = (
    r"pay(ing|s|ment)? (another person|a person|someone|a company)|charging for (their|his|her) services"
    r"|paid (photographer|vendor)|\bprofit\b|commercial[^.]{0,40}(photograph|film|use|activit)"
    r"|doing business|for commercial purposes"
)
UNIVERSAL_RULE_WORDS = (
    r"treated the same|regardless of (whether|purpose|commercial|intent)|does not matter whether"
    r"|whether .{0,40}commercial or non-?commercial|for any (photo|film) ?shoot, professional or otherwise"
)


def propose_row(row):
    """The claims a row makes, as the site derives them, each with its sentence.

    A claim with sentence None is one the row makes that no sentence has been
    found for yet (fee, lead time). `check` treats that as unconfirmed.
    """
    import re
    rid = row["id"]
    permit = row.get("permit") or {}
    fact = permit.get("fact")
    if row.get("tier") == "red" or not fact:
        return {"id": rid, "claims": [], "unconfirmed": True,
                "unconfirmedReason": "no official sentence states a rule for this spot (tier red or no permit quote)"}
    url = fact["sourceUrl"]
    quote = fact["verbatim"]
    claims = [{"claim": "permit:solo", "url": url, "sentence": quote}]
    if permit.get("required") is True or re.search(UNIVERSAL_RULE_WORDS, quote, re.I) \
            or re.search(PAID_TRIGGER, quote, re.I):
        claims.append({"claim": "permit:with-photographer", "url": url, "sentence": quote})
    if row.get("fee"):
        claims.append({"claim": "fee", "url": None, "sentence": None, "value": row["fee"]})
    if row.get("leadTimeDays") is not None:
        claims.append({"claim": "lead-time", "url": None, "sentence": None,
                       "value": row["leadTimeDays"]})
    if row.get("capstoneEligible") is False:
        reason = row.get("ineligibleReason") or ""
        m = re.search(r'"([^"]+)"', reason)
        claims.append({"claim": "not-proposable", "url": row.get("sourceUrl"),
                       "sentence": m.group(1) if m else reason})
    return {"id": rid, "claims": claims, "unconfirmed": False, "unconfirmedReason": None}


def _sentences(page):
    import re
    body = rc.html_to_text(page["raw"]) if page.get("raw") else page.get("text", "")
    body = re.sub(r"\s+", " ", body).strip()
    return [x.strip() for x in re.split(r"(?<=[.!?])\s+", body) if x.strip()]


def candidates(url, cache, needle, lead=False):
    """Sentences on the cached page that carry `needle`. For a lead time they must
    also name days, weeks or months and say the notice is due in advance."""
    import re
    page = load_page(cache, url)
    if page is None or page.get("error") or (page.get("status") or 0) >= 400:
        return []
    out = []
    for sent in _sentences(page):
        low = sent.lower()
        if lead:
            if not re.search(r"(?<![\d$.])%s(?![\d])" % re.escape(needle), low):
                continue
            if not re.search(r"\b(day|days|week|weeks|month|months)\b", low):
                continue
            if not re.search(r"advance|notice|prior|before|ahead|lead time|in advance", low):
                continue
        elif needle.lower() not in low:
            continue
        out.append(sent)
    return out


def cmd_urls(args):
    rows = load_rows(args.data)
    urls = sorted({u for r in rows for u in row_urls(r)})
    with open(args.out, "w", encoding="utf-8") as fh:
        fh.write("\n".join(urls) + "\n")
    print(f"{len(urls)} unique URLs from {len(rows)} rows -> {args.out}")
    return 0


def cmd_fetch(args):
    os.makedirs(args.cache, exist_ok=True)
    with open(args.urls, encoding="utf-8") as fh:
        urls = [u.strip() for u in fh if u.strip()]
    done = 0
    for url in urls:
        path = os.path.join(args.cache, cache_key(url) + ".json")
        if os.path.exists(path):
            continue
        page = rc.http_fetch(url)
        page["url"] = url
        page["fetched_on"] = args.date
        with open(path, "w", encoding="utf-8") as fh:
            json.dump(page, fh)
        done += 1
        status = page.get("status")
        print(f"{status if status else 'ERR'}\t{page.get('error') or ''}\t{url}", flush=True)
    print(f"fetched {done} new; {len(urls)} listed", flush=True)
    return 0


def load_page(cache, url):
    path = os.path.join(cache, cache_key(url) + ".json")
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as fh:
        page = json.load(fh)
    if not page.get("error"):
        page["block_reason"] = rc.block_reason(page.get("raw", ""), page.get("text", ""))
    return page


def sentence_on_page(sentence, url, cache):
    """(ok, reason). ok only if the sentence is on the cached page for this URL."""
    page = load_page(cache, url)
    if page is None:
        return False, "not fetched"
    if page.get("error"):
        return False, f"unreachable: {page['error']}"
    if (page.get("status") or 0) >= 400:
        return False, f"http {page.get('status')}"
    if page.get("block_reason"):
        return False, page["block_reason"]
    if rc.match_quote(sentence, page.get("text", "")):
        return True, "on page"
    return False, "sentence not on page"


def check_row(spot_id, claims, cache):
    """Verdict for one spot. `claims` is a list of {claim, url, sentence}.

    CONFIRMED needs at least one claim and every claim on its page. Anything
    else is UNCONFIRMED with the first reason found.
    """
    if not claims:
        return {"id": spot_id, "verdict": "UNCONFIRMED", "reasons": ["no claim sourced"]}
    reasons = []
    for c in claims:
        if not c.get("sentence"):
            reasons.append(f"{c.get('claim', '?')}: no sentence found")
            continue
        ok, why = sentence_on_page(c.get("sentence", ""), c.get("url", ""), cache)
        if not ok:
            reasons.append(f"{c.get('claim', '?')}: {why}")
    verdict = "CONFIRMED" if not reasons else "UNCONFIRMED"
    return {"id": spot_id, "verdict": verdict, "reasons": reasons}


def cmd_check(args):
    rows = load_rows(args.data)
    with open(args.claims, encoding="utf-8") as fh:
        claims = json.load(fh)
    by_id = {r["id"]: r for r in rows}
    verdicts = []
    for spot_id, entry in claims.items():
        if spot_id not in by_id:
            verdicts.append({"id": spot_id, "verdict": "UNCONFIRMED", "reasons": ["id not in data"]})
            continue
        if entry.get("unconfirmed"):
            verdicts.append({"id": spot_id, "verdict": "UNCONFIRMED",
                             "reasons": [entry.get("unconfirmedReason", "marked unconfirmed")]})
            continue
        verdicts.append(check_row(spot_id, entry.get("claims", []), args.cache))
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump({"date": args.date, "verdicts": verdicts}, fh, indent=1)
    confirmed = sum(1 for v in verdicts if v["verdict"] == "CONFIRMED")
    print(f"confirmed {confirmed}, unconfirmed {len(verdicts) - confirmed}")
    return 0


def _needle_for_fee(fee):
    import re
    m = re.search(r"\$\s?[\d][\d,]*(?:\.\d+)?", fee)
    return m.group(0).replace(" ", "") if m else None


def _row_candidate_urls(row):
    return row_urls(row)


def cmd_propose(args):
    """Write each row's claims, with candidate sentences for the claims that need a
    human choice (fee and lead time). The candidates are read from the cache; nothing
    is accepted automatically."""
    rows = load_rows(args.data)
    out = {}
    for row in rows:
        prop = propose_row(row)
        urls = _row_candidate_urls(row)
        cands = {}
        for c in prop["claims"]:
            if c["sentence"] is not None:
                continue
            if c["claim"] == "fee":
                needle = _needle_for_fee(c["value"])
                lead = False
            else:
                needle = str(c["value"])
                lead = True
            found = []
            if needle:
                for u in urls:
                    for sent in candidates(u, args.cache, needle, lead=lead):
                        found.append({"url": u, "sentence": sent})
            cands[c["claim"]] = found[:6]
        prop["candidates"] = cands
        out[row["id"]] = prop
    with open(args.out, "w", encoding="utf-8") as fh:
        json.dump(out, fh, indent=1, ensure_ascii=False)
    total = sum(1 for p in out.values() for c in p["claims"] if c["sentence"] is None)
    print(f"{len(out)} rows; {total} claims need a sentence -> {args.out}")
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    today = datetime.date.today().isoformat()

    u = sub.add_parser("urls")
    u.add_argument("--data", required=True)
    u.add_argument("--out", required=True)
    u.set_defaults(fn=cmd_urls)

    f = sub.add_parser("fetch")
    f.add_argument("--urls", required=True)
    f.add_argument("--cache", required=True)
    f.add_argument("--date", default=today)
    f.set_defaults(fn=cmd_fetch)

    pr = sub.add_parser("propose")
    pr.add_argument("--data", required=True)
    pr.add_argument("--cache", required=True)
    pr.add_argument("--out", required=True)
    pr.set_defaults(fn=cmd_propose)

    c = sub.add_parser("check")
    c.add_argument("--data", required=True)
    c.add_argument("--claims", required=True)
    c.add_argument("--cache", required=True)
    c.add_argument("--date", default=today)
    c.add_argument("--out", required=True)
    c.set_defaults(fn=cmd_check)

    args = p.parse_args(argv)
    return args.fn(args)


if __name__ == "__main__":
    sys.exit(main())
