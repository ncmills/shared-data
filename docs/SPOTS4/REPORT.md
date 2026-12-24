# SPOTS4 report: the 36 dated spots nobody had read for meaning (2026-12-24)

Branch `spots-recheck-1224`, worktree `~/shared-data-spots`, on top of SPOTS3's `b330017`. Committed, not pushed. Nothing merged, deployed or pinned. No other repo was touched.

## Verdict

**45 of 156 spots are confirmed and 111 are unconfirmed** (SPOTS3 said 71 and 85). Of the 36 rows, **10 are kept and 26 are demoted**. The usual failure: the sentence is on the page but is about weddings, commercial shoots, group size or reservations, not a couple proposing with a hired photographer.

| | Confirmed | Unconfirmed |
|---|---|---|
| 21 hand-authored | 16 | 5 |
| 135 ingested | 29 | 106 |
| **All 156** | **45** | **111** |

## For your attention

- **Magnolia Plantation has its fees swapped.** The page's plain proposal fee is $250 and the historic walking tour proposal is $315. The row says the reverse. The old sentence match passed because it ran across two packages. The row is demoted; the stored fee text is unchanged and still wrong. Whether the live site shows it: not checked.
- **Minneapolis (Minnehaha Falls) could be dated again** if someone corrects the row. The page says "You must obtain a permit for still photo shoots", but the row records the requirement as unknown.
- **Brooklyn Bridge Park, a judgment to check.** The special-event page says "host your marriage proposal", but requires that permit only for more than 20 people or a reserved space. I kept both rows.
- **Seattle Kerry Park.** The page also says personal-use photos generally need no permit, and separately that a hired photographer does. I kept it on the hired-photographer sentence.
- **Washington parks.** The permit is the photographer's and lasts a year. I read the $100 and 60 days as applying to it, since the page and the fee schedule list one film/photography application.
- **Re-running `scripts/build-spot-sources-2026-12-24.py` would undo SPOTS3 and SPOTS4.** Both edited the record it writes, not the builder. The count tests would fail, so it would be noticed.

## One line per row

