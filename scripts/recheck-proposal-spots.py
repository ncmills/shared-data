#!/usr/bin/env python3
"""recheck-proposal-spots.py — re-read every proposal-spot source quote. No AI.

For each row in src/proposal-spots-ingested.json, fetch the official source
address of each sourced quote (permit rule, crowd window, privacy, disputed
sources), reduce the page to plain text, and test whether the stored quote is
still on the page word for word after normalisation (case, whitespace, curly
quotes, dashes). Writes data/proposal-spot-research/recheck-<date>.json.

Row results:
  MATCH        every stored quote on the row is on its source page.
  CHANGED      a page was read and at least one stored quote is not on it.
  UNREACHABLE  a source could not be read: network error, timeout, HTTP error,
               a block/challenge/soft-404 notice, or a PDF with no pdftotext.
               Never MATCH.
  NO-QUOTE     the row carries no sourced quote (red rows). Nothing fetched.

A row is CHANGED if any quote is CHANGED, otherwise UNREACHABLE if any quote is
UNREACHABLE, otherwise MATCH. A readable page with the quote missing is the
stronger finding, so it wins.

Fetch policy: one request per second per host, 20 second timeout, two attempts,
a normal browser user agent. No login, no CAPTCHA handling, no retry with a
different user agent. A site that refuses automated reading is UNREACHABLE.

Usage:
  python3 scripts/recheck-proposal-spots.py [--data src/proposal-spots-ingested.json]
      [--out data/proposal-spot-research/recheck-YYYY-MM-DD.json]
      [--cache ~/work/shared-data/spots-recheck-cache] [--date YYYY-MM-DD]
"""

import argparse
import datetime
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import unicodedata
import urllib.error
import urllib.request
from html.parser import HTMLParser

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
)
TIMEOUT_S = 20
ATTEMPTS = 2
HOST_GAP_S = 1.0
MAX_BODY_BYTES = 15 * 1024 * 1024

SKIP_TAGS = {"script", "style", "noscript", "template", "svg", "head"}
BLOCK_TAGS = {
    "p", "div", "br", "li", "ul", "ol", "tr", "td", "th", "table", "section",
    "article", "header", "footer", "nav", "main", "aside", "h1", "h2", "h3",
    "h4", "h5", "h6", "blockquote", "pre", "dt", "dd", "dl", "figure",
    "figcaption", "option", "select", "form", "label", "button",
}
# Pages that say they are a block, a challenge or a missing page. Checked against
# the title always, and against the body only when the body is short: a long
# article that happens to mention a captcha is a real page.
BLOCK_MARKERS = (
    "just a moment", "access denied", "attention required", "are you a robot",
    "request blocked", "captcha", "403 forbidden", "404 not found",
    "page not found", "service unavailable", "unusual traffic",
    "pardon our interruption", "verify you are human", "not found on this server",
    "checking your browser", "enable javascript and cookies to continue",
)
BLOCK_HTML_MARKERS = ("challenge-platform", "cf-chl", "incapsula", "_incap_")
SHORT_BODY_CHARS = 1500

_last_hit = {}


def norm(text):
    """Case, whitespace, curly quotes, dashes and invisible characters only."""
    s = unicodedata.normalize("NFKC", text or "")
    s = s.replace("\u00a0", " ")
    s = re.sub(r"[\u200b-\u200d\ufeff\u00ad]", "", s)
    s = re.sub(r"[\u2018\u2019\u201a\u201b\u2032]", "'", s)
    s = re.sub(r"[\u201c\u201d\u201e\u201f\u2033\u00ab\u00bb]", '"', s)
    s = re.sub(r"[\u2010\u2011\u2012\u2013\u2014\u2015\u2212]", "-", s)
    s = s.replace("\u2026", "...")
    s = s.lower()
    s = re.sub(r"\s+", " ", s).strip()
    # Spacing around punctuation is extraction, not wording: "permit ." is "permit.".
    s = re.sub(r"\s+([.,;:!?)\]])", r"\1", s)
    return re.sub(r"([(\[])\s+", r"\1", s)


class _Text(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.skip = 0
        self.title = []
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        if tag == "title":
            self.in_title = True
        if tag in SKIP_TAGS:
            self.skip += 1
        if tag in BLOCK_TAGS and not self.skip:
            self.parts.append(" ")

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False
        if tag in SKIP_TAGS and self.skip:
            self.skip -= 1
        if tag in BLOCK_TAGS and not self.skip:
            self.parts.append(" ")

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)
        if not self.skip:
            self.parts.append(data)


def html_to_text(html):
    """Plain text of an HTML page. Inline tags join words; block tags separate them."""
    p = _Text()
    p.feed(html)
    p.close()
    return "".join(p.parts)


def html_title(html):
    p = _Text()
    p.feed(html)
    p.close()
    return norm("".join(p.title))


