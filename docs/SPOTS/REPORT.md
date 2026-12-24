# SPOTS report: re-read of the proposal-spot source quotes, 2026-12-24

Branch `spots-recheck-1224`, cut from origin/main. Not pushed. Nothing in ~/engagedmoon was touched.

## Verdict

The rules are not all unchanged, but nothing in the dataset was moved by a guess. Of the 135 live spots, 100 now carry a per-row `verifiedOn` of 2026-12-24. Each one either matched its source page word for word today, or was corrected from that page today. The other 35 keep no date. They are: 19 rows refused or unreadable (17 with HTTP 403, 1 with HTTP 520, 1 PDF that did not parse); 10 red rows with no sourced quote, so nothing to re-read; and 6 rows whose quote is no longer on the page, where I could not map a replacement without a human decision (7 quotes).

Engagedmoon will fall back to 2026-08-06 for those 35 rows. On 2027-01-02 that fallback still puts them inside the 30-day warning window, so `check-spot-staleness` would still fail the build for them. The 100 dated rows are not due until 2027-06-22. The engagedmoon edit that makes this work is below.

Only one row's rule actually changed. Hamilton Pool (Austin) no longer lists its March to October and November to February reservation seasons. Its daily reservation periods are unchanged. No fee and no lead time changed anywhere.

## Counts

Per row, as found today (data at HEAD, before any correction):

| Result | Rows |
|---|---|
| MATCH | 77 |
| CHANGED | 29 |
| UNREACHABLE | 19 |
| NO-QUOTE | 10 |
| **Total** | **135** |

Per quoted fact (a row can carry a permit quote, a crowd quote, a privacy quote and disputed quotes): 221 facts, 156 MATCH, 31 CHANGED, 34 UNREACHABLE.

After the hand re-read corrections, same run on the corrected data (`recheck-2026-12-24-verify.json`):

| Result | Rows | Facts |
|---|---|---|
| MATCH | 100 | 180 |
| CHANGED | 6 | 7 |
| UNREACHABLE | 19 | 34 |
| NO-QUOTE | 10 | — |

Ten rows are red with no sourced quote at all, so there was nothing to re-read. Four red rows carry a crowd, privacy or disputed quote but no permit quote. They were checked on those quotes.

## Rows whose RULE, FEE or LEAD TIME changed

**Fee: none. Lead time: none. Tier: none** (the firewall passes on all 135 rows before and after, and no green row is demoted by the corroboration rule).

**Rule changed (one row):**

| Row | Field | Address | Old quote (stored) | New quote (page, 2026-12-24) |
|---|---|---|---|---|
| austin-tx-hamilton-pool-preserve | crowdWindow | https://parks.traviscountytx.gov/parks/hamilton-pool-preserve | Reservations Required to Enter Preserve Every Day March - October Every day November - February Weekends and Travis County Holidays Morning Reservation Period 9:00 am - 12:30 pm Afternoon Reservation Period 2:00 pm - 5:30 pm | Reservations Required to Enter Preserve Every Day Morning Reservation Period 9:00 am - 12:30 pm Afternoon Reservation Period 2:00 pm - 5:30 pm |

The seasonal split is not in the page text any more. I read the page; the stored seasons are absent from it.

**Rule unchanged, quote corrected (wording or splice, not substance):**

