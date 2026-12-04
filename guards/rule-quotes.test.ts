// rule-quotes.test.ts — IDHAW-WRONG-LAW-P0 (4) Part A: each fault red on a minimal bad fixture,
// green once fixed. Fixtures live in a temp dir; the ceiling dir is per-fixture and the build env
// is empty, so nothing reads the real guards/baselines or CI env.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runGuards, format } from "./run.ts";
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
  // MF105-1: rule sites need ruleFields. A fixture that does not set the key gets one ruleField per rule
  // "where" (exact file#path), so the coverage check is satisfied and the test isolates its own fault.
  const base: any = o.cfg ?? CFG;
  const wheres = ((o.rules ?? [good()]) as any[]).map((r) => r?.where).filter((w) => typeof w === "string" && w.includes("#"));
  const isRule = (o.site ?? "idhaw") === "idhaw";
  const cfg = "ruleFields" in base || !isRule || !wheres.length ? base : { ...base, ruleFields: wheres };
  const guards = o.cfg === null ? {} : { "rule-quotes": cfg };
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
  assert.deepEqual(await keys(site({ rules: [] })), ["NO_RULES idhaw", "NO_RULE_FIELDS idhaw"]);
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
  // a rule with an empty field covers nothing, so its ruleField is also UNLISTED
  assert.deepEqual(await keys(site({ rules: [{ ...good(), quote: " " }] })), ["MISSING_FIELD MO.min_age", "UNLISTED_RULE data/states/all_states.json#MO.minimum_age"]);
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

test("5 NEGATION_MISMATCH both directions: WARN only, never FAIL (SN 2026-11-28 20:05)", async () => {
  for (const r of [{ ...good(), sentence: "A person 18 or older need not be of sound mind to make a will." },
                   { ...good(), quote: "No person under 18 years of age may make a will.", sentence: "A person under 18 may make a will." }]) {
    const { r: res } = await run(site({ rules: [r] }));
    assert.equal(res.status, "PASS", res.reasons.join("\n"));
    assert.deepEqual(res.warnings?.map((w) => w.split(":")[0]), ["NEGATION_MISMATCH MO.min_age"]);
    assert.match(format("rule-quotes", res), /WARN NEGATION_MISMATCH MO\.min_age/);
  }  const { r: ok } = await run(site({ rules: [{ ...good(), quote: "No person under 18 years of age may make a will.", sentence: "No one under 18 may make a will." }] }));
  assert.equal(ok.status, "PASS"); assert.equal(ok.warnings, undefined);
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

test("7 UNLISTED_RULE_FILE (file-level coverage; non-rule sites only since MF105-1)", async () => {
  assert.deepEqual(await keys(site({ site: "fixture-red", cfg: { ...CFG, ruleFiles: [...CFG.ruleFiles, "data/witnesses.json"] } })), ["UNLISTED_RULE_FILE data/witnesses.json"]);
  await green(site({ site: "fixture-red", cfg: { ...CFG, ruleFiles: [...CFG.ruleFiles, "data/witnesses.json"] },
    rules: [good(), { ...good(), id: "MO.witnesses", sentence: "Two witnesses must sign.", quote: "signed by two or more competent witnesses", where: "data/witnesses.json#MO" }] }));
});

test("M2 BAD_WHERE / SENTENCE_DRIFT: where is resolved and compared (SN VETO sd105)", async () => {
  const S = good().sentence;
  assert.deepEqual(await keys(site({ data: { "data/states/all_states.json": { MO: { minimum_age: "Married minors may make a will." } } } })), ["SENTENCE_DRIFT MO.min_age"]);
  assert.deepEqual(await keys(site({ data: {} })), ["BAD_WHERE MO.min_age", "BAD_WHERE data/states/all_states.json"], "file absent: the ruleField file is unreadable too");
  assert.deepEqual(await keys(site({ data: { "data/states/all_states.json": { MO: {} } } })), ["BAD_WHERE MO.min_age"], "path absent");
  assert.deepEqual(await keys(site({ data: { "data/states/all_states.json": { MO: { minimum_age: { x: S } } } } })), ["BAD_WHERE MO.min_age", "UNLISTED_RULE data/states/all_states.json#MO.minimum_age.x"], "path is an object: the bad rule covers nothing");
  assert.deepEqual(await keys(site({ site: "fixture-red", rules: [{ ...good(), where: "" }], data: {} })), ["BAD_WHERE MO.min_age", "UNLISTED_RULE_FILE data/states/all_states.json"], "no where");
  // page text may be longer than the sentence, with other case/spacing
  await green(site({ data: { "data/states/all_states.json": { MO: { minimum_age: `Note:  ${S.toUpperCase()} See below.` } } } }));
  // bracket paths and arrays of strings (joined)
  const w = "data/states/all_states.json#states[1].witnesses";
  await green(site({ rules: [{ ...good(), where: w }], data: { "data/states/all_states.json": { states: [{}, { witnesses: ["In Missouri you must be 18", "or older to make a will."] }] } } }));
});

test("MF105-1 rule site needs ruleFields: one rule cannot cover a 50-state file (SN r2)", async () => {
  const data = { "data/states/all_states.json": Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i === 0 ? "MO" : `S${i}`, { minimum_age: i === 0 ? good().sentence : `State ${i}: 18.` }])) };
  for (const cfg of [{ ...CFG, ruleFields: undefined }, { ...CFG, ruleFields: [] }]) assert.deepEqual(await keys(site({ cfg, data })), ["NO_RULE_FIELDS idhaw"]);
  assert.equal((await keys(site({ cfg: { ...CFG, ruleFields: ["*.minimum_age"] }, data }))).length, 49); // 49 UNLISTED_RULE
  await green(site({ site: "fixture-red", cfg: CFG, data })); // non-rule site: file-level coverage still allowed
});

