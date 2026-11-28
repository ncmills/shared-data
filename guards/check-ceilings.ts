// guards/check-ceilings.ts — the ceilings only ever go DOWN (SN #102 veto must-fix 4).
//
//   node --import tsx guards/check-ceilings.ts [--base origin/main] [--dir guards/baselines] [--repo <dir>]
//
// Compares every guards/baselines/*.json in the working tree with the same files at --base
// (default origin/main). FAILS (exit 1) on:
//   - a ceiling row (guard,key) that is not in the base file   (a site may not raise its debt)
//   - a scopeFloor entry in the base file that is gone          (a site may not shrink its scope)
//   - a ceiling file that exists at base and is deleted         (that would drop both)
//   - a new file that carries rows, or any file that is not valid ceiling JSON
// A NEW file with rows:[] is allowed (that is how a site joins). Removing rows is free.
// Raising a ceiling is a deliberate act: it needs this check overridden in review, by a human.
// CI needs the base ref: actions/checkout with fetch-depth: 0.
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export interface CeilingFile { site?: unknown; rows?: unknown; scopeFloor?: unknown }
type Files = Map<string, string>; // file name -> raw JSON

const rowId = (b: any) => `${String(b?.guard)}\u0000${String(b?.key)}`;
const show = (b: any) => JSON.stringify({ guard: b?.guard, key: b?.key });

function parse(name: string, raw: string, where: string, errs: string[]): CeilingFile | undefined {
  let c: any;
  try { c = JSON.parse(raw); } catch (e) { errs.push(`${where} ${name}: not valid JSON (${(e as Error).message})`); return; }
  if (!c || typeof c !== "object" || Array.isArray(c)) { errs.push(`${where} ${name}: not a JSON object`); return; }
  if (c.rows !== undefined && !Array.isArray(c.rows)) { errs.push(`${where} ${name}: "rows" is not an array`); return; }
  if (c.scopeFloor !== undefined && (typeof c.scopeFloor !== "object" || c.scopeFloor === null || Array.isArray(c.scopeFloor))) { errs.push(`${where} ${name}: "scopeFloor" is not an object`); return; }
  return c;
}

/** Every floor entry as "guard dim value". */
function floorEntries(c: CeilingFile): string[] {
  const out: string[] = [];
  for (const [g, dims] of Object.entries((c.scopeFloor ?? {}) as Record<string, unknown>)) {
    for (const [dim, vals] of Object.entries((dims ?? {}) as Record<string, unknown>)) {
      for (const v of Array.isArray(vals) ? vals : [vals]) out.push(`${g} ${dim} ${JSON.stringify(v)}`);
    }
  }
  return out;
}

/** The violations of HEAD against BASE. Empty = the ceilings did not go up. */
export function compareCeilings(base: Files, head: Files): string[] {
  const errs: string[] = [];
  for (const name of base.keys()) {
    if (!head.has(name)) errs.push(`DELETED: guards/baselines/${name} exists on the base and is gone (that drops its ceiling and its scope floor)`);
  }
  for (const [name, raw] of head) {
    const h = parse(name, raw, "head", errs);
    if (!h) continue;
    const bRaw = base.get(name);
    if (bRaw === undefined) {
      const n = (h.rows as unknown[] | undefined)?.length ?? 0;
      if (n) errs.push(`NEW FILE WITH ROWS: guards/baselines/${name} is new and carries ${n} row(s); a new ceiling must start at rows: []`);
      continue;
    }
    const b = parse(name, bRaw, "base", []) ?? {};
    const had = new Set(((b.rows as unknown[]) ?? []).map(rowId));
    for (const r of (h.rows as unknown[]) ?? []) if (!had.has(rowId(r))) errs.push(`ADDED ROW: guards/baselines/${name} row ${show(r)} is not on the base; ceilings only go down`);
    const keep = new Set(floorEntries(h));
    for (const f of floorEntries(b)) if (!keep.has(f)) errs.push(`DROPPED FLOOR: guards/baselines/${name} scopeFloor ${f} is on the base and gone; the scope floor only goes up`);
  }
  return errs;
}

export function readDir(dir: string): Files {
  const m: Files = new Map();
  let names: string[] = [];
  try { names = readdirSync(dir); } catch { return m; }
  for (const n of names.filter((n) => n.endsWith(".json")).sort()) m.set(n, readFileSync(join(dir, n), "utf8"));
  return m;
}

/** The ceiling files at a git ref. Throws when the ref is unknown (shallow clone, no fetch);
 *  a ref that exists but has no ceiling dir yet has no files. */
export function readRef(repo: string, ref: string, rel: string): Files {
  const git = (...a: string[]) => execFileSync("git", ["-C", repo, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  try { git("rev-parse", "--verify", "--quiet", `${ref}^{commit}`); } catch { throw new Error(`unknown ref ${ref}`); }
  const m: Files = new Map();
  let ls = "";
  try { ls = git("ls-tree", "--name-only", `${ref}:${rel}`).trim(); } catch { return m; }
  for (const n of ls ? ls.split("\n") : []) if (n.endsWith(".json")) m.set(n, git("show", `${ref}:${rel}/${n}`));
  return m;
}

function main(argv: string[]) {
  const arg = (f: string, d: string) => { const i = argv.indexOf(f); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
  const repo = resolve(arg("--repo", resolve(dirname(fileURLToPath(import.meta.url)), "..")));
  const rel = arg("--dir", "guards/baselines");
  const ref = arg("--base", "origin/main");
  let base: Files;
  try {
    base = readRef(repo, ref, rel);
  } catch (e) {
    console.error(`check-ceilings: COULD NOT READ base (${(e as Error).message}). CI needs actions/checkout fetch-depth: 0.`);
    return 1;
  }
  const head = readDir(join(repo, rel));
  const errs = compareCeilings(base, head);
  if (errs.length) {
    console.error(`check-ceilings: FAIL (${errs.length}) vs ${ref}`);
    for (const e of errs) console.error(`  ${e}`);
    return 1;
  }
  console.log(`check-ceilings: PASS ${head.size} ceiling file(s) vs ${ref} (${base.size} on base): no added rows, no dropped floor, no deleted file`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
