const format = "ambrosia-lite.v1";
const storageKey = "ambrosia.lite.journal.v1";
export const maxBytes = 2 * 1024 * 1024;
export const decisions = new Map([
  ["watch", "Watch"], ["needs_more_data", "Needs more data"],
  ["reject", "Reject"], ["pursue", "Pursue further research"],
]);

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
  return {
    id: item.id,
    createdAt: new Date(item.createdAt).toISOString(),
    ...(item.confidence === undefined ? {} : { confidence: item.confidence }),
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

export function updateJournal(storage, change) {
  const next = change(readJournal(storage));
  storage.setItem(storageKey, encode(next));
  return next;
}

export function merge(current, imported) {
  const ids = new Set(current.map((r) => r.id));
  return [...current, ...imported.filter((r) => !ids.has(r.id))];
}