test("M2 UNLISTED_RULE per path under ruleFields; one rule no longer covers a whole file", async () => {
  const cfg = { ...CFG, ruleFields: ["*.minimum_age", "*.witnesses"] };
  const data = { "data/states/all_states.json": { MO: { minimum_age: good().sentence, name: "Missouri" }, KS: { minimum_age: "Kansas: 18.", witnesses: ["sound", "credible"] } } };
  assert.deepEqual((await keys(site({ cfg, data }))).sort(),
    ["UNLISTED_RULE data/states/all_states.json#KS.minimum_age", "UNLISTED_RULE data/states/all_states.json#KS.witnesses[0]", "UNLISTED_RULE data/states/all_states.json#KS.witnesses[1]"]);
  const ks = { ...good(), id: "KS.min_age", sentence: "Kansas: 18.", where: "data/states/all_states.json#KS.minimum_age" };
  const ksw = { ...good(), id: "KS.witnesses", sentence: "sound credible", where: "data/states/all_states.json#KS.witnesses" }; // SF105-1: whole text, not a fragment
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
  // SF109-3 (SN r3, probe P2): a label clause that flips the meaning ("Myth:", "False:") is a clause of its
  // own with no number or negation, so the page still shows the sentence -> not caught here.
  const labelled = (label: string) => site({ data: { "data/states/all_states.json": { MO: { minimum_age: `${label} ${good().sentence}` } } } });
  for (const label of ["Myth:", "False:"]) await green(labelled(label));
  // a label with a negation word is caught (SF109-1), so only the negation-free form is a gap
  assert.deepEqual(await keys(labelled("Not true:")), ["SENTENCE_DRIFT MO.min_age"]);
});

test("SF105-1 SENTENCE_DRIFT: the sentence must be whole clause(s) of the displayed text, not a substring (SN r2)", async () => {
  const at = (text: unknown) => ({ "data/states/all_states.json": { MO: { minimum_age: text } } });
  // reviewer's case: "fragment sentence, displayed negated -> PASS"
  const frag = { ...good(), sentence: "make a will" };
  assert.ok((await keys(site({ rules: [frag], data: at("Married minors may not make a will; 21 witnesses") }))).includes("SENTENCE_DRIFT MO.min_age"));
  assert.ok((await keys(site({ rules: [{ ...good(), sentence: "18 or older to make a will." }], data: at("You must not be 18 or older to make a will.") }))).includes("SENTENCE_DRIFT MO.min_age"), "tail of a longer sentence");
  // still green: whole clause(s), any case/spacing, neighbouring clauses, an abbreviation inside the sentence
  const S = good().sentence;
  await green(site({ data: at(`Note:  ${S.toUpperCase()} See below; other text.`) }));
  await green(site({ data: at(`${S.slice(0, -1)}; see below.`) }));
  const abbr = { ...good(), sentence: "Under Mo. Rev. Stat. you must be 18 or older to make a will." };
  await green(site({ rules: [abbr], data: at(`Intro. ${abbr.sentence} More.`) }));
});

