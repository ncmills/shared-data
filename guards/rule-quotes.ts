// guards/rule-quotes.ts — class: a legal or medical RULE sentence a site shows that is not
// backed by a verbatim quote of the operative primary-source text (CONTROL ruling
// IDHAW-WRONG-LAW-P0 (4), rulings.md:463). Part A = this build-time guard; Part B (later) is a
// scheduled fetcher that writes the status file this guard reads.
//
// Rules file (per site, default data/rule-quotes.json):
//   { "rules": [ { "id", "sentence", "url", "citation", "quote", "where": "<file>#<path>", "added"?: "YYYY-MM-DD" } ] }
// Config: guards.config.json guards["rule-quotes"] =
//   { rulesFile?, officialHosts: [host], statusFile?: "guards/rule-quote-status.json", ruleFiles: [file], ruleFields?: [pattern] }
// Status file (written by Part B): { "checks": [ { id, url, quoteHash, status: "present"|"missing"|"fetch-failed", checkedAt } ] }
//
// `where` syntax: "<file>#<path>", file relative to the repo root; path = dot/bracket path into that JSON file:
//   "data/states/all_states.json#MO.minimum_age", "data/x.json#states[12].witnesses". The value must be a string
//   or an array of strings (joined with a space).
// File spellings in ruleFiles, where and ruleFields are normalised ("./" segments and duplicate slashes dropped).
// ruleFields (config, optional): path patterns whose string leaves are rule text, "*" = any key or index at that
//   level, e.g. ["*.minimum_age", "*.witnesses"]. A plain pattern applies to every ruleFiles file;
//   "<file>#<pattern>" scopes it to one file.
//
// Faults (Finding key = "<FAULT> <id|file>", stable, so the shrink-only baseline works):
//   NO_RULES_FILE            site is in fleet.json "ruleSites" and has no config, or the rules file is missing/unreadable
//   NO_RULES <site>          a ruleSites site whose rules file has zero rules
//   NO_RULE_FILES <site>     a ruleSites site whose config has no (or an empty) ruleFiles list
//   DUPLICATE_ID <id>        two rules share an id (keys would collide)
//   MISSING_FIELD <id>       id, sentence, url, citation or quote empty (an id-less rule is "(no id)"), or the
//                            quote is under MIN_QUOTE_CHARS (20) normalized characters (SF106-1)
//   DUPLICATE_STATUS <id>    the status file has more than one row with this id (SF105-3)
//   NOT_OFFICIAL <id>        url not https, or host not in officialHosts (exact host or a subdomain of one)
//   NUMBER_MISMATCH <id>     a number in the sentence is not in the quote; section-like tokens (§ N, section N,
//                            N-N, N:N-N, N.N), code-title prefixes (20 Pa.C.S., 18-C M.R.S./MRS, 84 O.S., 14 V.S.A.,
//                            c. 190B) and years 1800-2100 are stripped from BOTH first (stripCites). The
//                            citation field is not stripped from the sentence (it could hide a wrong number).
//   NEGATION_MISMATCH <id>   WARN ONLY (SN ruling 2026-11-28 20:05: 29 of 77 correct rows trip it): exactly
//                            one of sentence / quote contains a negation word (the whole quote is treated as
//                            the operative clause). Reported in result.warnings; never FAILs, never baselined.
//   STATUS_MISMATCH <id>     status file says "missing" for this id and the same quote hash
//   FUTURE_DATE <id>         the rule's `added` or its status entry's checkedAt is more than 1 day after now
//   BAD_STATUS <id>          the status entry's status is not present|missing|fetch-failed
//   UNCHECKED <id>           no status entry with this id AND this url, and the rule has no `added` date or was
//                            added > 7 days ago; or the entry has no valid checkedAt; or the entry is > 14 days
//                            old (every status expires, "present" included); or the entry's quoteHash differs
//                            and it is > 7 days old; or the entry is "fetch-failed" and > 7 days old
//   BAD_STATUS_FILE          the status file is unreadable or its top level is not an object with a "checks" array
//   BAD_WHERE <id>           `where` is empty, malformed, its file is unreadable, or the path does not resolve to a
//                            string or an array of strings, `where` is not a string, or its file is not in
//                            ruleFiles (SF105-2) (BAD_WHERE <file> when a ruleFiles file is unreadable)
//   SENTENCE_DRIFT <id>      the sentence's clauses (normalizeQuote, split after . ; : ! ?, trailing punctuation
//                            dropped) are not a contiguous run of the clauses of the text at `where` (arrays
//                            joined with " "): the page shows something other than the checked sentence, or the
//                            sentence is only a fragment of a longer displayed sentence (SF105-1); or another
//                            displayed clause carries a number (after stripCites) or a negation word, which no
//                            quote backs (SF109-1: "<sentence>; married minors need not be 21")
//   UNLISTED_RULE <f>#<path> (when config ruleFields is set) a string leaf under a ruleFields pattern that no
//                            rule's `where` targets (a where on an array covers only the elements that overlap
//                            the sentence's matched clauses, SF105-2 / SF109-2; none when the sentence drifted)
//   BAD_RULE_FIELD <field>   a ruleFields entry that is not a path pattern
//   UNLISTED_RULE_FILE <f>   (only when ruleFields is absent) a ruleFiles entry with no rule whose `where` points into it
// Sites not in ruleSites and with no config: PASS n/a.
//
// NUMBER words recognised (both sides map to the same value as digits):
//   zero..twenty, thirty..ninety (and "twenty-one" style compounds), hundred is NOT expanded;
//   ordinals first..twentieth, thirtieth..ninetieth; digit ordinals 1st/2nd/3rd/18th; "1,000" = 1000.
//   "one" after no/any/every/some/each/this/that/the/which is a pronoun and is not counted.
// NEGATION words (word-boundary, after normalizeQuote): not, no, never, cannot, can't, without, nor,
//   "may not" and "need not" (covered by "not").
// KNOWN GAPS (semantic; Part B's model check is the target): void vs voidable, an exception the quote
//   does not state (e.g. "married minors may make a will" vs an 18-or-older quote), shall vs may, and a label
//   clause that flips the meaning ("Myth: <sentence>", "False: <sentence>"; SF109-3).
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { type Guard, type Finding, failF, pass } from "./lib.ts";

