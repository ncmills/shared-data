// guards/lib.ts — shared types + helpers for the fleet guard layer (GUARDS-FLEET-WIDE).
// A guard returns PASS, FAIL (with reasons) or COULD-NOT-RUN (with a named reason).
// There is no "skipped": a guard that did not check anything must say so.
import { readFileSync } from "node:fs";
import { resolve, extname } from "node:path";
import { pathToFileURL } from "node:url";

export type Status = "PASS" | "FAIL" | "COULD-NOT-RUN";
/** One finding with a STABLE key (file plus URL / row id / sentence hash, never a bare line
 *  number) so a site can baseline it in guards.config.json "baseline". */
export interface Finding { key: string; msg: string }
export interface BaselineRow { guard: string; key: string; fixUnit: string }
export interface GuardResult {
  status: Status; reasons: string[]; checked?: string;
  /** Every finding, uncapped. A FAIL without findings is keyed on each reason text. */
  findings?: Finding[];
  /** Findings matched by a baseline row (set by run.ts). */
  baselined?: (Finding & { fixUnit: string })[];
  /** Non-blocking findings: printed as WARN lines, never change the status. */
  warnings?: string[];
}
export interface SiteConfig {
  site?: string;
  /** false = this repo does not consume shared-data (pin-age reports n/a). */
  sharedData?: boolean;
  guards?: Record<string, unknown>;
  /** guardId -> { ruling, reason }. Only a CONTROL ruling id turns a missing guard off. */
  optOut?: Record<string, { ruling?: string; reason?: string }>;
  /** Known findings that fail on real data today, one row each, each naming its fix unit.
   *  May only shrink (run.ts --check-baseline-shrinks). */
  baseline?: BaselineRow[];
}
export interface GuardCtx { repoRoot: string; config: SiteConfig; now: Date; sharedDataDir: string }
export type Guard = (cfg: any, ctx: GuardCtx) => Promise<GuardResult>;

export const pass = (checked: string): GuardResult => ({ status: "PASS", reasons: [], checked });
export const fail = (reasons: string[], checked?: string): GuardResult => ({ status: "FAIL", reasons, checked });
/** FAIL from keyed findings: reasons = capped messages (display), findings = all of them. */
export const failF = (findings: Finding[], checked?: string, n = 8): GuardResult =>
  ({ status: "FAIL", reasons: cap(findings.map((f) => f.msg), n), checked, findings });
/** Plain-message finding: the key is the message text (config errors, which do not drift). */
export const msgF = (msg: string): Finding => ({ key: msg, msg });
export const cnr = (reason: string): GuardResult => ({ status: "COULD-NOT-RUN", reasons: [reason] });

/** Dotted-path lookup; "" or undefined returns the object itself. */
export function getPath(o: unknown, path?: string): unknown {
  if (!path) return o;
  return path.split(".").reduce<unknown>((a, k) => (a == null ? a : (a as Record<string, unknown>)[k]), o);
}

/** A configured data source: a JSON file (optional dotted `export` path into it)
 *  or a TS/JS module (named `export`, default export when omitted). */
export interface DataSource { file: string; export?: string }

export async function loadRows(repoRoot: string, src: DataSource): Promise<unknown[]> {
  const abs = resolve(repoRoot, src.file);
  let value: unknown;
  if (extname(abs) === ".json") {
    value = getPath(JSON.parse(readFileSync(abs, "utf8")), src.export);
  } else {
    const mod = (await import(pathToFileURL(abs).href)) as Record<string, unknown>;
    value = src.export ? mod[src.export] : mod.default;
  }
  if (value && !Array.isArray(value) && typeof value === "object") value = Object.values(value);
  if (!Array.isArray(value)) throw new Error(`${src.file}${src.export ? "#" + src.export : ""} is not an array or record`);
  return value;
}

export const label = (src: DataSource) => `${src.file}${src.export ? "#" + src.export : ""}`;
export const cap = (xs: string[], n = 8) => (xs.length > n ? [...xs.slice(0, n), `... and ${xs.length - n} more`] : xs);
