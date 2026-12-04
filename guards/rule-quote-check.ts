// guards/rule-quote-check.ts — IDHAW-WRONG-LAW-P0 (4) Part B: fetch each rule's official source and
// record whether its verbatim quote is on the page. Pure: fetch, clock, sleep and host list are injected.
// Writes nothing; guards/rule-quote-check-cli.ts merges the result into the site's status file, and
// guards/rule-quotes.ts (Part A) reads that file at build time.
import { normalizeQuote, quoteHash, quoteTooShort } from "./rule-quotes.ts";

export type CheckStatus = "present" | "missing" | "fetch-failed";
export interface StatusEntry { id: string; url: string; quoteHash: string; status: CheckStatus; checkedAt: string;
  /** Set by mergeStatus when a later fetch failed: checkedAt stays the last real check (SN r2 MF106-1). */
  lastFailedAt?: string }
export interface RuleIn { id?: string; url?: string; quote?: string }
export type FetchLike = (url: string, init?: { headers?: Record<string, string>; signal?: AbortSignal }) =>
  Promise<{ ok: boolean; status: number; text(): Promise<string> }>;
export interface CheckOpts {
  fetch: FetchLike;
  now: () => Date;
  officialHosts: string[];
  /** Gap between two requests to the same host. Default 1000 ms. */
  gapMs?: number;
  /** Per-request timeout. Default 15000 ms. */
  timeoutMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export const USER_AGENT = "rule-quote-check/1.0";
const MIN_TEXT = 200;

const NAMED: Record<string, string> = { amp: "&", nbsp: "\u00a0", sect: "§", lt: "<", gt: ">", quot: '"', apos: "'",
  rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", ndash: "–", mdash: "—", para: "¶", hellip: "…" };
/** HTML to plain text: drop script/style/comments, strip tags, decode common entities. */
export function htmlToText(html: string): string {
  return String(html ?? "")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
}
const safeChar = (n: number) => { try { return String.fromCodePoint(n); } catch { return " "; } };

export function officialUrl(url: string, hosts: string[]): boolean {
  try {
    const u = new URL(url); const h = u.hostname.toLowerCase();
    return u.protocol === "https:" && hosts.some((x) => h === x.toLowerCase() || h.endsWith("." + x.toLowerCase()));
  } catch { return false; }
}

/** Fetch one url; returns normalized page text, or null on any failure. */
async function fetchText(url: string, o: CheckOpts): Promise<string | null> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), o.timeoutMs ?? 15_000);
  try {
    const res = await o.fetch(url, { headers: { "User-Agent": USER_AGENT }, signal: ac.signal });
    if (!res.ok || res.status < 200 || res.status >= 300) return null;
    const text = normalizeQuote(htmlToText(await res.text()));
    return text.length < MIN_TEXT ? null : text;
  } catch { return null; } finally { clearTimeout(timer); }
}

export async function checkRules(rules: RuleIn[], opts: CheckOpts): Promise<StatusEntry[]> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const gap = opts.gapMs ?? 1000;
  const pages = new Map<string, string | null>();
  const lastHit = new Map<string, number>();
  const out: StatusEntry[] = [];
  for (const r of rules) {
    const id = String(r?.id ?? "").trim(), url = String(r?.url ?? "").trim(), quote = String(r?.quote ?? "");
    if (!id) continue;
    let text: string | null = null;
    // SF106-1 (SN r2): a short quote is never fetched, so it can never be recorded "present"
    if (url && !quoteTooShort(quote) && officialUrl(url, opts.officialHosts)) {
      if (!pages.has(url)) {
        const host = new URL(url).hostname.toLowerCase();
        const last = lastHit.get(host);
        if (last !== undefined) { const wait = gap - (Date.now() - last); if (wait > 0) await sleep(wait); }
        pages.set(url, await fetchText(url, opts));
        lastHit.set(host, Date.now());
      }
      text = pages.get(url) ?? null;
    }
    const status: CheckStatus = text === null ? "fetch-failed" : text.includes(normalizeQuote(quote)) ? "present" : "missing";
    out.push({ id, url, quoteHash: quoteHash(quote), status, checkedAt: opts.now().toISOString() });
  }
  return out;
}
