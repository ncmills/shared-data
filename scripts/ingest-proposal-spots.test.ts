// ingest-proposal-spots.test.ts — the per-row `verifiedOn` date through the real
// ingest entry point. Spawns the script (it is a CLI, not a module) against a
// temp batch built from a row that already passes the tier firewall, so every
// failure below is about the date and nothing else.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, "..");
const TSX = join(REPO_ROOT, "node_modules/.bin/tsx");
const SCRIPT = join(HERE, "ingest-proposal-spots.ts");
const TODAY = "2026-12-24";

type Row = Record<string, unknown>;

/** A real amber row from the committed ingest output, re-anchored under a new
 *  name so it cannot collide with a committed id. Valid by construction. */
function baseRow(): Row {
  const seed = JSON.parse(
    readFileSync(join(REPO_ROOT, "src/proposal-spots-ingested.json"), "utf8"),
  ) as Row[];
  const row = seed.find((r) => r.tier === "amber" && r.permit && (r.permit as Row).fact)!;
  const { id: _id, verifiedOn: _v, ...rest } = row;
  void _id;
  void _v;
  return { ...rest, name: "Ingest Date Fixture Spot" };
}

function runIngest(rows: Row[]): { code: number; out: string; written: Row[] | null } {
  const dir = mkdtempSync(join(tmpdir(), "ingest-verified-"));
  try {
    const batch = join(dir, "batch.json");
    const out = join(dir, "out.json");
    writeFileSync(batch, JSON.stringify(rows));
    let stdout = "";
    let code = 0;
    try {
      stdout = execFileSync(
        TSX,
        [SCRIPT, batch, "--out", out, "--today", TODAY, "--write"],
        { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      );
    } catch (e) {
      code = (e as { status: number }).status;
      stdout = String((e as { stdout: string }).stdout ?? "");
    }
    let written: Row[] | null = null;
    try {
      written = JSON.parse(readFileSync(out, "utf8")) as Row[];
    } catch {
      written = null;
    }
    return { code, out: stdout, written };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// A one-row batch exits 1 by design: the three hand-read exclusions match
// nothing in it, and the ingest fails loudly on that. These tests assert on the
// written file and the printed reasons, not on the exit code.
test("a row with no verifiedOn is accepted and gets no date invented", () => {
  const r = runIngest([baseRow()]);
  assert.ok(r.written);
  assert.equal(r.written!.length, 1);
  assert.equal("verifiedOn" in r.written![0], false);
});

test("a batch's own verifiedOn does not date the row: only the source record does", () => {
  // The record (src/proposal-spot-sources-2026-12-24.json) is the one place a date
  // comes from. A row with no record is written unconfirmed, whatever its batch says.
  const r = runIngest([{ ...baseRow(), verifiedOn: TODAY }]);
  assert.equal(r.written![0].verifiedOn, undefined);
  assert.equal(r.written![0].unconfirmed, true);
  assert.match(String(r.written![0].unconfirmedReason), /no source record/);
});

test("a verifiedOn in the future is rejected, not written", () => {
  const r = runIngest([{ ...baseRow(), verifiedOn: "2026-12-25" }]);
  assert.equal(r.written!.length, 0, "future-dated row must not land");
  assert.match(r.out, /verifiedOn.*future/);
});

test("an impossible calendar date is rejected", () => {
  const r = runIngest([{ ...baseRow(), verifiedOn: "2026-02-30" }]);
  assert.equal(r.written!.length, 0);
  assert.match(r.out, /verifiedOn.*not a real date/);
});

test("a non-ISO date string is rejected", () => {
  const r = runIngest([{ ...baseRow(), verifiedOn: "24/12/2026" }]);
  assert.equal(r.written!.length, 0);
  assert.match(r.out, /verifiedOn.*YYYY-MM-DD/);
});

test("a non-string verifiedOn is rejected", () => {
  const r = runIngest([{ ...baseRow(), verifiedOn: 20261224 }]);
  assert.equal(r.written!.length, 0);
});

test("every verifiedOn in the committed dataset is a real date, not after today", () => {
  const rows = JSON.parse(
    readFileSync(join(REPO_ROOT, "src/proposal-spots-ingested.json"), "utf8"),
  ) as Row[];
  const today = new Date().toISOString().slice(0, 10);
  const dated = rows.filter((r) => r.verifiedOn !== undefined);
  assert.ok(dated.length > 0, "expected at least one re-read row");
  for (const r of dated) {
    const v = r.verifiedOn as string;
    assert.match(v, /^\d{4}-\d{2}-\d{2}$/, `${r.id}: ${v}`);
    const [y, m, d] = v.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d));
    assert.equal(t.getUTCDate(), d, `${r.id}: ${v} is not a real day`);
    assert.ok(v <= today, `${r.id}: verifiedOn ${v} is in the future`);
  }
});
