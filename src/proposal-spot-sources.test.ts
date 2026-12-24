// proposal-spot-sources.test.ts — the per-claim source record: what it may say, and
// what the live data says once it is applied. Run: node_modules/.bin/tsx --test src/proposal-spot-sources.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applySourceRecord,
  applySourceFile,
  verificationProblem,
  type SourceFile,
} from "./proposal-spot-sources";
import type { ProposalSpot } from "./proposal-spots";
import { PROPOSAL_SPOTS_DATA } from "./proposal-spots-data";
import SOURCE_FILE from "./proposal-spot-sources-2026-12-24.json" with { type: "json" };

const CHECKED = "2026-12-24";

function spot(over: Partial<ProposalSpot> = {}): ProposalSpot {
  return {
    id: "test-spot",
    destinationId: "test-dest",
    name: "Test spot",
    type: "scenic-overlook",
    highlight: "x",
    tier: "amber",
    permit: {
      required: true,
      appliesToProposal: false,
      fact: { verbatim: "A permit is required.", sourceUrl: "https://example.gov/p" },
      authority: "Example",
    },
    crowdWindow: null,
    privacy: null,
    backup: null,
    sourceUrl: "https://example.gov/p",
    citations: ["https://example.gov/p"],
    ...over,
  } as ProposalSpot;
}

const CONFIRMED = {
  status: "confirmed" as const,
  claims: [
    { claim: "permit:solo", url: "https://example.gov/p", sentence: "A permit is required." },
  ],
};

test("a confirmed record dates the row and keeps each claim's source", () => {
  const out = applySourceRecord(spot(), CONFIRMED, CHECKED);
  assert.equal(out.verifiedOn, CHECKED);
  assert.deepEqual(out.verifiedSources, CONFIRMED.claims);
  assert.equal(out.unconfirmed, undefined);
  assert.equal(verificationProblem(out), null);
});

test("an unconfirmed record clears any stale date and says why", () => {
  const stale = spot({ verifiedOn: "2026-08-06" });
  const out = applySourceRecord(stale, { status: "unconfirmed", unconfirmedReason: "source refused" }, CHECKED);
  assert.equal(out.verifiedOn, undefined);
  assert.equal(out.unconfirmed, true);
  assert.equal(out.unconfirmedReason, "source refused");
  assert.equal(verificationProblem(out), null);
});

test("a row with no record is unconfirmed, never dated by default", () => {
  const out = applySourceRecord(spot({ verifiedOn: "2026-08-06" }), undefined, CHECKED);
  assert.equal(out.verifiedOn, undefined);
  assert.equal(out.unconfirmed, true);
  assert.match(out.unconfirmedReason ?? "", /no source record/);
});

test("a confirmed record with no claims is refused", () => {
  assert.throws(() => applySourceRecord(spot(), { status: "confirmed", claims: [] }, CHECKED), /at least one sourced claim/);
});

test("a claim without an http(s) address or a sentence is refused", () => {
  const badUrl = { status: "confirmed" as const, claims: [{ claim: "fee", url: "page", sentence: "$5" }] };
  assert.throws(() => applySourceRecord(spot(), badUrl, CHECKED), /needs a claim name, an http/);
  const noSentence = { status: "confirmed" as const, claims: [{ claim: "fee", url: "https://a.gov", sentence: " " }] };
  assert.throws(() => applySourceRecord(spot(), noSentence, CHECKED), /needs a claim name, an http/);
});

test("an unconfirmed record without a reason is refused", () => {
  assert.throws(() => applySourceRecord(spot(), { status: "unconfirmed" }, CHECKED), /needs an unconfirmedReason/);
});

test("the rule: both, neither, dated without sources, and unconfirmed with sources are each a problem", () => {
  assert.match(verificationProblem(spot({ verifiedOn: CHECKED, unconfirmed: true, unconfirmedReason: "x" })) ?? "", /must have one/);
  assert.match(verificationProblem(spot()) ?? "", /neither/);
  assert.match(verificationProblem(spot({ verifiedOn: CHECKED })) ?? "", /without any verifiedSources/);
  assert.match(
    verificationProblem(spot({ unconfirmed: true, unconfirmedReason: "x", verifiedSources: CONFIRMED.claims })) ?? "",
    /carries verifiedSources/,
  );
});

