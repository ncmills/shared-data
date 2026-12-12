// guard-new-rows-tagged.ts — fails when a party-venue patch row NEW versus the base ref
// (default origin/main) has no universe row, no suitability entry, or no slice entry where
// a site still lists it (eligible != "no"). Pre-existing rows are not checked, so old debt
// does not turn every PR red. Expansion PRs regenerate suitability/slices (propose-pr.ts
// REGEN_COMMANDS).
//
// Row mapping mirrors party-venue-patch-apply.ts: a patch targets the universe row whose
// destination id, category (= kind) and name match (trimmed, lowercased). The suitability
// and slice ids are that universe row's id (scripts/corpus/facts.ts).
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { factsRows } from "./corpus/facts";

export const SITES = ["moh", "bestman", "handicap", "offsite", "friendsmoon", "engagedmoon"];
const PATCH_REL = "src/party-venue-patches.ts";

export interface PatchRowRef {
  destinationId: string;
  category: string;
  name: string;
}

const norm = (s: string): string => s.trim().toLowerCase();

export function patchKey(r: PatchRowRef): string {
  return `${norm(r.destinationId)}|${norm(r.category)}|${norm(r.name)}`;
}

export function parsePatchRows(text: string): PatchRowRef[] {
  const k = "PARTY_VENUE_PATCHES: PartyVenuePatch[] = ";
  const i = text.indexOf(k);
  if (i < 0) throw new Error("PARTY_VENUE_PATCHES not found");
  const start = i + k.length;
  const end = text.indexOf("];", start);
  return JSON.parse(text.slice(start, end + 1)) as PatchRowRef[];
}

export function newRows(current: PatchRowRef[], base: PatchRowRef[]): PatchRowRef[] {
  const seen = new Set(base.map(patchKey));
  return current.filter((r) => !seen.has(patchKey(r)));
}

/** universe: patchKey-style key (dest|kind|name) -> universe row id. */
export function universeIndex(rows: { id: string; kind: string; destId?: string; text: { name: string } }[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of rows) {
    if (r.destId) m.set(`${norm(r.destId)}|${norm(r.kind)}|${norm(r.text.name)}`, r.id);
  }
  return m;
}

/** suitability: site -> (row id -> eligible). slices: site -> set of row ids. */
export function untaggedRows(
  rows: PatchRowRef[],
  universe: Map<string, string>,
  suitability: Record<string, Map<string, string>>,
  slices: Record<string, Set<string>>,
): string[] {
  const sites = Object.keys(suitability);
  const out: string[] = [];
  for (const r of rows) {
    const id = universe.get(patchKey(r));
    if (!id) {
      out.push(`${patchKey(r)} (no universe row)`);
      continue;
    }
    if (!sites.some((s) => suitability[s].has(id))) {
      out.push(`${id} (no suitability entry)`);
      continue;
    }
    const missing = sites.filter((s) => (suitability[s].get(id) ?? "no") !== "no" && !slices[s]?.has(id));
    if (missing.length) out.push(`${id} (no slice entry for ${missing.join(", ")})`);
  }
  return out;
}

function rowsOf(j: Record<string, unknown>): { id: string; eligible?: string }[] {
  if (Array.isArray(j.rows)) return j.rows as { id: string; eligible?: string }[];
  const found = Object.values(j).find(
    (v) => Array.isArray(v) && v.length > 0 && typeof (v[0] as { id?: unknown }).id === "string",
  );
  return (found as { id: string; eligible?: string }[]) ?? [];
}

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function load(dir: string, site: string): Record<string, unknown> | null {
  const p = resolve(ROOT, dir, `${site}.json`);
  return existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as Record<string, unknown>) : null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--base");
  const base = i >= 0 ? process.argv[i + 1] : "origin/main";
  let baseText: string;
  try {
    baseText = execFileSync("git", ["show", `${base}:${PATCH_REL}`], { cwd: ROOT, encoding: "utf8" });
  } catch (e) {
    console.error(`cannot read ${PATCH_REL} at ${base}: ${(e as Error).message}`);
    process.exit(2);
  }
  const current = parsePatchRows(readFileSync(resolve(ROOT, PATCH_REL), "utf8"));
  const fresh = newRows(current, parsePatchRows(baseText));

  const suitability: Record<string, Map<string, string>> = {};
  const slices: Record<string, Set<string>> = {};
  for (const s of SITES) {
    const sj = load("suitability", s);
    if (sj) suitability[s] = new Map(rowsOf(sj).map((r) => [r.id, r.eligible ?? "unreviewed"]));
    const lj = load("slices", s);
    if (lj) slices[s] = new Set(rowsOf(lj).map((r) => r.id));
  }
  if (Object.keys(suitability).length === 0) {
    console.error("no suitability files found; cannot verify tags");
    process.exit(1);
  }
  const bad = untaggedRows(fresh, universeIndex(factsRows() as never), suitability, slices);
  if (bad.length) {
    console.error(`${bad.length} new patch row(s) vs ${base} lack tags:\n` + bad.slice(0, 50).join("\n"));
    process.exit(1);
  }
  console.log(`OK: ${fresh.length} new patch row(s) vs ${base} carry suitability + slice tags (${current.length} total)`);
}
