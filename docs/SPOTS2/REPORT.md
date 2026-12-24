# SPOTS2 report: Job A, the data half (proposal spots, 2026-12-24)

Branch `spots-recheck-1224`, worktree `~/shared-data-spots`. Three new commits on top of the earlier unpushed SPOTS pass (`94edb70`): `688259e`, `c884226`, `9f2f0fe`. Plus this report and the two files in `docs/SPOTS2/`. Nothing pushed, merged, deployed, or moved into a site pin. No file in ~/engagedmoon or any other repo was touched.

## Verdict

The spot data is now held to the bar you set. A spot carries a date only if the official page, opened today, states each claim it makes, and each claim has its address and sentence. **76 of the 156 live spots pass. 80 do not and are marked unconfirmed.** Those 80 would show "ask the park" for permit, fee and lead time.

The integrator still has to make two engagedmoon changes before any of this reaches the site (steps at the end). Until then the site ignores the per-row dates, and the build freeze still applies to every spot.

## Urgent, first: the four pages that ban or close a spot

These are unconfirmed now. You decide whether to remove them or keep them marked. Each quote was checked word for word on the cited page today.

1. **McWay Falls** (`carmel-ca-mcway-falls-overlook`). California State Parks, https://www.parks.ca.gov/?page_id=29887: "Events, elopements, and filming will not be permitted/allowed at the Waterfall Overlook, the Waterfall Overlook Trail, McWay Falls, or Canyon Trail until further notice."
2. **Portland Head Light** (`portland-me-portland-head-light`). Town of Cape Elizabeth ceremony rules, on the cited Ceremony Rules PDF (capecommunityservices.org): "Ceremonies and photographs are not permitted on the Portland Head Light Parcel inside the park."
3. **Breakneck Ridge** (`hudson-valley-ny-breakneck-ridge`). NY State Parks, https://parks.ny.gov/visit/state-parks/hudson-highlands-state-park-preserve: "Beginning April 21, 2025, Breakneck Ridge, other area trails, and the adjacent Breakneck Ridge Metro-North Station will close for a two-year period."
4. **Gillette Castle** (`mystic-ct-gillette-castle`). DEEP, https://portal.ct.gov/deep/state-parks/special-use-license: "No weddings, private events, nor use of a drone by a member of the public are authorized through the Special Use application and process." This bans the special-use route only. The castle's own terrace fee page is separate.

## Count: 135, 136 or 144? It is 156 live spots

- **156** is what the site renders. Source: `PROPOSAL_SPOTS_DATA` in `src/proposal-spots-data.ts`, 21 hand-authored rows plus 135 ingested rows. All 156 resolve to a destination, so none is dropped.
- **135** is only the ingested set (`src/proposal-spots-ingested.json`).
- **136** is the number of entries in the 12 batch files. The ingest accepts 135: it drops one duplicate (Dream Lake came back in two batches) and reports it as a rejection.
- **144** is a stale number in comments (`proposal-spots-data.ts`, "9 of 144", and "123 rows"), from before the 21 hand rows were counted.

## Numbers

| | Spots |
|---|---|
| Live spots checked | 156 (21 hand-authored, 135 ingested) |
| **Confirmed**, dated 2026-12-24 | **76** (60 ingested, 16 hand-authored) |
| **Unconfirmed**, marked, "ask the park" | **80** (75 ingested, 5 hand-authored) |
| **Changed**, corrected from the page | **20** rows: 13 NPS permit quotes whose two sentences were stored in the reverse of the page's order, and 7 fee corrections. 19 of the 20 are confirmed. Gantry Plaza is the one that is not (lead time). |
| **Unchecked** | **0.** All 156 were checked today. A refused or missing page counts as unconfirmed, not unchecked. |

Against the earlier pass, which dated 100 rows: 54 of those 100 are still confirmed, and **46 are now unconfirmed**. The earlier pass checked only the stored quote. This pass also requires the fee and lead-time sentences, rejects a page that bans or closes a spot, and treats a refused page as unconfirmed.

Why 80 are unconfirmed. A row can fail more than one check, so these overlap:

- 4 bans or closures (above).
- 16 with no permit rule sourced at all (tier red).
- 13 whose permit page refused (403, 21 hosts in all) or returned 404 today. Not worked around.
- 8 whose permit sentence is no longer on a page that did load (the stored wording is gone), plus the refused ones above.
- 36 with a fee that the page does not state for the permit. Fourteen of those are entry, parking, admission, or day-use fees, not permit fees.
- 34 with a lead time the page does not state as the minimum notice. Nine unconfirmed rows cite "business days", which the schema cannot store (it stores calendar days).

Each unconfirmed row's full reasons are in `docs/SPOTS2/unconfirmed-reasons.tsv`.

## What changed, file by file