test("a fee and a corrected permit quote are applied when the record carries them", () => {
  const rec = { ...CONFIRMED, fee: "$50 per permit", permitVerbatim: "Corrected quote." };
  const out = applySourceRecord(spot({ fee: "$5" }), rec, CHECKED);
  assert.equal(out.fee, "$50 per permit");
  assert.equal(out.permit.fact?.verbatim, "Corrected quote.");
});

test("applySourceFile refuses to return a file in which any row breaks the rule", () => {
  const file: SourceFile = { checkedOn: CHECKED, rows: { "test-spot": CONFIRMED } };
  assert.equal(applySourceFile([spot()], file)[0].verifiedOn, CHECKED);
  const bad: SourceFile = { checkedOn: CHECKED, rows: {} };
  const out = applySourceFile([spot()], bad);
  assert.equal(out[0].unconfirmed, true);
});

test("live data: every row is either dated with sources or unconfirmed with a reason", () => {
  const problems = PROPOSAL_SPOTS_DATA.map(verificationProblem).filter((p) => p !== null);
  assert.deepEqual(problems, []);
  assert.equal(PROPOSAL_SPOTS_DATA.length, 156);
});

test("live data: the counts match the stored record (40 dated, 116 unconfirmed)", () => {
  const dated = PROPOSAL_SPOTS_DATA.filter((s) => s.verifiedOn !== undefined);
  assert.equal(dated.length, 40);
  assert.equal(PROPOSAL_SPOTS_DATA.length - dated.length, 116);
  for (const s of dated) assert.equal(s.verifiedOn, SOURCE_FILE.checkedOn);
});

// SPOTS3, 2026-12-24: a random sample of 10 dated rows (seed 20261224) found five whose
// stored sentence is on the page but does not state the permit outcome for the row's
// claim (a weather- or group-size sentence, a commercial-shoot sentence, or a sentence
// about weddings rather than photos). Each is unconfirmed until a sentence states it.
test("live data: the five spots SPOTS3 found without a stated permit outcome are unconfirmed", () => {
  for (const id of [
    "chicago-il-chicago-riverwalk",
    "sonoma-ca-sonoma-overlook-trail",
    "telluride-co-bridal-veil-falls",
    "los-angeles-ca-griffith-observatory",
    "eugene-or-heceta-head-lighthouse",
  ]) {
    const s = PROPOSAL_SPOTS_DATA.find((x) => x.id === id)!;
    assert.equal(s.unconfirmed, true, id);
    assert.equal(s.verifiedOn, undefined, id);
  }
});

// SPOTS3: Point Lobos and Emerald Bay share one page. Its "what doesn't require a film
// permit" list states personal photography is exempt; "everything beyond what is listed
// above requires a permit" covers a hired photographer. Those sentences, not the
// commercial-photography sentence, are what each claim rests on.
test("live data: Point Lobos and Emerald Bay cite the page's exemption and its rule", () => {
  for (const id of ["carmel-ca-point-lobos", "lake-tahoe-ca-emerald-bay"]) {
    const s = PROPOSAL_SPOTS_DATA.find((x) => x.id === id)!;
    const solo = s.verifiedSources?.find((c) => c.claim === "permit:solo");
    const withPhoto = s.verifiedSources?.find((c) => c.claim === "permit:with-photographer");
    assert.match(solo?.sentence ?? "", /personal photography that enhances the visitor experience/, id);
    assert.match(withPhoto?.sentence ?? "", /everything beyond what is listed above requires a permit/, id);
  }
});

