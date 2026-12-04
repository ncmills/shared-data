// rule-quote-check.test.ts — IDHAW-WRONG-LAW-P0 (4) Part B. Fake fetch only: no real website is contacted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkRules, htmlToText, USER_AGENT, type FetchLike } from "./rule-quote-check.ts";
import { runCli } from "./rule-quote-check-cli.ts";
import { quoteHash } from "./rule-quotes.ts";
import { runGuards } from "./run.ts";

const NOW = new Date("2026-11-28T12:00:00Z");
const HOSTS = ["revisor.mo.gov"];
const URL1 = "https://revisor.mo.gov/main/OneSection.aspx?section=474.310";
const URL2 = "https://revisor.mo.gov/main/OneSection.aspx?section=474.320";
const QUOTE = "Any person 18 or more years of age who is of sound mind may make a “will”.";
const PAD = "<p>" + "Filler statute text about unrelated matters. ".repeat(10) + "</p>";
const PAGE = `<html><head><style>.x{color:red}</style><script>var q="Any person 18";</script></head><body>${PAD}
  <p>&sect;&nbsp;474.310. <b>Any</b>&nbsp;person <i>18</i> or more years of age who is of sound mind may make a &#8220;will&#x201D;.</p>${PAD}</body></html>`;

function fake(pages: Record<string, string | number | Error>) {
  const calls: { url: string; ua?: string }[] = [];
  const f: FetchLike = async (url, init) => {
    calls.push({ url, ua: init?.headers?.["User-Agent"] });
    const p = pages[url];
    if (p instanceof Error) throw p;
    if (typeof p === "number") return { ok: false, status: p, text: async () => "Not Found" };
    if (p === undefined) return { ok: false, status: 404, text: async () => "" };
    return { ok: true, status: 200, text: async () => p };
  };
  return { f, calls };
}
const opts = (f: FetchLike, sleeps: number[] = []) => ({ fetch: f, now: () => NOW, officialHosts: HOSTS, sleep: async (ms: number) => { sleeps.push(ms); } });
const rule = (id: string, quote = QUOTE, url = URL1) => ({ id, url, quote });

test("htmlToText drops script/style, strips tags, decodes entities", () => {
  const t = htmlToText(`<script>bad()</script><style>x</style><p>a&amp;b&nbsp;&sect;1 &#65;&#x42;</p>`);
  assert.ok(!t.includes("bad") && !t.includes("<"));
  assert.match(t, /a&b §1 AB/);
});

test("present across tags, entities, nbsp and curly quotes; UA sent", async () => {
  const { f, calls } = fake({ [URL1]: PAGE });
  const [e] = await checkRules([rule("MO.min_age")], opts(f));
  assert.equal(e.status, "present");
  assert.deepEqual(e, { id: "MO.min_age", url: URL1, quoteHash: quoteHash(QUOTE), status: "present", checkedAt: NOW.toISOString() });
  assert.equal(calls[0].ua, USER_AGENT);
});

test("missing when one word differs (void vs voidable)", async () => {
  const page = PAD + "<p>A will executed under duress is voidable by the court.</p>" + PAD;
  const { f } = fake({ [URL1]: page });
  const [a, b] = await checkRules([rule("void", "A will executed under duress is void by the court."),
    rule("voidable", "A will executed under duress is voidable by the court.")], opts(f));
  assert.equal(a.status, "missing"); assert.equal(b.status, "present");
});

test("fetch-failed on 404, a thrown error, and a short body", async () => {
  for (const p of [404, new Error("ECONNRESET"), "<p>Access denied</p>"] as const) {
    const { f } = fake({ [URL1]: p as any });
    assert.equal((await checkRules([rule("x")], opts(f)))[0].status, "fetch-failed", String(p));
  }
});

