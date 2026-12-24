# SPOTS5 report: the other 35 dated spots, Magnolia's fees, the "ask the park" list (2026-12-24)

Branch `spots-recheck-1224`, worktree `~/shared-data-spots`, on top of SPOTS4's `3221ccb`. Committed, not pushed. Nothing merged, deployed or pinned.

## Verdict

**40 of 156 spots are dated and 116 show "ask the park"** (SPOTS4 said 45 and 111). The random ten had 8 passes and 2 fails, so I read all 35: **30 pass, 5 fail**. Magnolia's stored fees are corrected and it stays unconfirmed. The names are in `docs/SPOTS5/ASK-THE-PARK.md`.

| | Dated | Ask the park |
|---|---|---|
| All 156 | **40** | **116** |

## Judgment calls for you

- **Pyramid Point and Lake Michigan Overlook.** The servicewide Park Service page says no permit is needed. Sleeping Bear's own page still says commercial photography needs one. Both rows already told the reader to call the park. Earlier passes kept them dated.
- **Cades Cove** is the strictest call. Fee ($50), 30 days, 25 people and 6 vehicles are on the page. The quoted sentence is not, and "historic structure use (religious services)" is not listed as needing the permit. Fixing that quote would let it be dated again.
- **Tunnel View** could also be dated again once the night-photography sentence is corrected.
- **Commercial Use Authorization, not acted on.** Badlands ("You may not conduct commercial activities in a park unit without a valid CUA!") and Olympic ("any form of commercial use activity") state a general business authorization. Neither names portrait photographers, and both pages say photo permits are not needed. I left those rows dated, as earlier passes did. If a hired photographer's authorization counts as a permit claim, many national park rows are affected. NOT MEASURED how many.

## Problems on rows that stay dated (not fixed)

- Two cited pages return HTTP 404: Haleakala (`sunrise-reservations.htm`) and Wild Goose Island (`glac/.../permits.htm`). Their permit claim rests on the servicewide page, which opened.
- Quoted wording differs from the page, same meaning: Badlands ("All permits must be submitted..." is "All Special Use Permits (SUPs) and ... (CUA) need to be submitted..."), Zion shuttle (two sentences), Shenandoah wedding rule (words dropped).
- Kuwohi says the road runs 4/1-11/29; the page now shows 4/1-11/30 for 2027. Yellowstone's road page now lists 2027 dates. Rocky Mountain, Yosemite and Glacier rows describe the 2026 season.

## The 35 rows

| Spot | In sample | Result | Note |
|---|---|---|---|
| asheville-nc-craggy-gardens |  | pass |  |
| bar-harbor-me-cadillac-summit |  | pass |  |
| bar-harbor-me-jordan-pond |  | pass |  |
| bend-or-watchman-overlook |  | pass |  |
| black-hills-sd-pinnacles-overlook |  | pass |  |
| bozeman-mt-lake-butte-overlook | yes | pass |  |
| carmel-ca-point-lobos |  | pass |  |
| cleveland-oh-brandywine-falls | yes | pass |  |
| denver-co-dream-lake-rmnp |  | pass |  |
| flagstaff-az-hopi-point |  | pass |  |
| gatlinburg-tn-cades-cove-wildlife-overlook | yes | **fail** | quoted wedding sentence (incl. historic structure use) not on the page |
| gatlinburg-tn-kuwohi-observation-tower |  | pass |  |
| jackson-hole-wy-oxbow-bend | yes | pass |  |
| jackson-hole-wy-schwabacher-landing | yes | pass |  |
| lake-tahoe-ca-emerald-bay |  | pass |  |
| las-vegas-nv-bryce-sunset-point |  | pass |  |
| las-vegas-nv-zabriskie-point |  | pass |  |
| las-vegas-nv-zion-canyon-junction-bridge |  | pass |  |
| maui-hi-haleakala-summit |  | pass |  |
| moab-ut-delicate-arch |  | pass |  |
| moab-ut-mesa-arch | yes | pass |  |
| new-york-ny-conservatory-garden | yes | pass |  |
| outer-banks-nc-cape-hatteras |  | pass |  |
| san-francisco-ca-battery-spencer |  | pass |  |
| san-francisco-ca-tunnel-view |  | **fail** | row says "prohibited without a permit"; page does not say that |
| seattle-wa-hurricane-ridge | yes | pass |  |
| seattle-wa-reflection-lakes |  | pass |  |
| st-augustine-fl-castillo-de-san-marcos |  | **fail** | page behind the permit-conditions claim answered HTTP 500 twice |
| traverse-city-mi-pyramid-point-overlook | yes | **fail** | park's own permits page requires a permit for commercial photography |
| traverse-city-mi-sleeping-bear-lake-michigan-overlook |  | **fail** | same contradiction as Pyramid Point |
| tucson-az-signal-hill-saguaro | yes | pass |  |
| washington-dc-hawksbill-summit |  | pass |  |
| washington-dc-tidal-basin |  | pass |  |
| whitefish-mt-hidden-lake-overlook |  | pass |  |
| whitefish-mt-wild-goose-island |  | pass |  |

