"""Tests for scripts/spot-source-audit.py. Run: python3 -m unittest scripts/test_spot_source_audit.py"""

import importlib.util
import json
import os
import tempfile
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location(
    "spot_source_audit", os.path.join(HERE, "spot-source-audit.py"))
sa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sa)

URL = "https://www.example.gov/permits"
SENTENCE = "A permit is required for any commercial photography shoot in this park."


def page(text, status=200, error=None, raw=""):
    """A cached page. `text` is the page's words; `raw` is its markup (plain text here)."""
    return {"status": status, "error": error, "text": sa.rc.norm(text), "raw": raw,
            "url": URL, "final_url": URL}


class CacheCase(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.cache = self._tmp.name

    def tearDown(self):
        self._tmp.cleanup()

    def put(self, url, p):
        with open(os.path.join(self.cache, sa.cache_key(url) + ".json"), "w", encoding="utf-8") as fh:
            json.dump(p, fh)


class CheckRowTests(CacheCase):
    def test_no_claims_is_unconfirmed(self):
        v = sa.check_row("x", [], self.cache)
        self.assertEqual(v["verdict"], "UNCONFIRMED")
        self.assertEqual(v["reasons"], ["no claim sourced"])

    def test_sentence_on_page_is_confirmed(self):
        self.put(URL, page("Intro. " + SENTENCE + " More text."))
        v = sa.check_row("x", [{"claim": "permit:solo", "url": URL, "sentence": SENTENCE}], self.cache)
        self.assertEqual(v["verdict"], "CONFIRMED")

    def test_altered_sentence_is_unconfirmed(self):
        self.put(URL, page("Intro. A permit is required for any shoot in this park."))
        v = sa.check_row("x", [{"claim": "permit:solo", "url": URL, "sentence": SENTENCE}], self.cache)
        self.assertEqual(v["verdict"], "UNCONFIRMED")
        self.assertIn("permit:solo: sentence not on page", v["reasons"])

    def test_one_missing_claim_makes_the_row_unconfirmed(self):
        self.put(URL, page(SENTENCE))
        claims = [
            {"claim": "permit:solo", "url": URL, "sentence": SENTENCE},
            {"claim": "fee", "url": URL, "sentence": "The fee is $50 per session."},
        ]
        v = sa.check_row("x", claims, self.cache)
        self.assertEqual(v["verdict"], "UNCONFIRMED")
        self.assertEqual(len(v["reasons"]), 1)
        self.assertTrue(v["reasons"][0].startswith("fee:"))

    def test_refused_page_is_unconfirmed_even_if_body_has_the_sentence(self):
        self.put(URL, page(SENTENCE, status=403))
        v = sa.check_row("x", [{"claim": "permit:solo", "url": URL, "sentence": SENTENCE}], self.cache)
        self.assertEqual(v["verdict"], "UNCONFIRMED")
        self.assertIn("permit:solo: http 403", v["reasons"])

    def test_unreachable_page_is_unconfirmed(self):
        self.put(URL, page("", status=None, error="TimeoutError: timed out"))
        v = sa.check_row("x", [{"claim": "permit:solo", "url": URL, "sentence": SENTENCE}], self.cache)
        self.assertEqual(v["verdict"], "UNCONFIRMED")

    def test_url_never_fetched_is_unconfirmed(self):
        v = sa.check_row("x", [{"claim": "permit:solo", "url": URL, "sentence": SENTENCE}], self.cache)
        self.assertEqual(v["verdict"], "UNCONFIRMED")
        self.assertIn("permit:solo: not fetched", v["reasons"])

    def test_block_page_is_unconfirmed(self):
        p = page("Checking your browser before accessing the site. " + SENTENCE)
        p["block_reason"] = None
        self.put(URL, p)
        # A short challenge body with the sentence still counts as a block, never as a match.
        short = page("Just a moment. Enable JavaScript and cookies to continue. " + SENTENCE)
        self.put(URL, short)
        v = sa.check_row("x", [{"claim": "permit:solo", "url": URL, "sentence": SENTENCE}], self.cache)
        self.assertEqual(v["verdict"], "UNCONFIRMED")


class CheckCommandTests(CacheCase):
    def test_marked_row_is_unconfirmed_with_its_reason(self):
        data = os.path.join(self.cache, "data.json")
        with open(data, "w", encoding="utf-8") as fh:
            json.dump([{"id": "a"}], fh)
        claims = os.path.join(self.cache, "claims.json")
        with open(claims, "w", encoding="utf-8") as fh:
            json.dump({"a": {"unconfirmed": True, "unconfirmedReason": "source says closed"}}, fh)
        out = os.path.join(self.cache, "out.json")
        sa.main(["check", "--data", data, "--claims", claims, "--cache", self.cache, "--out", out])
        with open(out, encoding="utf-8") as fh:
            got = json.load(fh)["verdicts"]
        self.assertEqual(got, [{"id": "a", "verdict": "UNCONFIRMED", "reasons": ["source says closed"]}])


class UrlAndAgentTests(unittest.TestCase):
    def test_user_agent_names_the_tool_and_imitates_no_browser(self):
        self.assertEqual(sa.rc.USER_AGENT, sa.USER_AGENT)
        self.assertNotIn("Mozilla", sa.USER_AGENT)
        self.assertIn("SpotsCheck", sa.USER_AGENT)

    def test_row_urls_collects_permit_citations_and_skips_non_http(self):
        row = {
            "permit": {"fact": {"verbatim": "x", "sourceUrl": "https://a.gov/p"}},
            "sourceUrl": "https://a.gov/p",
            "citations": ["https://a.gov/q", "not a url"],
            "crowdWindow": {"verbatim": "y", "sourceUrl": "https://b.gov/c"},
            "privacy": None,
            "disputed": [{"verbatim": "z", "sourceUrl": "https://c.gov/d"}],
        }
        self.assertEqual(
            sorted(sa.row_urls(row)),
            ["https://a.gov/p", "https://a.gov/q", "https://b.gov/c", "https://c.gov/d"],
        )


class ProposeTests(CacheCase):
    """propose: the claims a row makes, derived the way the site derives them."""

    def row(self, **kw):
        base = {"id": "r", "tier": "amber", "sourceUrl": URL, "citations": [URL],
                "permit": {"required": True, "appliesToProposal": False,
                           "fact": {"verbatim": SENTENCE, "sourceUrl": URL}},
                "crowdWindow": None, "privacy": None, "disputed": None,
                "leadTimeDays": None, "fee": None, "blocker": None}
        base.update(kw)
        return base

    def test_red_row_is_unconfirmed_without_claims(self):
        r = self.row(tier="red", permit={"required": "unknown", "appliesToProposal": False, "fact": None})
        out = sa.propose_row(r)
        self.assertEqual(out["claims"], [])
        self.assertTrue(out["unconfirmed"])

    def test_required_permit_claims_solo_and_photographer(self):
        out = sa.propose_row(self.row())
        names = [c["claim"] for c in out["claims"]]
        self.assertEqual(names, ["permit:solo", "permit:with-photographer"])

    def test_no_permit_and_no_paid_trigger_claims_no_photographer_rule(self):
        quote = "Permits are not required for a couple to take personal photographs in this park."
        r = self.row(permit={"required": False, "appliesToProposal": False,
                             "fact": {"verbatim": quote, "sourceUrl": URL}})
        names = [c["claim"] for c in sa.propose_row(r)["claims"]]
        self.assertEqual(names, ["permit:solo"])

    def test_paid_trigger_adds_photographer_claim_with_same_sentence(self):
        quote = "A permit is required for commercial photography for profit on state property."
        r = self.row(permit={"required": False, "appliesToProposal": False,
                             "fact": {"verbatim": quote, "sourceUrl": URL}})
        claims = sa.propose_row(r)["claims"]
        self.assertEqual([c["claim"] for c in claims], ["permit:solo", "permit:with-photographer"])
        self.assertEqual(claims[1]["sentence"], quote)

    def test_fee_and_lead_time_are_listed_as_claims_to_source(self):
        r = self.row(fee="$50 per session", leadTimeDays=14)
        names = [c["claim"] for c in sa.propose_row(r)["claims"]]
        self.assertIn("fee", names)
        self.assertIn("lead-time", names)

    def test_capstone_ineligible_row_claims_the_ban(self):
        r = self.row(capstoneEligible=False, ineligibleReason="Filming is not permitted here.")
        claims = sa.propose_row(r)["claims"]
        ban = [c for c in claims if c["claim"] == "not-proposable"]
        self.assertEqual(len(ban), 1)
        self.assertEqual(ban[0]["sentence"], "Filming is not permitted here.")


class CandidateTests(CacheCase):
    def test_fee_candidate_is_the_sentence_with_the_amount(self):
        text = ("Welcome to the park. Parking is free on weekdays. "
                "A special use permit fee of $50 per hour applies to all commercial shoots. "
                "Restrooms are open.")
        self.put(URL, page(text, raw=text))
        got = sa.candidates(URL, self.cache, needle="$50")
        self.assertEqual(got, ["A special use permit fee of $50 per hour applies to all commercial shoots."])

    def test_lead_time_candidate_needs_days_and_advance_wording(self):
        text = ("The park has 14 hiking trails. Permit applications must be submitted at least 14 days in advance. "
                "Visitors may bring 14 dogs.")
        self.put(URL, page(text, raw=text))
        got = sa.candidates(URL, self.cache, needle="14", lead=True)
        self.assertEqual(got, ["Permit applications must be submitted at least 14 days in advance."])


if __name__ == "__main__":
    unittest.main()
