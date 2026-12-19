// guards/registry.ts — the ONE list of fleet guards. Adding a guard here switches it on
// for every site: a site whose guards.config.json lacks it FAILs until it configures it
// (or carries an opt-out naming a CONTROL ruling).
import type { Guard } from "./lib.ts";
import { duplicateAssets } from "./duplicate-assets.ts";
import { staleDatasets } from "./stale-datasets.ts";
import { sharedDataPinAge } from "./shared-data-pin-age.ts";
import { unsourcedFacts } from "./unsourced-facts.ts";
import { promiseRegistry } from "./promise-registry.ts";
import { noPaidElement } from "./no-paid-element.ts";
import { ruleQuotes } from "./rule-quotes.ts";
import { workflowParse } from "./workflow-parse.ts";

export const GUARDS: Record<string, Guard> = {
  "duplicate-assets": duplicateAssets,
  "stale-datasets": staleDatasets,
  "shared-data-pin-age": sharedDataPinAge,
  "unsourced-facts": unsourcedFacts,
  "promise-registry": promiseRegistry,
  "no-paid-element": noPaidElement,
  "rule-quotes": ruleQuotes,
  "workflow-parse": workflowParse,
};
export const GUARD_IDS = Object.keys(GUARDS);
// Guards that run with built-in defaults when a site's guards.config.json does not name them
// (a missing key is NOT a FAIL for these; an explicit optOut still needs a pinned ruling).
// rule-quotes: non-rule sites pass n/a; a fleet.json "ruleSites" site with no config FAILs NO_RULES_FILE.
// workflow-parse: CONTROL-ERRORS (2026-11-28) guard; runs on every site checkout with defaults, no config needed.
export const CONFIG_OPTIONAL = new Set<string>(["no-paid-element", "rule-quotes", "workflow-parse"]);
