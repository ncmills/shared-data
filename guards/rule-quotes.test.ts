// rule-quotes.test.ts — IDHAW-WRONG-LAW-P0 (4) Part A: each fault red on a minimal bad fixture,
// green once fixed. Fixtures live in a temp dir; the ceiling dir is per-fixture and the build env
// is empty, so nothing reads the real guards/baselines or CI env.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runGuards } from "./run.ts";
import { normalizeQuote, quoteHash, numbersIn, hasNegation } from "./rule-quotes.ts";

const NOW = new Date("2026-11-28T12:00:00Z");
const QUOTE = "Any person 18 or more years of age who is of sound mind may make a will.";
const good = () => ({ id: "MO.min_age", sentence: "In Missouri you must be 18 or older to make a will.",
  url: "https://revisor.mo.gov/main/OneSection.aspx?section=474.310", citation: "Mo. Rev. Stat. § 474.310",
  quote: QUOTE, where: "data/states/all_states.json#MO.minimum_age", added: "2026-11-27" });
const CFG = { rulesFile: "data/rule-quotes.json", officialHosts: ["revisor.mo.gov"], statusFile: "guards/rule-quote-status.json", ruleFiles: ["data/states/all_states.json"] };

function site(o: { site?: string; cfg?: object | null; rules?: object[] | null; checks?: object[]; baseline?: object[] } = {}) {
  const d = mkdtempSync(join(tmpdir(), "rq-"));
  mkdirSync(join(d, "data/states"), { recursive: true }); mkdirSync(join(d, "guards"), { recursive: true });
  const guards = o.cfg === null ? {} : { "rule-quotes": o.cfg ?? CFG };
  writeFileSync(join(d, "guards.config.json"), JSON.stringify({ site: o.site ?? "idhaw", sharedData: false, guards, baseline: o.baseline }));
  if (o.rules !== null) writeFileSync(join(d, "data/rule-quotes.json"), JSON.stringify({ rules: o.rules ?? [good()] }));
  if (o.checks) writeFileSync(join(d, "guards/rule-quote-status.json"), JSON.stringify({ checks: o.checks }));
  return d;
}
const ceil = (d: string, rows: object[]) => { mkdirSync(`${d}.ceil`, { recursive: true }); writeFileSync(join(`${d}.ceil`, "idhaw.json"), JSON.stringify({ site: "idhaw", rows })); };
const run = async (d: string) => {
  const res = await runGuards(d, { only: ["rule-quotes"], now: NOW, ceilingDir: `${d}.ceil`, env: {} });
  return { r: res.find((x) => x.id === "rule-quotes")!.r, all: res };
};
const keys = async (d: string) => (await run(d)).r.findings?.map((f) => f.key) ?? [];
const green = async (d: string) => { const { r } = await run(d); assert.equal(r.status, "PASS", r.reasons.join("\n")); };

test("helpers: normalizeQuote, numbers as digits/words/ordinals, negation", () => {
  assert.equal(normalizeQuote("  “Any Person”  § 474.310 it’s "), "\"any person\" 474.310 it's");
  assert.deepEqual(numbersIn("eighteen, 18th, twenty-one, 1,000, the third"), [18, 1000, 18, 21, 3]);
  assert.equal(quoteHash("Any  person"), quoteHash("any person"));
  assert.ok(hasNegation("You may not") && hasNegation("cannot") && !hasNegation("notwithstanding section 2"));
});

test("valid rule passes", async () => { await green(site()); });

test("1 NO_RULES_FILE: rule site without config FAILs; non-rule site without config passes n/a", async () => {
  assert.deepEqual(await keys(site({ cfg: null })), ["NO_RULES_FILE"]);
  const { r } = await run(site({ site: "fixture-red", cfg: null }));
  assert.equal(r.status, "PASS"); assert.match(r.checked!, /n\/a/);
  assert.deepEqual(await keys(site({ rules: null })), ["NO_RULES_FILE"], "configured but rules file absent");
  await green(site());
});

test("M1 NO_RULES / NO_RULE_FILES on a rule site (SN VETO sd105)", async () => {
  assert.deepEqual(await keys(site({ rules: [] })), ["NO_RULES idhaw"]);
  assert.deepEqual(await keys(site({ cfg: { ...CFG, ruleFiles: [] } })), ["NO_RULE_FILES idhaw"]);
  const { ruleFiles: _omit, ...noFiles } = CFG;
  assert.deepEqual(await keys(site({ cfg: noFiles })), ["NO_RULE_FILES idhaw"]);
  await green(site({ site: "fixture-red", rules: [], cfg: { ...CFG, ruleFiles: [] } })); // not a rule site: empty is allowed
  await green(site());
});