test("fetch-failed on timeout via AbortController", async () => {
  const f: FetchLike = (_u, init) => new Promise((_, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted"))));
  const [e] = await checkRules([rule("x")], { ...opts(f), timeoutMs: 20 });
  assert.equal(e.status, "fetch-failed");
});

test("off-host or non-https url -> fetch-failed and fetch is never called", async () => {
  const { f, calls } = fake({});
  const out = await checkRules([rule("a", QUOTE, "https://evil.example.com/x"), rule("b", QUOTE, "http://revisor.mo.gov/x"),
    rule("c", QUOTE, "https://revisor.mo.gov.evil.com/x")], opts(f));
  assert.deepEqual(out.map((e) => e.status), ["fetch-failed", "fetch-failed", "fetch-failed"]);
  assert.equal(calls.length, 0);
});

test("a shared url is fetched once; same-host requests are spaced by the gap", async () => {
  const { f, calls } = fake({ [URL1]: PAGE, [URL2]: PAGE });
  const sleeps: number[] = [];
  const out = await checkRules([rule("a"), rule("b", "who is of sound mind may make"), rule("c", QUOTE, URL2)], opts(f, sleeps));
  assert.deepEqual(calls.map((c) => c.url), [URL1, URL2]);
  assert.deepEqual(out.map((e) => e.status), ["present", "present", "present"]);
  assert.equal(sleeps.length, 1); assert.ok(sleeps[0] > 0 && sleeps[0] <= 1000);
});

function siteDir(rules: object[], checks?: object[]) {
  const d = mkdtempSync(join(tmpdir(), "rqc-"));
  mkdirSync(join(d, "data/states"), { recursive: true }); mkdirSync(join(d, "guards"), { recursive: true });
  writeFileSync(join(d, "guards.config.json"), JSON.stringify({ site: "idhaw", sharedData: false, guards: { "rule-quotes": {
    rulesFile: "data/rule-quotes.json", officialHosts: HOSTS, statusFile: "guards/rule-quote-status.json", ruleFiles: ["data/states/all_states.json"],
    ruleFields: ["data/states/all_states.json#MO"] } } })); // 105 MF105-1: rule sites need ruleFields
  writeFileSync(join(d, "data/rule-quotes.json"), JSON.stringify({ rules }));
  // Part A M2 resolves `where`: write the page data each rule points at (data/states/all_states.json#MO).
  writeFileSync(join(d, "data/states/all_states.json"), JSON.stringify({ MO: "In Missouri you must be 18 or older to make a will." }));
  if (checks) writeFileSync(join(d, "guards/rule-quote-status.json"), JSON.stringify({ checks }));
  return d;
}
const full = (id: string, quote: string) => ({ id, sentence: "In Missouri you must be 18 or older to make a will.", url: URL1,
  citation: "Mo. Rev. Stat. § 474.310", quote, where: "data/states/all_states.json#MO", added: "2026-11-27" });
const status = (d: string) => JSON.parse(readFileSync(join(d, "guards/rule-quote-status.json"), "utf8")).checks;

test("CLI merge: entry replaced, stale id dropped, unrelated ids kept; sorted 2-space JSON", async () => {
  const old = { id: "MO.min_age", url: URL1, quoteHash: "old", status: "missing", checkedAt: "2026-01-01T00:00:00.000Z" };
  const stale = { id: "ZZ.gone", url: URL1, quoteHash: "h", status: "present", checkedAt: "2026-01-01T00:00:00.000Z" };
  const kept = { id: "AA.kept", url: URL1, quoteHash: "h", status: "present", checkedAt: "2026-01-01T00:00:00.000Z" };
  // Every listed rule is re-checked, so AA.kept is refreshed; the pure "kept untouched" case is in the mergeStatus test.
  const d = siteDir([full("MO.min_age", QUOTE), full("AA.kept", QUOTE)], [old, stale, kept]);
  const { f } = fake({ [URL1]: PAGE });
  const lines: string[] = [];
  assert.equal(await runCli([d], { fetch: f, now: () => NOW, log: (s) => lines.push(s), sleep: async () => {} }), 0);
  const c = status(d);
  assert.deepEqual(c.map((e: any) => e.id), ["AA.kept", "MO.min_age"]);
  assert.equal(c[1].status, "present"); assert.equal(c[1].quoteHash, quoteHash(QUOTE));
  assert.ok(readFileSync(join(d, "guards/rule-quote-status.json"), "utf8").includes('\n  "checks": [\n    {'));
  assert.ok(lines.some((l) => l.startsWith("present") && l.includes("MO.min_age")));
});

test("CLI exits 0 even when a quote is missing", async () => {
  const d = siteDir([full("MO.min_age", "not on the page at all")]);
  const { f } = fake({ [URL1]: PAGE });
  const lines: string[] = [];
  assert.equal(await runCli([d], { fetch: f, now: () => NOW, log: (s) => lines.push(s), sleep: async () => {} }), 0);
  assert.ok(lines.some((l) => l.startsWith("missing") && l.includes("MO.min_age")));
});

test("mergeStatus: replaced by id, stale dropped, unrelated (still-listed) kept", async () => {
  const { mergeStatus } = await import("./rule-quote-check-cli.ts");
  const m = mergeStatus([{ id: "b", status: "missing" }, { id: "gone", status: "present" }, { id: "a", status: "present", quoteHash: "keep" }],
    [{ id: "b", url: URL1, quoteHash: "n", status: "present", checkedAt: NOW.toISOString() }], new Set(["a", "b"]));
  assert.deepEqual(m.map((e) => [e.id, e.status]), [["a", "present"], ["b", "present"]]);
  assert.equal(m[0].quoteHash, "keep");
});

test("MF106-1 a fetch-failed keeps the last real status; weekly outages cannot launder a missing (SN r2)", async () => {
  const { mergeStatus } = await import("./rule-quote-check-cli.ts");
  const ids = new Set(["PA-1"]);
  const wk1 = { id: "PA-1", url: URL1, quoteHash: "h", status: "missing" as const, checkedAt: "2026-11-01T06:00:00Z" };
  let st: any[] = mergeStatus([], [wk1], ids);
  for (const at of ["2026-11-08T06:00:00Z", "2026-11-15T06:00:00Z", "2026-11-22T06:00:00Z"]) {
    st = mergeStatus(st, [{ ...wk1, status: "fetch-failed", checkedAt: at }], ids);
    assert.equal(st[0].status, "missing", at); assert.equal(st[0].checkedAt, wk1.checkedAt); assert.equal(st[0].lastFailedAt, at);
  }
  // never reachable: the first failure's checkedAt is kept, so it ages
  let ff: any[] = mergeStatus([], [{ ...wk1, status: "fetch-failed", checkedAt: "2026-11-01T06:00:00Z" }], ids);
  ff = mergeStatus(ff, [{ ...wk1, status: "fetch-failed", checkedAt: "2026-11-22T06:00:00Z" }], ids);
  assert.equal(ff[0].checkedAt, "2026-11-01T06:00:00Z");
  // a real result replaces it; a different url is not the same evidence
  assert.equal(mergeStatus(st, [{ ...wk1, status: "present", checkedAt: "2026-11-29T06:00:00Z" }], ids)[0].status, "present");
  assert.equal(mergeStatus(st, [{ ...wk1, url: URL2, status: "fetch-failed", checkedAt: "2026-11-29T06:00:00Z" }], ids)[0].status, "fetch-failed");
});

test("MF106-1 end to end: missing, then three weekly 403s -> the guard still FAILs PA-1", async () => {
  // the quote carries the sentence's 18 (no NUMBER_MISMATCH) but is not on the page; added before the run
  const d = siteDir([{ ...full("PA-1", "A person 18 years old may make a will in this state only."), added: "2026-10-01" }]);
  const at = (iso: string) => () => new Date(iso);
  assert.equal(await runCli([d], { fetch: fake({ [URL1]: PAGE }).f, now: at("2026-11-01T06:00:00Z"), log: () => {}, sleep: async () => {} }), 0);
  mkdirSync(`${d}.ceil`, { recursive: true }); writeFileSync(join(`${d}.ceil`, "idhaw.json"), JSON.stringify({ site: "idhaw", rows: [] }));
  for (const iso of ["2026-11-08T06:00:00Z", "2026-11-15T06:00:00Z", "2026-11-22T06:00:00Z"]) {
    assert.equal(await runCli([d], { fetch: fake({ [URL1]: 403 }).f, now: at(iso), log: () => {}, sleep: async () => {} }), 0);
    const g = (await runGuards(d, { only: ["rule-quotes"], now: new Date(Date.parse(iso) + 6 * 86400000), ceilingDir: `${d}.ceil`, env: {} })).find((x: any) => x.id === "rule-quotes")!;
    assert.equal(g.r.status, "FAIL", iso);
    assert.ok(g.r.findings!.some((f) => /^(STATUS_MISMATCH|UNCHECKED) PA-1$/.test(f.key)), JSON.stringify(g.r.findings));
  }
});

test("CLI --dry-run writes nothing", async () => {
  const d = siteDir([full("MO.min_age", QUOTE)]);
  const { f } = fake({ [URL1]: PAGE });
  const lines: string[] = [];
  assert.equal(await runCli([d, "--dry-run"], { fetch: f, now: () => NOW, log: (s) => lines.push(s), sleep: async () => {} }), 0);
  assert.equal(existsSync(join(d, "guards/rule-quote-status.json")), false);
  assert.ok(lines.some((l) => l.startsWith("DRY-RUN")));
});

test("end to end with Part A: missing rule -> STATUS_MISMATCH, present rule -> nothing", async () => {
  const d = siteDir([full("MO.min_age", QUOTE), full("MO.wrong", "Any person 18 or more years of age who is of sound mind may make a codicil.")]);
  const { f } = fake({ [URL1]: PAGE });
  await runCli([d], { fetch: f, now: () => NOW, log: () => {}, sleep: async () => {} });
  assert.deepEqual(status(d).map((e: any) => [e.id, e.status]), [["MO.min_age", "present"], ["MO.wrong", "missing"]]);
  mkdirSync(`${d}.ceil`, { recursive: true }); writeFileSync(join(`${d}.ceil`, "idhaw.json"), JSON.stringify({ site: "idhaw", rows: [] }));
  const res = await runGuards(d, { only: ["rule-quotes"], now: NOW, ceilingDir: `${d}.ceil`, env: {} });
  const r = res.find((x) => x.id === "rule-quotes")!.r;
  assert.equal(r.status, "FAIL");
  assert.deepEqual(r.findings?.map((x) => x.key), ["STATUS_MISMATCH MO.wrong"]);
});

test("SF105-3 mergeStatus never writes two rows for one id (duplicates in the old file or in the rules)", async () => {
  const { mergeStatus } = await import("./rule-quote-check-cli.ts");
  const e = (id: string, status: string) => ({ id, url: URL1, quoteHash: "h", status, checkedAt: NOW.toISOString() }) as any;
  const m = mergeStatus([e("a", "present"), e("a", "missing"), e("b", "present"), e("b", "present")], [e("b", "missing"), e("b", "present")], new Set(["a", "b"]));
  assert.deepEqual(m.map((x) => x.id), ["a", "b"]);
});

test("SF106-1 a short quote is never fetched and never 'present' (SN r2)", async () => {
  // reviewer's case: quote "make a will" was "present" on a page that says "Minors may not make a will"
  const { f, calls } = fake({ [URL1]: `<p>Minors may not make a will.</p>${PAD}` });
  const [e] = await checkRules([rule("SHORT", "make a will")], opts(f));
  assert.equal(e.status, "fetch-failed");
  assert.equal(calls.length, 0);
});

test("SF106-3 an invalid status file is refused (exit 3 since SF109-4, file untouched), never rewritten (SN r2)", async () => {
  for (const bad of ["{not json", "[]", '{"checks": 5}', "null"]) {
    const d = siteDir([full("MO.min_age", QUOTE)]);
    const sp = join(d, "guards/rule-quote-status.json");
    writeFileSync(sp, bad);
    const { f } = fake({ [URL1]: PAGE });
    const lines: string[] = [];
    assert.equal(await runCli([d], { fetch: f, now: () => NOW, log: (s) => lines.push(s), sleep: async () => {} }), 3, bad);
    assert.equal(readFileSync(sp, "utf8"), bad, `${bad}: file untouched`);
    assert.ok(lines.some((l) => l.startsWith("ERROR")), bad);
  }
});

test("SF109-4 a corrupt status file has its own exit code and skip line, apart from an unconfigured repo (SN r3)", async () => {
  const d = mkdtempSync(join(tmpdir(), "rqc-noconf-"));
  writeFileSync(join(d, "guards.config.json"), JSON.stringify({ site: "x", guards: {} }));
  assert.equal(await runCli([d], { fetch: fake({}).f, now: () => NOW, log: () => {}, sleep: async () => {} }), 2, "unconfigured stays exit 2");
  const sh = readFileSync(new URL("../ops/rule-quote-check.sh", import.meta.url), "utf8");
  assert.match(sh, /3\) echo "FAIL: status file corrupt/, "the script names exit 3 as a corrupt status file");
  assert.match(sh, /2\) echo "skip: not configured/, "exit 2 keeps the skip line");
});
