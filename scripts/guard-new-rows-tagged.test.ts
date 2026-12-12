import { test } from "node:test";
import assert from "node:assert/strict";
import { newRows, parsePatchRows, patchKey, universeIndex, untaggedRows } from "./guard-new-rows-tagged";

const row = { destinationId: "knoxville-tn", category: "nightlife", name: " Brother Wolf " };
const universe = universeIndex([{ id: "uni-1", kind: "nightlife", destId: "knoxville-tn", text: { name: "brother wolf" } }]);

test("patchKey trims and lowercases", () => {
  assert.equal(patchKey(row), "knoxville-tn|nightlife|brother wolf");
});

test("parsePatchRows reads the array literal", () => {
  const txt = 'x\nexport const PARTY_VENUE_PATCHES: PartyVenuePatch[] = [{"destinationId":"a","category":"dining","name":"B"}];\n';
  assert.deepEqual(parsePatchRows(txt), [{ destinationId: "a", category: "dining", name: "B" }]);
});

test("newRows drops rows already present in the base", () => {
  const base = [{ destinationId: "a", category: "dining", name: "B" }];
  const cur = [base[0], { destinationId: "a", category: "dining", name: "C" }];
  assert.deepEqual(newRows(cur, base), [cur[1]]);
});

test("row with no universe row is reported", () => {
  const out = untaggedRows([{ destinationId: "x", category: "dining", name: "Y" }], universe, { moh: new Map() }, { moh: new Set() });
  assert.match(out[0], /no universe row/);
});

test("row with no suitability entry is reported", () => {
  const out = untaggedRows([row], universe, { moh: new Map() }, { moh: new Set() });
  assert.match(out[0], /no suitability entry/);
});

test("row marked no everywhere needs no slice entry", () => {
  const out = untaggedRows([row], universe, { moh: new Map([["uni-1", "no"]]) }, { moh: new Set() });
  assert.deepEqual(out, []);
});

test("eligible row without slice entry is reported", () => {
  const out = untaggedRows([row], universe, { moh: new Map([["uni-1", "yes"]]) }, { moh: new Set() });
  assert.match(out[0], /no slice entry for moh/);
});

test("fully tagged row passes", () => {
  const out = untaggedRows(
    [row],
    universe,
    { moh: new Map([["uni-1", "yes"]]), bestman: new Map([["uni-1", "no"]]) },
    { moh: new Set(["uni-1"]) },
  );
  assert.deepEqual(out, []);
});