- `scripts/spot-source-audit.py` (new). `urls`, `fetch`, `propose`, `check`. Loads the matcher from `scripts/recheck-proposal-spots.py` by path. Sends an honest user agent, "SpotsCheck/1.0", not a browser string. `sentence_on_page` and `check_row` decide each claim.
- `scripts/test_spot_source_audit.py` (new). 19 tests.
- `scripts/build-spot-sources-2026-12-24.py` (new). `decide()` holds every fee, lead-time, ban and correction decision, with its reason, and writes the source record. Every sentence is matched against the cached page before it is written.
- `src/proposal-spot-sources-2026-12-24.json` (new). The source record: 156 rows, each either confirmed with its claims or unconfirmed with a reason, plus 56 page entries with fetch date and text hash.
- `src/proposal-spot-sources.ts` (new). `applySourceRecord`, `verificationProblem` (the rule: dated with sources, or unconfirmed with a reason, never both), `applySourceFile`.
- `src/proposal-spot-sources.test.ts` (new). 14 tests, including the live data.
- `src/proposal-spots.ts`. `ProposalSpot` gains `verifiedSources`, `unconfirmed`, `unconfirmedReason`. New `VerifiedSource` type.
- `src/proposal-spots-data.ts`. `PROPOSAL_SPOTS_DATA` now passes the merged rows through `applySourceFile`. That covers the 21 hand-authored rows, which had no dates.
- `scripts/ingest-proposal-spots.ts`. Reads the record and applies it to each accepted row before writing. Refuses to write if any row breaks the rule.
- `scripts/ingest-proposal-spots.test.ts`. One test changed on purpose. It said a batch's own `verifiedOn` passes through. It now says a batch's date does not date a row; only the record does.
- `scripts/ingest-proposal-spots-sources.test.ts` (new). Runs the real ingest over the committed batches and checks every output row against the record.
- `data/proposal-spot-research/spots-*.json` (11 files). Synced the committed fields that the batches had lost: 52 permit objects, 5 access notes, 2 crowd windows, 2 privacy notes, 2 disputed quotes. Without this, a regeneration would have reverted 8 earlier quote corrections. This is the drift the 2026-12-24 report warned about.
- `src/proposal-spots-ingested.json`. Regenerated from the batches. Only the 7 intended fee corrections differ from the previous committed file, plus the verification fields.

Design choice: the record is the single source of verification. The ingest and the shared-data merge both apply it, using one function. A regeneration cannot undo it, and a row without a record is written unconfirmed, never dated by default.

## Proof

| Claim | Command | Result |
|---|---|---|
| Fetch of every official page | `python3 scripts/spot-source-audit.py urls` then `fetch --date 2026-12-24` (275 URLs, 73 hosts) | 242 HTTP 200. 21 HTTP 403. 10 HTTP 404. 2 HTTP 500. Log: `~/work/shared-data/spots-audit-1224/fetch.log`. |
| Every stored claim matched on today's page | `python3 scripts/spot-source-audit.py check --data … --claims … --cache … --out docs/SPOTS2/independent-check-2026-12-24.json` | CONFIRMED 76, UNCONFIRMED 80. Matches the record. |
| Source-audit tool | `python3 -m unittest scripts/test_spot_source_audit.py` | 19 tests, OK. |
| Record rule and live data | `node_modules/.bin/tsx --test src/proposal-spot-sources.test.ts` | 14 pass. Live check: 156 rows, 0 rule breaks, 76 dated, 80 unconfirmed. |
| Ingest regenerates the record | `node_modules/.bin/tsx --test scripts/ingest-proposal-spots-sources.test.ts` | 1 pass. Output has 135 rows; each dated exactly where the record confirms it. |
| Existing spot suites | `node_modules/.bin/tsx --test scripts/ingest-proposal-spots.test.ts src/proposal-spots.test.ts src/proposal-spots-data.test.ts` | 36 pass (one of them changed on purpose, see above). |
| Typecheck | `node_modules/.bin/tsc --noEmit -p .` | No errors. |
| Mutation: the rule is actually tested | Removed the "both dated and unconfirmed" check, then the sentence check | Each removal fails one test. Restored; 14 pass. |
| Regeneration drift after the sync | Ingest run to a temp file, compared with the previous committed file | Differs only in the 7 intended fee corrections (plus verification fields). |
| Ban quotes on their pages | `sentence_on_page` for each of the four quotes | All four found on the cited page. |
| Earlier pass's 100 dates reconciled | Compared the 2026-12-24 earlier committed file with the record | 54 kept, 46 unconfirmed. |

Settled earlier, not re-measured: the recheck script's 30 tests (`scripts/test_recheck_proposal_spots.py`) still pass unchanged.

## What I did NOT do or verify

