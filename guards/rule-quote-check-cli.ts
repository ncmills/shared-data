// guards/rule-quote-check-cli.ts <site dir> [--dry-run] — IDHAW-WRONG-LAW-P0 (4) Part B.
// Reads <site dir>/guards.config.json guards["rule-quotes"] (rulesFile, officialHosts, statusFile), runs
// checkRules with the global fetch, MERGES into the status file (entries replaced by id, ids no longer in
// the rules file dropped, others kept), writes it sorted by id with 2-space JSON. One line per status.
// Exit 0 even when some quotes are missing: the build guard (rule-quotes.ts) is what fails. Exit 2 on a
// usage or config error. --dry-run prints without writing. Never commits or pushes.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkRules, type CheckOpts, type StatusEntry, type FetchLike } from "./rule-quote-check.ts";

export function mergeStatus(existing: Partial<StatusEntry>[], fresh: StatusEntry[], ruleIds: Set<string>): Partial<StatusEntry>[] {
  const byId = new Map<string, Partial<StatusEntry>>();
  for (const e of existing) if (e?.id && ruleIds.has(e.id)) byId.set(e.id, e);
  for (const f of fresh) byId.set(f.id, f);
  return [...byId.values()].sort((a, b) => String(a.id).localeCompare(String(b.id)));
}

export async function runCli(argv: string[], deps: { fetch: FetchLike; now?: () => Date; log?: (s: string) => void;
  sleep?: CheckOpts["sleep"] }): Promise<number> {
  const log = deps.log ?? ((s: string) => console.log(s));
  const dry = argv.includes("--dry-run");
  const dir = argv.find((a) => !a.startsWith("--"));
  if (!dir) { log("usage: rule-quote-check-cli.ts <site dir> [--dry-run]"); return 2; }
  let cfg: any;
  try { cfg = JSON.parse(readFileSync(resolve(dir, "guards.config.json"), "utf8"))?.guards?.["rule-quotes"]; }
  catch (e) { log(`ERROR guards.config.json unreadable in ${dir}: ${(e as Error).message}`); return 2; }
  if (!cfg) { log(`ERROR ${dir}: guards.config.json has no guards["rule-quotes"]`); return 2; }
  const rulesFile = String(cfg.rulesFile ?? "data/rule-quotes.json");
  const statusFile = String(cfg.statusFile ?? "guards/rule-quote-status.json");
  let rules: any[];
  try { rules = JSON.parse(readFileSync(resolve(dir, rulesFile), "utf8"))?.rules; if (!Array.isArray(rules)) throw new Error(`"rules" is not an array`); }
  catch (e) { log(`ERROR ${rulesFile}: ${(e as Error).message}`); return 2; }
  const fresh = await checkRules(rules, { fetch: deps.fetch, now: deps.now ?? (() => new Date()),
    officialHosts: Array.isArray(cfg.officialHosts) ? cfg.officialHosts : [], sleep: deps.sleep });
  for (const e of fresh) log(`${e.status.padEnd(12)} ${e.id} ${e.url}`);
  const sp = resolve(dir, statusFile);
  let existing: Partial<StatusEntry>[] = [];
  if (existsSync(sp)) {
    try { const v = JSON.parse(readFileSync(sp, "utf8"))?.checks; existing = Array.isArray(v) ? v : []; }
    catch (e) { log(`WARN ${statusFile} unreadable, rewriting: ${(e as Error).message}`); }
  }
  const ids = new Set(rules.map((r) => String(r?.id ?? "").trim()).filter(Boolean));
  const merged = mergeStatus(existing, fresh, ids);
  const counts = fresh.reduce<Record<string, number>>((a, e) => ((a[e.status] = (a[e.status] ?? 0) + 1), a), {});
  log(`${dry ? "DRY-RUN (not written)" : `wrote ${statusFile}`}: ${merged.length} entr${merged.length === 1 ? "y" : "ies"}; ` +
    Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", "));
  if (!dry) { mkdirSync(dirname(sp), { recursive: true }); writeFileSync(sp, JSON.stringify({ checks: merged }, null, 2) + "\n"); }
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli(process.argv.slice(2), { fetch: globalThis.fetch as unknown as FetchLike }).then((c) => process.exit(c));
}