test("SF105-2 a where on an array of strings covers only the items its sentence shows; where must be in ruleFiles (SN r2)", async () => {
  const S = good().sentence;
  const cfg = { ...CFG, ruleFields: ["*.notes"] };
  const w = "data/states/all_states.json#MO.notes";
  // reviewer's case: "array-of-strings where joined -> PASS" (one rule covered notes[0] and notes[1])
  const data = { "data/states/all_states.json": { MO: { notes: [S, "Married minors may also make a will."] } } };
  assert.deepEqual(await keys(site({ cfg, rules: [{ ...good(), where: w }], data })), ["UNLISTED_RULE data/states/all_states.json#MO.notes[1]"]);
  // a sentence split over two items covers both
  await green(site({ cfg, rules: [{ ...good(), where: w }], data: { "data/states/all_states.json": { MO: { notes: ["In Missouri you must be 18", "or older to make a will."] } } } }));
  // where into a file that is not in ruleFiles, and a where that is not a string
  const other = { ...good(), id: "MO.other", where: "data/other.json#MO.minimum_age" };
  assert.ok((await keys(site({ site: "fixture-red", rules: [good(), other], data: { "data/states/all_states.json": { MO: { minimum_age: S } }, "data/other.json": { MO: { minimum_age: S } } } }))).includes("BAD_WHERE MO.other"));
  assert.ok((await keys(site({ site: "fixture-red", rules: [{ ...good(), where: [good().where] }], data: { "data/states/all_states.json": { MO: { minimum_age: S } } } }))).includes("BAD_WHERE MO.min_age"));
});

test("SF105-3 duplicate status rows for one id FAIL; an id-less rule is MISSING_FIELD (SN r2)", async () => {
  const h = quoteHash(QUOTE);
  const row = (status: string) => ({ id: "MO.min_age", url: good().url, quoteHash: h, status, checkedAt: "2026-11-27T00:00:00Z" });
  // reviewer's cases: "dup checks present-then-missing -> PASS", "id-less rule + id-less check -> PASS"
  assert.deepEqual(await keys(site({ checks: [row("present"), row("missing")] })), ["DUPLICATE_STATUS MO.min_age"]);
  assert.deepEqual(await keys(site({ checks: [row("present"), { ...row("present"), url: "https://revisor.mo.gov/other" }] })), ["DUPLICATE_STATUS MO.min_age"], "two rows for one id, any url");
  const { id: _, ...noId } = { ...good() };
  assert.ok((await keys(site({ rules: [noId], checks: [{ ...row("present"), id: undefined }] }))).includes("MISSING_FIELD (no id)"));
  await green(site({ checks: [row("present")] }));
});

test("SF106-1 a quote under 20 normalized chars is MISSING_FIELD (SN r2)", async () => {
  assert.ok((await keys(site({ rules: [{ ...good(), quote: "make a will" }] }))).includes("MISSING_FIELD MO.min_age"));
  assert.ok((await keys(site({ rules: [{ ...good(), quote: "  18  may   make a  will " }] }))).includes("MISSING_FIELD MO.min_age"), "length counted after normalizing");
  await green(site());
});

test("SF109-1 a number or negation in another displayed clause is SENTENCE_DRIFT (SN r3)", async () => {
  const at = (text: unknown) => ({ "data/states/all_states.json": { MO: { minimum_age: text } } });
  const S = good().sentence;
  // reviewer's probe P1: the sentence is a whole clause, but the page also shows "need not be 21"
  assert.deepEqual(await keys(site({ data: at(`${S.slice(0, -1)}; married minors need not be 21.`) })), ["SENTENCE_DRIFT MO.min_age"]);
  assert.deepEqual(await keys(site({ data: at(`Note: ${S} You do not need witnesses.`) })), ["SENTENCE_DRIFT MO.min_age"], "negation only");
  assert.deepEqual(await keys(site({ data: at(`${S} Two witnesses sign.`) })), ["SENTENCE_DRIFT MO.min_age"], "number word only");
  // still green: neighbouring clauses with no number and no negation
  await green(site({ data: at(`Note:  ${S.toUpperCase()} See below; other text.`) }));
});

test("SF109-2 an array item is covered only when it lies inside the sentence's matched clauses, not by substring (SN r3)", async () => {
  const S = good().sentence;
  const cfg = { ...CFG, ruleFields: ["*.notes"] };
  const rules = [{ ...good(), where: "data/states/all_states.json#MO.notes" }];
  const notes = (n: string[]) => ({ "data/states/all_states.json": { MO: { notes: n } } });
  // reviewer's probe P3: "make a will" is a substring of the sentence but a clause of its own on the page
  assert.deepEqual(await keys(site({ cfg, rules, data: notes([S, "make a will"]) })), ["UNLISTED_RULE data/states/all_states.json#MO.notes[1]"]);
  // an uncovered item is UNLISTED_RULE only; its number is not charged to the rule (SF109-1 checks covered items)
  assert.deepEqual(await keys(site({ cfg, rules, data: notes([S, "Married minors need not be 21."]) })), ["UNLISTED_RULE data/states/all_states.json#MO.notes[1]"]);
  // still green: a sentence split over two items covers both; an item with a neighbouring clause is covered
  await green(site({ cfg, rules, data: notes(["In Missouri you must be 18", "or older to make a will."]) }));
  await green(site({ cfg, rules, data: notes([`Note: ${S}`]) }));
});
