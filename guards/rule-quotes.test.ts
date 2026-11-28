// rule-quotes.test.ts — IDHAW-WRONG-LAW-P0 (4) Part A: each fault red on a minimal bad fixture,
// green once fixed. Fixtures live in a temp dir; the ceiling dir is per-fixture and the build env
// is empty, so nothing reads the real guards/baselines or CI env.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runGuards } from "./run.ts";
import { normalizeQuote, quoteHash, numbersIn, hasNegation, stripCites } from "./rule-quotes.ts";

const NOW = new Date("2026-11-28T12:00:00Z");
const QUOTE = "Any person 18 or more years of age who is of sound mind may make a will.";
const good = () => ({ id: "MO.min_age", sentence: "In Missouri you must be 18 or older to make a will.",
  url: "https://revisor.mo.gov/main/OneSection.aspx?section=474.310", citation: "Mo. Rev. Stat. § 474.310",
  quote: QUOTE, where: "data/states/all_states.json#MO.minimum_age", added: "2026-11-27" });
const CFG = { rulesFile: "data/rule-quotes.json", officialHosts: ["revisor.mo.gov"], statusFile: "guards/rule-quote-status.json", ruleFiles: ["data/states/all_states.json"] };

/** Put `v` at a "<file>#a.b[2].c" target inside the files map (creates objects/arrays on the way). */
function put(files: Record<string, any>, where: string, v: unknown) {
  const [f, p] = where.split("#");
  const toks = [...p.matchAll(/([^.[\]]+)|\[(\d+)\]/g)].map((m) => (m[2] !== undefined ? Number(m[2]) : m[1]));
  let o = (files[f] ??= typeof toks[0] === "number" ? [] : {});
  toks.forEach((t, i) => { if (i === toks.length - 1) o[t] = v; else o = (o[t] ??= typeof toks[i + 1] === "number" ? [] : {}); });
}
function site(o: { site?: string; cfg?: object | null; rules?: object[] | null; checks?: object[]; baseline?: object[]; data?: Record<string, unknown> } = {}) {
  const d = mkdtempSync(join(tmpdir(), "rq-"));
  mkdirSync(join(d, "data/states"), { recursive: true }); mkdirSync(join(d, "guards"), { recursive: true });
  // The page data each rule's `where` points at: by default it shows exactly the rule's sentence.
  const files: Record<string, any> = {};
  if (!o.data) for (const r of (o.rules ?? [good()]) as any[]) if (r?.where?.includes("#")) put(files, r.where, r.sentence);
  for (const [f, v] of Object.entries(o.data ?? files)) writeFileSync(join(d, f), JSON.stringify(v));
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

test("S2 citation text no longer hides a wrong number; section numbers and years are stripped instead (SN VETO sd105)", async () => {
  const w = { ...good(), quote: "The will shall be signed by two witnesses." };
  assert.deepEqual(await keys(site({ rules: [{ ...w, sentence: "A will needs 3 witnesses.", citation: "3" }] })), ["NUMBER_MISMATCH MO.min_age"]);
  assert.deepEqual(await keys(site({ rules: [{ ...w, sentence: "A will needs 3 witnesses (3).", citation: "3" }] })), ["NUMBER_MISMATCH MO.min_age"]);
  for (const sentence of ["Under § 474.320 a will needs two witnesses.", "Under section 33-2-1 (1998) a will needs two witnesses.",
    "Per 20-A:5-102 and 2-504, a will needs two witnesses.", "Since 2019 a will needs 2 witnesses (Sec. 12)."]) {
    await green(site({ rules: [{ ...w, sentence }] }));
  }
  // the quote's own section numbers and years do not count either
  await green(site({ rules: [{ ...w, quote: "Under section 474.320 (1955), the will shall be signed by two witnesses.", sentence: "A will needs two witnesses." }] }));
  assert.deepEqual(numbersIn(stripCites("§ 474.310 and section 12, 2-504, 1:2-3, in 1999: 18 people, 18-year-old")), [18, 18]);
});

test("5 NEGATION_MISMATCH both directions", async () => {
  assert.deepEqual(await keys(site({ rules: [{ ...good(), sentence: "A person 18 or older need not be of sound mind to make a will." }] })), ["NEGATION_MISMATCH MO.min_age"]);
  assert.deepEqual(await keys(site({ rules: [{ ...good(), quote: "No person under 18 years of age may make a will.", sentence: "A person under 18 may make a will." }] })), ["NEGATION_MISMATCH MO.min_age"]);
  await green(site({ rules: [{ ...good(), quote: "No person under 18 years of age may make a will.", sentence: "No one under 18 may make a will." }] }));
});

test("S1 NEGATION per clause: a 'not' elsewhere in a long quote no longer fails a true sentence (SN VETO sd105)", async () => {
  const quote = "A will shall be signed by the testator. A witness need not sign in the presence of other witnesses; the will is valid, unless revoked.";
  await green(site({ rules: [{ ...good(), quote, sentence: "A will must be signed by the testator." }] }));
  assert.deepEqual(await keys(site({ rules: [{ ...good(), quote, sentence: "A will need not be signed by the testator." }] })), ["NEGATION_MISMATCH MO.min_age"]);
  assert.deepEqual(await keys(site({ rules: [{ ...good(), quote, sentence: "A witness must sign in the presence of other witnesses." }] })), ["NEGATION_MISMATCH MO.min_age"]);
  await green(site({ rules: [{ ...good(), quote, sentence: "A witness need not sign in the presence of the other witnesses." }] }));
});

test("code-title cites: title prefixes are stripped before the number check (SN VETO sd105)", async () => {
  const w = { ...good(), quote: "The will shall be signed by two witnesses." };
  for (const [cite, n] of [["20 Pa.C.S. § 2502", 20], ["18-C M.R.S. § 2-502", 18], ["18-C MRS 2-502", 18], ["84 O.S. § 55", 84],
    ["14 V.S.A. § 5", 14], ["M.G.L. c. 190B, § 2-502", 190]] as const) {
    assert.deepEqual(numbersIn(stripCites(`Under ${cite} a will needs two witnesses.`)), [2], cite);
    await green(site({ rules: [{ ...w, sentence: `Under ${cite} a will needs two witnesses.` }] }));
    await green(site({ rules: [{ ...w, quote: `${cite}: the will shall be signed by two witnesses.`, sentence: "A will needs two witnesses." }] }));
    assert.equal(numbersIn(stripCites(`${n} people`)).includes(n), true, `plain ${n} kept`);
  }
  // a real wrong number next to a title cite is still caught
  assert.deepEqual(await keys(site({ rules: [{ ...w, sentence: "Under 20 Pa.C.S. § 2502 a will needs 3 witnesses." }] })), ["NUMBER_MISMATCH MO.min_age"]);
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

test("M3 status bypasses closed: BAD_STATUS, FUTURE_DATE, url match, 14-day expiry, BAD_STATUS_FILE (SN VETO sd105)", async () => {
  const h = quoteHash(QUOTE);
  const chk = (o: object) => [{ id: "MO.min_age", url: good().url, quoteHash: h, status: "present", checkedAt: "2026-11-27T00:00:00Z", ...o }];
  assert.deepEqual(await keys(site({ rules: [{ ...good(), added: "2099-01-01" }] })), ["FUTURE_DATE MO.min_age"], "added in the future, no status");
  assert.deepEqual(await keys(site({ checks: chk({ checkedAt: "2024-01-01T00:00:00Z" }) })), ["UNCHECKED MO.min_age"], "present from 2024");
  assert.deepEqual(await keys(site({ checks: chk({ checkedAt: "2026-11-13T00:00:00Z" }) })), ["UNCHECKED MO.min_age"], "present 15 days old");
  assert.deepEqual(await keys(site({ checks: chk({ checkedAt: undefined }) })), ["UNCHECKED MO.min_age"], "present, no checkedAt");
  assert.deepEqual(await keys(site({ checks: chk({ status: "ok" }) })), ["BAD_STATUS MO.min_age"], "status ok");
  assert.deepEqual(await keys(site({ rules: [{ ...good(), added: undefined }], checks: chk({ url: "https://revisor.mo.gov/other" }) })), ["UNCHECKED MO.min_age"], "entry for another url = absent");
  for (const status of ["missing", "fetch-failed", "present"]) {
    assert.deepEqual(await keys(site({ checks: chk({ status, quoteHash: "x", checkedAt: "2099-01-01T00:00:00Z" }) })), ["FUTURE_DATE MO.min_age"], `${status} 2099`);
  }
  for (const top of [[], {}, { checks: {} }, "x"]) {
    const d = site(); writeFileSync(join(d, "guards/rule-quote-status.json"), JSON.stringify(top));
    assert.deepEqual(await keys(d), ["BAD_STATUS_FILE"], JSON.stringify(top));
  }
  await green(site({ checks: chk({ checkedAt: "2026-11-15T00:00:00Z" }) })); // 13 days: still fresh
  await green(site({ checks: chk({ checkedAt: "2026-11-29T06:00:00Z" }) })); // < 1 day ahead: clock skew allowed
  await green(site({ rules: [{ ...good(), added: "2026-11-28" }] }));
});

test("7 UNLISTED_RULE_FILE", async () => {
  assert.deepEqual(await keys(site({ cfg: { ...CFG, ruleFiles: [...CFG.ruleFiles, "data/witnesses.json"] } })), ["UNLISTED_RULE_FILE data/witnesses.json"]);
  await green(site({ cfg: { ...CFG, ruleFiles: [...CFG.ruleFiles, "data/witnesses.json"] },
    rules: [good(), { ...good(), id: "MO.witnesses", sentence: "Two witnesses must sign.", quote: "signed by two or more competent witnesses", where: "data/witnesses.json#MO" }] }));
});

test("M2 BAD_WHERE / SENTENCE_DRIFT: where is resolved and compared (SN VETO sd105)", async () => {
  const S = good().sentence;
  assert.deepEqual(await keys(site({ data: { "data/states/all_states.json": { MO: { minimum_age: "Married minors may make a will." } } } })), ["SENTENCE_DRIFT MO.min_age"]);
  assert.deepEqual(await keys(site({ data: {} })), ["BAD_WHERE MO.min_age"], "file absent");
  assert.deepEqual(await keys(site({ data: { "data/states/all_states.json": { MO: {} } } })), ["BAD_WHERE MO.min_age"], "path absent");
  assert.deepEqual(await keys(site({ data: { "data/states/all_states.json": { MO: { minimum_age: { x: S } } } } })), ["BAD_WHERE MO.min_age"], "path is an object");
  assert.deepEqual(await keys(site({ rules: [{ ...good(), where: "" }], data: {} })), ["BAD_WHERE MO.min_age", "UNLISTED_RULE_FILE data/states/all_states.json"], "no where");
  // page text may be longer than the sentence, with other case/spacing
  await green(site({ data: { "data/states/all_states.json": { MO: { minimum_age: `Note:  ${S.toUpperCase()} See below.` } } } }));
  // bracket paths and arrays of strings (joined)
  const w = "data/states/all_states.json#states[1].witnesses";
  await green(site({ rules: [{ ...good(), where: w }], data: { "data/states/all_states.json": { states: [{}, { witnesses: ["In Missouri you must be 18", "or older to make a will."] }] } } }));
});

test("M2 UNLISTED_RULE per path under ruleFields; one rule no longer covers a whole file", async () => {
  const cfg = { ...CFG, ruleFields: ["*.minimum_age", "*.witnesses"] };
  const data = { "data/states/all_states.json": { MO: { minimum_age: good().sentence, name: "Missouri" }, KS: { minimum_age: "Kansas: 18.", witnesses: ["two", "credible"] } } };
  assert.deepEqual((await keys(site({ cfg, data }))).sort(),
    ["UNLISTED_RULE data/states/all_states.json#KS.minimum_age", "UNLISTED_RULE data/states/all_states.json#KS.witnesses[0]", "UNLISTED_RULE data/states/all_states.json#KS.witnesses[1]"]);
  const ks = { ...good(), id: "KS.min_age", sentence: "Kansas: 18.", where: "data/states/all_states.json#KS.minimum_age" };
  const ksw = { ...good(), id: "KS.witnesses", sentence: "credible", where: "data/states/all_states.json#KS.witnesses" };
  await green(site({ cfg, data, rules: [good(), ks, ksw] }));
});

test("S3 './' and duplicate slashes normalised in ruleFiles, where and ruleFields (SN VETO sd105)", async () => {
  const where = ".//data//states/all_states.json#MO.minimum_age";
  const data = { "data/states/all_states.json": { MO: { minimum_age: good().sentence } } };
  await green(site({ cfg: { ...CFG, ruleFiles: ["./data/states/all_states.json"] }, data }));
  await green(site({ cfg: { ...CFG, ruleFiles: ["data/./states//all_states.json"] }, rules: [{ ...good(), where }], data }));
  await green(site({ cfg: { ...CFG, ruleFiles: ["./data/states/all_states.json"], ruleFields: ["*.minimum_age"] }, rules: [{ ...good(), where }], data }));
});

test("KNOWN GAPS (Part B model-check targets): these semantic errors PASS the mechanical checks", async () => {
  // void vs voidable: same numbers, no negation either side -> not caught here.
  await green(site({ rules: [{ ...good(), sentence: "In Missouri a gift to a witness is void.",
    quote: "a devise or bequest to a subscribing witness is voidable" }] }));
  // an exception the quote does not state ("married minors"): no number, no negation -> not caught here.
  await green(site({ rules: [{ ...good(), sentence: "Married minors may make a will." }] }));
});
