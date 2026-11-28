// guards/rule-quotes.ts — class: a legal or medical RULE sentence a site shows that is not
// backed by a verbatim quote of the operative primary-source text (CONTROL ruling
// IDHAW-WRONG-LAW-P0 (4), rulings.md:463). Part A = this build-time guard; Part B (later) is a
// scheduled fetcher that writes the status file this guard reads.
//
// Rules file (per site, default data/rule-quotes.json):
//   { "rules": [ { "id", "sentence", "url", "citation", "quote", "where": "<file>#<path>", "added"?: "YYYY-MM-DD" } ] }
// Config: guards.config.json guards["rule-quotes"] =
//   { rulesFile?, officialHosts: [host], statusFile?: "guards/rule-quote-status.json", ruleFiles: [file] }
// Status file (written by Part B): { "checks": [ { id, url, quoteHash, status: "present"|"missing"|"fetch-failed", checkedAt } ] }
//
// Faults (Finding key = "<FAULT> <id|file>", stable, so the shrink-only baseline works):
//   NO_RULES_FILE            site is in fleet.json "ruleSites" and has no config, or the rules file is missing/unreadable
//   NO_RULES <site>          a ruleSites site whose rules file has zero rules
//   NO_RULE_FILES <site>     a ruleSites site whose config has no (or an empty) ruleFiles list
//   DUPLICATE_ID <id>        two rules share an id (keys would collide)
//   MISSING_FIELD <id>       sentence, url, citation or quote empty
//   NOT_OFFICIAL <id>        url not https, or host not in officialHosts (exact host or a subdomain of one)
//   NUMBER_MISMATCH <id>     a number in the sentence (citation text stripped first) is not in the quote
//   NEGATION_MISMATCH <id>   exactly one of sentence / quote contains a negation word (the whole quote is
//                            treated as the operative clause)
//   STATUS_MISMATCH <id>     status file says "missing" for this id and the same quote hash
//   UNCHECKED <id>           no status entry and the rule has no `added` date or was added > 7 days ago;
//                            or the entry's quoteHash differs and the entry is > 7 days old;
//                            or the entry is "fetch-failed" and > 7 days old
//   UNLISTED_RULE_FILE <f>   a ruleFiles entry with no rule whose `where` points into it (per file, not per sentence)
// Sites not in ruleSites and with no config: PASS n/a.
//
// NUMBER words recognised (both sides map to the same value as digits):
//   zero..twenty, thirty..ninety (and "twenty-one" style compounds), hundred is NOT expanded;
//   ordinals first..twentieth, thirtieth..ninetieth; digit ordinals 1st/2nd/3rd/18th; "1,000" = 1000.
//   "one" after no/any/every/some/each/this/that/the/which is a pronoun and is not counted.
// NEGATION words (word-boundary, after normalizeQuote): not, no, never, cannot, can't, without, nor,
//   "may not" and "need not" (covered by "not").
// KNOWN GAPS (semantic; Part B's model check is the target): void vs voidable, an exception the quote
//   does not state (e.g. "married minors may make a will" vs an 18-or-older quote), shall vs may.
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
const NEG = /\b(not|no|never|cannot|can't|without|nor)\b/;
export const hasNegation = (text: string) => NEG.test(normalizeQuote(text));

interface Rule { id?: string; sentence?: string; url?: string; citation?: string; quote?: string; where?: string; added?: string }
interface Check { id?: string; url?: string; quoteHash?: string; status?: string; checkedAt?: string }

function ruleSites(): string[] {
  try { const v = JSON.parse(readFileSync(DEFAULT_FLEET, "utf8"))?.ruleSites; return Array.isArray(v) ? v : []; } catch { return []; }
}
const old = (iso: string | undefined, now: Date) => { const t = Date.parse(String(iso)); return !Number.isFinite(t) || now.getTime() - t > STALE_DAYS * DAY; };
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
  const ruleFiles: string[] = Array.isArray(cfg.ruleFiles) ? cfg.ruleFiles : [];
  if (isRuleSite && (rules.length === 0 || ruleFiles.length === 0)) {
    const site = String(ctx.config.site);
    return failF([
      ...(rules.length === 0 ? [F(`NO_RULES ${site}`, `${rulesFile} has no rules on a rule site`)] : []),
      ...(ruleFiles.length === 0 ? [F(`NO_RULE_FILES ${site}`, `guards["rule-quotes"].ruleFiles is missing or empty on a rule site`)] : []),
    ]);
  }
  const hosts: string[] = Array.isArray(cfg.officialHosts) ? cfg.officialHosts : [];
  const statusFile = String(cfg.statusFile ?? "guards/rule-quote-status.json");
  let checks: Check[] = [];
  const sp = resolve(ctx.repoRoot, statusFile);
  if (existsSync(sp)) {
    try { const v = JSON.parse(readFileSync(sp, "utf8"))?.checks; checks = Array.isArray(v) ? v : []; }
    catch (e) { return failF([F("BAD_STATUS_FILE", `${statusFile} unreadable: ${(e as Error).message}`)]); }
  }
  const out: Finding[] = [];
  const seen = new Set<string>();
  for (const r of rules) {
    const id = String(r?.id ?? "").trim() || "(no id)";
    if (seen.has(id)) out.push(F(`DUPLICATE_ID ${id}`, `rule id used more than once in ${rulesFile}`));
    seen.add(id);
    const empty = (["sentence", "url", "citation", "quote"] as const).filter((k) => !String(r?.[k] ?? "").trim());
    if (empty.length) { out.push(F(`MISSING_FIELD ${id}`, `empty ${empty.join(", ")}`)); continue; }
    if (!hostOk(r.url!, hosts)) out.push(F(`NOT_OFFICIAL ${id}`, `${r.url} is not https on an officialHosts host (${hosts.join(", ") || "none configured"})`));
    const sentence = normalizeQuote(r.sentence!).split(normalizeQuote(r.citation!)).join(" ");
    const inQuote = new Set(numbersIn(r.quote!));
    const missing = [...new Set(numbersIn(sentence))].filter((n) => !inQuote.has(n));
    if (missing.length) out.push(F(`NUMBER_MISMATCH ${id}`, `sentence number(s) ${missing.join(", ")} not in the quote`));
    const sn = hasNegation(sentence), qn = hasNegation(r.quote!);
    if (sn !== qn) out.push(F(`NEGATION_MISMATCH ${id}`, sn ? "sentence is negated, quote is not" : "quote is negated, sentence is not"));
    const h = quoteHash(r.quote!);
    const c = checks.find((x) => x?.id === r.id);
    if (c?.status === "missing" && c.quoteHash === h) out.push(F(`STATUS_MISMATCH ${id}`, `quote not found on ${c.url ?? r.url} (checked ${c.checkedAt})`));
    else if (!c ? (!r.added || old(r.added, ctx.now))
      : (c.quoteHash !== h && old(c.checkedAt, ctx.now)) || (c.status === "fetch-failed" && old(c.checkedAt, ctx.now))) {
      out.push(F(`UNCHECKED ${id}`, !c ? `no status entry in ${statusFile} and rule ${r.added ? `added ${r.added}` : "has no added date"}`
        : c.status === "fetch-failed" && c.quoteHash === h ? `last fetch failed ${c.checkedAt}` : `quote changed since the check of ${c.checkedAt}`));
    }
  }
  for (const f of ruleFiles) {
    if (!rules.some((r) => { const w = String(r?.where ?? ""); return w === f || w.startsWith(f + "#"); })) {
      out.push(F(`UNLISTED_RULE_FILE ${f}`, `no rule in ${rulesFile} has a "where" pointing into it`));
    }
  }
  const checked = `${rules.length} rule(s), ${ruleFiles.length} rule file(s), ${checks.length} status entr${checks.length === 1 ? "y" : "ies"}`;
  return out.length ? failF(out, checked, 12) : pass(checked);
};
