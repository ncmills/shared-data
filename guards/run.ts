// guards/run.ts — fleet guard runner (GUARDS-FLEET-WIDE, rulings.md:444).
//
//   node --import tsx guards/run.ts <repoRoot> [--only a,b] [--strict] [--shared-data <dir>]
//   node --import tsx guards/run.ts <repoRoot> --print-baseline      (prints rows, writes nothing)
//   node --import tsx guards/run.ts <repoRoot> --check-baseline-shrinks <previous-config.json>
//
// BASELINE (SN ruling, GUARDS-FLEET-WIDE 13:23): guards.config.json "baseline" lists findings
// that fail on real data today, one row {guard, key, fixUnit} each. A finding whose (guard,key)
// is listed prints as BASELINE and does not fail; any other finding fails. A row that matches
// no finding is STALE and FAILS (paid debt must leave the list). A row with an empty fixUnit,
// an unknown guard or a duplicate (guard,key) makes the config invalid (FAIL). The list may only
// shrink: --check-baseline-shrinks fails on any row not in the previous config's baseline.
//
// Reads <repoRoot>/guards.config.json and runs EVERY registered guard. One line per guard:
// PASS / FAIL (reasons) / COULD-NOT-RUN (named reason). A guard missing from the config is
// a FAIL unless optOut[guard].ruling names a CONTROL ruling.
// Only REGISTERED guards run: a config key the registry does not know is ignored, never a
// failure, and a guard with nothing to check returns PASS "n/a" -- so --strict never fails on
// an unregistered or not-yet-applicable guard. --report-only always exits 0 (CI).
// BLOCKING PATH: the site's Vercel prebuild, `node --import tsx node_modules/shared-data/guards/run.ts .`
// Exit: 1 on any FAIL; COULD-NOT-RUN alone exits 0 (printed as NOT a pass) unless --strict,
// because a Vercel prebuild has no shared-data clone and must not fail on that alone.
import { readFileSync, appendFileSync } from "node:fs";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { type GuardResult, type SiteConfig, type Finding, type BaselineRow, fail, label } from "./lib.ts";
import { GUARDS, GUARD_IDS, CONFIG_OPTIONAL } from "./registry.ts";
import { DEFAULT_ROOTS as PAID_DEFAULT_ROOTS } from "./no-paid-element.ts";

// F1: an opt-out passes ONLY if {site, guard, ruling} is pinned in guards/opt-outs.json with a
// non-empty reason, and the site's own optOut also gives a non-empty reason. A ruling-shaped
// string alone ("TODO", "NONE", "SKIP") is never enough.
export interface PinnedOptOut { site: string; guard: string; ruling: string; reason: string }
const DEFAULT_OPT_OUTS = resolve(dirname(fileURLToPath(import.meta.url)), "opt-outs.json");
// Warn-only guards: guards/fleet.json "warnOnly" { guardId: reason }. Their FAILs are reported
// as WARN and never count toward the exit code.
const DEFAULT_FLEET = resolve(dirname(fileURLToPath(import.meta.url)), "fleet.json");
export function loadWarnOnly(file = DEFAULT_FLEET): Record<string, string> {
  try { const v = JSON.parse(readFileSync(file, "utf8"))?.warnOnly; return v && typeof v === "object" ? v : {}; } catch { return {}; }
}
function loadOptOuts(file: string): PinnedOptOut[] {
  try { const v = JSON.parse(readFileSync(file, "utf8")); return Array.isArray(v) ? v : []; } catch { return []; }
}