| Spot | Result | Page (first cited) | Reason |
|---|---|---|---|
| berkshires-ma-mount-greylock | **kept** | https://www.mass.gov/how-to/apply-for-a-state-parks-photography-or-a-filmvideo-production-permit | professional photography needs a permit; $45; 7 days' notice |
| boston-ma-walden-pond | **kept** | https://www.mass.gov/info-details/weddings-at-state-parks | without a wedding permit, photos need a special use permit; $45; 7 days |
| chattanooga-tn-point-park-lookout-mountain | **kept** | https://www.nps.gov/chch/planyourvisit/permitsandreservations.htm | no permit for eight or fewer, commercial or not |
| leavenworth-wa-peshastin-pinnacles | **kept** | https://parks.wa.gov/passes-permits/permits/commercial-filming-and-photography-permits | up to two paid staff need a permit; $100; 60 days; sentence corrected |
| new-york-ny-bbp-granite-prospect | **kept** | https://brooklynbridgepark.org/plan-your-visit/get-a-permit/wedding-permits/ | personal engagement photos need no permit (20 people or fewer, handheld) |
| new-york-ny-bbp-pebble-beach | **kept** | https://brooklynbridgepark.org/plan-your-visit/get-a-permit/wedding-permits/ | same rule as Granite Prospect |
| seattle-wa-deception-pass-bridge | **kept** | https://parks.wa.gov/passes-permits/permits/commercial-filming-and-photography-permits | same as Peshastin; sentence corrected |
| seattle-wa-kerry-park | **kept** | https://www.seattle.gov/parks/reserve/photography-permits | hired photographer needs a permit; $32; 3 to 14 days ahead |
| spokane-wa-steptoe-butte | **kept** | https://parks.wa.gov/passes-permits/permits/commercial-filming-and-photography-permits | same as Peshastin; sentence corrected |
| walla-walla-wa-palouse-falls | **kept** | https://parks.wa.gov/passes-permits/permits/commercial-filming-and-photography-permits | same as Peshastin; sentence corrected |
| boston-ma-public-garden | demoted | https://www.boston.gov/departments/parks-and-recreation/parks-rules-and-regulations | the sentence bars unpermitted commercial enterprise; it does not say a couple's proposal with a photographer needs no permit, which the row claims |
| cannon-beach-or-ecola-point | demoted | https://stateparks.oregon.gov/index.cfm?do=v.page&id=132 | the page is about commercial photography and says only that some parks may require permits; it states no rule for this park or for a couple with a hired photographer |
| cannon-beach-or-north-head-lighthouse | demoted | https://parks.wa.gov/find-park/state-parks/cape-disappointment-state-park/north-head-lighthouse-wedding-day-use-site | the page gives a $1,000 rate per wedding ceremony; it states no permit rule or fee for a proposal or for photos |
| charleston-sc-magnolia-plantation-long-white-bridge | demoted | https://www.magnoliaplantation.com/photoshoots-and-proposals | the row's fee labels are swapped against the page: the page's plain proposal fee is $250, and $315 is the historic walking tour proposal |
| door-county-wi-cave-point-county-park | demoted | https://www.co.door.wi.gov/766/Door-County-Park-Rentals | the page says some county parks may be reserved for weddings and events; it states no permit rule for photos or a proposal |
| door-county-wi-door-bluff-headlands-county-park | demoted | https://www.co.door.wi.gov/766/Door-County-Park-Rentals | the page says some county parks may be reserved for weddings and events; it states no permit rule for photos or a proposal |
| door-county-wi-eagle-tower-peninsula-state-park | demoted | https://dnr.wisconsin.gov/topic/parks/rules/weddings | the sentence is about small weddings; the same page says a wedding photographer must first get a commercial use permit, which the row does not state |
| door-county-wi-ellison-bluff-county-park | demoted | https://www.co.door.wi.gov/766/Door-County-Park-Rentals | the page says some county parks may be reserved for weddings and events; it states no permit rule for photos or a proposal |
| finger-lakes-ny-letchworth-middle-falls | demoted | https://parks.ny.gov/documents/regions/FilmingPhotographySoundRecordingPermitApplication.pdf | the page exempts visitors using cameras for their own personal use; it does not say a hired photographer is exempt |
| finger-lakes-ny-watkins-glen-gorge | demoted | https://parks.ny.gov/documents/regions/FilmingPhotographySoundRecordingPermitApplication.pdf | the page exempts visitors using cameras for their own personal use; it does not say a hired photographer is exempt |
| hood-river-or-crown-point-vista-house | demoted | https://stateparks.oregon.gov/index.cfm?do=v.page&id=132 | the page is about commercial photography and says only that some parks may require permits; it states no rule for this park or for a couple with a hired photographer |
| mackinac-island-mi-arch-rock | demoted | https://www.mackinacparks.com/about/media/film-and-photography-guidelines-2/ | the page is a filming and media guideline asking for advance arrangement; it states no permit rule for a couple's proposal, and the row records the requirement as unknown |
| mackinac-island-mi-british-landing | demoted | https://www.mackinacparks.com/about/media/film-and-photography-guidelines-2/ | the page is a filming and media guideline asking for advance arrangement; it states no permit rule for a couple's proposal, and the row records the requirement as unknown |
| mackinac-island-mi-fort-holmes | demoted | https://www.mackinacparks.com/about/media/film-and-photography-guidelines-2/ | the page is a filming and media guideline asking for advance arrangement; it states no permit rule for a couple's proposal, and the row records the requirement as unknown |
| mackinac-island-mi-sugarloaf-rock | demoted | https://www.mackinacparks.com/about/media/film-and-photography-guidelines-2/ | the page is a filming and media guideline asking for advance arrangement; it states no permit rule for a couple's proposal, and the row records the requirement as unknown |
| minneapolis-mn-minnehaha-falls | demoted | https://www.minneapolisparks.org/permits/photography__filming_permits/ | the page says a permit is required for still photo shoots, but the row records the requirement as unknown and cites a definition that states no requirement |
| new-york-ny-central-park-bethesda-terrace | demoted | https://nyceventpermits.nyc.gov/parks/ | the page states that a permit reserves space and is required for events over 20 people; it does not say a proposal with a hired photographer needs none |
| new-york-ny-central-park-bow-bridge | demoted | https://nyceventpermits.nyc.gov/parks/ | the page states that a permit reserves space and is required for events over 20 people; it does not say a proposal with a hired photographer needs none |
| new-york-ny-fort-tryon-heather-garden | demoted | https://nyceventpermits.nyc.gov/parks/ | the page states that a permit reserves space and is required for events over 20 people; it does not say a proposal with a hired photographer needs none |
| palm-springs-ca-tramway-mountain-station | demoted | https://pstramway.com/wp-content/uploads/2025/04/2025.03.23-Palm-Springs-Aerial-Tramway-Rules-Regulations-and-Policies.pdf | the rules bar unauthorized photography for commercial purposes; they state no rule for a couple with a hired photographer |
| portland-or-international-rose-test-garden | demoted | https://www.portland.gov/parks/customer-service-center | the 5-day notice is in the page's general application section, not the Photo Pass section the fee comes from, and a non-resident surcharge is omitted |
| provincetown-ma-herring-cove | demoted | https://www.nps.gov/caco/planyourvisit/special-use-permits.htm | the sentence is the general special-use definition on a page last updated in 2021; it does not clearly state that a proposal with a photographer needs a permit |
| salt-lake-city-ut-bonneville-salt-flats | demoted | https://www.blm.gov/visit/bonneville-salt-flats | the sentence says the public using the flats for photography needs a permit, but it does not say whether that covers a couple's proposal, and the row records the requirement as unknown |
| santa-barbara-ca-shoreline-park-bluff | demoted | https://sbparksandrec.santabarbaraca.gov/photo-and-film-permits | the page says where photo permits are issued; it does not say a couple with a hired photographer needs one |
| savannah-ga-bonaventure-cemetery | demoted | https://www.savannahga.gov/739/Tours-Events | the sentence is about weddings; it states no rule for proposals or photographers in public areas |
| willamette-valley-or-silver-falls-south-falls | demoted | https://stateparks.oregon.gov/index.cfm?do=v.page&id=132 | the page is about commercial photography and says only that some parks may require permits; it states no rule for this park or for a couple with a hired photographer |