def block_reason(html, text):
    """Why a body is not the authority's page, or None if it looks like one.

    Challenge scripts (Cloudflare's /cdn-cgi/challenge-platform/, Incapsula's
    resource) are embedded on ordinary full pages, so markup alone proves
    nothing. They count only on a short page, where the page IS the challenge.
    A title that says so counts always.
    """
    title = html_title(html or "")
    for m in BLOCK_MARKERS:
        if m in title:
            return f"block: title says '{m}'"
    body = norm(text)
    if len(body) >= SHORT_BODY_CHARS:
        return None
    for m in BLOCK_MARKERS:
        if m in body:
            return f"block: short page says '{m}'"
    raw = (html or "").lower()
    for m in BLOCK_HTML_MARKERS:
        if m in raw:
            return f"block: short page with challenge markup '{m}'"
    return None


def match_quote(quote, page_text):
    """True only if every fragment of the quote is on the page, in order.

    A quote with an ellipsis is several verbatim fragments; each must appear
    and they must appear in the stored order. Nothing else is tolerated.
    """
    q = norm(quote)
    if not q:
        return False
    pos = 0
    for frag in (f.strip() for f in q.split("...")):
        if not frag:
            continue
        i = page_text.find(frag, pos)
        if i < 0:
            return False
        pos = i + len(frag)
    return True


def fetch_text_from_body(body, content_type, url, pdftotext="pdftotext"):
    """Plain text from fetched bytes. PDFs go through pdftotext; nothing else is guessed."""
    ct = (content_type or "").lower()
    is_pdf = "pdf" in ct or body[:5] == b"%PDF-" or url.lower().split("?")[0].endswith(".pdf")
    if is_pdf:
        exe = shutil.which(pdftotext) if os.sep not in pdftotext else pdftotext
        if not exe or not os.path.exists(exe):
            return {"text": None, "raw": "", "error": "pdf: pdftotext not installed"}
        tmp = tempfile.mkdtemp(prefix="recheck-pdf-")
        try:
            path = os.path.join(tmp, "doc.pdf")
            with open(path, "wb") as fh:
                fh.write(body)
            out = subprocess.run(
                [exe, "-enc", "UTF-8", "-q", path, "-"],
                capture_output=True, timeout=60,
            )
            if out.returncode != 0:
                return {"text": None, "raw": "", "error": f"pdf: pdftotext exit {out.returncode}"}
            return {"text": out.stdout.decode("utf-8", "replace"), "raw": "", "error": None}
        except (subprocess.SubprocessError, OSError) as e:
            return {"text": None, "raw": "", "error": f"pdf: {type(e).__name__}"}
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
    charset = None
    m = re.search(r"charset=([\w.-]+)", ct)
    if m:
        charset = m.group(1)
    try:
        html = body.decode(charset or "utf-8")
    except (UnicodeDecodeError, LookupError):
        html = body.decode("utf-8", "replace")
    return {"text": html_to_text(html), "raw": html, "error": None}


def _polite_wait(host):
    last = _last_hit.get(host)
    if last is not None:
        gap = HOST_GAP_S - (time.monotonic() - last)
        if gap > 0:
            time.sleep(gap)
    _last_hit[host] = time.monotonic()


def http_fetch(url):
    """One page, with two attempts. Returns a page dict; never raises."""
    host = urllib.request.urlsplit(url).netloc
    last_err = None
    status = None
    final_url = None
    for attempt in range(ATTEMPTS):
        _polite_wait(host)
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8",
                "Accept-Language": "en-US,en;q=0.8",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
                status = resp.status
                final_url = resp.geturl()
                ctype = resp.headers.get("Content-Type", "")
                body = resp.read(MAX_BODY_BYTES + 1)[:MAX_BODY_BYTES]
            if status and status >= 400:
                last_err = f"http {status}"
                break  # an HTTP error is an answer, not a flake
            red = fetch_text_from_body(body, ctype, final_url or url)
            if red["error"]:
                return _page(status, final_url, red["error"], None, None)
            return _page(status, final_url, None, red["text"], red["raw"])
        except urllib.error.HTTPError as e:
            status = e.code
            last_err = f"http {e.code}"
            if e.code < 500:
                break
        except Exception as e:  # network, timeout, TLS: retry once
            last_err = f"{type(e).__name__}: {e}"
            status = None
        if attempt + 1 < ATTEMPTS:
            time.sleep(2)
    return _page(status, final_url, last_err or "unknown error", None, None)


def _page(status, final_url, error, text, raw):
    if error:
        return {"status": status, "final_url": final_url, "error": error,
                "text": "", "raw": "", "block_reason": None}
    return {"status": status, "final_url": final_url, "error": None,
            "text": norm(text), "raw": raw,
            "block_reason": block_reason(raw, text)}


