const format = "ambrosia-lite.v1";
const storageKey = "ambrosia.lite.journal.v1";
export const maxBytes = 2 * 1024 * 1024;
export const decisions = new Map([
  ["watch", "Watch"], ["needs_more_data", "Needs more data"],
  ["reject", "Reject"], ["pursue", "Pursue further research"],
]);
const automatic = ["market", "agents", "risk", "outcome", "report"];

export function journalSteps(entry, review) {
  const last = automatic.indexOf(entry.checkpoint);
  const saved = id => automatic.indexOf(id) <= last;
  return [
    { id: "intake", label: "Intake", done: true, detail: entry.input.ticker, actionLabel: "Open review" },
    { id: "market", label: "Source context", done: saved("market"), actionLabel: "Inspect source context",
      detail: saved("market") ? (entry.input.sourcePointer ? `Unverified pointer: ${entry.input.sourcePointer}` : "No source supplied. Evidence is missing.") : "Check the supplied pointer, without fetching market data." },
    { id: "agents", label: "Adversarial critique", done: saved("agents"), actionLabel: "Prepare challenge",
      detail: saved("agents") ? `${review.strongestCritique} Disconfirming test: ${review.disconfirmingTest}` : "Prepare the deterministic counterargument and disconfirming test." },
    { id: "risk", label: "Risk checks", done: saved("risk"), actionLabel: "Inspect validation and risk",
      detail: saved("risk") ? [review.validation.refusalReason ?? review.validation.protocol, ...review.tradeability.map(item => item.question)].join(" ") : "Surface validation limits and tradeability questions; no backtest is run." },
    { id: "confidence", label: "Confidence", done: entry.confidence !== undefined, actionLabel: "Set human confidence",
      detail: entry.confidence === undefined ? "Not recorded" : `Human assessment: ${entry.confidence}%`, manualGate: "Choose your confidence in Decision controls." },
    { id: "decision", label: "Decision", done: entry.decision !== null, actionLabel: "Record a human decision",
      detail: entry.decision ? `${decisions.get(entry.decision.state)}: ${entry.decision.rationale}` : "No disposition recorded.", manualGate: "Enter your reasoning and choose a disposition in Decision controls." },
    { id: "outcome", label: "Revisit plan", done: saved("outcome"), actionLabel: "Prepare revisit plan",
      detail: saved("outcome") ? `Revisit on ${review.followUpDate}: ${review.disconfirmingTest} No realized outcome recorded.` : "Plan a follow-up; this does not measure a return." },
    { id: "report", label: "Report", done: saved("report"), actionLabel: "Export local report",
      detail: saved("report") ? "Local Markdown report prepared; export again at any time." : "Prepare the journal report for download." },
  ];
}

export function planJournalRun(steps, guided) {
  let through;
  for (const step of steps) {
    if (step.done) continue;
    if (step.manualGate) return { through, gate: step };
    through = step;
    if (!guided) break;
  }
  return { through };
}

function text(value, max, required = false) {
  if (typeof value !== "string" || value.length > max || (required && !value.trim())) {
    throw new Error("Missing or invalid journal field.");
  }
  return value;
}

function record(item) {
  if (!item || typeof item !== "object" || !item.input ||
      typeof item.id !== "string" || !/^[a-f0-9-]{36}$/i.test(item.id) ||
      typeof item.createdAt !== "string" || !Number.isFinite(Date.parse(item.createdAt))) {
    throw new Error("Invalid review record.");
  }
  const { input, decision } = item;
  if (decision !== null && (!decision || !decisions.has(decision.state))) {
    throw new Error("Unrecognized decision.");
  }
  if (item.confidence !== undefined &&
      (!Number.isInteger(item.confidence) || item.confidence < 0 || item.confidence > 100)) {
    throw new Error("Confidence must be a whole percentage from 0 to 100.");
  }
  if (item.checkpoint !== undefined && (!automatic.includes(item.checkpoint) ||
      (["outcome", "report"].includes(item.checkpoint) && (decision === null || item.confidence === undefined)))) {
    throw new Error("Invalid journal checkpoint or missing human decision.");
  }
  return {
    id: item.id,
    createdAt: new Date(item.createdAt).toISOString(),
    ...(item.confidence === undefined ? {} : { confidence: item.confidence }),
    ...(item.checkpoint === undefined ? {} : { checkpoint: item.checkpoint }),
    input: {
      ticker: text(input.ticker, 80, true), thesis: text(input.thesis, 4000, true),
      timeHorizon: text(input.timeHorizon, 100), intendedExpression: text(input.intendedExpression, 200),
      sourcePointer: text(input.sourcePointer, 500), assetClass: text(input.assetClass, 100),
    },
    decision: decision === null ? null : { state: decision.state, rationale: text(decision.rationale, 2000, true) },
  };
}

export function decode(raw) {
  if (new Blob([raw]).size > maxBytes) throw new Error("Journal exceeds the 2 MiB limit.");
  const parsed = JSON.parse(raw);
  if (parsed?.format !== format || !Array.isArray(parsed.reviews)) {
    throw new Error("Expected an Ambrosia Lite v1 journal.");
  }
  const reviews = parsed.reviews.map(record);
  if (new Set(reviews.map((r) => r.id)).size !== reviews.length) throw new Error("Duplicate review IDs.");
  return reviews;
}

export function encode(reviews) {
  const raw = JSON.stringify({ format, reviews });
  decode(raw);
  return raw;
}

export function readJournal(storage) {
  const raw = storage.getItem(storageKey);
  return raw === null ? [] : decode(raw);
}

export function journalDiagnostics(storage) {
  const raw = storage.getItem(storageKey);
  const reviews = raw === null ? [] : decode(raw);
  return {
    bytes: raw === null ? 0 : new Blob([raw]).size,
    reviews: reviews.length,
    awaitingDecision: reviews.filter(review => review.decision === null).length,
  };
}

export function updateJournal(storage, change) {
  const next = change(readJournal(storage));
  storage.setItem(storageKey, encode(next));
  return next;
}

export function merge(current, imported) {
  const ids = new Set(current.map((r) => r.id));
  return [...current, ...imported.filter((r) => !ids.has(r.id))];
}