| Rows | Field | Address | Old quote (stored) | New quote (page, 2026-12-24) | Why |
|---|---|---|---|---|---|
| 17 rows: traverse-city-mi-pyramid-point-overlook, traverse-city-mi-sleeping-bear-lake-michigan-overlook, denver-co-dream-lake-rmnp, whitefish-mt-hidden-lake-overlook, tucson-az-signal-hill-saguaro, gatlinburg-tn-kuwohi-observation-tower, bozeman-mt-lake-butte-overlook, seattle-wa-hurricane-ridge, seattle-wa-reflection-lakes, bend-or-watchman-overlook, las-vegas-nv-zabriskie-point, las-vegas-nv-zion-canyon-junction-bridge, las-vegas-nv-bryce-sunset-point, black-hills-sd-pinnacles-overlook, washington-dc-hawksbill-summit, san-francisco-ca-tunnel-view, cleveland-oh-brandywine-falls | permit | https://www.nps.gov/aboutus/news/film-and-photo-permits.htm | "All filming, still photography, and audio recording is treated the same under the new law. It does not matter whether it is commercial, non-commercial, for content creation, by a student, or conducted by media or for news gathering. In most cases, permits and fees are not required for filming, still photography, or audio recording that involves eight or fewer individuals." | "In most cases, permits and fees are not required for filming, still photography, or audio recording that involves eight or fewer individuals. ... All filming, still photography, and audio recording is treated the same under the new law. It does not matter whether it is commercial, non-commercial, for content creation, by a student, or conducted by media or for news gathering." | Both sentences are on the page, in the opposite order, with other text between. The stored quote was spliced. The rule is the same. |
| sedona-az-bell-rock | permit | https://www.fs.usda.gov/r03/coconino/permits | "Permits are not required for a wedding when: 1. Fewer than 75 people … and no sound equipment." | "Permits are not required for a wedding when: Fewer than 75 people … and no sound equipment." | The stored "1." is a list marker the page does not show. |
| new-orleans-la-jackson-square | permit | https://nola.gov/next/parks-parkways/topics/event-rules-regulations/photography-in-jackson-square/ | "All commercial, professional, staged, planned or formal photography must be scheduled and permitted." | "All commercial, professional, staged, planned, or formal photography must be scheduled and permitted." | Comma only. |
| new-orleans-la-jackson-square | privacy | same | "…backdrop for photography whether professional, planned, formal or staged." | "…backdrop for photography, whether professional, planned, formal, or staged." | Comma only. |
| stateline-nv-sand-harbor-boulders | privacy | https://parks.nv.gov/parks/lake-tahoe-nevada-state-park | "…is strickly prohibited…" | "…is strictly prohibited…" | Stored typo. |
| seattle-wa-kerry-park | permit | https://www.seattle.gov/parks/reserve/photography-permits | "Photography Permit is required from the Event Scheduling Office if you are a hired photographer, plan to hire a photographer, and/or plan to sell or profit from any photos/videos taken on Parks property." | "A Photography Permit is required from the Event Scheduling Office if you have hired or plan to hire a photographer." | Reworded. The hired-photographer permit rule is the same. The "sell or profit" clause is not in this paragraph on the page; I did not add it. |
| boston-ma-public-garden | permit | https://www.boston.gov/departments/parks-and-recreation/parks-rules-and-regulations | "No person shall, in any public park … under the control of the Parks and Recreation Commission; unless under a lease … engage in any commercial enterprise …" | "unless under a lease or concession granted under Chapter 365 of the Acts of 1897, and unless a written permit be on their person or prominently displayed, engage in any commercial enterprise or solicit business or display or distribute any commercial advertising matter" | The stored quote spliced the opening of section 1 to a later clause. The operative clause is on the page verbatim. |

## Rows I could not confirm, and why

Thirty-five rows have no `verifiedOn`. Each one is in `recheck-2026-12-24-verify.json`.

**Refused by the host (HTTP 403). I did not work around these.** 17 rows on these hosts: parks.ny.gov (7 rows), stateparks.utah.gov (5), mass.gov (2), floridastateparks.org, mauicounty.gov, portland.gov (1 each). Each host refused the request with 403 to a normal browser user agent, so no page text was read. The 19 unreadable rows carry 34 quotes in total. Rows affected: maui-hi-hookipa-lookout; boston-ma-walden-pond; berkshires-ma-mount-greylock; las-vegas-nv-snow-canyon-overlook; moab-ut-dead-horse-point; moab-ut-goblin-valley; salt-lake-city-ut-antelope-island-buffalo-point; park-city-ut-jordanelle-hailstone; niagara-falls-ny-prospect-point; finger-lakes-ny-watkins-glen-gorge; finger-lakes-ny-letchworth-middle-falls; hudson-valley-ny-lake-minnewaska-overlook; hudson-valley-ny-breakneck-ridge; montauk-ny-montauk-point; new-york-ny-gantry-plaza; amelia-island-fl-fort-clinch; portland-or-international-rose-test-garden.

**Unreadable, not refused:**
- palm-springs-ca-tramway-mountain-station: the PDF returned HTTP 520 (origin error) on both attempts.
- portland-me-two-lights-state-park: the PDF returned HTTP 202 and `pdftotext` cannot read it (exit 1). I did not look further into the file.

**Page read, stored quote not on it, and no replacement I could confirm:**
- san-diego-ca-torrey-pines-razor-point, crowdWindow. The stored "Gates open at 07:15 a.m. and close at Sunset." is gone. The page now says "Day use parking available from 7:00 a.m. to sunset." That is a different claim about parking, not a gate time. A crowd window needs a person to decide whether it maps, so I did not substitute it.
- north-conway-nh-mount-washington-summit, crowdWindow. The stored seasonal hours (June 13 to October 12; 8:30 to 5:00 and 6:00) are not in the server-rendered page text. They may be rendered by script. I did not render the page.
- austin-tx-mount-bonnell, permit. The stored list naming Mt. Bonnell is not on the page. The page now gives a $50 photo session fee and booking terms, and I could not find the parks list in it. Not confirmed.
- charleston-sc-waterfront-park-pineapple-fountain and charleston-sc-white-point-garden-battery, permit. "Photography/filming in a City Park also requires a park permit." is not on the page. The page has the heading "Film and Photography Permits" but not that sentence.
- new-orleans-la-city-park, permit and privacy. "Personal-use film and photo shoots do not need a permit." and "A permit is required for any commercial, professional, or university-level photo or film shoot." are not on the page.