const DEFAULT_FLEET = resolve(dirname(fileURLToPath(import.meta.url)), "fleet.json");
const DAY = 86_400_000;
const STALE_DAYS = 7;

/** Shared with Part B: lowercase, NFKC, curly quotes to straight, strip section signs and
 *  non-breaking spaces, collapse whitespace. */
export function normalizeQuote(s: string): string {
  return String(s ?? "").normalize("NFKC")
    .replace(/[‘’‚‛′]/g, "'").replace(/[“”„‟″]/g, '"')
    .replace(/§/g, " ").replace(/[   ]/g, " ")
    .replace(/\s+/g, " ").trim().toLowerCase();
}
/** SF106-1 (SN r2): a quote shorter than this (normalized chars) matches too much to prove anything. */
export const MIN_QUOTE_CHARS = 20;
export const quoteTooShort = (quote: string) => normalizeQuote(quote).length < MIN_QUOTE_CHARS;
export const quoteHash = (quote: string) => createHash("sha256").update(normalizeQuote(quote)).digest("hex");

const UNITS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const ORD: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9,
  tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13, fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17,
  eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, sixtieth: 60, seventieth: 70,
  eightieth: 80, ninetieth: 90 };
const WORD: Record<string, number> = { ...Object.fromEntries(UNITS.map((w, i) => [w, i])), ...TENS, ...ORD };

