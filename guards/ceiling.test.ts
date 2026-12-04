// ceiling.test.ts — SN veto on shared-data #102: the site's baseline is capped by a ceiling that
// lives in shared-data (guards/baselines/<site>.json), and the ceiling pins a scope floor.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { makeFixture, FIXTURE_NOW } from "./fixtures/make.ts";
import { runGuards, baselineRows, ceilingSite } from "./run.ts";

const now = new Date(FIXTURE_NOW);
const ONLY = ["duplicate-assets", "stale-datasets"];
const REPO = fileURLToPath(new URL("..", import.meta.url));
const red = () => makeFixture("red", mkdtempSync(join(tmpdir(), "ceil-red-")));
const edit = (d: string, f: (c: any) => void) => {
  const p = join(d, "guards.config.json"); const c = JSON.parse(readFileSync(p, "utf8")); f(c); writeFileSync(p, JSON.stringify(c, null, 2));
};
const ceilDir = (d: string) => `${d}.ceil`;
const ceil = (d: string, c: object, site = "fixture-red") => { mkdirSync(ceilDir(d), { recursive: true }); writeFileSync(join(ceilDir(d), `${site}.json`), JSON.stringify({ site, ...c })); };
const run = (d: string, env: NodeJS.ProcessEnv = {}) => runGuards(d, { only: ONLY, now, ceilingDir: ceilDir(d), env });
/** The exit code main() gives for these results (no --strict, no --report-only). */
const exitOf = (res: Awaited<ReturnType<typeof run>>) => (res.some((x) => x.r.status === "FAIL" && !x.warnOnly) ? 1 : 0);
const sneaky = async (d: string) => baselineRows(await run(d)).map((b) => ({ ...b, fixUnit: "SNEAKY-1" }));
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VERCEL_GIT_|GITHUB_REPOSITORY$)/.test(k)));
const cli = (d: string) => {
  try { execFileSync("node", ["--import", "tsx", "guards/run.ts", d, "--only", ONLY.join(",")], { cwd: REPO, stdio: "pipe", env: { ...cleanEnv(), GUARDS_NOW: FIXTURE_NOW } }); return 0; }
  catch (e: any) { return e.status; }
};

test("SNEAKY-1: 49 seeded rows not in the ceiling -> prebuild-mode exit 1", async () => {
  const d = red(); const rows = await sneaky(d);
  assert.equal(rows.length, 49);
  edit(d, (c) => { c.baseline = rows; });
  const res = await run(d);
  assert.equal(exitOf(res), 1);
  const bc = res.find((x) => x.id === "baseline-ceiling")!;
  assert.equal(bc.r.status, "FAIL");
  assert.equal(bc.r.findings!.length, 49);
  assert.match(bc.r.reasons[0], /SNEAKY-1.*not in the ceiling/);
  // The real CLI, default ceiling dir (shared-data has no fixture-red ceiling = empty): exit 1.
  assert.equal(cli(d), 1);
});

test("SNEAKY-1: the same 49 rows inside the ceiling -> exit 0 (CLI too)", async () => {
  const d = red(); const rows = await sneaky(d);
  edit(d, (c) => { c.baseline = rows; }); ceil(d, { rows });
  assert.equal(exitOf(await run(d)), 0);
  // CLI against the real guards/baselines dir: a temporary ceiling under a unique site id.
  const site = `fixture-sneaky-${process.pid}`;
  const file = join(REPO, "guards/baselines", `${site}.json`);
  edit(d, (c) => { c.site = site; });
  mkdirSync(join(REPO, "guards/baselines"), { recursive: true });
  writeFileSync(file, JSON.stringify({ site, rows }));
  try { assert.equal(cli(d), 0); } finally { rmSync(file, { force: true }); }
  assert.equal(cli(d), 1); // ceiling gone -> red again
});