export async function runGuards(repoRoot: string, opts: { only?: string[]; now?: Date; sharedDataDir?: string; optOutsFile?: string; fleetFile?: string; ceilingDir?: string; env?: NodeJS.ProcessEnv } = {}) {
  const warnOnly = loadWarnOnly(opts.fleetFile);
  const tag = (rows: { id: string; r: GuardResult }[]) => rows.map((x) => (warnOnly[x.id] ? { ...x, warnOnly: true } : x)) as { id: string; r: GuardResult; warnOnly?: boolean }[];
  const root = resolve(repoRoot);
  let config: SiteConfig;
  try { config = JSON.parse(readFileSync(join(root, "guards.config.json"), "utf8")); }
  catch (e) {
    return tag(GUARD_IDS.filter((id) => !opts.only || opts.only.includes(id)).map((id) => ({ id, r: fail([`no readable guards.config.json at ${root}: ${(e as Error).message}`]) })));
  }
  const ctx = {
    repoRoot: root, config,
    now: opts.now ?? (process.env.GUARDS_NOW ? new Date(process.env.GUARDS_NOW) : new Date()),
    sharedDataDir: opts.sharedDataDir ?? process.env.SHARED_DATA_DIR ?? resolve(dirname(fileURLToPath(import.meta.url)), ".."),
  };
  const pinned = loadOptOuts(opts.optOutsFile ?? DEFAULT_OPT_OUTS);
  const out: { id: string; r: GuardResult }[] = [];
  for (const id of GUARD_IDS) {
    if (opts.only && !opts.only.includes(id)) continue;
    const g = config.guards?.[id];
    const opt = config.optOut?.[id];
    const implicit = (id === "shared-data-pin-age" && config.sharedData === false) || (CONFIG_OPTIONAL.has(id) && !opt);
    if (g === undefined && !implicit) {
      const pin = opt && pinned.find((p) => p.site === config.site && p.guard === id && p.ruling === opt.ruling);
      const why = !opt ? `guard ${id} not configured`
        : !pin ? `opt-out ruling ${JSON.stringify(opt.ruling)} is not pinned for site ${JSON.stringify(config.site)} + guard ${id} in guards/opt-outs.json`
        : !String(pin.reason ?? "").trim() || !String(opt.reason ?? "").trim() ? `opt-out ${opt.ruling} has an empty reason`
        : "";
      if (why) out.push({ id, r: fail([why]) });
      else out.push({ id, r: { status: "PASS", reasons: [], checked: `OPTED OUT by pinned ruling ${pin!.ruling}: ${pin!.reason}` } });
      continue;
    }
    try { out.push({ id, r: await GUARDS[id](g ?? {}, ctx) }); }
    catch (e) { out.push({ id, r: fail([`guard crashed: ${(e as Error).message}`]) }); }
  }
  const who = ceilingSite(config, opts.fleetFile, opts.env);
  const ceiling = loadCeiling(who.site, opts.ceilingDir);
  if (who.error) Object.assign(ceiling, { error: who.error, fatal: true });
  const based = applyBaseline(config.baseline, out);
  return tag(applyCeiling(config, who.site, ceiling, applyScopeFloor(config, who.site, ceiling, based)));
}

/** Every finding of a FAIL result; a FAIL that carries no findings is keyed on each reason. */
export const findingsOf = (r: GuardResult): Finding[] => r.findings ?? r.reasons.map((m) => ({ key: m, msg: m }));
const rowId = (b: { guard?: unknown; key?: unknown }) => `${String(b.guard)}\u0000${String(b.key)}`;

export function validateBaseline(rows: unknown): string[] {
  if (rows === undefined) return [];
  if (!Array.isArray(rows)) return ['"baseline" must be an array of {guard, key, fixUnit}'];
  const bad: string[] = [];
  const seen = new Set<string>();
  rows.forEach((b: any, i) => {
    const at = `baseline[${i}] ${JSON.stringify({ guard: b?.guard, key: b?.key })}`;
    if (!b || typeof b !== "object") { bad.push(`baseline[${i}] is not an object`); return; }
    if (!GUARD_IDS.includes(b.guard)) bad.push(`${at}: guard is not a registered guard`);
    if (typeof b.key !== "string" || !b.key.trim()) bad.push(`${at}: empty key`);
    if (typeof b.fixUnit !== "string" || !b.fixUnit.trim() || /^todo$/i.test(b.fixUnit.trim())) bad.push(`${at}: empty or TODO fixUnit (every baseline row must name its fix unit)`);
    if (seen.has(rowId(b))) bad.push(`${at}: duplicate row`);
    seen.add(rowId(b));
  });
  return bad;
}