## Job 2: Magnolia Plantation

The page today says: proposal fee $250, historic walking tour proposal fee $315, photo shoot package $250. The record's `fee` now says that, matching `data/proposal-spot-research/spots-southeast.json`, which was already right. The swap was in `scripts/build-spot-sources-2026-12-24.py` (line 150), which I did not edit or run. It stays unconfirmed: the page offers a paid package and states no rule that a proposal must be booked.

## What changed

- `src/proposal-spot-sources-2026-12-24.json`: 5 rows set to unconfirmed with a `SPOTS5:` reason; Magnolia's fee and reason corrected.
- `src/proposal-spots-ingested.json`: regenerated by `scripts/ingest-proposal-spots.ts`. 6 rows differ (the 5 and Magnolia), same 135 ids.
- `src/proposal-spot-sources.test.ts`: counts now 40 and 116; two new tests.
- `docs/SPOTS5/`: this report, `ASK-THE-PARK.md`, `sample-2026-12-24.json` (seed 1637, population 35 sorted ids), `kept-check-2026-12-24.json`.

## Proof

| What | Command | Result |
|---|---|---|
| Pages opened today | `spot-source-audit.py fetch`, one at a time, 4-5 s apart, cache `~/work/shared-data/spots5-1224/cache` | HTTP 200 except the two 404s above and Castillo's permit-conditions page (500, retried once) |
| Tests fail first | `tsx --test src/proposal-spot-sources.test.ts` before the record edit | 18 pass, 3 fail |
| After | the five spot test files | 58 pass, 0 fail |
| Kept claim sentences on today's pages | `spot-source-audit.py check` on the 30 passes | 30 confirmed, 0 unconfirmed |
| Ban and closure sentences | `sentence_on_page` on the four pages fetched today | all four on the page |
| Typecheck | `node_modules/.bin/tsc --noEmit -p .` | no errors |

## Not done or not verified

- The 10 dated rows SPOTS4 kept were not re-read.
- For park pages I searched for permit, fee, commercial and photo wording and read the passages found; I did not read every page end to end.
- Reasons in `ASK-THE-PARK.md` for rows I did not touch come from the stored record. Their pages were not re-read.
- Only the four ban pages were re-read for bans. Peshastin's winter closure was not re-checked.
- engagedmoon was not built, tested or rendered.

## Steps for the integrator

1. Decide the judgment calls above.
2. Merge `spots-recheck-1224` after review. Then run `node_modules/.bin/tsx --test src/proposal-spot-sources.test.ts scripts/ingest-proposal-spots-sources.test.ts` and `node_modules/.bin/tsc --noEmit -p .`.
3. Apply SPOTS2 steps 3 to 7, expecting **40 dated and 116 "ask the park"**. Show the owner before the pin.
4. Undo: revert the SPOTS5 commit.