test("deleting rows (debt paid) under the ceiling -> exit 0", async () => {
  const rows = await sneaky(red());
  // A fresh fixture: the guard imports data/offices.ts, and Node caches a module it imported once.
  const d = red(); ceil(d, { rows });
  const offices = Array.from({ length: 46 }, (_, i) => ({ id: `office-${i + 2}`, researched_on: "2026-03-24" })); // office-1 fixed (removed)
  writeFileSync(join(d, "data/offices.ts"), `export const OFFICES = ${JSON.stringify(offices)};\n`);
  const kept = rows.filter((b) => !b.key.includes("|office-1|"));
  assert.equal(kept.length, 48);
  edit(d, (c) => { c.baseline = kept; });
  assert.equal(exitOf(await run(d)), 0);
  edit(d, (c) => { c.baseline = rows; }); // the paid row left in: STALE still fails
  assert.equal(exitOf(await run(d)), 1);
});

test("scope floor: dropping a floor dataset -> exit 1; restored -> exit 0", async () => {
  const d = red(); const rows = await sneaky(d);
  edit(d, (c) => { c.baseline = rows; });
  ceil(d, { rows, scopeFloor: { "stale-datasets": { datasets: ["data/offices.ts#OFFICES"] }, "duplicate-assets": { imageDirs: ["public/img"] } } });
  assert.equal(exitOf(await run(d)), 0);
  // Narrow the scope and delete the rows it hid: the old shrink check would approve this.
  edit(d, (c) => { c.guards["stale-datasets"].datasets = []; c.baseline = rows.filter((b) => b.guard !== "stale-datasets"); });
  const res = await run(d);
  assert.equal(exitOf(res), 1);
  assert.match(res.find((x) => x.id === "stale-datasets")!.r.reasons.join("\n"), /SCOPE BELOW FLOOR: datasets "data\/offices\.ts#OFFICES"/);
  // Dropping a floor image dir is caught too; a parent dir covers it.
  const d2 = red(); const rows2 = await sneaky(d2);
  edit(d2, (c) => { c.baseline = rows2; c.guards["duplicate-assets"].imageDirs = ["public"]; });
  ceil(d2, { rows: rows2, scopeFloor: { "duplicate-assets": { imageDirs: ["public/img"] } } });
  assert.doesNotMatch((await run(d2)).find((x) => x.id === "duplicate-assets")!.r.reasons.join("\n"), /SCOPE BELOW FLOOR/);
  edit(d2, (c) => { c.guards["duplicate-assets"].imageDirs = ["static"]; });
  assert.match((await run(d2)).find((x) => x.id === "duplicate-assets")!.r.reasons.join("\n"), /SCOPE BELOW FLOOR: imageDirs "public\/img"/);
});

test("renaming config.site under GITHUB_REPOSITORY of a fleet repo -> FAIL", async () => {
  const d = makeFixture("green", mkdtempSync(join(tmpdir(), "ceil-green-")));
  const env = { GITHUB_REPOSITORY: "ncmills/plan-my-party" };
  edit(d, (c) => { c.site = "bmhq"; });
  let res = await runGuards(d, { only: ONLY, now, ceilingDir: ceilDir(d), env });
  assert.equal(res.find((x) => x.id === "baseline-ceiling"), undefined);
  assert.equal(exitOf(res), 0);
  edit(d, (c) => { c.site = "bmhq-renamed"; }); // a site renaming itself out of its ceiling
  res = await runGuards(d, { only: ONLY, now, ceilingDir: ceilDir(d), env });
  const bc = res.find((x) => x.id === "baseline-ceiling")!;
  assert.equal(bc.r.status, "FAIL");
  assert.match(bc.r.reasons[0], /"site" is "bmhq-renamed" but this build is ncmills\/plan-my-party, fleet site "bmhq"/);
  assert.equal(exitOf(res), 1);
  // Vercel's own system env names the repo too.
  assert.equal(ceilingSite({ site: "x" }, undefined, { VERCEL_GIT_REPO_OWNER: "ncmills", VERCEL_GIT_REPO_SLUG: "Handicap-HQ" }).site, "hhq");
  // A repo outside the fleet falls back to config.site with no error.
  assert.deepEqual(ceilingSite({ site: "fixture-green" }, undefined, { GITHUB_REPOSITORY: "ncmills/shared-data" }), { site: "fixture-green" });
});
