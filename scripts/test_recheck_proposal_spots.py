"""Tests for recheck-proposal-spots.py. Run from the repo root:

    python3 -m unittest scripts/test_recheck_proposal_spots.py

Every test that could pass for the wrong reason has a sibling that fails for
the right one. The matcher is only trusted once it has been shown to say
CHANGED for an altered quote and never MATCH for an error or block page.
"""

import importlib.util
import os
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location(
    "recheck", os.path.join(HERE, "recheck-proposal-spots.py")
)
rc = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(rc)

QUOTE = (
    "A permit is required for any film shoot at this park, including "
    "still photography for weddings and proposals."
)
PAGE_HTML = f"""<html><head><title>Film permits</title></head>
<body><nav>Menu</nav><script>var x = "{QUOTE}";</script>
<div><p>Film permits.</p><p>{QUOTE.replace('for weddings',
 '<strong>for</strong> weddings')}</p></div></body></html>"""


def page(status=200, html=PAGE_HTML, url="https://example.gov/permits"):
    text = rc.html_to_text(html)
    return {
        "status": status,
        "final_url": url,
        "error": None,
        "text": rc.norm(text),
        "raw": html,
        "block_reason": rc.block_reason(html, text),
    }


def fact(verbatim, url="https://example.gov/permits"):
    return {"verbatim": verbatim, "sourceUrl": url}


def row(**kw):
    base = {
        "id": "r1",
        "tier": "amber",
        "permit": {"fact": fact(QUOTE)},
        "crowdWindow": None,
        "privacy": None,
        "disputed": [],
        "sourceUrl": "https://example.gov/permits",
    }
    base.update(kw)
    return base


class MatcherCanFail(unittest.TestCase):
    def test_unaltered_quote_matches(self):
        self.assertEqual(rc.match_quote(QUOTE, page()["text"]), True)

    def test_altered_quote_is_not_found(self):
        altered = QUOTE.replace("required", "not required")
        self.assertEqual(rc.match_quote(altered, page()["text"]), False)

    def test_one_changed_word_is_changed_at_row_level(self):
        altered = QUOTE.replace("film shoot", "motion shoot")
        r = rc.evaluate_row(row(permit={"fact": fact(altered)}), lambda u: page())
        self.assertEqual(r["result"], "CHANGED")
        self.assertEqual(r["http_status"], 200)

    def test_unaltered_quote_gives_match_at_row_level(self):
        r = rc.evaluate_row(row(), lambda u: page())
        self.assertEqual(r["result"], "MATCH")


class NormalisationOnly(unittest.TestCase):
    def test_case_and_spacing_are_ignored(self):
        self.assertTrue(rc.match_quote("A PERMIT   is\nrequired", rc.norm("a permit is required")))

    def test_curly_quotes_and_dashes_are_ignored(self):
        page_text = rc.norm("the \u201cSpecial Use\u201d permit \u2014 required")
        self.assertTrue(rc.match_quote('the "Special Use" permit - required', page_text))

    def test_nbsp_and_zero_width_are_ignored(self):
        page_text = rc.norm("a\u00a0permit\u200b is required")
        self.assertTrue(rc.match_quote("a permit is required", page_text))

    def test_space_before_punctuation_is_ignored(self):
        # Research extraction sometimes splits a sentence before its full stop.
        self.assertTrue(rc.match_quote("requires a Special Use Permit .", rc.norm("requires a special use permit.")))
        self.assertTrue(rc.match_quote("the park ( NPS ) rule", rc.norm("the park (NPS) rule")))

    def test_space_removal_never_joins_words(self):
        self.assertFalse(rc.match_quote("special use", rc.norm("specialuse")))

    def test_normalisation_does_not_drop_words(self):
        # Dropping a word must still fail: normalisation is not fuzzy matching.
        self.assertFalse(rc.match_quote("a permit is required", rc.norm("a permit is")))

    def test_ellipsis_joined_fragments_must_appear_in_order(self):
        page_text = rc.norm("first part here and then later the second part")
        self.assertTrue(rc.match_quote("first part here ... second part", page_text))
        self.assertFalse(rc.match_quote("second part ... first part here", page_text))


