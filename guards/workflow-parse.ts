// guards/workflow-parse.ts — class: a GitHub Actions workflow file that does not load.
// Source: CONTROL-ERRORS (2026-11-28). An unquoted colon in a step name ("- name: DRV-U5 route-limits: check")
// broke build-gate and parity-gate YAML in three sites; GitHub then ran ZERO jobs, and lanes read a red
// run with no jobs as an outage. This guard makes that a FAIL in the repo, before it ships.
// Checks every .github/workflows/*.yml and *.yaml in the site checkout:
//   - the file parses as YAML with no errors (duplicate keys and bad indentation included);
//   - the document is a mapping with a non-empty `jobs` mapping (a file GitHub cannot run has no jobs).
// Reads the checkout only. No network, no GitHub API, no model call. Config is OPTIONAL: the guard runs
// with defaults when guards.config.json does not name it.
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { parseDocument, isMap } from "yaml";
import { type Guard, type Finding, failF, pass } from "./lib.ts";

export const WORKFLOW_DIR = ".github/workflows";
const WORKFLOW_FILE = /\.(ya?ml)$/i;

/** Problems in one workflow file's text. Empty array = the file loads. */
export function checkWorkflowText(rel: string, text: string): Finding[] {
  const doc = parseDocument(text, { uniqueKeys: true });
  const out: Finding[] = [];
  for (const e of doc.errors) {
    const first = e.message.split("\n")[0];
    out.push({ key: `${rel}|${e.code}|${first}`, msg: `${rel}: YAML ${e.code}: ${first}` });
  }
  if (out.length) return out;
  const root = doc.contents;
  if (!root || !isMap(root)) {
    return [{ key: `${rel}|not-a-mapping`, msg: `${rel}: workflow is not a YAML mapping` }];
  }
  const jobs = root.get("jobs");
  if (!jobs || !isMap(jobs) || jobs.items.length === 0) {
    return [{ key: `${rel}|no-jobs`, msg: `${rel}: no jobs defined (GitHub runs zero jobs from this file)` }];
  }
  return [];
}

export const workflowParse: Guard = async (_cfg, ctx) => {
  const dir = join(ctx.repoRoot, WORKFLOW_DIR);
  if (!existsSync(dir)) return pass("no .github/workflows directory (0 workflow files)");
  const files = readdirSync(dir).filter((n) => WORKFLOW_FILE.test(n)).sort();
  if (files.length === 0) return pass("0 workflow files in .github/workflows");
  const findings: Finding[] = [];
  for (const name of files) {
    const abs = join(dir, name);
    const rel = relative(ctx.repoRoot, abs);
    let text: string;
    try { text = readFileSync(abs, "utf8"); }
    catch (err) {
      findings.push({ key: `${rel}|unreadable`, msg: `${rel}: unreadable (${(err as Error).message})` });
      continue;
    }
    findings.push(...checkWorkflowText(rel, text));
  }
  if (findings.length) return failF(findings, `${files.length} workflow file(s) checked`);
  return pass(`${files.length} workflow file(s) load as YAML with jobs`);
};
