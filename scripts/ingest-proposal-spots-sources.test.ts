// ingest-proposal-spots-sources.test.ts — regenerating the ingested file from the
// committed batches must carry the source record, row by row, and keep the rule.
// Runs the real ingest CLI into a temp file. Run:
//   node_modules/.bin/tsx --test scripts/ingest-proposal-spots-sources.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { verificationProblem } from "../src/proposal-spot-sources";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = join(HERE, "..");
const TSX = join(REPO_ROOT, "node_modules/.bin/tsx");
const SCRIPT = join(HERE, "ingest-proposal-spots.ts");

test("regenerated ingest output: each row dated exactly when the record confirms it, and the rule holds", () => {
  const batches = readdirSync(join(REPO_ROOT, "data/proposal-spot-research"))
    .filter((f) => /^spots-.*\.json$/.test(f))
    .map((f) => join("data/proposal-spot-research", f));
  const tmp = mkdtempSync(join(tmpdir(), "ingest-sources-"));
  try {
    const out = join(tmp, "ingested.json");
    execFileSync(TSX, [SCRIPT, ...batches, "--out", out, "--write", "--today", "2026-12-24"], {
      cwd: REPO_ROOT,
      stdio: "pipe",
    });
    const rows = JSON.parse(readFileSync(out, "utf8")) as Array<{
      id: string;
      verifiedOn?: string;
      verifiedSources?: Array<{ claim: string; url: string; sentence: string }>;
      unconfirmed?: boolean;
      unconfirmedReason?: string;
    }>;
    const record = JSON.parse(
      readFileSync(join(REPO_ROOT, "src/proposal-spot-sources-2026-12-24.json"), "utf8"),
    ) as { checkedOn: string; rows: Record<string, { status: string }> };

    assert.equal(rows.length, 135, "the batches still produce 135 accepted rows");
    for (const r of rows) {
      const want = record.rows[r.id]?.status;
      const dated = r.verifiedOn !== undefined;
      assert.equal(verificationProblem(r as never), null, r.id);
      if (want === "confirmed") {
        assert.equal(r.verifiedOn, record.checkedOn, r.id);
        assert.ok((r.verifiedSources ?? []).length >= 1, r.id);
      } else {
        assert.equal(dated, false, `${r.id} is not confirmed in the record but was dated`);
        assert.equal(r.unconfirmed, true, r.id);
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