const PRONOUN_ONE = /\b(no|any|every|some|each|this|that|the|which|no other)\s+$/;
/** Every number in the text, digits and words, as values. */
export function numbersIn(text: string): number[] {
  const t = normalizeQuote(text);
  const out: number[] = [];
  for (const m of t.matchAll(/(?<![\w.])(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?:st|nd|rd|th)?(?![\w])/g)) {
    out.push(Number(m[1].replace(/,/g, "") + (m[2] ? "." + m[2] : "")));
  }
  const words = Object.keys(WORD).sort((a, b) => b.length - a.length).join("|");
  for (const m of t.matchAll(new RegExp(`\\b(${Object.keys(TENS).join("|")})-(${UNITS.slice(1, 10).join("|")}|${Object.keys(ORD).slice(0, 9).join("|")})\\b|\\b(${words})\\b`, "g"))) {
    if (m[3] === "one" && PRONOUN_ONE.test(t.slice(0, m.index))) continue; // "no one", "any one": a pronoun, not a count
    out.push(m[3] !== undefined ? WORD[m[3]] : TENS[m[1]] + WORD[m[2]]);
  }
  return out;
}
/** Remove section-like tokens (§ N, "section N", "sec. N", N-N, N:N-N, N.N statute numbers) and 4-digit years
 *  1800-2100, so citations inside a sentence or quote are not read as rule numbers. Applied to BOTH sides. */
export function stripCites(text: string): string {
  return String(text ?? "").normalize("NFKC")
    // code-title prefixes: "20 Pa.C.S.", "18-C M.R.S." / "18-C MRS", "84 O.S.", "14 V.S.A.", "c. 190B" / "ch. 190B"
    .replace(/(?<![\w.])\d+(?:-[A-Z])?\s+(?:(?:[A-Z][a-z]?\.)+(?:[A-Z]\.?)*|[A-Z]{2,5}\b)/g, " ")
    .replace(/\b(?:c|ch)\.\s*\d+[A-Za-z]*\b/g, " ")
    .replace(/§+\s*[\w.:-]*\d[\w.:-]*(?:\([\w]+\))*/g, " ")
    .replace(/\b(?:sections?|secs?\.?|ss\.)\s*\d[\w.:-]*(?:\([\w]+\))*/gi, " ")
    // N-N, N:N-N, N.N, 20-A:5-102 (a later segment must carry a digit, so "18-year-old" is kept)
    .replace(/(?<![\w.])\d+[A-Za-z]?(?:[-:.][A-Za-z0-9]+)+(?:\([\w]+\))*(?![\w])/g, (m) => (/[-:.][A-Za-z]*\d/.test(m) ? " " : m))
    .replace(/\b(?:18\d\d|19\d\d|20\d\d|2100)\b/g, " ");
}
/** Clauses of normalized text with their [s, e) span in it: split after . ; : ! ? followed by a space;
 *  trailing punctuation dropped. */
type Span = { c: string; s: number; e: number };
function clauseSpans(norm: string): Span[] {
  const out: Span[] = []; const re = /(?<=[.;:!?])\s+/g; let start = 0;
  const push = (s: number, e: number) => { const c = norm.slice(s, e).replace(/[\s.;:!?,]+$/, ""); if (c) out.push({ c, s, e }); };
  for (let m; (m = re.exec(norm)); start = m.index + m[0].length) push(start, m.index);
  push(start, norm.length);
  return out;
}
/** SF105-1 / SF109-1: where the sentence's clauses equal a contiguous run of the displayed text's clauses:
 *  the run's span in normalizeQuote(displayed) and the displayed clauses outside it; null when absent. */
export function matchSentence(displayed: string, sentence: string): { s: number; e: number; others: Span[] } | null {
  const d = clauseSpans(normalizeQuote(displayed)), s = clauseSpans(normalizeQuote(sentence)).map((x) => x.c);
  if (!s.length) return null;
  for (let i = 0; i + s.length <= d.length; i++) {
    if (s.every((c, j) => d[i + j].c === c)) return { s: d[i].s, e: d[i + s.length - 1].e, others: [...d.slice(0, i), ...d.slice(i + s.length)] };
  }
  return null;
}
/** SF105-1 (SN r2): the displayed text shows the sentence when the sentence's clauses equal a contiguous run of
 *  the displayed text's clauses. A plain contains test let "make a will" pass inside "may not make a will". */
