// baseline.test.ts — SN ruling (GUARDS-FLEET-WIDE 13:23): known findings live in a shrink-only
// baseline in guards.config.json, one row per finding, each naming its fix unit.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { makeFixture, FIXTURE_NOW } from "./fixtures/make.ts";
import { runGuards, baselineRows, checkShrinks, validateBaseline } from "./run.ts";
import { factKey } from "./unsourced-facts.ts";
import { claimKey } from "./promise-registry.ts";

const now = new Date(FIXTURE_NOW);
// The CLI tests spawn node with tsx: resolve it from this repo's node_modules, never a machine path.
const TSX = (() => { try { return import.meta.resolve("tsx"); } catch { return undefined; } })();
const NO_TSX = TSX ? false : "tsx is not resolvable from shared-data node_modules (run npm ci): CLI test skipped";
const ONLY = ["duplicate-assets", "stale-datasets"];
const red = () => makeFixture("red", mkdtempSync(join(tmpdir(), "bl-red-")));
const edit = (d: string, f: (c: any) => void) => {
  const p = join(d, "guards.config.json"); const c = JSON.parse(readFileSync(p, "utf8")); f(c); writeFileSync(p, JSON.stringify(c, null, 2));
};
// Each fixture gets its own ceiling dir (<d>.ceil) and an empty build env, so the tests never
// read the real guards/baselines or the CI's GITHUB_REPOSITORY.
const ceilDir = (d: string) => `${d}.ceil`;
const ceil = (d: string, c: object, site = "fixture-red") => { mkdirSync(ceilDir(d), { recursive: true }); writeFileSync(join(ceilDir(d), `${site}.json`), JSON.stringify({ site, ...c })); };
const run = (d: string, env: NodeJS.ProcessEnv = {}) => runGuards(d, { only: ONLY, now, ceilingDir: ceilDir(d), env });
const status = async (d: string) => Object.fromEntries((await run(d)).map((x) => [x.id, x.r.status]));
const seed = async (d: string) => baselineRows(await run(d)).map((b) => ({ ...b, fixUnit: "UNIT-1" }));

test("new finding not in the baseline FAILs", async () => {
  const d = red();
  const s = await status(d);
  assert.equal(s["duplicate-assets"], "FAIL"); assert.equal(s["stale-datasets"], "FAIL");
});

test("every current finding baselined -> PASS, printed as BASELINE", async () => {
  const d = red(); const rows = await seed(d);
  assert.ok(rows.length >= 3, JSON.stringify(rows));
  edit(d, (c) => { c.baseline = rows; }); ceil(d, { rows });
  const res = await run(d);
  for (const { id, r } of res) {
    assert.equal(r.status, "PASS", `${id}: ${r.reasons.join("; ")}`);
    assert.ok(r.baselined!.length > 0 && r.baselined!.every((b) => b.fixUnit === "UNIT-1"));
  }
});

test("baseline covering only some findings still FAILs on the rest", async () => {
  const d = red(); const rows = await seed(d);
  edit(d, (c) => { c.baseline = rows.slice(1); }); ceil(d, { rows });
  const res = await run(d);
  const failed = res.filter((x) => x.r.status === "FAIL");
  assert.equal(failed.length, 1);
  assert.ok(failed[0].r.findings!.some((f) => f.key === rows[0].key));
});

test("a STALE baseline row (debt paid / no matching finding) FAILs", async () => {
  const d = red(); const rows = await seed(d);
  edit(d, (c) => { c.baseline = [...rows, { guard: "stale-datasets", key: "data/gone.json|x|stale", fixUnit: "UNIT-2" }]; });
  const r = (await run(d)).find((x) => x.id === "stale-datasets")!.r;
  assert.equal(r.status, "FAIL");
  assert.match(r.reasons.join("\n"), /STALE baseline row "data\/gone\.json\|x\|stale"/);
});

test("stale row on a guard that otherwise PASSes still FAILs", async () => {
  const d = makeFixture("green", mkdtempSync(join(tmpdir(), "bl-green-")));
  edit(d, (c) => { c.baseline = [{ guard: "duplicate-assets", key: "url:x|y", fixUnit: "U" }]; });
  assert.equal((await status(d))["duplicate-assets"], "FAIL");
});