def _fact_result(quote, url, page):
    base = {"address": url, "http_status": page.get("status")}
    status = page.get("status")
    if page.get("error"):
        return {**base, "result": "UNREACHABLE", "reason": page["error"]}
    if status is None or status >= 400:
        # An error page can still contain the quote (a cached copy, a styled
        # 404). The status is the answer, never the body.
        return {**base, "result": "UNREACHABLE", "reason": f"http {status}"}
    if page.get("block_reason"):
        return {**base, "result": "UNREACHABLE", "reason": page["block_reason"]}
    if match_quote(quote, page["text"]):
        return {**base, "result": "MATCH", "reason": None}
    return {**base, "result": "CHANGED", "reason": "quote not found on page"}


def sourced_facts(row):
    """Every (field, quote, address) the row publishes, in a stable order."""
    out = []
    permit = (row.get("permit") or {}).get("fact")
    if permit:
        out.append(("permit.fact", permit["verbatim"], permit["sourceUrl"]))
    for field in ("crowdWindow", "privacy"):
        f = row.get(field)
        if f:
            out.append((field, f["verbatim"], f["sourceUrl"]))
    for i, f in enumerate(row.get("disputed") or []):
        out.append((f"disputed[{i}]", f["verbatim"], f["sourceUrl"]))
    return out


def evaluate_row(row, fetch):
    """Check every sourced quote on one row. `fetch(url)` returns a page dict."""
    facts = sourced_facts(row)
    if not facts:
        return {
            "id": row["id"], "tier": row.get("tier"),
            "address": None, "http_status": None, "result": "NO-QUOTE",
            "page_sha256": None, "final_url": None, "reason": "no sourced quote",
            "facts": [],
        }
    checked = []
    pages = {}
    for field, quote, url in facts:
        if url not in pages:
            pages[url] = fetch(url)
        r = _fact_result(quote, url, pages[url])
        checked.append({"field": field, **r})
    results = {c["result"] for c in checked}
    if "CHANGED" in results:
        result = "CHANGED"
    elif "UNREACHABLE" in results:
        result = "UNREACHABLE"
    else:
        result = "MATCH"
    primary_url = facts[0][2]
    primary = pages[primary_url]
    text_hash = (
        hashlib.sha256(primary["text"].encode("utf-8")).hexdigest()
        if primary.get("text") else None
    )
    reasons = [f"{c['field']}: {c['reason']}" for c in checked if c["reason"]]
    return {
        "id": row["id"], "tier": row.get("tier"),
        "address": primary_url, "http_status": primary.get("status"),
        "result": result, "page_sha256": text_hash,
        "final_url": primary.get("final_url"),
        "reason": "; ".join(reasons) or None,
        "facts": checked,
    }


def _cached_fetch(cache_dir):
    def fetch(url):
        if cache_dir:
            key = hashlib.sha256(url.encode("utf-8")).hexdigest()[:24]
            path = os.path.join(cache_dir, key + ".json")
            if os.path.exists(path):
                with open(path, encoding="utf-8") as fh:
                    page = json.load(fh)
                # The verdict is recomputed from the stored body, never trusted
                # from the cache: a detector fix must reach pages already fetched.
                if not page.get("error"):
                    page["block_reason"] = block_reason(page.get("raw", ""), page.get("text", ""))
                return page
        page = http_fetch(url)
        if cache_dir:
            with open(path, "w", encoding="utf-8") as fh:
                json.dump(page, fh)
        return page
    return fetch


def main(argv=None):
    here = os.path.dirname(os.path.abspath(__file__))
    root = os.path.dirname(here)
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=os.path.join(root, "src/proposal-spots-ingested.json"))
    ap.add_argument("--date", default=datetime.date.today().isoformat())
    ap.add_argument("--out", default=None)
    ap.add_argument("--cache", default=os.path.expanduser("~/work/shared-data/spots-recheck-cache"))
    args = ap.parse_args(argv)
    out = args.out or os.path.join(
        root, "data/proposal-spot-research", f"recheck-{args.date}.json"
    )
    os.makedirs(args.cache, exist_ok=True)
    with open(args.data, encoding="utf-8") as fh:
        rows = json.load(fh)

    fetch = _cached_fetch(args.cache)
    results = []
    for i, row in enumerate(rows, 1):
        results.append(evaluate_row(row, fetch))
        print(f"[{i}/{len(rows)}] {row['id']}: {results[-1]['result']}", flush=True)
        if i % 10 == 0 or i == len(rows):
            _write(out, args.date, results)
    _write(out, args.date, results)
    counts = {}
    for r in results:
        counts[r["result"]] = counts.get(r["result"], 0) + 1
    print("counts", json.dumps(counts, sort_keys=True))
    return 0


def _write(path, date, results):
    counts = {}
    for r in results:
        counts[r["result"]] = counts.get(r["result"], 0) + 1
    doc = {
        "checked_on": date,
        "rows_checked": len(results),
        "counts": counts,
        "rows": results,
    }
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    os.replace(tmp, path)


if __name__ == "__main__":
    sys.exit(main())