class BlockAndErrorPagesNeverMatch(unittest.TestCase):
    def test_http_error_with_quote_in_body_is_unreachable(self):
        r = rc.evaluate_row(row(), lambda u: page(status=404))
        self.assertEqual(r["result"], "UNREACHABLE")
        self.assertNotEqual(r["result"], "MATCH")

    def test_http_500_is_unreachable(self):
        r = rc.evaluate_row(row(), lambda u: page(status=500))
        self.assertEqual(r["result"], "UNREACHABLE")

    def test_network_error_is_unreachable(self):
        err = {"status": None, "final_url": None, "error": "timeout", "text": "", "raw": "", "block_reason": None}
        r = rc.evaluate_row(row(), lambda u: err)
        self.assertEqual(r["result"], "UNREACHABLE")

    def test_block_notice_containing_the_quote_is_never_match(self):
        html = f"<html><head><title>Just a moment...</title></head><body>{QUOTE}</body></html>"
        r = rc.evaluate_row(row(), lambda u: page(html=html))
        self.assertEqual(r["result"], "UNREACHABLE")
        self.assertIn("block", r["facts"][0]["reason"])

    def test_short_access_denied_page_is_blocked(self):
        html = "<html><body>Access Denied. Request blocked.</body></html>"
        self.assertIsNotNone(rc.block_reason(html, rc.html_to_text(html)))

    def test_long_article_mentioning_captcha_is_not_a_block(self):
        body = "captcha " + ("word " * 2000)
        html = f"<html><head><title>Guide</title></head><body><p>{body}</p></body></html>"
        self.assertIsNone(rc.block_reason(html, rc.html_to_text(html)))

    def test_cloudflare_challenge_markup_is_blocked(self):
        html = '<html><body><div id="challenge-platform"></div></body></html>'
        self.assertIsNotNone(rc.block_reason(html, rc.html_to_text(html)))

    def test_real_page_that_embeds_cloudflare_bot_script_is_not_a_block(self):
        # Cloudflare puts /cdn-cgi/challenge-platform/ on ordinary pages. A full
        # article carrying that script is the page, not a challenge.
        script = "<script src='/cdn-cgi/challenge-platform/scripts/jsd/main.js'></script>"
        body = "<p>Film permits are required for commercial shoots. </p>" * 200
        html = f"<html><head><title>Permits</title>{script}</head><body>{body}</body></html>"
        self.assertIsNone(rc.block_reason(html, rc.html_to_text(html)))

    def test_short_cloudflare_check_page_is_blocked(self):
        html = ("<html><head><title>example.gov</title></head><body>"
                "Checking your browser before accessing example.gov. "
                "Enable JavaScript and cookies to continue."
                "<script src='/cdn-cgi/challenge-platform/x.js'></script></body></html>")
        self.assertIsNotNone(rc.block_reason(html, rc.html_to_text(html)))

    def test_long_page_that_embeds_incapsula_resource_is_not_a_block(self):
        body = "<p>Wedding and proposal rules for the city park. </p>" * 150
        html = ("<html><head><title>Parks</title><script src='/_Incapsula_Resource'></script>"
                f"</head><body>{body}</body></html>")
        self.assertIsNone(rc.block_reason(html, rc.html_to_text(html)))

    def test_soft_404_title_is_blocked(self):
        html = "<html><head><title>Page Not Found</title></head><body>nothing</body></html>"
        self.assertIsNotNone(rc.block_reason(html, rc.html_to_text(html)))


class MixedFactsAndNoQuote(unittest.TestCase):
    def test_row_with_no_quote_is_no_quote_and_is_not_fetched(self):
        calls = []

        def fetch(u):
            calls.append(u)
            return page()

        r = rc.evaluate_row(row(permit={"fact": None}), fetch)
        self.assertEqual(r["result"], "NO-QUOTE")
        self.assertEqual(calls, [])

    def test_crowd_quote_that_changed_makes_the_row_changed(self):
        r0 = row(crowdWindow=fact("the trails are quiet at sunrise"))
        r = rc.evaluate_row(r0, lambda u: page())
        self.assertEqual(r["result"], "CHANGED")

    def test_row_is_match_only_if_every_quote_matches(self):
        r0 = row(crowdWindow=fact("Quiet at sunrise.", "https://example.gov/crowds"))
        pages = {
            "https://example.gov/permits": page(),
            "https://example.gov/crowds": page(html="<html><body>Quiet at sunrise.</body></html>"),
        }
        r = rc.evaluate_row(r0, lambda u: pages[u])
        self.assertEqual(r["result"], "MATCH")
        self.assertEqual(len(r["facts"]), 2)

    def test_changed_outranks_unreachable(self):
        r0 = row(crowdWindow=fact("gone words", "https://example.gov/crowds"))
        pages = {
            "https://example.gov/permits": page(),
            "https://example.gov/crowds": {"status": 503, "final_url": None,
                                           "error": "http 503", "text": "",
                                           "raw": "", "block_reason": None},
        }
        r = rc.evaluate_row(r0, lambda u: pages[u])
        self.assertEqual(r["result"], "UNREACHABLE")


class PdfPath(unittest.TestCase):
    def test_pdf_without_pdftotext_is_unreachable_not_match(self):
        r = rc.fetch_text_from_body(b"%PDF-1.4 fake", "application/pdf", "https://x.gov/a.pdf", pdftotext="/nonexistent/pdftotext")
        self.assertIsNone(r["text"])
        self.assertIsNotNone(r["error"])


class TextReduction(unittest.TestCase):
    def test_inline_tags_do_not_insert_spaces(self):
        self.assertEqual(rc.norm(rc.html_to_text("per<b>mit</b> is")), "permit is")

    def test_block_tags_separate_words(self):
        self.assertIn("first second", rc.norm(rc.html_to_text("<p>first</p><p>second</p>")))

    def test_script_and_style_are_dropped(self):
        t = rc.norm(rc.html_to_text("<style>a{}</style><script>var q='x'</script>body"))
        self.assertEqual(t, "body")


if __name__ == "__main__":
    unittest.main()
