import { test } from "node:test";
import assert from "node:assert/strict";
import { rowId, slug, untaggedRows } from "./guard-new-rows-tagged";

const row = { destinationId: "knoxville-tn", category: "nightlife", name: "Brother Wolf!" };

test("slug and rowId are stable", () => {
  assert.equal(slug("Brother Wolf!"), "brother-wolf");
  assert.equal(rowId(row), "knoxville-tn--nightlife--brother-wolf");
});

test("row with no suitability entry is reported", () => {
  const out = untaggedRows([row], { moh: new Map() }, { moh: new Set() });
  assert.equal(out.length, 1);
  assert.match(out[0], /no suitability entry/);
});

test("row marked no everywhere needs no slice entry", () => {
  const id = rowId(row);
  const out = untaggedRows([row], { moh: new Map([[id, "no"]]) }, { moh: new Set() });
  assert.deepEqual(out, []);
});

test("eligible row without slice entry is reported", () => {
  const id = rowId(row);
  const out = untaggedRows([row], { moh: new Map([[id, "yes"]]) }, { moh: new Set() });
  assert.equal(out.length, 1);
  assert.match(out[0], /no slice entry for moh/);
});

test("fully tagged row passes", () => {
  const id = rowId(row);
  const out = untaggedRows([row], { moh: new Map([[id, "yes"]]), bestman: new Map([[id, "no"]]) }, { moh: new Set([id]) });
  assert.deepEqual(out, []);
});