export function applyBaseline(rows: BaselineRow[] | undefined, results: { id: string; r: GuardResult }[]) {
  const invalid = validateBaseline(rows);
  if (invalid.length) return [...results, { id: "baseline", r: fail([`guards.config.json baseline is INVALID:`, ...invalid]) }];
  if (!rows?.length) return results;
  const used = new Set<string>();
  const out = results.map(({ id, r }) => {
    const mine = new Map(rows.filter((b) => b.guard === id).map((b) => [b.key, b]));
    if (r.status === "COULD-NOT-RUN") { for (const k of mine.keys()) used.add(rowId({ guard: id, key: k })); return { id, r }; } // cannot tell: never STALE
    if (r.status !== "FAIL") return { id, r };
    const all = findingsOf(r);
    const fresh: Finding[] = [];
    const baselined: (Finding & { fixUnit: string })[] = [];
    for (const f of all) {
      const b = mine.get(f.key);
      if (b) { baselined.push({ ...f, fixUnit: b.fixUnit }); used.add(rowId(b)); } else fresh.push(f);
    }
    if (!baselined.length) return { id, r };
    const reasons = fresh.map((f) => f.msg);
    return { id, r: { ...r, status: fresh.length ? "FAIL" : "PASS", reasons: reasons.length > 12 ? [...reasons.slice(0, 12), `... and ${reasons.length - 12} more`] : reasons, findings: fresh, baselined } as GuardResult };
  });
  const ran = new Set(results.map((x) => x.id));
  const stale = rows.filter((b) => ran.has(b.guard) && !used.has(rowId(b)));
  for (const b of stale) {
    const i = out.findIndex((x) => x.id === b.guard);
    const msg = `STALE baseline row ${JSON.stringify(b.key)} (fixUnit ${b.fixUnit}) matches no finding: remove it from guards.config.json baseline`;
    const r = out[i].r;
    out[i] = { id: b.guard, r: { ...r, status: "FAIL", reasons: [...(r.status === "FAIL" ? r.reasons : []), msg], findings: [...(r.status === "FAIL" ? r.findings ?? [] : []), { key: `stale-baseline:${b.key}`, msg }] } };
  }
  return out;
}

// CEILING (SN veto on #102, must-fix 1+2): the site's own baseline cannot be the authority,
// because the site edits it. guards/baselines/<site>.json in SHARED-DATA holds the most rows a
// site may baseline ("rows") and the least scope it may check ("scopeFloor"). The default run
// (the Vercel prebuild) FAILs when a site baseline row is not in its ceiling, or when a guard's
// configured scope does not cover the floor. Deleting site rows is free; STALE still fails.
// The ceiling changes only by a shared-data PR, and guards/check-ceilings.ts rejects added rows.
export interface Ceiling { site?: string; rows?: BaselineRow[]; scopeFloor?: Record<string, Record<string, string[]>> }
const DEFAULT_CEILINGS = resolve(dirname(fileURLToPath(import.meta.url)), "baselines");
export const SITE_ID = /^[a-z0-9][a-z0-9-]*$/;

/** The repo this run builds, from the build env (Vercel system env, else GitHub Actions). */
export function buildRepo(env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (env.VERCEL_GIT_REPO_OWNER && env.VERCEL_GIT_REPO_SLUG) return `${env.VERCEL_GIT_REPO_OWNER}/${env.VERCEL_GIT_REPO_SLUG}`;
  return env.GITHUB_REPOSITORY || undefined;
}
/** The site id the ceiling is keyed on. When the build env names a fleet.json repo, the id comes
 *  from fleet.json (the site cannot rename itself out of its ceiling); else guards.config.json site. */
