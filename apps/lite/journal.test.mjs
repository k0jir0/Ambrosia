import assert from "node:assert/strict";
import test from "node:test";
import { decode, encode, merge, readJournal, updateJournal, updateJournalEntry } from "./journal.mjs";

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
  assert.throws(() => encode([{ ...review, createdAt: "+275760-09-12T12:00:00Z" }]), /Invalid review record/);
  assert.throws(() => decode('{"reviews":[]}'), /Lite v1/);
});

test("unavailable persistence is not reported as a successful save", () => {
  const storage = { getItem: () => null, setItem: () => { throw new Error("Storage quota exceeded"); } };
  assert.throws(() => updateJournal(storage, () => [review]), /quota/);
  assert.deepEqual(readJournal(storage), []);
});

test("packet edits invalidate prepared reports, but saving the same value does not", () => {
  let raw = encode([{ ...review, confidence: 0, checkpoint: "report" }]);
  let writes = 0;
  const storage = { getItem: () => raw, setItem: (_, value) => { writes++; raw = value; } };
  const saved = readJournal(storage)[0];
  const unchanged = updateJournalEntry(storage, saved, { confidence: 0 });
  assert.equal(unchanged.checkpoint, "report");
  assert.equal(writes, 0);
  const edited = updateJournalEntry(storage, unchanged, { decision: { state: "reject", rationale: "The evidence contradicts the thesis." } });
  assert.equal(edited.checkpoint, "risk");
  assert.equal(edited.confidence, 0);
  assert.equal(readJournal(storage)[0].decision.state, "reject");
  const prepared = updateJournalEntry(storage, edited, { checkpoint: "outcome" });
  assert.equal(updateJournalEntry(storage, prepared, { confidence: 100 }).checkpoint, "risk");
});

test("saved challenges round-trip in v1, reopen risk without erasing judgment and never advance a draft", () => {
  const challenge = { strongestCritique: "Costs may consume the savings.", disconfirmingTest: "Compare the next two invoices." };
  const complete = { ...review, confidence: 0, checkpoint: "report" };
  let raw = encode([complete]);
  const storage = { getItem: () => raw, setItem: (_, value) => { raw = value; } };
  const revised = updateJournalEntry(storage, complete, { challenge });
  assert.deepEqual(revised, { ...complete, checkpoint: "agents", challenge });
  assert.deepEqual(decode(encode(readJournal(storage))), [revised]);
  assert.throws(() => updateJournalEntry(storage, complete, { challenge }), /This review changed/);
  const prepared = updateJournalEntry(storage, revised, { checkpoint: "report" });
  assert.deepEqual(updateJournalEntry(storage, prepared, { challenge }), prepared);
  assert.throws(() => updateJournalEntry(storage, prepared, { challenge: { ...challenge, disconfirmingTest: " " } }), /invalid journal field/);
  assert.throws(() => encode([{ ...review, challenge: { ...challenge, strongestCritique: "x".repeat(2001) } }]), /invalid journal field/);
  assert.throws(() => encode([{ ...review, challenge: null }]), /invalid journal field/);
  assert.deepEqual(readJournal(storage), [prepared]);
  raw = encode([review]);
  assert.deepEqual(updateJournalEntry(storage, review, { challenge }), { ...review, challenge });
});

test("stale packet updates never overwrite another tab or changed input", () => {
  let raw = encode([review]);
  let writes = 0;
  const storage = { getItem: () => raw, setItem: (_, value) => { writes++; raw = value; } };
  const saved = readJournal(storage)[0];
  raw = encode([{ ...saved, input: { ...saved.input, thesis: "An updated thesis from another tab." } }]);
  assert.throws(() => updateJournalEntry(storage, saved, { confidence: 100 }), /This review changed/);
  assert.equal(writes, 0);
  assert.match(readJournal(storage)[0].input.thesis, /updated thesis/);
  raw = encode([]);
  assert.throws(() => updateJournalEntry(storage, saved, { checkpoint: "market" }), /This review changed/);
  assert.equal(writes, 0);
});

test("invalid checkpoint updates fail before persistence", () => {
  const raw = encode([{ ...review, decision: null }]);
  let writes = 0;
  const storage = { getItem: () => raw, setItem: () => { writes++; } };
  const saved = readJournal(storage)[0];
  assert.throws(() => updateJournalEntry(storage, saved, { checkpoint: "report" }), /missing human decision/);
  assert.throws(() => updateJournalEntry(storage, saved, { confidence: 101 }), /whole percentage/);
  assert.throws(() => updateJournalEntry(storage, saved, { id: "changed" }), /Unsupported journal update/);
  assert.throws(() => updateJournalEntry(storage, saved, { confidence: 50, checkpoint: "report" }), /Unsupported journal update/);
  assert.throws(() => updateJournalEntry(storage, saved, { decision: { state: "watch", rationale: " " } }), /invalid journal field/);
  assert.equal(writes, 0);
});
