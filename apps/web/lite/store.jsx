import { useEffect, useState } from "react";
import { generateLocalReview } from "../src/lib/review-generator";
import { readJournal, updateJournal } from "../../lite/journal.mjs";

export function asPacket(record) {
  const generated = generateLocalReview(record.input, 0);
  return { ...generated, id: record.id, createdAt: record.createdAt,
    confidence: record.confidence ?? 50, humanConfidence: record.confidence,
    audit: generated.audit.map(event => ({ ...event, timestamp: record.createdAt })),
    followUpDate: new Date(Date.parse(record.createdAt) + 7 * 86400000).toISOString().slice(0, 10),
    sources: generated.sources.map(source => ({ ...source, timestamp: record.createdAt.slice(0, 10) })),
    decisionState: record.decision?.state ?? null, status: record.decision ? "decision_recorded" :
      record.checkpoint === "risk" ? "synthesis" : record.checkpoint === "agents" ? "validation" :
      record.checkpoint === "market" ? "adversarial_review" : "retrieval" };
}

export function useReviewArchive() {
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    function refresh() {
      try {
        setReviews(readJournal(localStorage).sort((a,b) => b.createdAt.localeCompare(a.createdAt)).map(asPacket));
      } catch (error) {
        window.dispatchEvent(new CustomEvent("journal-error", { detail: error.message }));
      }
      setLoading(false);
    }
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("journal-update", refresh);
    return () => { window.removeEventListener("storage", refresh); window.removeEventListener("journal-update", refresh); };
  }, []);
  return { reviews, loading, source: "local" };
}

export async function createReviewRecord(input) {
  if (input.thesis.trim().length < 8) throw new Error("Enter a thesis of at least eight characters.");
  const item = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), input, decision: null };
  updateJournal(localStorage, current => [...current, item]);
  return { review: asPacket(item), source: "local" };
}

// Only build-time, noninteractive renders use the other web store exports.
export * from "../src/lib/review-store";
