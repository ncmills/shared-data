// no-paid-element.test.ts — positive controls (NO-PAID-TIERS (3), NO-PAID-TIERS-2 (3)).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { runGuards, format, loadWarnOnly } from "./run.ts";

function site(name: string, files: Record<string, string>, guardCfg?: unknown) {
  const d = mkdtempSync(join(tmpdir(), `nopaid-${name}-`));
  for (const [p, body] of Object.entries(files)) { mkdirSync(dirname(join(d, p)), { recursive: true }); writeFileSync(join(d, p), body); }
  writeFileSync(join(d, "guards.config.json"), JSON.stringify({ site: name, guards: guardCfg === undefined ? {} : { "no-paid-element": guardCfg } }));
  return d;
}
const run = async (d: string, allowed?: object) => {
  if (allowed) process.env.PAID_ALLOWED_FILE = join(d, "allowed.json"), writeFileSync(process.env.PAID_ALLOWED_FILE, JSON.stringify(allowed));
  try { return (await runGuards(d, { only: ["no-paid-element"] }))[0]; } finally { delete process.env.PAID_ALLOWED_FILE; }
};

const SUBSCRIBE = `export default function Hero() {\n  return (\n    <div>\n      <a href="/subscribe">Subscribe</a>\n      <p>Pro: $9 /mo</p>\n    </div>\n  );\n}\n`;
const CHECKOUT = `export async function POST() {\n  const s = await stripe.checkout.sessions.create({ mode: "subscription" });\n}\n`;
const PORTAL = `export default function Account() {\n  return <a href="/api/billing-portal">Manage billing</a>;\n}\n`;
const PORTAL_ROUTE = `export async function POST() {\n  return stripe.billingPortal.sessions.create({ customer });\n}\n`;
const WEBHOOK = `export async function POST() {\n  const s = await stripe.checkout.sessions.create({});\n}\n`;

test("subscribe button -> RED by file:line (config key absent: runs on defaults)", async () => {
  const d = site("fx-subscribe", { "components/Hero.tsx": SUBSCRIBE, "app/api/checkout/route.ts": CHECKOUT, "app/pricing/page.tsx": "export default () => null;\n" });
  const { r, warnOnly } = (await run(d))!;
  assert.equal(r.status, "FAIL");
  const all = r.reasons.join("\n");
  assert.match(all, /components\/Hero\.tsx:4 paid-link/);
  assert.match(all, /components\/Hero\.tsx:5 price-per-month/);
  assert.match(all, /app\/api\/checkout\/route\.ts:2 checkout-call/);
  assert.match(all, /app\/pricing\/page\.tsx:1 paid-route/);
  assert.equal(warnOnly, true, "fleet.json marks it warn-only");
  assert.match(format("no-paid-element", r, true), /^WARN/);
});

test("only a billing-portal link + portal + webhook routes -> green", async () => {
  const d = site("fx-portal", { "app/account/page.tsx": PORTAL, "app/api/billing-portal/route.ts": PORTAL_ROUTE, "app/api/webhooks/stripe/route.ts": WEBHOOK });
  const { r } = (await run(d))!;
  assert.equal(r.status, "PASS", r.reasons.join("\n"));
  assert.match(r.checked ?? "", /3 source file\(s\), 0 paid/);
});

test("allowlisted site -> green; entry without a ruling is ignored", async () => {
  const d = site("fx-shop", { "components/Hero.tsx": SUBSCRIBE });
  assert.equal((await run(d, { allowed: [{ site: "fx-shop", ruling: "", reason: "x" }] }))!.r.status, "FAIL");
  const ok = (await run(d, { allowed: [{ site: "fx-shop", ruling: "CONTROL-TEST-1", reason: "sells goods" }] }))!.r;
  assert.equal(ok.status, "PASS");
  assert.match(ok.checked ?? "", /CONTROL-TEST-1/);
});

