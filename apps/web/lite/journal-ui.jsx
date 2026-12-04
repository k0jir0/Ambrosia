import { useEffect, useRef, useState } from "react";
import Link from "./link";
import { Panel, SectionTitle } from "../src/components/ui";
import { Workbench } from "../src/components/workbench";
import { HistoryPage } from "../src/components/history-page";
import { decode, encode, maxBytes, merge, readJournal, updateJournal } from "../../lite/journal.mjs";
import { asPacket, useReviewArchive } from "./store";

const button = "focus-ring rounded-md border border-line px-3 py-2 text-sm font-semibold text-ink";
const packetUrl = id => `/review/packet/?id=${encodeURIComponent(id)}`;

export function JournalHistory() {
  const { reviews } = useReviewArchive();
  const [message, setMessage] = useState("");
  const fileInput = useRef(null);

  function download() {
    try {
      const url = URL.createObjectURL(new Blob([encode(readJournal(localStorage))], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = `ambrosia-lite-${new Date().toISOString().slice(0,10)}.json`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage("JSON download requested. Keep your backup private.");
    } catch (error) { setMessage(error.message); }
  }
  async function restore(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > maxBytes) throw new Error("Backup exceeds the 2 MiB limit.");
      const incoming = decode(await file.text());
      let added;
      updateJournal(localStorage, current => {
        const next = merge(current, incoming);
        added = next.length - current.length;
        return next;
      });
      window.dispatchEvent(new Event("journal-update"));
      setMessage(`Imported ${added} new review(s). Existing decisions kept.`);
    } catch (error) { setMessage(`${error.message} No changes were saved.`); }
  }
  return <HistoryPage localOnly>
    <Panel className="p-5"><SectionTitle eyebrow="On-device journal" title="Back up your journal" />
      <p className="my-4 text-sm text-ink/70">Clearing browser data removes these reviews. Export a copy to keep or move them.</p>
      <div className="lite-toolbar"><button className={button} disabled={!reviews.length} onClick={download}>Export JSON</button>
      <button className={button} onClick={() => fileInput.current.click()}>Import JSON</button><input ref={fileInput} hidden type="file" accept=".json,application/json" onChange={restore} /></div>
      <p className="mt-3 text-sm" role="status">{message}</p></Panel>
    <Link href="/history/example/" className="text-sm text-teal">Inspect the full decision archive design (read-only)</Link>
  </HistoryPage>;
}

export function LocalPacket({ id }) {
  const { reviews } = useReviewArchive();
  const [record, setRecord] = useState(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    try {
      const entry = readJournal(localStorage).find(r => r.id === id);
      if (!entry) throw new Error("This packet is not in this browser. Import its backup from Outcomes & Memory.");
      setRecord(entry);
    } catch (error) { setMessage(error.message); }
  }, [id]);
  function save(patch) {
    try {
      const next = updateJournal(localStorage, current => {
        const existing = current.find(r => r.id === id);
        if (!existing || existing.confidence !== record.confidence || JSON.stringify(existing.decision) !== JSON.stringify(record.decision)) {
          throw new Error("This review changed. Reload before saving.");
        }
        return current.map(r => r.id === id ? { ...r, ...patch } : r);
      });
      setRecord(next.find(r => r.id === id)); window.dispatchEvent(new Event("journal-update"));
      setMessage(patch.decision ? "Decision and reasoning saved." : "Confidence saved in this browser.");
    } catch (error) { setMessage(`${error.message} No changes were saved.`); }
  }
  if (!record) return <p role="status">{message || "Opening packet..."}</p>;
  return <><Workbench key={record.id} journal={{
    review: asPacket(record), reviews, rationale: record.decision?.rationale ?? "",
    hasConfidence: record.confidence !== undefined,
    onConfidenceChange: confidence => save({ confidence }),
    onDecision: (state, rationale) => save({ decision: { state, rationale } }),
    onSelectReview: key => location.assign(packetUrl(key)),
  }}/><p role="status" className="text-sm">{message}</p></>;
}