test("live data: a dated spot's claims each carry an official address and a sentence", () => {
  for (const s of PROPOSAL_SPOTS_DATA.filter((x) => x.verifiedOn !== undefined)) {
    assert.ok((s.verifiedSources ?? []).length >= 1, s.id);
    for (const c of s.verifiedSources ?? []) {
      assert.match(c.url, /^https?:\/\//, s.id);
      assert.ok(c.sentence.trim().length > 0, s.id);
    }
  }
});

test("live data: a page that bans or closes a spot leaves it unconfirmed", () => {
  const mcway = PROPOSAL_SPOTS_DATA.find((s) => s.id === "carmel-ca-mcway-falls-overlook")!;
  assert.equal(mcway.unconfirmed, true);
  assert.equal(mcway.verifiedOn, undefined);
  assert.match(mcway.unconfirmedReason ?? "", /BAN/);
});

test("live data: the Jackson Hole permit quote is in the page's own order", () => {
  const s = PROPOSAL_SPOTS_DATA.find((x) => x.id === "jackson-hole-wy-schwabacher-landing")!;
  assert.match(s.permit.fact?.verbatim ?? "", /^In most cases, permits and fees are not required/);
});

// SPOTS4, 2026-12-24: the 36 non-NPS-batch dated rows were read in context for a couple
// proposing with a hired photographer. 26 pages did not state what the row claims.
const byId = (id: string) => PROPOSAL_SPOTS_DATA.find((x) => x.id === id)!;

test("live data: the 26 rows SPOTS4 could not support are unconfirmed with a reason", () => {
  for (const id of [
    "boston-ma-public-garden", "cannon-beach-or-ecola-point", "cannon-beach-or-north-head-lighthouse",
    "charleston-sc-magnolia-plantation-long-white-bridge", "door-county-wi-cave-point-county-park",
    "door-county-wi-door-bluff-headlands-county-park", "door-county-wi-eagle-tower-peninsula-state-park",
    "door-county-wi-ellison-bluff-county-park", "finger-lakes-ny-letchworth-middle-falls",
    "finger-lakes-ny-watkins-glen-gorge", "hood-river-or-crown-point-vista-house",
    "mackinac-island-mi-arch-rock", "mackinac-island-mi-british-landing", "mackinac-island-mi-fort-holmes",
    "mackinac-island-mi-sugarloaf-rock", "minneapolis-mn-minnehaha-falls",
    "new-york-ny-central-park-bethesda-terrace", "new-york-ny-central-park-bow-bridge",
    "new-york-ny-fort-tryon-heather-garden", "palm-springs-ca-tramway-mountain-station",
    "portland-or-international-rose-test-garden", "provincetown-ma-herring-cove",
    "salt-lake-city-ut-bonneville-salt-flats", "santa-barbara-ca-shoreline-park-bluff",
    "savannah-ga-bonaventure-cemetery", "willamette-valley-or-silver-falls-south-falls",
  ]) {
    assert.equal(byId(id).unconfirmed, true, id);
    assert.equal(byId(id).verifiedOn, undefined, id);
    assert.match(byId(id).unconfirmedReason ?? "", /^SPOTS4: /, id);
  }
});

test("live data: the 10 rows SPOTS4 read and kept stay dated", () => {
  for (const id of [
    "berkshires-ma-mount-greylock", "boston-ma-walden-pond", "chattanooga-tn-point-park-lookout-mountain",
    "new-york-ny-bbp-granite-prospect", "new-york-ny-bbp-pebble-beach", "seattle-wa-kerry-park",
    "leavenworth-wa-peshastin-pinnacles", "seattle-wa-deception-pass-bridge",
    "spokane-wa-steptoe-butte", "walla-walla-wa-palouse-falls",
  ]) {
    assert.equal(byId(id).verifiedOn, SOURCE_FILE.checkedOn, id);
  }
});

// The commercial-use definition does not say a couple's hired photographer needs a permit;
// the page's paid-staff sentence does.
test("live data: Washington parks cite the paid-staff sentence for a hired photographer", () => {
  for (const id of [
    "leavenworth-wa-peshastin-pinnacles", "seattle-wa-deception-pass-bridge",
    "spokane-wa-steptoe-butte", "walla-walla-wa-palouse-falls",
  ]) {
    const c = byId(id).verifiedSources?.find((x) => x.claim === "permit:with-photographer");
    assert.match(c?.sentence ?? "", /no more than two paid staff require a permit/i, id);
  }
});

// SPOTS5, 2026-12-24: the other 35 dated rows were read in context. Five make a permit
// claim their official page contradicts, does not state, or could not be opened for.
test("live data: the five rows SPOTS5 could not support are unconfirmed with a reason", () => {
  for (const id of [
    "traverse-city-mi-pyramid-point-overlook",
    "traverse-city-mi-sleeping-bear-lake-michigan-overlook",
    "gatlinburg-tn-cades-cove-wildlife-overlook",
    "san-francisco-ca-tunnel-view",
    "st-augustine-fl-castillo-de-san-marcos",
  ]) {
    assert.equal(byId(id).unconfirmed, true, id);
    assert.equal(byId(id).verifiedOn, undefined, id);
    assert.match(byId(id).unconfirmedReason ?? "", /^SPOTS5: /, id);
  }
});

test("live data: Magnolia's stored fees match the official page", () => {
  const s = byId("charleston-sc-magnolia-plantation-long-white-bridge");
  assert.equal(
    s.fee,
    "Proposal fee - $250; Historic Walking Tour proposal fee - $315; Photo shoot Package - $250",
  );
  assert.equal(s.unconfirmed, true);
});
