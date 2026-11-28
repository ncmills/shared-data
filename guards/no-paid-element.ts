// guards/no-paid-element.ts — class: ANY rendered paid element on a fleet site
// (rulings NO-PAID-TIERS (3), NO-PAID-TIERS-2 (3)): the fleet sells no paid plan.
// Finds, by file:line, in the site's src (app, components, pages; also under src/):
//   - links/buttons/redirects to /pricing, /upgrade, /subscribe (and a route dir of that name);
//   - checkout calls: stripe.redirectToCheckout, checkout.sessions.create, /api/subscribe, /api/checkout;
//   - plan copy: "Upgrade to Pro", "Go Unlimited", a price followed by "/mo", "/month" or "per month".
// Allowed: billing-portal and webhook routes (existing subscribers must still be able to
// cancel), and any site listed in guards/paid-allowed.json with the CONTROL ruling naming it.
// Config is OPTIONAL: guards.config.json guards["no-paid-element"] = { roots?: string[], exempt?: string[] }.
// WARN-ONLY until the three paywall removals are live: see guards/fleet.json "warnOnly".
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { type Guard, type Finding as KeyedFinding, failF, fail, pass } from "./lib.ts";

export interface NoPaidConfig { roots?: string[]; exempt?: string[] }
export interface PaidAllowed { site: string; ruling: string; reason: string }
export interface Finding { file: string; line: number; kind: string; text: string }

export const DEFAULT_ROOTS = ["app", "components", "pages", "src/app", "src/components", "src/pages"];
const SRC_EXT = /\.(tsx?|jsx?|mdx?)$/;
const SKIP_DIR = /^(node_modules|\.next|\.git|dist|build|out|coverage|__tests__|__mocks__|fixtures)$/;
const SKIP_FILE = /\.(test|spec|stories)\.[jt]sx?$/;
/** Billing portal + webhook routes stay: existing subscribers cancel through them. */
const ALLOWED_PATH = /(^|\/)(api\/)?(billing[-_]?portal|portal|webhooks?|stripe[-_]?webhook)(\/|\.|$)|webhook/i;
const ALLOWED_LINE = /billingPortal|billing[-_]portal|\/portal\b|webhook/i;