test("missing, empty or TODO fixUnit makes the config INVALID (FAIL)", async () => {
  for (const fixUnit of [undefined, "", "  ", "TODO"]) {
    const d = red(); const rows = await seed(d);
    edit(d, (c) => { c.baseline = rows.map((b, i) => (i === 0 ? { ...b, fixUnit } : b)); });
    const res = await run(d);
    const inv = res.find((x) => x.id === "baseline");
    assert.ok(inv && inv.r.status === "FAIL", `fixUnit ${JSON.stringify(fixUnit)} accepted`);
    assert.match(inv!.r.reasons.join("\n"), /fixUnit/);
  }
  assert.deepEqual(validateBaseline([{ guard: "duplicate-assets", key: "k", fixUnit: "U" }]), []);
  assert.equal(validateBaseline([{ guard: "nope", key: "k", fixUnit: "U" }]).length, 1);
  assert.equal(validateBaseline([{ guard: "duplicate-assets", key: "k", fixUnit: "U" }, { guard: "duplicate-assets", key: "k", fixUnit: "V" }]).length, 1);
});

test("shrink check: a grown baseline FAILs, a shrunk or equal one PASSes", () => {
  const a = { guard: "duplicate-assets", key: "a", fixUnit: "U" }, b = { guard: "stale-datasets", key: "b", fixUnit: "U" };
  assert.equal(checkShrinks({ baseline: [a] }, { baseline: [a, b] }).length, 1);
  assert.equal(checkShrinks({ baseline: [a, b] }, { baseline: [a] }).length, 0);
  assert.equal(checkShrinks({ baseline: [a, b] }, { baseline: [a, b] }).length, 0);
  assert.equal(checkShrinks({}, { baseline: [a] }).length, 1); // no previous baseline: nothing may be added
  assert.equal(checkShrinks({ baseline: [a] }, { baseline: [{ ...a, key: "a2" }] }).length, 1); // a swapped key is growth
});

test("CLI: --print-baseline prints rows and writes nothing; --check-baseline-shrinks exits 1 on growth", { skip: NO_TSX }, () => {
  const d = red();
  const loader = TSX!;
  const runTs = fileURLToPath(new URL("./run.ts", import.meta.url));
  const before = readFileSync(join(d, "guards.config.json"), "utf8");
  const out = execFileSync("node", ["--import", loader, runTs, d, "--print-baseline", "--only", ONLY.join(",")], { encoding: "utf8", env: { ...process.env, GUARDS_NOW: FIXTURE_NOW } });
  const rows = JSON.parse(out);
  assert.ok(rows.length >= 3 && rows.every((r: any) => r.fixUnit === "TODO"));
  assert.equal(readFileSync(join(d, "guards.config.json"), "utf8"), before);
  const prev = join(d, "prev.json"); writeFileSync(prev, JSON.stringify({ baseline: rows.slice(1) }));
  edit(d, (c) => { c.baseline = rows; });
  const cli = (p: string) => { try { execFileSync("node", ["--import", loader, runTs, d, "--check-baseline-shrinks", p], { stdio: "pipe" }); return 0; } catch (e: any) { return e.status; } };
  assert.equal(cli(prev), 1);
  writeFileSync(prev, JSON.stringify({ baseline: rows }));
  assert.equal(cli(prev), 0);
});

test("keys are stable: stale-datasets keys do not depend on row order", async () => {
  const d1 = red(), d2 = red();
  const offices = Array.from({ length: 47 }, (_, i) => ({ id: `office-${47 - i}`, researched_on: "2026-03-24" })); // reversed order
  writeFileSync(join(d2, "data/offices.ts"), `export const OFFICES = ${JSON.stringify(offices)};\n`);
  const keys = async (d: string) => baselineRows(await runGuards(d, { only: ["stale-datasets"], now })).map((b) => b.key).sort();
  assert.deepEqual(await keys(d1), await keys(d2));
});

test("SN fault keys drop the drifting row index and day count", () => {
  assert.equal(factKey("STALE data/a.json row 3 [id=ca]: researched_on 2026-01-01 is 300 days old, max 180"), "STALE data/a.json [id=ca]");
  assert.equal(factKey("STALE data/a.json row 9 [id=ca]: researched_on 2026-01-01 is 301 days old, max 180"), "STALE data/a.json [id=ca]");
  assert.equal(factKey("UNLISTED lib/x.ts: data file neither ..."), "UNLISTED lib/x.ts");
  assert.equal(claimKey('UNREGISTERED abc123 [refund] src/a.tsx:4: "full refund"'), "UNREGISTERED abc123");
  assert.equal(claimKey("ORPHAN abc123: registry entry ..."), "ORPHAN abc123");
});
