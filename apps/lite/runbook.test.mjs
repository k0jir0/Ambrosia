import { decode, encode, journalSteps, planJournalRun, readJournal, updateJournal } from "./journal.mjs";

// Runs under node --test or as a native browser module. No personal journal is used.
const input = { ticker: "QA", thesis: "Check a synthetic thesis", sourcePointer: "", assetClass: "Equity", timeHorizon: "1 week", intendedExpression: "Research" };
const entry = { id: "438f4fb3-eda2-40a9-a253-0bd60b8164a4", createdAt: "2026-01-15T12:00:00Z", input, decision: null };
const packet = { strongestCritique: "Check the assumption.", disconfirmingTest: "Check contrary evidence.", validation: { protocol: "Require dated data" }, tradeability: [{ question: "Can it be traded?" }], followUpDate: "2026-01-22" };
const storage = new Map();
const journal = { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) };
const assert = (ok, detail) => { if (!ok) throw new Error(detail); };
const read = () => readJournal(journal)[0];
const plan = guided => planJournalRun(journalSteps(read(), packet), guided);
const patch = changes => updateJournal(journal, ([review]) => [{ ...review, ...changes }]);

updateJournal(journal, () => [entry]);
assert(plan(false).through.id === "market", "Legacy journal did not start at source context");
patch({checkpoint: plan(false).through.id});
assert(journalSteps(read(), packet)[1].detail.startsWith("No source supplied"), "Missing source reported as evidence");
assert(plan(false).through.id === "agents", "Single step skipped the critique");
const guided = plan(true);
assert(guided.through.id === "risk" && guided.gate.id === "confidence", "Guided run skipped the human confidence gate");
patch({checkpoint: guided.through.id});
assert(!plan(true).through && read().decision === null, "Manual gate advanced without a human");
patch({confidence: 0});
assert(plan(true).gate.id === "decision", "Explicit zero confidence was lost");
patch({decision: {state: "watch", rationale: "Wait for the evidence."}});
assert(plan(false).through.id === "outcome", "Missing follow-up checkpoint");
patch({checkpoint: plan(false).through.id});
assert(plan(false).through.id === "report", "Report not available after the follow-up plan");
patch({checkpoint: plan(false).through.id});
assert(journalSteps(decode(encode([read()]))[0], packet).every(s => s.done), "Backup lost completed checkpoints");
for (const invalid of [{...entry, checkpoint:"report"}, {...entry, checkpoint:"unknown"}, {...read(), confidence: undefined}]) {
  let rejected = false;
  try { encode([invalid]); } catch (error) { rejected = error.message.includes("Invalid journal checkpoint"); }
  assert(rejected, "Invalid progress accepted");
}