**No sourced quote (red rows, nothing to re-read):** traverse-city-mi-mission-point-lighthouse-park, traverse-city-mi-clinch-park, taos-nm-rio-grande-gorge-bridge, phoenix-az-papago-hole-in-the-rock, phoenix-az-camelback-echo-canyon, newport-ri-cliff-walk, key-west-fl-mallory-square, lake-placid-ny-whiteface-summit, lake-placid-ny-heart-lake, lake-placid-ny-john-brown-farm.

**Row that changed on re-try:** bozeman-mt-artist-point (Yellowstone's Artist Point) returned HTTP 500 on the first run and 200 on the retry. Its crowd and disputed quotes then matched, so it is one of the 77 as-found MATCH rows and carries a date.

## What changed, file by file

- `scripts/recheck-proposal-spots.py` (new). Stdlib only, no AI. `evaluate_row` checks every sourced quote on a row against its own address. `match_quote` requires each fragment (split on "...") to appear in order. `norm` handles case, whitespace, curly quotes, dashes, NBSP, zero-width characters, and spacing before punctuation. `block_reason` marks challenge and soft-404 pages UNREACHABLE. An HTTP 4xx or 5xx is always UNREACHABLE, whatever the body says. One request per second per host, a 20-second timeout, two attempts, a normal browser user agent. Page cache at `~/work/shared-data/spots-recheck-cache`, outside the repo.
- `scripts/test_recheck_proposal_spots.py` (new). 30 tests.
- `scripts/ingest-proposal-spots.ts`. New `--today` flag (defaults to the machine date). New `verifiedOnProblem`, called after validation. A `verifiedOn` must be a YYYY-MM-DD string, a real calendar day, and not after today. Anything else rejects the row with a printed reason. A missing `verifiedOn` is fine and gets no date invented.
- `scripts/ingest-proposal-spots.test.ts` (new). Six tests through the real script, plus one that checks every committed `verifiedOn` is a real date not after today.
- `src/proposal-spots.ts`. `ProposalSpot` gains an optional `verifiedOn?: string` with a doc comment.
- `scripts/apply-recheck-2026-12-24.py` (new). The one-off hand re-read: it writes the 23 corrected quotes and sets the dates. It is idempotent. It runs the recheck again to `recheck-2026-12-24-verify.json`, and sets `verifiedOn` only where the row is MATCH as found or is a corrected row that now matches.
- `src/proposal-spots-ingested.json`. 24 quotes on 23 rows corrected (21 permit, 2 privacy, 1 crowd, as listed above). 100 rows gain `verifiedOn: "2026-12-24"`. Nothing else changed: no tier, fee or lead time. The 4 accessNote edits in commit 15dfdc5 are untouched.
- `data/proposal-spot-research/recheck-2026-12-24.json` (new). As found, per row: id, tier, address (permit quote's page), http_status, result, page_sha256 (SHA-256 of the normalised page text), final_url, reason, and each quoted fact's field, address, status and result.
- `data/proposal-spot-research/recheck-2026-12-24-verify.json` (new). Same, after the corrections.
- `docs/SPOTS/inventory-before-2026-12-24.tsv` (new). Per row: id, tier, permit address and stored quote as at HEAD, and the as-found result.

Two false results found on the way:
1. The first run marked 29 real pages as blocked, because Cloudflare's bot script sits on ordinary pages. The fix counts challenge markup only on a page under 1,500 characters. Two tests that fail on the old code cover it.
2. While writing the tests I saw that an HTTP 404 or 500 whose body contained the quote would have returned MATCH. I fixed it before the first test run, so there is a test for it but no recorded run that failed on the unfixed code.

## Proof

| Claim | Command | Result |
|---|---|---|
| Recheck matcher and block detection | `python3 -m unittest scripts/test_recheck_proposal_spots.py` | 30 tests, OK. Includes altered quote → CHANGED, error page with quote → UNREACHABLE, block/challenge page → UNREACHABLE, real page embedding the Cloudflare script → not a block. |
| Date check in ingest | `node_modules/.bin/tsx --test scripts/ingest-proposal-spots.test.ts` | Six date cases plus committed-data check: pass. Red before the check was added (future, impossible and non-ISO dates landed). |
| Related data and schema | `node_modules/.bin/tsx --test scripts/ingest-proposal-spots.test.ts src/proposal-spots.test.ts src/proposal-spots-data.test.ts` | 36 of 36 pass. |
| Typecheck | `node_modules/.bin/tsc --noEmit -p .` | Exit 0. |
| Firewall on corrected data | `tsx` one-off calling `validateProposalSpot` and `downgradeIfUncorroborated` on HEAD and corrected rows | 135 of 135 valid both times; no green demoted. |
| Live check | As found: `git show HEAD:src/proposal-spots-ingested.json > <tmp>` then `python3 scripts/recheck-proposal-spots.py --data <tmp> --date 2026-12-24 --out data/proposal-spot-research/recheck-2026-12-24.json`. Corrections: `python3 scripts/apply-recheck-2026-12-24.py` | As-found: MATCH 77, CHANGED 29, UNREACHABLE 19, NO-QUOTE 10. Verify: MATCH 100, CHANGED 6, UNREACHABLE 19, NO-QUOTE 10. |
| Data diff is what it should be | `git diff` against HEAD, plus a field-by-field compare | Fields changed: permit, crowdWindow, privacy, verifiedOn. 21 permit quotes, 2 privacy quotes, 1 crowd quote. Tiers, fees, lead times unchanged. |
| Staleness, simulated with engagedmoon's formula (180 days, 30-day warning window) | Python reproducing `daysUntilStale` on the committed data | Before: on 2027-01-02 after 00:00 UTC, 135 rows in the warning window. After: 0 expired, 35 in the warning window, 100 not due until 2027-06-22. I did not run engagedmoon's own script. |

## What I did NOT do or verify

- I did not push, merge, deploy, or touch ~/engagedmoon or any site repo. I made no edit to engagedmoon. The change below is for the integrator.
- I did not run engagedmoon's build or `check-spot-staleness`. The 2027-01-02 result is my reproduction of its formula, not its output.
- I did not run the full test suite, per the brief. Only the related suites above.
- A MATCH means the stored quote is present on the page. It does not mean the page's meaning is unchanged elsewhere. I did not read the 100 MATCH pages one by one.
- The 19 refused or unreadable rows are unconfirmed. I did not try another user agent, a headless browser, or an archive copy.
- I did not re-run the ingest from its batch files (see the caveat below), so the tier logic was checked by the firewall on the corrected rows, not by a full regeneration.
- The Kerry Park and Boston corrections are my reading of what the page says now. The brief asked for a second reader on rule changes. I did not get one. The Hamilton Pool seasonal removal is the change most worth a second look.
- The crowd-window quotes are only checked for presence. Some of them describe hours, which may not be what a crowd window means. That is a product question.

## Steps for the integrator

1. **Engagedmoon (not done by me).** In `~/engagedmoon` (origin/main), in `adapt()` at `src/lib/proposal-spots.ts` around lines 368 to 370, change:
   - `verifiedOn: VERIFIED_ON,` to `verifiedOn: s.verifiedOn ?? VERIFIED_ON,`
   - `researched_on: VERIFIED_ON,` to `researched_on: s.verifiedOn ?? VERIFIED_ON,`
   - `recheckDueOn: addDays(VERIFIED_ON, recheckOffset(s.id)),` to `recheckDueOn: addDays(s.verifiedOn ?? VERIFIED_ON, recheckOffset(s.id)),`

   `PROPOSAL_SPOTS_DATA` is imported around line 58 of the same file. Confirm that import reads a copy that carries the new `verifiedOn` field, and that `SharedProposalSpot` has `verifiedOn?: string`. Then run its tests.
2. **Staleness after that edit.** On 2027-01-02, `check-spot-staleness` would report 0 expired and 35 expiring within 30 days, and fail the build. Those 35 are the rows listed as unconfirmed. Decide before 2027-01-03 either to re-read them (the 19 refused hosts need a different route, not this agent), or to exempt the 10 red no-quote rows from the staleness guard, since they carry no quote that can go stale. That is an engagedmoon decision.
3. **Regeneration caveat.** `src/proposal-spots-ingested.json` is headed "GENERATED", but the batch files in `data/proposal-spot-research/` still carry the stored quotes. A regeneration from those batches would revert the 23 quote corrections and the dates. Either fold the corrections into the batches, or run `python3 scripts/apply-recheck-2026-12-24.py` after any regeneration. This drift predates my work: the four accessNote edits in commit 15dfdc5 are also absent from the batches.
4. **Single-batch ingest exits 1.** Running the ingest on one batch file fails because the three hand-read exclusions match nothing in it. That is existing, deliberate behaviour (the script's own comment says so). Not changed here.
5. Review and push when you are ready. The branch is local only.
