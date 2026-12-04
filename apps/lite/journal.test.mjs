import assert from "node:assert/strict";
import test from "node:test";
import { decode, encode, merge, readJournal, updateJournal } from "./journal.mjs";

const review = {
  id: "438f4fb3-eda2-40a9-a253-0bd60b8164a4", createdAt: "2026-01-15T12:00:00.000Z",
  input: { ticker: "Example", thesis: "Check the original assumption", assetClass: "",
    timeHorizon: "Two weeks", sourcePointer: "", intendedExpression: "" },
  decision: { state: "watch", rationale: "Wait for evidence" },
};

test("backup round-trip restores notes and decisions without overwriting existing work", () => {
  const current = [{ ...review, decision: null }];
  const other = { ...review, id: "a1b60625-5548-414b-badd-b2559b3530d7" };
  assert.deepEqual(merge(current, decode(encode([review, other]))), [...current, other]);
});

test("an invalid imported record or damaged local journal never triggers a write", () => {
  const envelope = JSON.parse(encode([review]));
  envelope.reviews.push({ ...review, decision: { state: "automatic", rationale: "invalid" } });
  let written = false;
  const storage = { getItem: () => JSON.stringify(envelope), setItem: () => { written = true; } };
  assert.throws(() => updateJournal(storage, () => []), /Unrecognized decision/);
  assert.equal(written, false);
  assert.throws(() => decode(encode([review, review])), /Duplicate/);
  assert.throws(() => decode('{"reviews":[]}'), /Lite v1/);
});

test("unavailable persistence is not reported as a successful save", () => {
  const storage = { getItem: () => null, setItem: () => { throw new Error("Storage quota exceeded"); } };
  assert.throws(() => updateJournal(storage, () => [review]), /quota/);
  assert.deepEqual(readJournal(storage), []);
});