export function ceilingSite(config: SiteConfig, fleetFile = DEFAULT_FLEET, env: NodeJS.ProcessEnv = process.env): { site?: string; error?: string } {
  const repo = buildRepo(env)?.toLowerCase();
  if (repo) {
    let sites: { site: string; repo: string }[] = [];
    try { sites = JSON.parse(readFileSync(fleetFile, "utf8"))?.sites ?? []; } catch { /* no fleet list: fall back */ }
    const hit = sites.find((x) => String(x.repo).toLowerCase() === repo);
    if (hit && config.site !== hit.site) return { site: hit.site, error: `guards.config.json "site" is ${JSON.stringify(config.site)} but this build is ${repo}, fleet site ${JSON.stringify(hit.site)} (guards/fleet.json)` };
    if (hit) return { site: hit.site };
  }
  return { site: config.site };
}

/** The site's ceiling. No file = an EMPTY ceiling (no rows allowed, no floor). `fatal` errors
 *  fail the run even with no baseline rows (a broken ceiling would silently drop its floor). */
export function loadCeiling(site: string | undefined, dir = DEFAULT_CEILINGS): { ceiling: Ceiling; error?: string; fatal?: boolean; file?: string } {
  if (!site || !SITE_ID.test(site)) return { ceiling: {}, error: `guards.config.json "site" ${JSON.stringify(site)} is not a fleet site id (${SITE_ID}); the ceiling lives at shared-data guards/baselines/<site>.json` };
  const file = join(dir, `${site}.json`);
  let raw: string;
  try { raw = readFileSync(file, "utf8"); } catch { return { ceiling: {} }; }
  try {
    const c = JSON.parse(raw) as Ceiling;
    if (c.site !== site) return { ceiling: {}, file, fatal: true, error: `ceiling ${file} names site ${JSON.stringify(c.site)}, not ${JSON.stringify(site)}` };
    if (c.rows !== undefined && !Array.isArray(c.rows)) return { ceiling: {}, file, fatal: true, error: `ceiling ${file} "rows" is not an array` };
    return { ceiling: c, file };
  } catch (e) { return { ceiling: {}, file, fatal: true, error: `ceiling ${file} unreadable: ${(e as Error).message}` }; }
}

