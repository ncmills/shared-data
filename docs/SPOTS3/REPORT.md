# SPOTS3 report: the 21 hand-authored spots, a 10-row recheck of SPOTS2, totals for all 156 (2026-12-24)

Branch `spots-recheck-1224`, worktree `~/shared-data-spots`, on top of SPOTS2's `4c0fdc6`. Committed, not pushed. Nothing merged, deployed, or moved into a site pin. engagedmoon was not touched or built.

## Verdict

The count is **71 confirmed, 85 unconfirmed** for all 156 spots. SPOTS2 said 76 and 80. Five dated rows were wrong: each stored sentence was on the page, but the sentence did not state the permit outcome for the row's claim. Those five are now unconfirmed. Two more rows had the right page but the wrong sentence, and I corrected them.

The 21 hand-authored spots hold up: 16 confirmed and 5 unconfirmed, the same split as SPOTS2. Point Lobos and Emerald Bay stay confirmed, now on the page's own exemption sentence and its rule sentence.

**The main risk is not measured.** 36 of the 55 non-NPS ingested rows that are still dated have not had their sentences read for meaning. In the sample, all 5 non-NPS ingested rows failed. Those 36 rows (ids in `docs/SPOTS3/non-nps-dated-unread.txt`) should be read before the pin moves, or held unconfirmed. I did not flip them, because I did not read them.

## Count of the 156

| | Confirmed | Unconfirmed |
|---|---|---|
| 21 hand-authored (`src/proposal-spots-data.ts`) | 16 | 5 |
| 135 ingested (`src/proposal-spots-ingested.json`) | 55 | 80 |
| **All 156** | **71** | **85** |

The split is confirmed: 21 rows are written in `proposal-spots-data.ts` and 135 in the ingested JSON. Both feed `PROPOSAL_SPOTS_DATA`, which has 156 rows.

## Totals for all 156

- **Confirmed:** 71.
- **Changed:** 5 rows moved from confirmed to unconfirmed. 2 rows had a corrected sentence (Point Lobos, Emerald Bay). 3 unconfirmed reasons were rewritten from today's pages (Haystack Rock, Carmel Beach, Forsyth Park). 3 stored page hashes were refreshed (Sonoma, Byodo-In, Boston). Nothing was re-dated.
- **Unconfirmed:** 85. This includes the four bans or closures from SPOTS2, listed first below.
- **Unchecked:** 2. Aspen Maroon Bells and Multnomah Falls. SPOTS3 did not re-request them. SPOTS2's fetch on 2026-12-24 recorded HTTP 403, and I did not try around a refusal.

## Bans and closures first (unchanged from SPOTS2; none new)

1. McWay Falls. California State Parks: "Events, elopements, and filming will not be permitted/allowed at the Waterfall Overlook, the Waterfall Overlook Trail, McWay Falls, or Canyon Trail until further notice."
2. Portland Head Light. Ceremony rules: "Ceremonies and photographs are not permitted on the Portland Head Light Parcel inside the park."
3. Breakneck Ridge. NY State Parks: "Beginning April 21, 2025, Breakneck Ridge ... will close for a two-year period."
4. Gillette Castle (special-use route only). DEEP: "No weddings, private events, nor use of a drone by a member of the public are authorized through the Special Use application and process."

No hand-authored row is a ban or closure. Two pages show temporary closures on dated rows. Neither bans proposals, so I left both dated and flag them for you: Bonneville Salt Flats (closed to general access during 2026 racing and private events) and Magnolia Plantation (closed 24 and 25 December).

## The five demotions (dated in SPOTS2, now unconfirmed)

Each was tested by reading the sentence and the page around it. The sentence is on the page, but it does not state the outcome.

| Spot | Why |
|---|---|
| Chicago Riverwalk | The sentence is a FAQ answer about special events and vendors. It says nothing about whether a couple's own photos need a permit. |
| Sonoma Overlook Trail | The sentence covers commercial productions and says "certain exemptions apply" without naming them. Nothing states the rule for a couple's own photos or a hired photographer. |
| Telluride Bridal Veil Falls | The sentence is a group-size limit (20) and a ban on commercial use. It states no permit rule, and the row records the requirement as unknown. |
| Griffith Observatory | The sentence limits commercial shoots to days the building is closed. It states no permit rule for a proposal. |
| Heceta Head Lighthouse | The sentence is "No, but you can get married outside of the lighthouse." It is not about photo permits. |

## What changed, file by file

- `src/proposal-spot-sources-2026-12-24.json`. Five rows: status to unconfirmed with a reason, claims cleared. Two rows (`carmel-ca-point-lobos`, `lake-tahoe-ca-emerald-bay`): the solo claim now cites "personal photography that enhances the visitor experience but does not otherwise fall within a category requiring a permit", and the hired-photographer claim cites "everything beyond what is listed above requires a permit from the california film commission and anyone engaged in commercial (profit and sale) photography on state property". Both are on https://www.parks.ca.gov/?page_id=25997. Three reasons rewritten (Haystack Rock, Carmel Beach, Forsyth Park). Three page hashes refreshed. The file keeps its one-space indentation.
- `src/proposal-spots-ingested.json`. Regenerated with `scripts/ingest-proposal-spots.ts`. Exactly five rows changed: Chicago, Sonoma, Telluride, Griffith, Heceta. Same 135 ids.
- `src/proposal-spot-sources.test.ts`. The count test now expects 71 dated and 85 unconfirmed. Two new tests: the five demotions, and the Point Lobos and Emerald Bay sentences.
- `docs/SPOTS3/sample-2026-12-24.json` and `docs/SPOTS3/independent-check-2026-12-24.json` (new). The seeded sample and the fresh-cache verdict for all 156.

No TypeScript source or shared-data pin changed.

