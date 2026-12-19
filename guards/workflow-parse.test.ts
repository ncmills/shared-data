import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkWorkflowText, workflowParse } from "./workflow-parse.ts";

// The 2026-11-28 breakage, reduced: an unquoted colon inside a step name.
const BROKEN_STEP_NAME = `name: build-gate
on: push
jobs:
  gate:
    runs-on: ubuntu-latest
    steps:
      - name: DRV-U5 route-limits: check caps
        run: echo hi
`;
const FIXED_STEP_NAME = BROKEN_STEP_NAME.replace(
  "DRV-U5 route-limits: check caps",
  '"DRV-U5 route-limits: check caps"',
);
const NO_JOBS = `name: empty
on: push
jobs: {}
`;
const DUPLICATE_KEY = `name: dup
on: push
jobs:
  a:
    runs-on: ubuntu-latest
    steps: []
  a:
    runs-on: ubuntu-latest
    steps: []
`;

test("positive control: the 11-28 unquoted-colon step name is reported", () => {
  const findings = checkWorkflowText(".github/workflows/build-gate.yml", BROKEN_STEP_NAME);
  assert.equal(findings.length, 1);
  assert.match(findings[0].msg, /YAML BLOCK_AS_IMPLICIT_KEY/);
});

test("the quoted form of the same step name loads", () => {
  assert.deepEqual(checkWorkflowText("w.yml", FIXED_STEP_NAME), []);
});

test("a workflow with an empty jobs mapping is reported as no-jobs", () => {
  const findings = checkWorkflowText("w.yml", NO_JOBS);
  assert.equal(findings.length, 1);
  assert.match(findings[0].msg, /no jobs defined/);
});

test("a duplicate key is reported", () => {
  const findings = checkWorkflowText("w.yml", DUPLICATE_KEY);
  assert.ok(findings.length >= 1);
  assert.match(findings[0].msg, /YAML DUPLICATE_KEY/);
});

function repoWith(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "wfparse-"));
  mkdirSync(join(root, ".github", "workflows"), { recursive: true });
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(root, ".github", "workflows", name), text);
  }
  return root;
}

const ctx = (repoRoot: string) => ({ repoRoot, config: {}, now: new Date(), sharedDataDir: repoRoot });

test("guard FAILs a repo whose workflow does not load, and names the file", async () => {
  const root = repoWith({ "build-gate.yml": BROKEN_STEP_NAME, "ok.yml": FIXED_STEP_NAME });
  try {
    const r = await workflowParse({}, ctx(root));
    assert.equal(r.status, "FAIL");
    assert.equal(r.findings?.length, 1);
    assert.match(r.reasons[0], /build-gate\.yml/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("guard PASSes a repo whose workflows all load", async () => {
  const root = repoWith({ "a.yml": FIXED_STEP_NAME, "b.yaml": FIXED_STEP_NAME });
  try {
    const r = await workflowParse({}, ctx(root));
    assert.equal(r.status, "PASS");
    assert.match(r.checked ?? "", /2 workflow file/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

test("guard PASSes a repo with no workflow directory", async () => {
  const root = mkdtempSync(join(tmpdir(), "wfparse-"));
  try {
    const r = await workflowParse({}, ctx(root));
    assert.equal(r.status, "PASS");
    assert.match(r.checked ?? "", /0 workflow files/);
  } finally { rmSync(root, { recursive: true, force: true }); }
});