- **engagedmoon is untouched.** Its `adapt()`, its staleness check, its build, and its tests were not run or changed. Under my rules, that is the integrator's job. Until it is done, the site is unchanged.
- **The site still ignores the per-row dates.** In engagedmoon's `src/lib/proposal-spots.ts` (origin/main), `adapt()` sets `verifiedOn: VERIFIED_ON` (2026-08-06) for every row. So the dates in this branch change nothing live.
- **The build freeze is still the same.** The first build that fails is at 2027-01-01 19:00 ET (2027-01-02 00:00 UTC): 2026-08-06 + 180 days, less the 30-day warning window. Every row fails it, including the 80 unconfirmed ones, until the integrator edits the check.
- **No spot page was rendered.** The "one confirmed and one unconfirmed page shows the right thing" test is NOT MEASURED. It needs the engagedmoon build, which I did not run (heavy-job rule, and it is outside my worktree).
- **No pin moved.** The six sites still pin shared-data c04249b.
- **Permit wording:** I checked each permit sentence word for word on the page. Where the stored quote is on the page today, I accepted it as the sentence that states the rule. I did not re-read the meaning of each one. I did re-read every one I changed or that failed.
- **Photographer claim:** derived the way the site derives it. The same permit sentence is used for "with photographer" wherever the site's rule says the sentence covers hired photographers.
- **Crowd windows and privacy notes:** not gated by this job's bar, and not re-checked today. NOT MEASURED. The committed copies are unchanged except for the 2 privacy and 2 crowd-window values synced from committed.
- **Restrictions the pages state that the bar does not gate on.** Not decided by me, and not in the 80. For your call: Valley of Fire (photography prohibited on weekends and holidays, except Class A); Mount Bonnell ("Sessions NOT permitted during special events or holidays"); Havasu Falls ("commercial purposes ... prohibited"); Telluride Bridal Veil ("commercial / industrial use is not permitted"; the quote has no URL in the row, so I could not verify its source); Newport Cliff Walk (a section closed); Walla Walla Palouse Falls (canyon trails closed); Peshastin Pinnacles (closed Nov 1 to March 15); Palm Springs tramway (no tripods or selfie sticks); Hamilton Pool (a trail section closed); Hanging Lake (no rideshare or drop-off).
- **Fee field mixes kinds.** Several fees are entry, parking, admission or reservation fees, not permit fees (Hawaii, Nevada day use, Hudson Valley, Kasha Katuwe, Sedona). The site presents them as permit fees. I marked them unconfirmed; the wording and the rule are yours to set.
- **Schema gap.** `leadTimeDays` cannot hold business days. Nine unconfirmed rows cite business days. Fix: add a unit field, or decide to store calendar days from the page's business-day count.
- **403 hosts.** Not retried with another user agent, a headless browser, or an archive. Those spots are unconfirmed.
- **Hand-authored NPS quotes.** The 13 reversed quotes are still reversed in the TypeScript text in `HAND_AUTHORED`. The merge corrects them at load. Editing the source text is optional.
- **Old report.** `docs/SPOTS/REPORT.md` describes the superseded 100-date pass. Its engagedmoon steps are superseded by the list below.

## Steps for the integrator (exact)

1. **Read the four bans** at the top of this report and decide, for each: remove the spot, or keep it marked. Keeping it marked is the default.
2. **Merge `spots-recheck-1224` to shared-data main** after review. Then run `node_modules/.bin/tsx --test src/proposal-spot-sources.test.ts scripts/ingest-proposal-spots-sources.test.ts`, `node_modules/.bin/tsc --noEmit -p .`. Expected: 14 and 1 pass; typecheck clean.
3. **In engagedmoon, `src/lib/proposal-spots.ts` `adapt()` (about lines 366 to 370).** Replace the fixed `VERIFIED_ON`:
   - Dated rows (`s.verifiedOn` set): use `s.verifiedOn` for `verifiedOn`, `researched_on`, and the `recheckDueOn` base.
   - Unconfirmed rows (`s.unconfirmed === true`): show "ask the park" for both permit claims, and drop the fee and lead time from them. Do not fall back to `VERIFIED_ON`.
   - This needs the shared-data fields in engagedmoon's `SharedProposalSpot` type (`verifiedOn?`, `unconfirmed?`, `unconfirmedReason?`).
4. **In `scripts/check-spot-staleness.ts`, the one approved change.** Skip rows with `unconfirmed`: `rows = PROPOSAL_SPOTS.filter((s) => !s.unconfirmed)`. Expected result: 76 dated rows, soonest expiry 2027-06-22 (180 days after 2026-12-24), none inside the 30-day window until 2027-05-23. The 80 unconfirmed rows no longer trip the build.
5. **Run engagedmoon's own tests and its build** once. Only then move the shared-data pin on the six sites that pin it (pin only, lockfile, and the files the build regenerates). The pin change will show visitors 80 "ask the park" rows, 13 corrected NPS quotes, and 7 corrected fees. Show Nick that list before the pin commit, as the order requires.
6. **Verify live:** one dated spot and one unconfirmed spot, rendered. Confirm the unconfirmed one shows "ask the park" and no old figures.
7. **Undo:** revert the pin commit on each site, and put the previous Vercel deployment back. Revert the three shared-data commits if the record itself is wrong.

## Commit identity

Commits use this repo's configured git identity (`nicholauscmills`). I set no author or committer name myself.