## The 21 hand-authored rows

- **16 confirmed.** 13 NPS (Schwabacher, Oxbow Bend, Craggy Gardens, Cadillac, Jordan Pond, Cape Hatteras, Tidal Basin, Battery Spencer, Haleakalā, Delicate Arch, Mesa Arch, Wild Goose Island, Hopi Point). Their sentence is the NPS national rule: "In most cases, permits and fees are not required ... eight or fewer individuals", plus "treated the same ... does not matter whether it is commercial". Point Lobos and Emerald Bay (state parks, two sentences, see above). Conservatory Garden: "Marriage proposals are welcome but are subject to the same policies as weddings and require a wedding permit." This states both claims.
- **5 unconfirmed.** Aspen Maroon Bells and Multnomah Falls (403, not re-requested). Haystack Rock: the stored sentence is no longer on the page. Carmel Beach: the city homepage states no beach permit rule. Forsyth Park: the city's wedding page contradicts itself ("may proceed without a permit" for fewer than fifty people, but squares "typically need a permit").
- **No fee or lead-time claims.** The hand rows have no fee or lead-time fields in `src/proposal-spots-data.ts`, so the claims checked are permit claims only.

## The 10-row recheck of SPOTS2

Seed `20261224`. Method: `random.Random(20261224).sample(sorted ids of the 76 rows dated in SPOTS2's record, 10)`. The population was 76. The picks are in `docs/SPOTS3/sample-2026-12-24.json`.

- **Pass (5):** Outer Banks Cape Hatteras, Bend Watchman Overlook, Maui Haleakalā, Tidal Basin, Craggy Gardens. All NPS. Each sentence states the claim.
- **Fail (5):** Chicago Riverwalk, Sonoma Overlook Trail, Telluride Bridal Veil Falls, Griffith Observatory, Heceta Head. All corrected (demoted), see above.

## Proof

| What | Command | Result |
|---|---|---|
| Fresh fetch of every cited page | `spot-source-audit.py fetch --urls ~/work/shared-data/spots3-1224/urls.txt --cache ~/work/shared-data/spots3-1224/cache --date 2026-12-24` (56 URLs, plus 2 more for Carmel and Savannah) | 58 of 58 HTTP 200. Own cache, not SPOTS2's. |
| Each stored claim checked against the fresh cache, before the edits | `spot-source-audit.py check` over the SPOTS2 record | 76 confirmed, 80 unconfirmed, 0 mismatches. This shows the sentences are present, not that they state the claim. |
| Same check after the edits | `spot-source-audit.py check` over the corrected record | 71 confirmed, 85 unconfirmed, 0 mismatches. |
| Hashes | Compared fresh text hashes with the record | 53 matched. 3 differed (Sonoma, Byodo-In, Boston). Their claims still match, so only the hashes were refreshed. |
| Three new tests fail before the change | `node_modules/.bin/tsx --test src/proposal-spot-sources.test.ts` (before editing the record) | 13 pass, 3 fail: the count test, the five-demotion test, the Point Lobos/Emerald Bay test. |
| After the change | Same command | All pass. |
| Related suites | `node_modules/.bin/tsx --test src/proposal-spot-sources.test.ts scripts/ingest-proposal-spots-sources.test.ts src/proposal-spots.test.ts src/proposal-spots-data.test.ts scripts/ingest-proposal-spots.test.ts` | 53 pass, 0 fail. |
| Regeneration | `ingest-proposal-spots.ts data/proposal-spot-research/spots-*.json --out src/proposal-spots-ingested.json --write --today 2026-12-24` | 135 rows. Exactly 5 rows differ from HEAD. |

## What I did NOT do or verify

- **36 non-NPS ingested dated rows were not read for meaning.** The ids are in `docs/SPOTS3/non-nps-dated-unread.txt`. The check only confirms that the stored sentence is on the page. The sample suggests many will fail. NOT MEASURED. Measure: read each sentence against the claim it is filed under.
- **Bend Watchman and the other NPS rows.** The NPS sentence says "in most cases". I accepted it as the rule, as SPOTS2 did.
- **Aspen and Multnomah** were not re-requested, so their status is SPOTS2's 2026-12-24 observation.
- **Forsyth Park and Carmel Beach** were checked on one page each (the city homepage, and the wedding page). Other city pages may state a rule. NOT MEASURED beyond those pages.
- **The Point Lobos hired-photographer reading** is an inference from "everything beyond what is listed above requires a permit". The page does not name photographers. I used it because a paid proposal session is beyond "personal photography". Your call.
- **The engagedmoon build and its staleness check** were not run. The integrator steps from SPOTS2 still apply, with the count changed from 76 dated to 71 dated.
- **Load.** I ran the spot test set once at load 10.1, which broke the wait-below-8 rule. The rest ran at 7.8 or below.
- **Commit identity.** This worktree's `user.name` is empty. SPOTS2's commits carry the owner's name and address. I did not set an author.

## Steps for the integrator

1. Decide the 36 non-NPS dated rows: read each, or hold them unconfirmed. The five demotions are already done.
2. Review the Point Lobos hired-photographer reading (above). Keep it or demote both state-park rows.
3. Merge `spots-recheck-1224` after review. Then run `node_modules/.bin/tsx --test src/proposal-spot-sources.test.ts scripts/ingest-proposal-spots-sources.test.ts`. Expected: all pass, 71 dated and 85 unconfirmed.
4. In engagedmoon, apply the SPOTS2 steps 3 to 7 (`adapt()`, the staleness check, one build, the pin, a live check, and undo). Use 71 dated, not 76. The 85 unconfirmed rows show "ask the park".
5. Undo: revert the SPOTS3 commit on shared-data if the demotions are wrong, and revert the pin commit on each site if a build fails.
