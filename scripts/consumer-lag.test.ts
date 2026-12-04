// consumer-lag.test.ts — the daily lag guard must go RED on stale pins and
// must never go green on a pin it cannot measure.
import { test } from "node:test";
import assert from "node:assert/strict";

import { lagReport, parsePinSha, type LagCommit } from "./consumer-lag";

const NOW = new Date("2026-11-24T12:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 86_400_000).toISOString();
const A = "a".repeat(40), B = "b".repeat(40), C = "c".repeat(40);

// linear history: A (old) <- B <- C (main)
const history = (bAge: number): LagCommit[] => [
  { sha: C, date: daysAgo(0), parents: [B] },
  { sha: B, date: daysAgo(bAge), parents: [A] },
  { sha: A, date: daysAgo(30), parents: [] },
];
const run = (pinSha: string | null, bAge: number) =>
  lagReport({ mainSha: C, pins: [{ site: "siteX", pinSha }], commits: history(bAge) }, NOW)[0];

test("green when pin is main", () => {
  const r = run(C, 20);
  assert.equal(r.status, "GREEN");
  assert.equal(r.lagDays, 0);
});

test("green when 6 days behind", () => assert.equal(run(A, 6).status, "GREEN"));

test("red when 8 days behind, naming site, both shas and lag", () => {
  const r = run(A, 8);
  assert.equal(r.status, "RED");
  assert.match(r.message, /siteX/);
  assert.match(r.message, /aaaaaaa/);
  assert.match(r.message, /ccccccc/);
  assert.match(r.message, /8(\.0)?d/);
});

test("exactly 7 days behind is green (boundary)", () => assert.equal(run(A, 7).status, "GREEN"));

test("unknown sha is red, never green", () => {
  const r = run("d".repeat(40), 1);
  assert.equal(r.status, "RED");
  assert.match(r.message, /unknown sha/);
});

test("abbreviated pin sha resolves", () => assert.equal(run("aaaaaaa", 2).status, "GREEN"));

test("missing pin is red", () => assert.equal(run(null, 1).status, "RED"));

test("lag is the OLDEST missing commit, not the newest", () => {
  // B is 9d old, C is today; pin at A -> lag 9d -> red even though C is fresh
  assert.equal(run(A, 9).status, "RED");
});

test("parsePinSha", () => {
  assert.equal(parsePinSha("github:ncmills/shared-data#DDE2CB7"), "dde2cb7");
  assert.equal(parsePinSha("github:ncmills/shared-data"), null);
  assert.equal(parsePinSha(undefined), null);
});

// ── first-parent lag (2026-12-03 false RED: #76 merged a branch carrying an
// 08-06 commit; lag must count from when MAIN moved past the pin) ──────────
const M = "1".repeat(40), P = "2".repeat(40), S = "3".repeat(40), O = "4".repeat(40), F = "5".repeat(40);

test("12-03 shape: an old side commit merged today does not age the pin", () => {
  // O (200d) <- P (pin, 2d) ; O <- S (118d) ; M (today) = merge [P, S]
  const commits: LagCommit[] = [
    { sha: M, date: daysAgo(0), parents: [P, S] },
    { sha: P, date: daysAgo(2), parents: [O] },
    { sha: S, date: daysAgo(118), parents: [O] },
    { sha: O, date: daysAgo(200), parents: [] },
  ];
  const r = lagReport({ mainSha: M, pins: [{ site: "siteX", pinSha: P }], commits }, NOW)[0];
  assert.equal(r.status, "GREEN");
  assert.ok(r.lagDays !== null && r.lagDays < 1, `lagDays ${r.lagDays}`);
});

test("broken first-parent chain fails CLOSED", () => {
  const commits: LagCommit[] = [
    { sha: M, date: daysAgo(0), parents: ["9".repeat(40)] },
    { sha: P, date: daysAgo(2), parents: [] },
  ];
  const r = lagReport({ mainSha: M, pins: [{ site: "siteX", pinSha: P }], commits }, NOW)[0];
  assert.equal(r.status, "RED");
  assert.equal(r.lagDays, null);
  assert.equal(r.message, "siteX: RED cannot measure — first-parent history incomplete at 9999999 (main 1111111)");
});

test("NaN date on a counted commit is RED, never GREEN", () => {
  const commits = history(2).map((c) => (c.sha === B ? { ...c, date: "not-a-date" } : c));
  const r = lagReport({ mainSha: C, pins: [{ site: "siteX", pinSha: A }], commits }, NOW)[0];
  assert.equal(r.status, "RED");
  assert.equal(r.lagDays, null);
  assert.match(r.message, /cannot measure/);
});

test("pin on a merged side branch: lag counts from main's older first-parent commit", () => {
  // O (100d) <- F (10d, main) ; O <- S (pin, 3d) ; M (1d) = merge [F, S]
  const commits: LagCommit[] = [
    { sha: M, date: daysAgo(1), parents: [F, S] },
    { sha: F, date: daysAgo(10), parents: [O] },
    { sha: S, date: daysAgo(3), parents: [O] },
    { sha: O, date: daysAgo(100), parents: [] },
  ];
  const r = lagReport({ mainSha: M, pins: [{ site: "siteX", pinSha: S }], commits }, NOW)[0];
  assert.equal(r.status, "RED");
  assert.ok(r.lagDays !== null && Math.abs(r.lagDays - 10) < 1e-9, `lagDays ${r.lagDays}`);
});
