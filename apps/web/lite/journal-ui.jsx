import { useCallback, useEffect, useRef, useState } from "react";
import Link from "./link";
import { Panel, SectionTitle } from "../src/components/ui";
import { Workbench } from "../src/components/workbench";
import { HistoryPage } from "../src/components/history-page";
import { decode, encode, journalSteps, maxBytes, merge, planJournalRun, readJournal, requireCurrentEntry, updateJournal, updateJournalEntry } from "../../lite/journal.mjs";
import { asPacket, newestFirst, useReviewArchive, withJournalWrite } from "./store";

const button = "focus-ring inline-flex min-h-11 items-center rounded-md border border-line px-3 py-2 text-sm font-semibold text-ink";

export function JournalHistory() {
  const { reviews, loading } = useReviewArchive();
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const fileInput = useRef(null);

  function download() {
    try {
      const url = URL.createObjectURL(new Blob([encode(readJournal(localStorage))], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = `ambrosia-lite-${new Date().toISOString().slice(0,10)}.json`;
      try { a.click(); } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
      setFailed(false);
      setMessage("JSON download requested. Keep your backup private.");
    } catch (error) { setFailed(true); setMessage(`Cannot export this journal: ${error.message}`); }
  }
  async function restore(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > maxBytes) throw new Error("Backup exceeds the 2 MiB limit.");
      const incoming = decode(await file.text());
      let added;
      await withJournalWrite(() => updateJournal(localStorage, current => {
        const next = merge(current, incoming);
        added = next.length - current.length;
        return next;
      }));
      window.dispatchEvent(new Event("journal-update"));
      setFailed(false);
      setMessage(`Imported ${added} new review(s). Existing decisions kept.`);
    } catch (error) { setFailed(true); setMessage(`${error.message} No changes were saved.`); }
  }
  return <HistoryPage localOnly>
    <Panel className="p-5"><SectionTitle eyebrow="On-device journal" title="Back up your journal" />
      <p className="my-4 text-sm text-ink/70">Clearing browser data removes these reviews. Export a copy to keep or move them.</p>
      <div id="journal-backup" className="lite-toolbar"><button className={button} disabled={!reviews.length} onClick={download}>Export JSON</button>
      <button className={`${button} disabled:opacity-50`} disabled={loading} onClick={() => fileInput.current.click()}>Import JSON</button><input ref={fileInput} hidden type="file" accept=".json,application/json" onChange={restore} /></div>
      <p className="mt-3 text-sm" role={failed ? "alert" : "status"}>{message}</p></Panel>
    <Link href="/history/example/" className="text-sm text-teal">Inspect the full decision archive design (read-only)</Link>
  </HistoryPage>;
}

function loadPacket(id, expected) {
  if (!id) throw new Error("No packet was selected. Open a saved review from Review Queue.");
  const reviews = readJournal(localStorage);
  const record = expected ? requireCurrentEntry(reviews, expected) : reviews.find(r => r.id === id);
  if (!record) throw new Error("This packet is not in this browser. Import its backup from Outcomes & Memory.");
  const others = reviews.filter(item => item.id !== id).sort(newestFirst);
  const previous = others.find(item => item.input.ticker.trim().toUpperCase() === record.input.ticker.trim().toUpperCase() && item.createdAt < record.createdAt);
  return { record, recent: others.slice(0, 4).map(asPacket), previous: previous && asPacket(previous) };
}

