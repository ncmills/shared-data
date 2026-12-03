// check-ceilings.test.ts — SN #102 veto must-fix 4: ceilings only go down, floors only go up.
// Each case commits a BASE ceiling set in a scratch git repo, edits the working tree, and runs
// the real CLI against --base HEAD: red cases exit 1 naming the fault, green cases exit 0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { compareCeilings } from "./check-ceilings.ts";

const CLI = fileURLToPath(new URL("./check-ceilings.ts", import.meta.url));
const TSX = import.meta.resolve("tsx"); // from this repo's node_modules, whatever the cwd
const ROW = { guard: "no-paid-element", key: "src/a.tsx|paid-link|x", fixUnit: "FIX-1" };
const ROW2 = { guard: "stale-datasets", key: "data/b.json", fixUnit: "FIX-2" };
const FLOOR = { "no-paid-element": { roots: ["src", "app"] } };
const ceil = (site: string, rows: object[] = [], scopeFloor: object = {}) => JSON.stringify({ site, rows, scopeFloor });

function repo(base: Record<string, string>) {
  const d = mkdtempSync(join(tmpdir(), "ceilchk-"));
  const g = (...a: string[]) => execFileSync("git", ["-C", d, ...a], { stdio: "pipe" });
  g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t"); g("config", "commit.gpgsign", "false");
  mkdirSync(join(d, "guards/baselines"), { recursive: true });
  writeFileSync(join(d, "README"), "x");
  for (const [n, c] of Object.entries(base)) writeFileSync(join(d, "guards/baselines", n), c);
  g("add", "."); g("commit", "-q", "-m", "base");
  return d;
}
const put = (d: string, n: string, c: string) => writeFileSync(join(d, "guards/baselines", n), c);
const cli = (d: string, base = "HEAD") => {
  try { const out = execFileSync("node", ["--import", TSX, CLI, "--repo", d, "--base", base], { stdio: "pipe", encoding: "utf8" }); return { code: 0, out }; }
  catch (e: any) { return { code: e.status as number, out: String(e.stderr) + String(e.stdout) }; }
};

test("unchanged ceilings -> exit 0", () => {
  const d = repo({ "bmhq.json": ceil("bmhq", [ROW], FLOOR) });
  const r = cli(d); assert.equal(r.code, 0, r.out); assert.match(r.out, /PASS 1 ceiling/);
});
test("an ADDED ceiling row -> exit 1; removing a row -> exit 0", () => {
  const d = repo({ "bmhq.json": ceil("bmhq", [ROW], FLOOR) });
  put(d, "bmhq.json", ceil("bmhq", [ROW, ROW2], FLOOR));
  const r = cli(d); assert.equal(r.code, 1); assert.match(r.out, /ADDED ROW: guards\/baselines\/bmhq\.json row .*stale-datasets/);
  put(d, "bmhq.json", ceil("bmhq", [], FLOOR));
  assert.equal(cli(d).code, 0);
});
test("same row with a new fixUnit is not an added row (identity is guard+key)", () => {
  const d = repo({ "moh.json": ceil("moh", [ROW]) });
  put(d, "moh.json", ceil("moh", [{ ...ROW, fixUnit: "OTHER" }]));
  assert.equal(cli(d).code, 0);
});
test("a DROPPED scopeFloor entry -> exit 1; adding a floor entry -> exit 0", () => {
  const d = repo({ "hhq.json": ceil("hhq", [], FLOOR) });
  put(d, "hhq.json", ceil("hhq", [], { "no-paid-element": { roots: ["src"] } }));
  const r = cli(d); assert.equal(r.code, 1); assert.match(r.out, /DROPPED FLOOR: .*no-paid-element roots "app"/);
  put(d, "hhq.json", ceil("hhq", [], { ...FLOOR, "stale-datasets": { datasets: ["data/x.json"] } }));
  assert.equal(cli(d).code, 0);
});
test("a DELETED ceiling file -> exit 1", () => {
  const d = repo({ "oo.json": ceil("oo"), "moh.json": ceil("moh") });
  rmSync(join(d, "guards/baselines/oo.json"));
  const r = cli(d); assert.equal(r.code, 1); assert.match(r.out, /DELETED: guards\/baselines\/oo\.json/);
});
test("a NEW file with rows:[] -> exit 0; a new file with rows -> exit 1; base with no dir -> new empty files pass", () => {
  const d = repo({ "moh.json": ceil("moh") });
  put(d, "oo.json", ceil("oo"));
  assert.equal(cli(d).code, 0);
  put(d, "oo.json", ceil("oo", [ROW]));
  const r = cli(d); assert.equal(r.code, 1); assert.match(r.out, /NEW FILE WITH ROWS: guards\/baselines\/oo\.json/);
  const e = repo({}); put(e, "bmhq.json", ceil("bmhq"));
  assert.equal(cli(e).code, 0);
});
test("invalid JSON in head -> exit 1; unknown base ref -> exit 1 (needs fetch-depth: 0)", () => {
  const d = repo({ "moh.json": ceil("moh") });
  put(d, "moh.json", "{ nope");
  assert.match(cli(d).out, /not valid JSON/);
  assert.equal(cli(d).code, 1);
  put(d, "moh.json", ceil("moh"));
  const r = cli(d, "origin/does-not-exist"); assert.equal(r.code, 1); assert.match(r.out, /COULD NOT READ base .*fetch-depth: 0/);
});
test("compareCeilings direct: both directions in one diff", () => {
  const base = new Map([["a.json", ceil("a", [ROW], FLOOR)], ["b.json", ceil("b")]]);
  const head = new Map([["a.json", ceil("a", [ROW2], { "no-paid-element": { roots: ["src", "app", "lib"] } })], ["c.json", ceil("c")]]);
  const errs = compareCeilings(base, head);
  assert.equal(errs.length, 2, errs.join("\n"));
  assert.ok(errs.some((e) => e.startsWith("DELETED: guards/baselines/b.json")));
  assert.ok(errs.some((e) => e.startsWith("ADDED ROW: guards/baselines/a.json")));
});