const RULES: { kind: string; re: RegExp }[] = [
  { kind: "paid-link", re: /(?:href|to|action|push|replace|redirect|location(?:\.href)?)\s*[=(:]\s*\{?\s*["'`]\/(pricing|upgrade|subscribe)(?:[/?#"'`]|$)/i },
  { kind: "checkout-call", re: /redirectToCheckout|checkout\.sessions\.create/ },
  { kind: "plan-copy", re: /upgrade to pro|go unlimited/i },
  // A price per month counts only beside plan words: "$1,500/mo" as a benefit estimate is not a plan.
  { kind: "price-per-month", re: /^(?=.*\b(?:pro|unlimited|plan|plans|subscri\w*|billed|premium|upgrade|tier|cancel|free)\b).*[$€£]\s?\d[\d,]*(?:\.\d+)?\s*(?:\}\s*)?(?:\/\s*mo(?:nth)?\b|per\s+month|a\s+month)/i },
];
// A call to /api/subscribe or /api/checkout is paid when that route opens a checkout, or when
// the route is not in the scanned tree (cannot prove it is an email capture).
const API_CALL = /["'`]\/api\/(subscribe|checkout)(?:[?"'`]|$)/;
const CHECKOUT_IN_FILE = /redirectToCheckout|checkout\.sessions\.create/;
/** Page routes only: an api/ route under /subscribe is flagged by its checkout call, if it has one. */
const PAID_ROUTE = /(^|\/)(pricing|upgrade|subscribe)(\/|$)/i;

function walk(dir: string, out: string[]) {
  let names: string[];
  try { names = readdirSync(dir); } catch { return; }
  for (const name of names) {
    const p = join(dir, name);
    let st; try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) { if (!SKIP_DIR.test(name)) walk(p, out); }
    else if (SRC_EXT.test(name) && !SKIP_FILE.test(name)) out.push(p);
  }
}

/** Every paid element in the site's roots, file:line ordered. `files` = files scanned. */
export function scanPaid(repoRoot: string, cfg: NoPaidConfig = {}): { files: number; findings: Finding[] } {
  const roots = cfg.roots?.length ? cfg.roots : DEFAULT_ROOTS;
  const exempt = (cfg.exempt ?? []).map((e) => e.replace(/\/+$/, ""));
  const files: string[] = [];
  for (const r of roots) walk(resolve(repoRoot, r), files);
  const findings: Finding[] = [];
  const apiRoutes = new Map<string, boolean>(); // "subscribe" -> its route opens a checkout
  for (const f of files) {
    const m = relative(repoRoot, f).match(/(?:^|\/)(?:app|pages)\/api\/(subscribe|checkout)(?:\/route|\/index)?\.[jt]sx?$/);
    if (m) { let body = ""; try { body = readFileSync(f, "utf8"); } catch {} apiRoutes.set(m[1], (apiRoutes.get(m[1]) ?? false) || CHECKOUT_IN_FILE.test(body)); }
  }
  for (const f of [...new Set(files)].sort()) {
    const rel = relative(repoRoot, f);
    if (ALLOWED_PATH.test(rel) || exempt.some((e) => rel === e || rel.startsWith(e + "/"))) continue;
    if (!/(^|\/)api\//.test(rel) && PAID_ROUTE.test(dirname(rel)) && /(^|\/)(page|route|index)\.[jt]sx?$|(^|\/)(pricing|upgrade|subscribe)\.[jt]sx?$/.test(rel)) findings.push({ file: rel, line: 1, kind: "paid-route", text: rel });
    else if (/(^|\/)pages\/(pricing|upgrade|subscribe)\.[jt]sx?$/.test(rel)) findings.push({ file: rel, line: 1, kind: "paid-route", text: rel });
    let text: string; try { text = readFileSync(f, "utf8"); } catch { continue; }
    text.split("\n").forEach((line, i) => {
      const t = line.trim();
      if (!t || t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || ALLOWED_LINE.test(t)) return;
      for (const { kind, re } of RULES) if (re.test(t)) { findings.push({ file: rel, line: i + 1, kind, text: t.slice(0, 100) }); return; }
      const call = t.match(API_CALL);
      if (call && apiRoutes.get(call[1]) !== false) findings.push({ file: rel, line: i + 1, kind: "checkout-call", text: t.slice(0, 100) });
    });
  }
  return { files: files.length, findings };
}

const DEFAULT_ALLOWED = resolve(dirname(fileURLToPath(import.meta.url)), "paid-allowed.json");
export function loadPaidAllowed(file = process.env.PAID_ALLOWED_FILE ?? DEFAULT_ALLOWED): PaidAllowed[] {
  try { const v = JSON.parse(readFileSync(file, "utf8")); return Array.isArray(v?.allowed) ? v.allowed : []; } catch { return []; }
}

export const noPaidElement: Guard = async (cfg: NoPaidConfig, ctx) => {
  const site = ctx.config.site ?? "";
  const allow = loadPaidAllowed().find((a) => a.site === site && String(a.ruling ?? "").trim() && String(a.reason ?? "").trim());
  if (allow) return pass(`allowlisted in guards/paid-allowed.json by ruling ${allow.ruling}: ${allow.reason}`);
  const { files, findings } = scanPaid(ctx.repoRoot, cfg ?? {});
  if (files === 0) return fail([`roots ${JSON.stringify(cfg?.roots ?? DEFAULT_ROOTS)} match 0 source files: nothing would be checked`]);
  const checked = `${files} source file(s), ${findings.length} paid element(s)`;
  return findings.length ? failF(keyPaid(findings), checked, 12) : pass(checked);
};

/** Baseline keys with no line number (SN #102 veto must-fix 3): `${file}|${kind}|${text}`, so an
 *  edit above the line keeps the key. The 2nd, 3rd... identical line in one file gets "|#2", "|#3"
 *  (file order), so every finding has its own key. Only the printed reasons are capped (failF). */
export function keyPaid(findings: Finding[]): KeyedFinding[] {
  const seen = new Map<string, number>();
  return findings.map((x) => {
    const base = `${x.file}|${x.kind}|${x.text}`;
    const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
    return { key: n > 1 ? `${base}|#${n}` : base, msg: `${x.file}:${x.line} ${x.kind}: ${x.text}` };
  });
}