export function LocalPacket({ id }) {
  const [packet, setPacket] = useState(null);
  const record = packet?.record;
  const [message, setMessage] = useState("");
  const [errorKind, setErrorKind] = useState(null);
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const writing = useRef(false);

  useEffect(() => {
    try { setPacket(loadPacket(id)); }
    catch (error) { setMessage(error.message); setErrorKind("journal"); }
  }, [id]);

  const checkCurrent = useCallback(() => {
    try { setPacket(loadPacket(id, record)); return true; }
    catch (error) { setMessage(error.message); setErrorKind("journal"); return false; }
  }, [id, record]);

  useEffect(() => {
    if (!record) return;
    window.addEventListener("storage", checkCurrent);
    window.addEventListener("pageshow", checkCurrent);
    return () => {
      window.removeEventListener("storage", checkCurrent);
      window.removeEventListener("pageshow", checkCurrent);
    };
  }, [checkCurrent, record]);

  async function save(patch, feedback) {
    if (writing.current) return false;
    writing.current = true;
    setSaving(true);
    try {
      const next = await withJournalWrite(() => {
        if (new URLSearchParams(location.search).get("id") !== record.id) {
          throw new Error("The selected packet changed. Reopen the review to continue.");
        }
        return updateJournalEntry(localStorage, record, patch);
      });
      setPacket(current => ({ ...current, record: next })); window.dispatchEvent(new Event("journal-update"));
      setErrorKind(null);
      const reopened = next.checkpoint !== record.checkpoint && !patch.checkpoint;
      setMessage(feedback + (reopened ? patch.challenge
        ? " Recheck risk and prepare follow-up again. Saved human judgments were kept."
        : " Prepare the revisit plan and report again for this change." : ""));
      return true;
    } catch (error) {
      setMessage(`${error.message} No changes were saved. Your unsaved input is still here.`);
      setErrorKind("journal");
      return false;
    } finally {
      writing.current = false;
      setSaving(false);
    }
  }
  function reload() {
    try {
      setPacket(loadPacket(id)); setRevision(value => value + 1);
      setErrorKind(null); setMessage("Saved packet reloaded.");
      return true;
    } catch (error) { setErrorKind("journal"); setMessage(error.message); return false; }
  }
  function download(exportReport, prepared = false) {
    if (!prepared && !checkCurrent()) return false;
    try {
      exportReport();
      setErrorKind(null);
      setMessage(`${prepared ? "Report preparation saved. " : ""}Local Markdown download requested for the saved packet. This is not a verified server report.`);
      return true;
    } catch (error) {
      setErrorKind("download");
      setMessage(`${prepared ? "Report preparation was saved. " : ""}The download could not be requested: ${error.message} Retry the download; saved progress is unchanged.`);
      return false;
    }
  }
  if (!record) return <Panel className="mx-auto max-w-3xl p-5">
    <h1 className="text-2xl font-semibold">{errorKind ? "Open a saved review" : "Opening packet"}</h1>
    <p role={errorKind ? "alert" : "status"} className="my-4 break-words text-sm">{message || "Reading this browser's journal..."}</p>
    <p className="mb-4 text-sm text-slate-300">Packets belong to this browser and site. Signing in does not restore or sync them.</p>
    <div className="flex flex-wrap gap-3">
      <Link className={button} href="/review/">Open Review Queue</Link>
      <Link className={button} href="/history/#journal-backup">Import JSON backup</Link>
      <Link className={button} href="/review/new/">Start a new review</Link>
    </div>
  </Panel>;
  const review = asPacket(record);
  const steps = journalSteps(record, review);
  const pursueBlock = review.validation.status === "specified" ? null : "Validation was refused. A specified protocol is required for Pursue.";
  async function run(guided, exportReport) {
    const { through, gate } = planJournalRun(steps, guided);
    const feedback = [through && `${through.label} prepared locally.`, gate?.manualGate].filter(Boolean).join(" ");
    if (through) {
      if (!await save({ checkpoint: through.id }, feedback)) return { ok: false };
      if (through.id === "report" && !download(exportReport, true)) return { ok: false };
    } else {
      if (!checkCurrent()) return { ok: false };
      setErrorKind(null);
      setMessage(feedback || "All local checkpoints are complete. You can still inspect the packet or download its report.");
    }
    return { ok: true, checkpoint: through?.id, gate: gate?.id };
  }
  return <Workbench key={`${record.id}:${revision}`} journal={{
    review, steps, message, errorKind, saving, pursueBlock, onRun: run, onExport: download, onReload: reload,
    recent: packet.recent, previous: packet.previous,
    rationale: record.decision?.rationale ?? "",
    hasConfidence: record.confidence !== undefined,
    onChallengeChange: challenge => save({ challenge }, "Challenge saved in this browser."),
    onConfidenceChange: confidence => save({ confidence }, "Confidence saved in this browser."),
    onDecision: async (state, rationale) => {
      if (state === "pursue" && pursueBlock) {
        setErrorKind("journal"); setMessage(pursueBlock);
        return false;
      }
      return save({ decision: { state, rationale } }, "Decision and reasoning saved.");
    },
  }}/>;
}
