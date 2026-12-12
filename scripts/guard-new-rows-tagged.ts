// guard-new-rows-tagged.ts — fails when a row in the party-venue patch file has no
// suitability entry, or has no slice entry where a site still lists it (eligible != "no").
// Expansion PRs regenerate suitability/slices (see propose-pr.ts REGEN_COMMANDS); this
// guard stops a PR that adds rows without that regeneration.
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { PARTY_VENUE_PATCHES } from "../src/party-venue-patches";

export const SITES = ["moh", "bestman", "handicap", "offsite", "friendsmoon", "engagedmoon"];

export function slug(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export interface PatchRowRef {
  destinationId: string;
  category: string;
  name: string;
}

export function rowId(r: PatchRowRef): string {
  return `${r.destinationId}--${r.category}--${slug(r.name)}`;
}

/** suitability: site -> (row id -> eligible). slices: site -> set of row ids. */
export function untaggedRows(
  rows: PatchRowRef[],
  suitability: Record<string, Map<string, string>>,
  slices: Record<string, Set<string>>,
): string[] {
  const sites = Object.keys(suitability);
  const out: string[] = [];
  for (const r of rows) {
    const id = rowId(r);
    if (!sites.some((s) => suitability[s].has(id))) {
      out.push(`${id} (no suitability entry)`);
      continue;
    }
    const missing = sites.filter(
      (s) => (suitability[s].get(id) ?? "no") !== "no" && !slices[s]?.has(id),
    );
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
  const bad = untaggedRows(PARTY_VENUE_PATCHES, suitability, slices);
  if (bad.length) {
    console.error(`${bad.length} patch row(s) lack suitability/slice tags:\n` + bad.slice(0, 50).join("\n"));
    process.exit(1);
  }
  console.log(`OK: all ${PARTY_VENUE_PATCHES.length} patch rows carry suitability + slice tags`);
}