export const showsSentence = (displayed: string, sentence: string) => matchSentence(displayed, sentence) !== null;
/** SF109-1 (SN r3): a displayed clause outside the sentence that carries a number (after stripCites) or a
 *  negation word is rule text no sentence or quote backs ("...; married minors need not be 21"). */
export const unbackedClause = (c: string) => numbersIn(stripCites(c)).length > 0 || NEG.test(c);
const NEG = /\b(not|no|never|cannot|can't|without|nor)\b/;
export const hasNegation = (text: string) => NEG.test(normalizeQuote(text));

type Tok = string | number;
/** "a.b[2].c" -> ["a","b",2,"c"]; null when the path is empty or malformed. */
export function parsePath(p: string): Tok[] | null {
  const toks: Tok[] = []; let rest = p;
  while (rest.length) {
    const m = /^(?:\.?([^.[\]]+)|\[(\d+)\])/.exec(rest);
    if (!m || (toks.length === 0 && rest.startsWith("."))) return null;
    toks.push(m[2] !== undefined ? Number(m[2]) : m[1]); rest = rest.slice(m[0].length);
  }
  return toks.length ? toks : null;
}
const fmtPath = (t: Tok[]) => t.map((x, i) => (typeof x === "number" ? `[${x}]` : i ? `.${x}` : x)).join("");
/** Every string leaf at or under `o`, with its path. */
function* stringLeaves(o: unknown, at: Tok[]): Generator<Tok[]> {
  if (typeof o === "string") yield at;
  else if (Array.isArray(o)) for (let i = 0; i < o.length; i++) yield* stringLeaves(o[i], [...at, i]);
  else if (o && typeof o === "object") for (const [k, v] of Object.entries(o)) yield* stringLeaves(v, [...at, k]);
}
/** Nodes matching a ruleFields pattern ("*" = any key or index at that level). */
function* matchPattern(o: unknown, pat: Tok[], at: Tok[] = []): Generator<[Tok[], unknown]> {
  if (!pat.length) { yield [at, o]; return; }
  if (o === null || typeof o !== "object") return;
  const [h, ...t] = pat;
  const entries: [Tok, unknown][] = Array.isArray(o) ? o.map((v, i) => [i, v]) : Object.entries(o);
  for (const [k, v] of entries) if (h === "*" || String(h) === String(k)) yield* matchPattern(v, t, [...at, k]);
}

/** Repo-relative file spelling: drop "./" segments and duplicate slashes, so "./data//x.json" === "data/x.json". */
export const normFile = (f: string) => {
  const parts = String(f ?? "").trim().split("/").filter((x, i) => x !== "." && (x !== "" || i === 0));
  return parts.join("/");
};

interface Rule { id?: string; sentence?: string; url?: string; citation?: string; quote?: string; where?: string; added?: string }
interface Check { id?: string; url?: string; quoteHash?: string; status?: string; checkedAt?: string }

function ruleSites(): string[] {
  try { const v = JSON.parse(readFileSync(DEFAULT_FLEET, "utf8"))?.ruleSites; return Array.isArray(v) ? v : []; } catch { return []; }
}
const EXPIRE_DAYS = 14;
const STATUSES = ["present", "missing", "fetch-failed"];
const old = (iso: string | undefined, now: Date, days = STALE_DAYS) => { const t = Date.parse(String(iso)); return !Number.isFinite(t) || now.getTime() - t > days * DAY; };
const future = (iso: string, now: Date) => { const t = Date.parse(iso); return Number.isFinite(t) && t > now.getTime() + DAY; };
const hostOk = (url: string, hosts: string[]) => {
  try { const u = new URL(url); const h = u.hostname.toLowerCase(); return u.protocol === "https:" && hosts.some((x) => h === x.toLowerCase() || h.endsWith("." + x.toLowerCase())); }
  catch { return false; }
};

export const ruleQuotes: Guard = async (cfg: any, ctx) => {
  const isRuleSite = ruleSites().includes(String(ctx.config.site));
  const configured = cfg && Object.keys(cfg).length > 0;
  const F = (key: string, msg: string): Finding => ({ key, msg: `${key}: ${msg}` });
  if (!configured) {
    return isRuleSite
      ? failF([F("NO_RULES_FILE", `site ${ctx.config.site} is a rule site (guards/fleet.json ruleSites) but guards.config.json has no guards["rule-quotes"]`)])
      : pass("n/a: not a rule site and rule-quotes not configured");
  }
  const rulesFile = String(cfg.rulesFile ?? "data/rule-quotes.json");
  let rules: Rule[];
  try {
    const raw = JSON.parse(readFileSync(resolve(ctx.repoRoot, rulesFile), "utf8"));
    if (!Array.isArray(raw?.rules)) throw new Error(`"rules" is not an array`);
    rules = raw.rules;
  } catch (e) {
    return failF([F("NO_RULES_FILE", `${rulesFile} missing or unreadable: ${(e as Error).message}`)]);
  }
  const ruleFiles: string[] = Array.isArray(cfg.ruleFiles) ? cfg.ruleFiles.map(normFile).filter(Boolean) : [];
  const hasRuleFields = Array.isArray(cfg.ruleFields) && cfg.ruleFields.length > 0;
  if (isRuleSite && (rules.length === 0 || ruleFiles.length === 0 || !hasRuleFields)) {
    const site = String(ctx.config.site);
    return failF([
      ...(rules.length === 0 ? [F(`NO_RULES ${site}`, `${rulesFile} has no rules on a rule site`)] : []),
      ...(ruleFiles.length === 0 ? [F(`NO_RULE_FILES ${site}`, `guards["rule-quotes"].ruleFiles is missing or empty on a rule site`)] : []),
      // MF105-1 (SN r2): without ruleFields one rule with a "where" into a 50-state file covers the whole file.
      ...(!hasRuleFields ? [F(`NO_RULE_FIELDS ${site}`, `guards["rule-quotes"].ruleFields is missing or empty on a rule site`)] : []),
    ]);
  }
  const hosts: string[] = Array.isArray(cfg.officialHosts) ? cfg.officialHosts : [];
  const statusFile = String(cfg.statusFile ?? "guards/rule-quote-status.json");
  let checks: Check[] = [];
  const sp = resolve(ctx.repoRoot, statusFile);
  if (existsSync(sp)) {
    try {
      const top = JSON.parse(readFileSync(sp, "utf8"));
      if (top === null || typeof top !== "object" || Array.isArray(top) || !Array.isArray(top.checks)) throw new Error(`top level is not an object with a "checks" array`);
      checks = top.checks;
    } catch (e) { return failF([F("BAD_STATUS_FILE", `${statusFile} unreadable: ${(e as Error).message}`)]); }
  }
  const out: Finding[] = [];
  const warns: string[] = [];
  const seen = new Set<string>();
  const dataCache = new Map<string, { v?: unknown; err?: string }>();
  const loadData = (f: string) => {
    if (!dataCache.has(f)) {
      try { dataCache.set(f, { v: JSON.parse(readFileSync(resolve(ctx.repoRoot, f), "utf8")) }); }
      catch (e) { dataCache.set(f, { err: (e as Error).message }); }
    }
    return dataCache.get(f)!;
  };
  /** where -> [file, path tokens, displayed text] or an error string. */
  const resolveWhere = (where: string): { file: string; toks: Tok[]; text: string; spans?: [number, number][] } | string => {
    const i = where.indexOf("#");
    if (i <= 0) return `"${where}" is not "<file>#<path>"`;
    const file = normFile(where.slice(0, i)), toks = parsePath(where.slice(i + 1));
    if (!toks) return `bad path "${where.slice(i + 1)}"`;
    // SF105-2 (SN r2): a where must point into a listed rule file
    if (ruleFiles.length && !ruleFiles.includes(file)) return `${file} is not in guards["rule-quotes"].ruleFiles`;
    const d = loadData(file);
    if (d.err !== undefined) return `${file}: ${d.err}`;
    let v: unknown = d.v;
    for (const t of toks) v = v !== null && typeof v === "object" ? (v as Record<string, unknown>)[t as string] : undefined;
    if (typeof v === "string") return { file, toks, text: v };
    if (Array.isArray(v) && v.length && v.every((x) => typeof x === "string")) {
      // normalized items joined with " ", with each item's [s, e) span in the joined text (SF109-2)
      let text = ""; const spans: [number, number][] = [];
      for (const x of v.map(normalizeQuote)) { if (text && x) text += " "; spans.push([text.length, text.length + x.length]); text += x; }
      return { file, toks, text, spans };
    }
    return `${where} does not resolve to a string or an array of strings (got ${v === undefined ? "nothing" : Array.isArray(v) ? "array" : typeof v})`;
  };
  /** items: for a where on an array, the indices the rule covers (SF105-2); undefined = the whole node. */
  const targets: { file: string; toks: Tok[]; items?: Set<number> }[] = [];
  for (const r of rules) {
    const id = String(r?.id ?? "").trim() || "(no id)";
    if (seen.has(id)) out.push(F(`DUPLICATE_ID ${id}`, `rule id used more than once in ${rulesFile}`));
    seen.add(id);
    const empty = (["id", "sentence", "url", "citation", "quote"] as const).filter((k) => !String(r?.[k] ?? "").trim());
    if (empty.length) { out.push(F(`MISSING_FIELD ${id}`, `empty ${empty.join(", ")}`)); continue; }
    if (quoteTooShort(r.quote!)) { out.push(F(`MISSING_FIELD ${id}`, `quote is under ${MIN_QUOTE_CHARS} normalized characters`)); continue; }
    const w = r.where !== undefined && typeof r.where !== "string" ? `where must be one "<file>#<path>" string (got ${Array.isArray(r.where) ? "array" : typeof r.where})`
      : resolveWhere(String(r.where ?? "").trim());
    if (typeof w === "string") out.push(F(`BAD_WHERE ${id}`, w));
    else {
      // SF105-2 (SN r2) / SF109-2 (SN r3): a where on an array covers only the non-empty items that overlap the
      // sentence's matched clauses (a substring test let an item "make a will" count as covered), and SF109-1
      // checks only the other clauses that fall inside those items.
      const m = matchSentence(w.text, r.sentence!);
      const items = w.spans && new Set(m ? w.spans.flatMap(([s, e], i) => (e > s && s < m.e && e > m.s ? [i] : [])) : []);
      const inItems = (x: { s: number; e: number }) => !w.spans || [...items!].some((i) => x.s < w.spans![i][1] && x.e > w.spans![i][0]);
      targets.push({ file: w.file, toks: w.toks, items });
      const extra = m?.others.find((x) => inItems(x) && unbackedClause(x.c));
      if (!m) out.push(F(`SENTENCE_DRIFT ${id}`, `${r.where} shows "${w.text.slice(0, 120)}", which does not show the rule sentence as whole clause(s)`));
      else if (extra) out.push(F(`SENTENCE_DRIFT ${id}`, `${r.where} also shows "${extra.c.slice(0, 120)}", a number or negation outside the rule sentence that no quote backs`));
    }
    if (!hostOk(r.url!, hosts)) out.push(F(`NOT_OFFICIAL ${id}`, `${r.url} is not https on an officialHosts host (${hosts.join(", ") || "none configured"})`));
    const sentence = normalizeQuote(r.sentence!); // the citation field is NOT stripped: it could hide a wrong number
    const inQuote = new Set(numbersIn(stripCites(r.quote!)));
    const missing = [...new Set(numbersIn(stripCites(r.sentence!)))].filter((n) => !inQuote.has(n));
    if (missing.length) out.push(F(`NUMBER_MISMATCH ${id}`, `sentence number(s) ${missing.join(", ")} not in the quote`));
    const sn = hasNegation(sentence), qn = hasNegation(r.quote!);
    if (sn !== qn) warns.push(`NEGATION_MISMATCH ${id}: ${sn ? "sentence is negated, quote is not" : "quote is negated, sentence is not"}`);
    const h = quoteHash(r.quote!);
    // SF105-3 (SN r2): two rows for one id are ambiguous (find took the first, so present-then-missing passed)
    if (checks.filter((x) => String(x?.id ?? "").trim() === id).length > 1) { out.push(F(`DUPLICATE_STATUS ${id}`, `${statusFile} has more than one row for this id`)); continue; }
    const c = checks.find((x) => String(x?.id ?? "").trim() === id && x?.url === r.url); // an entry for another url is no check of this rule
    const fut = [r.added && future(r.added, ctx.now) ? `added ${r.added}` : "", c?.checkedAt && future(c.checkedAt, ctx.now) ? `checkedAt ${c.checkedAt}` : ""].filter(Boolean);
    const unchecked = (why: string) => out.push(F(`UNCHECKED ${id}`, why));
    if (fut.length) out.push(F(`FUTURE_DATE ${id}`, `${fut.join(", ")} is more than 1 day after now`));
    else if (c && !STATUSES.includes(String(c.status))) out.push(F(`BAD_STATUS ${id}`, `status "${c.status}" is not one of ${STATUSES.join("|")}`));
    else if (c?.status === "missing" && c.quoteHash === h) out.push(F(`STATUS_MISMATCH ${id}`, `quote not found on ${c.url} (checked ${c.checkedAt})`));
    else if (!c) { if (!r.added || old(r.added, ctx.now)) unchecked(`no status entry in ${statusFile} for this id and url, and rule ${r.added ? `added ${r.added}` : "has no added date"}`); }
    else if (!Number.isFinite(Date.parse(String(c.checkedAt)))) unchecked(`status "${c.status}" has no valid checkedAt`);
    else if (old(c.checkedAt, ctx.now, EXPIRE_DAYS)) unchecked(`status "${c.status}" from ${c.checkedAt} expired (> ${EXPIRE_DAYS} days)`);
    else if (c.quoteHash !== h && old(c.checkedAt, ctx.now)) unchecked(`quote changed since the check of ${c.checkedAt}`);
    else if (c.status === "fetch-failed" && old(c.checkedAt, ctx.now)) unchecked(`last fetch failed ${c.checkedAt}`);
  }
  const ruleFields: string[] | undefined = Array.isArray(cfg.ruleFields) ? cfg.ruleFields : undefined;
  if (ruleFields) {
    const covered = (file: string, leaf: Tok[]) => targets.some((t) => t.file === file && t.toks.length <= leaf.length
      && t.toks.every((x, i) => String(x) === String(leaf[i])) && (!t.items || t.items.has(Number(leaf[t.toks.length]))));
    const reported = new Set<string>();
    for (const field of ruleFields) {
      const hash = field.indexOf("#");
      const files = hash > 0 ? [normFile(field.slice(0, hash))] : ruleFiles;
      const pat = parsePath(hash > 0 ? field.slice(hash + 1) : field);
      if (!pat) { out.push(F(`BAD_RULE_FIELD ${field}`, `ruleFields entry is not a path pattern`)); continue; }
      for (const f of files) {
        const d = loadData(f);
        if (d.err !== undefined) { if (!reported.has(f)) out.push(F(`BAD_WHERE ${f}`, `rule file unreadable: ${d.err}`)); reported.add(f); continue; }
        for (const [at, node] of matchPattern(d.v, pat)) for (const leaf of stringLeaves(node, at)) {
          const key = `${f}#${fmtPath(leaf)}`;
          if (!reported.has(key) && !covered(f, leaf)) { reported.add(key); out.push(F(`UNLISTED_RULE ${key}`, `no rule's "where" targets this ${field} text`)); }
        }
      }
    }
  } else for (const f of ruleFiles) {
    if (!rules.some((r) => normFile(String(r?.where ?? "").split("#")[0]) === f)) {
      out.push(F(`UNLISTED_RULE_FILE ${f}`, `no rule in ${rulesFile} has a "where" pointing into it`));
    }
  }
  const checked = `${rules.length} rule(s), ${ruleFiles.length} rule file(s), ${checks.length} status entr${checks.length === 1 ? "y" : "ies"}`;
  const res = out.length ? failF(out, checked, 12) : pass(checked);
  return warns.length ? { ...res, warnings: warns } : res;
};