test("no source files -> FAIL (nothing would be checked); warn-only flag read from fleet.json", async () => {
  const d = site("fx-empty", {});
  assert.match((await run(d))!.r.reasons.join(), /0 source files/);
  assert.ok(loadWarnOnly()["no-paid-element"], "fleet.json warnOnly names no-paid-element");
});

// Fleet scan 2026-11-28: ssdi/idhaw/hhq use /api/subscribe and /api/leads/subscribe for EMAIL
// capture (Resend, no Stripe), and ssdi shows "$1,500/mo" as an SSDI fee estimate. Not paid.
test("newsletter /api/subscribe (no checkout) and a non-plan $/mo figure -> green", async () => {
  const d = site("fx-newsletter", {
    "src/app/api/subscribe/route.ts": `import { Resend } from "resend";\nexport async function POST() { await resend.contacts.create({}); }\n`,
    "src/app/api/leads/subscribe/route.ts": `export async function POST() { return Response.json({ ok: true }); }\n`,
    "src/components/EmailCapture.tsx": `const res = await fetch('/api/subscribe', { method: 'POST' });\n`,
    "src/components/FeeCalculator.tsx": `<p>National average ≈ $1,500/mo. Verify via SSA earnings record.</p>\n`,
  });
  const { r } = (await run(d))!;
  assert.equal(r.status, "PASS", r.reasons.join("\n"));
});

test("fetch('/api/subscribe') whose route opens a Stripe checkout -> RED at the caller", async () => {
  const d = site("fx-paid-subscribe", {
    "src/app/api/subscribe/route.ts": `export async function POST() {\n  const session = await stripe.checkout.sessions.create({ mode: "subscription" });\n}\n`,
    "src/components/Paywall.tsx": `<p>Unlimited, $19.99/month, cancel anytime</p>\nconst res = await fetch("/api/subscribe", { method: "POST" });\n`,
  });
  const all = (await run(d))!.r.reasons.join("\n");
  assert.match(all, /src\/components\/Paywall\.tsx:2 checkout-call/);
  assert.match(all, /src\/components\/Paywall\.tsx:1 price-per-month/);
  assert.match(all, /src\/app\/api\/subscribe\/route\.ts:2 checkout-call/);
});

// SN #102 veto must-fix 3: findings keyed `${file}|${kind}|${text}` (no line), all of them, uncapped.
const keys = async (d: string) => ((await run(d))!.r.findings ?? []).map((f) => f.key);
test("no-paid-element keys: a line shift above the finding keeps the key", async () => {
  const a = await keys(site("fx-key-a", { "components/Hero.tsx": SUBSCRIBE }));
  const b = await keys(site("fx-key-b", { "components/Hero.tsx": `// a new comment\nimport x from "y";\n\n${SUBSCRIBE}` }));
  assert.ok(a.length >= 2, JSON.stringify(a));
  assert.ok(a.includes('components/Hero.tsx|paid-link|<a href="/subscribe">Subscribe</a>'), JSON.stringify(a));
  assert.deepEqual(b, a);
  assert.ok(a.every((k) => !/:\d+ /.test(k)), "no line numbers in keys");
});
test("no-paid-element keys: 20 findings -> 20 distinct keys, printed reasons capped at 12", async () => {
  const lines = Array.from({ length: 20 }, (_, i) => `      <a href="/pricing?p=${i % 10}">Plans</a>`).join("\n"); // 10 texts, each twice
  const d = site("fx-key-20", { "components/Plans.tsx": `export default () => (\n    <div>\n${lines}\n    </div>\n);\n` });
  const { r } = (await run(d))!;
  assert.equal(r.status, "FAIL");
  assert.equal(r.findings!.length, 20);
  assert.equal(new Set(r.findings!.map((f) => f.key)).size, 20);
  assert.ok(r.findings!.some((f) => f.key.endsWith("|#2")));
  assert.equal(r.reasons.length, 13); // 12 + "... and 8 more"
  assert.match(r.reasons[12], /and 8 more/);
});