## What changed

- `src/proposal-spot-sources-2026-12-24.json`: 26 rows set to unconfirmed with a `SPOTS4:` reason and no claims (existing fee corrections kept). Four Washington rows now cite the paid-staff sentence for the hired photographer.
- `src/proposal-spots-ingested.json`: regenerated by `scripts/ingest-proposal-spots.ts`. 30 rows differ, only in verification fields.
- `src/proposal-spot-sources.test.ts`: count test now 45 and 111; three new tests (26 demoted, 10 kept, Washington sentence).
- `docs/SPOTS4/kept-check-2026-12-24.json`: word-for-word check of the 10 kept rows.

## Proof

| What | Command | Result |
|---|---|---|
| Pages opened today | `spot-source-audit.py fetch`, one URL at a time, 5 s apart, cache `~/work/shared-data/spots4-1224/cache` | 24 claim pages and 3 extra pages (WA fee schedule, two BBP permit pages), all HTTP 200 |
| Tests fail first | `tsx --test src/proposal-spot-sources.test.ts` before editing the record | 16 pass, 3 fail |
| After | the five spot test files (same list as SPOTS3) | 56 pass, 0 fail |
| Kept claims on today's pages | `spot-source-audit.py check` on the 10 kept rows | 10 confirmed, 0 unconfirmed |
| Typecheck | `node_modules/.bin/tsc --noEmit -p .` | no errors |

## Not done or not verified

- **The other 35 dated rows were not re-read** (the NPS and hand-authored rows, accepted in SPOTS2 and SPOTS3).
- **Only the cited pages were read**, plus the 3 extra ones. Another official page may state a rule for a demoted spot.
- **Closures and access limits** are outside this bar. Peshastin's Nov 1 to March 15 closure (reported by SPOTS2) still applies to a dated row.
- **engagedmoon** was not built or tested. No page was rendered.
- **Load:** the first failing-test run happened at load 9.9, above the limit of 8. Later runs waited, starting below 8.

## Steps for the integrator

1. Review the judgment calls above (Brooklyn Bridge Park, Kerry Park, Washington).
2. Merge `spots-recheck-1224` after review, then run `node_modules/.bin/tsx --test src/proposal-spot-sources.test.ts scripts/ingest-proposal-spots-sources.test.ts` and `node_modules/.bin/tsc --noEmit -p .`.
3. Apply SPOTS2 steps 3 to 7 (engagedmoon `adapt()`, staleness check, one build, pin, live check, undo), expecting **45 dated and 111 showing "ask the park"**. This is a large visible change; show the owner before the pin.
4. Undo: revert the SPOTS4 commit.