const norm = (p: string) => String(p).replace(/^\.\//, "").replace(/\/+$/, "");
const CLAIMS_DEFAULT_ROOTS = ["src", "app", "components", "content", "pages", "lib", "public"];
/** The scope a guard is configured to check, per dimension (what the floor is compared with). */
export function scopeOf(id: string, g: any): Record<string, string[]> {
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  switch (id) {
    case "duplicate-assets": return { imageDirs: arr(g?.imageDirs).map(norm), urlSources: arr(g?.urlSources).map(label) };
    case "stale-datasets": return { datasets: arr(g?.datasets).map(label) };
    case "unsourced-facts": return { datasets: arr(g?.datasets).map((d: any) => (d?.row_path ? `${d.file}#${d.row_path}` : String(d?.file))) };
    case "promise-registry": return { roots: (Array.isArray(g?.roots) ? g.roots : CLAIMS_DEFAULT_ROOTS).map(norm) };
    case "no-paid-element": return { roots: (g?.roots?.length ? g.roots : PAID_DEFAULT_ROOTS).map(norm) };
    case "rule-quotes": return { ruleFiles: arr(g?.ruleFiles).map(norm) };
    default: return {};
  }
}
const DIR_DIMS = new Set(["imageDirs", "roots"]);
/** Floor entries the configured scope does not cover (a dir/root is covered by itself or a parent). */
export function floorGaps(id: string, g: any, floor: Record<string, string[]>): string[] {
  const have = scopeOf(id, g);
  const gaps: string[] = [];
  for (const [dim, want] of Object.entries(floor ?? {})) {
    const got = have[dim] ?? [];
    for (const w of Array.isArray(want) ? want : []) {
      const x = DIR_DIMS.has(dim) ? norm(w) : w;
      const ok = DIR_DIMS.has(dim) ? got.some((h) => h === x || x.startsWith(h + "/")) : got.includes(x);
      if (!ok) gaps.push(`${dim} ${JSON.stringify(x)}`);
    }
  }
  return gaps;
}

export function applyScopeFloor(config: SiteConfig, site: string | undefined, loaded: { ceiling: Ceiling; file?: string }, results: { id: string; r: GuardResult }[]) {
  const floors = loaded.ceiling.scopeFloor ?? {};
  return results.map(({ id, r }) => {
    const floor = floors[id];
    const g = config.guards?.[id];
    if (!floor || (g === undefined && !CONFIG_OPTIONAL.has(id))) return { id, r }; // unconfigured: already FAIL, or a pinned opt-out
    const gaps = floorGaps(id, g ?? {}, floor);
    if (!gaps.length) return { id, r };
    const msgs = gaps.map((x) => `SCOPE BELOW FLOOR: ${x} is required by shared-data guards/baselines/${site}.json scopeFloor but not configured`);
    const prev = r.status === "FAIL" ? r : { ...r, reasons: [], findings: [] };
    return { id, r: { ...prev, status: "FAIL", reasons: [...prev.reasons, ...msgs], findings: [...(prev.findings ?? []), ...msgs.map((m) => ({ key: m, msg: m }))] } as GuardResult };
  });
}

export function applyCeiling(config: SiteConfig, site: string | undefined, loaded: { ceiling: Ceiling; error?: string; fatal?: boolean; file?: string }, results: { id: string; r: GuardResult }[]) {
  const rows = Array.isArray(config.baseline) ? config.baseline : [];
  if (loaded.error && (loaded.fatal || rows.length)) return [...results, { id: "baseline-ceiling", r: fail([loaded.error]) }];
  const allowed = new Set((loaded.ceiling.rows ?? []).map(rowId));
  const over = rows.filter((b) => !allowed.has(rowId(b)));
  if (!rows.length || !over.length) return results;
  const where = `shared-data guards/baselines/${site}.json${loaded.file ? "" : " (absent: an empty ceiling)"}`;
  const msgs = over.map((b) => `baseline row ${JSON.stringify({ guard: b.guard, key: b.key, fixUnit: b.fixUnit })} is not in the ceiling ${where}: fix the finding, or raise the ceiling by a shared-data PR`);
  return [...results, { id: "baseline-ceiling", r: { status: "FAIL", reasons: msgs.length > 12 ? [...msgs.slice(0, 12), `... and ${msgs.length - 12} more`] : msgs, findings: msgs.map((m) => ({ key: m, msg: m })) } as GuardResult }];
}

/** Current findings as baseline rows: already-baselined rows keep their fixUnit, new ones get
 *  "TODO" (which the validator rejects, so a human names the unit before it lands). Writes nothing. */
export function baselineRows(results: { id: string; r: GuardResult }[]): BaselineRow[] {
  return results.filter((x) => x.id !== "baseline" && x.id !== "baseline-ceiling").flatMap(({ id, r }) => [
    ...(r.baselined ?? []).map((b) => ({ guard: id, key: b.key, fixUnit: b.fixUnit })),
    ...(r.status === "FAIL" ? findingsOf(r) : []).filter((f) => !f.key.startsWith("stale-baseline:") && !f.key.startsWith("SCOPE BELOW FLOOR")).map((f) => ({ guard: id, key: f.key, fixUnit: "TODO" })),
  ]);
}

/** Shrink-only: every row in `next` must already be in `prev` (same guard + key). */
export function checkShrinks(prev: SiteConfig, next: SiteConfig): string[] {
  const had = new Set((Array.isArray(prev.baseline) ? prev.baseline : []).map(rowId));
  return (Array.isArray(next.baseline) ? next.baseline : []).filter((b) => !had.has(rowId(b)))
    .map((b) => `baseline GREW: new row ${JSON.stringify({ guard: b.guard, key: b.key })} is not in the previous baseline (the list may only shrink)`);
}

export function format(id: string, r: GuardResult, warnOnly = false): string {
  const head = warnOnly && r.status === "FAIL" ? `${"WARN".padEnd(13)} ${id} [warn-only, not blocking]` : `${r.status.padEnd(13)} ${id}`;
  const base = [...(r.baselined ?? []).map((b) => `    BASELINE [${b.fixUnit}] ${b.key}`), ...(r.warnings ?? []).map((w) => `    WARN ${w}`)];
  if (r.status === "PASS") return [`${head} (${r.checked ?? "ok"}${r.baselined?.length ? `; ${r.baselined.length} baselined` : ""}${r.warnings?.length ? `; ${r.warnings.length} warning(s)` : ""})`, ...base].join("\n");
  if (r.status === "COULD-NOT-RUN") return `${head}: ${r.reasons[0]} -- 0 checks executed, NOT a pass`;
  return [`${head}${r.checked ? ` (${r.checked})` : ""}`, ...r.reasons.map((x) => `    - ${x}`), ...base].join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (n: string) => { const i = args.indexOf(n); return i === -1 ? undefined : args.splice(i, 2)[1]; };
  const reportOnly = args.includes("--report-only") ? (args.splice(args.indexOf("--report-only"), 1), true) : false;
  const strict = args.includes("--strict") ? (args.splice(args.indexOf("--strict"), 1), true) : false;
  const only = flag("--only")?.split(",");
  const sharedDataDir = flag("--shared-data");
  const prevCfg = flag("--check-baseline-shrinks");
  const printBaseline = args.includes("--print-baseline") ? (args.splice(args.indexOf("--print-baseline"), 1), true) : false;
  const repo = args[0];
  if (prevCfg !== undefined) {
    if (!repo) { console.error("usage: run.ts <repoRoot> --check-baseline-shrinks <previous-config.json>"); process.exit(2); }
    let prev: SiteConfig = {}, next: SiteConfig;
    try { prev = JSON.parse(readFileSync(prevCfg, "utf8")); } catch (e) { console.log(`baseline shrink check: previous config ${prevCfg} unreadable (${(e as Error).message}); treating it as an EMPTY baseline`); }
    try { next = JSON.parse(readFileSync(join(resolve(repo), "guards.config.json"), "utf8")); }
    catch (e) { console.error(`FAIL baseline shrink check: no readable guards.config.json: ${(e as Error).message}`); process.exit(1); }
    const grew = checkShrinks(prev, next!);
    const n0 = Array.isArray(prev.baseline) ? prev.baseline.length : 0, n1 = Array.isArray(next!.baseline) ? next!.baseline.length : 0;
    console.log(grew.length ? ["FAIL baseline shrink check", ...grew.map((x) => `    - ${x}`)].join("\n") : `PASS baseline shrink check (${n0} -> ${n1} rows)`);
    process.exit(grew.length ? 1 : 0);
  }
  if (!repo) { console.error("usage: node --import tsx guards/run.ts <repoRoot> [--only a,b] [--strict] [--shared-data dir]"); process.exit(2); }
  const results = await runGuards(repo, { only, sharedDataDir });
  if (printBaseline) { console.log(JSON.stringify(baselineRows(results), null, 2)); process.exit(0); }
  const lines = results.map(({ id, r, warnOnly }) => format(id, r, warnOnly));
  console.log(lines.join("\n"));
  const n = (s: string) => results.filter((x) => x.r.status === s && !(s === "FAIL" && x.warnOnly)).length;
  const warns = results.filter((x) => x.r.status === "FAIL" && x.warnOnly).length;
  const nb = results.reduce((a, x) => a + (x.r.baselined?.length ?? 0), 0);
  const summary = `guards: ${n("PASS")} PASS, ${n("FAIL")} FAIL, ${warns} WARN, ${n("COULD-NOT-RUN")} COULD-NOT-RUN of ${results.length}${nb ? `; ${nb} BASELINE finding(s) not failing` : ""}`;
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) {
    try { appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Fleet guards\n\n${summary}\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n`); } catch { /* summary is best-effort */ }
  }
  if (reportOnly) process.exit(0); // CI: private repos cannot have branch protection, so CI reports; the Vercel prebuild blocks
  process.exit(n("FAIL") || (strict && n("COULD-NOT-RUN")) ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