test("1b NO_RULES_FILE baselined -> BASELINE, not FAIL (when within the ceiling)", async () => {
  const row = { guard: "rule-quotes", key: "NO_RULES_FILE", fixUnit: "IDHAW-WRONG-LAW-P0-C" };
  const d = site({ cfg: null, baseline: [row] }); ceil(d, [row]);
  const { r, all } = await run(d);
  assert.equal(r.status, "PASS"); assert.equal(r.baselined![0].key, "NO_RULES_FILE");
  assert.ok(all.every((x) => x.r.status !== "FAIL"), JSON.stringify(all));
});

test("2 MISSING_FIELD", async () => {
  assert.deepEqual(await keys(site({ rules: [{ ...good(), quote: " " }] })), ["MISSING_FIELD MO.min_age"]);
  await green(site({ rules: [good()] }));
});

test("3 NOT_OFFICIAL: http, foreign host, lookalike host", async () => {
  for (const url of ["http://revisor.mo.gov/x", "https://law.justia.com/x", "https://revisor.mo.gov.evil.test/x"]) {
    assert.deepEqual(await keys(site({ rules: [{ ...good(), url }] })), ["NOT_OFFICIAL MO.min_age"], url);
  }
  await green(site({ rules: [{ ...good(), url: "https://www.revisor.mo.gov/x" }] }));
});

test("4 NUMBER_MISMATCH: 'at least 16' vs an 18 quote; citation numbers ignored; words = digits", async () => {
  assert.deepEqual(await keys(site({ rules: [{ ...good(), sentence: "A person must be at least 16 to make a will." }] })), ["NUMBER_MISMATCH MO.min_age"]);
  await green(site({ rules: [{ ...good(), sentence: "Under Mo. Rev. Stat. § 474.310 a person must be eighteen to make a will." }] }));
});

test("5 NEGATION_MISMATCH both directions", async () => {
  assert.deepEqual(await keys(site({ rules: [{ ...good(), sentence: "A person 18 or older need not be of sound mind to make a will." }] })), ["NEGATION_MISMATCH MO.min_age"]);
  assert.deepEqual(await keys(site({ rules: [{ ...good(), quote: "No person under 18 years of age may make a will.", sentence: "A person under 18 may make a will." }] })), ["NEGATION_MISMATCH MO.min_age"]);
  await green(site({ rules: [{ ...good(), quote: "No person under 18 years of age may make a will.", sentence: "No one under 18 may make a will." }] }));
});

test("6 STATUS_MISMATCH and UNCHECKED", async () => {
  const h = quoteHash(QUOTE);
  const chk = (o: object) => [{ id: "MO.min_age", url: good().url, quoteHash: h, status: "present", checkedAt: "2026-11-27T00:00:00Z", ...o }];
  assert.deepEqual(await keys(site({ checks: chk({ status: "missing" }) })), ["STATUS_MISMATCH MO.min_age"]);
  assert.deepEqual(await keys(site({ rules: [{ ...good(), added: undefined }] })), ["UNCHECKED MO.min_age"], "no added, no status");
  assert.deepEqual(await keys(site({ rules: [{ ...good(), added: "2026-11-01" }] })), ["UNCHECKED MO.min_age"], "added > 7 days ago, no status");
  assert.deepEqual(await keys(site({ checks: chk({ quoteHash: "stale", checkedAt: "2026-11-01T00:00:00Z" }) })), ["UNCHECKED MO.min_age"], "quote changed, old check");
  assert.deepEqual(await keys(site({ checks: chk({ status: "fetch-failed", checkedAt: "2026-11-01T00:00:00Z" }) })), ["UNCHECKED MO.min_age"], "old fetch failure");
  await green(site({ checks: chk({}) }));
  await green(site({ checks: chk({ status: "fetch-failed" }) })); // recent failure: within grace
  await green(site({ rules: [{ ...good(), added: "2026-11-01" }], checks: chk({}) }));
});

test("7 UNLISTED_RULE_FILE", async () => {
  assert.deepEqual(await keys(site({ cfg: { ...CFG, ruleFiles: [...CFG.ruleFiles, "data/witnesses.json"] } })), ["UNLISTED_RULE_FILE data/witnesses.json"]);
  await green(site({ cfg: { ...CFG, ruleFiles: [...CFG.ruleFiles, "data/witnesses.json"] },
    rules: [good(), { ...good(), id: "MO.witnesses", sentence: "Two witnesses must sign.", quote: "signed by two or more competent witnesses", where: "data/witnesses.json#MO" }] }));
});

test("KNOWN GAPS (Part B model-check targets): these semantic errors PASS the mechanical checks", async () => {
  // void vs voidable: same numbers, no negation either side -> not caught here.
  await green(site({ rules: [{ ...good(), sentence: "In Missouri a gift to a witness is void.",
    quote: "a devise or bequest to a subscribing witness is voidable" }] }));
  // an exception the quote does not state ("married minors"): no number, no negation -> not caught here.
  await green(site({ rules: [{ ...good(), sentence: "Married minors may make a will." }] }));
});
