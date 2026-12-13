"use client";

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import Head from "next/head";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Download, Pencil } from "lucide-react";
import { dailySymbols } from "@/lib/daily-market";
import { observationLabel, type JournalChallenge, type JournalPacket } from "@/lib/journal-evidence";
import type { DecisionState, TradeReview } from "@/lib/types";
import { Badge, Panel, SectionTitle, cn } from "./ui";

type CheckpointId = "intake" | "market" | "agents" | "risk" | "confidence" | "decision" | "outcome" | "report";
type Phase = "understand" | "challenge" | "risk" | "decide" | "follow-up";
type Checkpoint = {
  id: CheckpointId;
  label: string;
  done: boolean;
  detail: string;
  actionLabel: string;
  manualGate?: string;
};

export type JournalWorkbench = {
  review: JournalPacket;
  recent: TradeReview[];
  previous?: TradeReview;
  rationale: string;
  hasConfidence: boolean;
  steps: Checkpoint[];
  message: string;
  errorKind: "journal" | "download" | null;
  saving: boolean;
  pursueBlock: string | null;
  onRun: (guided: boolean, exportReport: () => void) => Promise<{ ok: boolean; checkpoint?: CheckpointId; gate?: "confidence" | "decision" }>;
  onExport: (exportReport: () => void) => boolean;
  onReload: () => boolean;
  onChallengeChange: (challenge: JournalChallenge) => Promise<boolean>;
  onDecision: (state: DecisionState, rationale: string) => Promise<boolean>;
  onConfidenceChange: (confidence: number) => Promise<boolean>;
};

const phases: Array<{ id: Phase; label: string; title: string; next?: string }> = [
  { id: "understand", label: "Understand", title: "Understand the thesis and sources", next: "Continue to challenge" },
  { id: "challenge", label: "Challenge", title: "Challenge the thesis", next: "Continue to risk checks" },
  { id: "risk", label: "Check risks", title: "Inspect validation and risk", next: "Continue to decision" },
  { id: "decide", label: "Decide", title: "Review and record a decision", next: "Continue to follow-up" },
  { id: "follow-up", label: "Follow up", title: "Plan the revisit and keep a record" },
];
const phaseForCheckpoint: Record<CheckpointId, Phase> = {
  intake: "understand", market: "understand", agents: "challenge", risk: "risk",
  confidence: "decide", decision: "decide", outcome: "follow-up", report: "follow-up",
};
const dispositions: Array<{ value: DecisionState; label: string }> = [
  { value: "pursue", label: "Pursue further research" },
  { value: "watch", label: "Watch" },
  { value: "reject", label: "Reject" },
  { value: "needs_more_data", label: "Needs more data" },
];
const button = "focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-slate-500 px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50";
const primary = `${button} border-teal bg-teal text-fog hover:bg-teal/90`;
const secondary = `${button} bg-fog text-ink hover:border-teal`;
const textAction = "focus-ring inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-teal underline underline-offset-4";
const field = "focus-ring min-h-11 rounded-md border border-slate-500 bg-fog px-3 py-2 text-ink";

function checkpointStatus(step: Checkpoint) {
  if (step.done) return step.manualGate ? "Recorded" : "Prepared";
  return step.manualGate ? "Human input needed" : "Not prepared";
}

export function JournalReview({ journal, downloadReport }: {
  journal: JournalWorkbench;
  downloadReport: (draft: boolean) => void;
}) {
  const { review, steps, saving, pursueBlock, errorKind } = journal;
  const nextStep = steps.find(step => !step.done);
  const initialPhase = useRef<Phase>(review.decisionState ? "decide" : nextStep ? phaseForCheckpoint[nextStep.id] : "follow-up");
  const [phase, setPhase] = useState(initialPhase.current);
  const [showProgress, setShowProgress] = useState(false);
  const [navigationMessage, setNavigationMessage] = useState("");
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<JournalChallenge | null>(null);
  const [challengeError, setChallengeError] = useState<keyof JournalChallenge | null>(null);
  const [confidence, setConfidence] = useState(String(review.confidence));
  const [confidenceEdited, setConfidenceEdited] = useState(false);
  const [confidenceError, setConfidenceError] = useState("");
  const [decision, setDecision] = useState<DecisionState | "">(review.decisionState ?? "");
  const [rationale, setRationale] = useState(journal.rationale);
  const [decisionError, setDecisionError] = useState<{ field: "disposition" | "rationale"; message: string } | null>(null);
  const [editingDecision, setEditingDecision] = useState(!review.decisionState);
  const executing = useRef(false);
  const phaseIndex = phases.findIndex(item => item.id === phase);
  const currentPhase = phases[phaseIndex];
  const confidenceValue = Number(confidence);
  const validConfidence = confidence.trim() !== "" && Number.isInteger(confidenceValue) && confidenceValue >= 0 && confidenceValue <= 100;
  const confidenceDirty = confidenceEdited && (!journal.hasConfidence || confidenceValue !== review.confidence || !validConfidence);
  const challengeDirty = challenge !== null &&
    (challenge.strongestCritique !== review.strongestCritique || challenge.disconfirmingTest !== review.disconfirmingTest);
  const decisionDirty = confidenceDirty || rationale !== journal.rationale || decision !== (review.decisionState ?? "");
  const dirty = challengeDirty || decisionDirty;
  const preparedReport = steps.some(step => step.id === "report" && step.done);
  const preparedRevisit = steps.some(step => step.id === "outcome" && step.done);
  const prerequisites = steps.filter(step => !step.done && phaseForCheckpoint[step.id] !== "follow-up");
  const pendingReview = prerequisites.filter(step => step.id !== "decision");
  const missingSource = review.sources.some(source => source.sourceType === "missing_source");
  const recorded = review.decisionState && !editingDecision;
  const recordedLabel = dispositions.find(item => item.value === review.decisionState)?.label;
  const needsConfidence = !journal.hasConfidence || confidenceDirty;
  const stepLabel = `Step ${phaseIndex + 1} of ${phases.length}`;
  const completed = steps.filter(step => step.done).length;
  const confidenceLabel = journal.hasConfidence ? `${review.confidence}%` : "Not set";
  const marketHref = `/markets/${encodeURIComponent(review.ticker.toUpperCase())}`;

  useEffect(() => {
    function readStep(focus: boolean) {
      const requested = new URLSearchParams(window.location.search).get("step") ?? (focus ? window.history.state?.journalView : null);
      const matched = phases.find(item => item.id === requested);
      setPhase(matched?.id ?? initialPhase.current);
      setShowProgress(false);
      setNavigationMessage(requested && !matched ? "Unknown review step. Showing the saved review's resume point; no progress was changed." : "");
      if (focus) setFocusTarget("journal-stage-heading");
    }
    readStep(false);
    const onPopState = () => readStep(true);
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [review.id]);

  useEffect(() => {
    if (!focusTarget) return;
    const target = document.getElementById(focusTarget);
    target?.focus();
    if (focusTarget === "journal-stage-heading" || focusTarget === "journal-disposition") target?.scrollIntoView({ block: "start" });
    setFocusTarget(null);
  }, [focusTarget, phase, editingDecision]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function navigate(next: Phase, target = "journal-stage-heading", fromRun = false) {
    const url = new URL(window.location.href);
    if (fromRun) {
      // Pause on the output now, but resume from the saved checkpoints on a fresh load.
      url.searchParams.delete("step");
      window.history.replaceState({ journalView: next }, "", url);
    } else if (next !== phase) {
      url.searchParams.set("step", next);
      window.history.pushState({ journalView: next }, "", url);
    }
    setShowProgress(false);
    setNavigationMessage("");
    setPhase(next);
    setFocusTarget(target);
  }

  async function run(event: MouseEvent<HTMLButtonElement>, guided: boolean) {
    if (event.detail > 1 || saving || executing.current) return;
    const startingView = window.location.href;
    executing.current = true;
    try {
      const result = await journal.onRun(guided, () => downloadReport(false));
      if (startingView !== window.location.href) return;
      if (!result.ok) { setFocusTarget("journal-feedback"); return; }
      if (result.gate) {
        if (result.gate === "decision") setEditingDecision(true);
        const target = result.gate === "decision" && !decision ? "journal-disposition" : `journal-${result.gate}`;
        navigate("decide", target, true);
      } else if (result.checkpoint) navigate(phaseForCheckpoint[result.checkpoint], "journal-stage-heading", true);
    } finally { executing.current = false; }
  }

  function exportReport(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail > 1 || saving) return;
    journal.onExport(() => downloadReport(!preparedReport));
    setFocusTarget("journal-feedback");
  }

  function reload() {
    if (dirty && !window.confirm("Discard unsaved changes and reload the saved packet?")) return;
    if (!journal.onReload()) setFocusTarget("journal-feedback");
  }

  function editChallenge() {
    setChallenge(challenge ?? { strongestCritique: review.strongestCritique, disconfirmingTest: review.disconfirmingTest });
    navigate("challenge", "journal-strongestCritique");
  }

  async function saveChallenge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !challenge) return;
    for (const key of ["strongestCritique", "disconfirmingTest"] as const) {
      if (!challenge[key].trim() || challenge[key].length > 2000) {
        setChallengeError(key);
        setFocusTarget(`journal-${key}`);
        return;
      }
    }
    setChallengeError(null);
    if (await journal.onChallengeChange({
      strongestCritique: challenge.strongestCritique.trim(), disconfirmingTest: challenge.disconfirmingTest.trim(),
    })) {
      setChallenge(null);
      setFocusTarget("journal-edit-challenge");
    } else setFocusTarget("journal-feedback");
  }

  function cancelChallenge() {
    if (challengeDirty && !window.confirm("Discard unsaved changes to the challenge?")) return;
    setChallenge(null);
    setChallengeError(null);
    setFocusTarget("journal-edit-challenge");
  }

  function resetConfidence() {
    setConfidence(String(review.confidence));
    setConfidenceEdited(false);
    setConfidenceError("");
  }

  async function saveConfidence(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!validConfidence) {
      setConfidenceError("Enter a whole percentage from 0 to 100.");
      setFocusTarget("journal-confidence-number");
      return;
    }
    setConfidenceError("");
    if (await journal.onConfidenceChange(confidenceValue)) {
      setConfidenceEdited(false);
      setFocusTarget(recorded ? "journal-saved-decision" : "journal-confidence");
    } else setFocusTarget("journal-feedback");
  }

  async function saveDecision(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (challengeDirty) { editChallenge(); return; }
    if (confidenceDirty) {
      setConfidenceError("Save or discard your confidence edit before recording the decision.");
      setFocusTarget("journal-confidence-number");
      return;
    }
    if (!decision || (decision === "pursue" && pursueBlock)) {
      setDecisionError({ field: "disposition", message: decision && pursueBlock ? pursueBlock : "Choose a disposition before recording your decision." });
      setFocusTarget("journal-disposition");
      return;
    }
    if (!rationale.trim() || rationale.length > 2000) {
      setDecisionError({ field: "rationale", message: "Add a reason before recording your decision (up to 2000 characters)." });
      setFocusTarget("journal-decision");
      return;
    }
    setDecisionError(null);
    if (await journal.onDecision(decision, rationale.trim())) {
      setRationale(rationale.trim());
      setEditingDecision(false);
      setFocusTarget("journal-saved-decision");
    } else setFocusTarget("journal-feedback");
  }

  function cancelEdit() {
    if (decisionDirty && !window.confirm("Discard unsaved edits to this decision and confidence?")) return;
    resetConfidence();
    setDecision(review.decisionState ?? "");
    setRationale(journal.rationale);
    setDecisionError(null);
    setEditingDecision(false);
    setFocusTarget("journal-saved-decision");
  }

  return <article aria-labelledby="journal-title" className="journal-review mx-auto max-w-[1500px] space-y-3 pb-8 text-ink xl:space-y-4"
    onKeyDown={event => {
      if (event.repeat && event.key === "Enter" && event.target instanceof HTMLButtonElement) event.preventDefault();
    }}>
    <Head><title>{`${stepLabel}: ${currentPhase.label} | ${review.title} | Ambrosia Lite`}</title></Head>
    <header className="panel rounded-lg px-3 pb-3 sm:px-5 sm:pb-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Link className={cn(textAction, "text-xs")} href="/review/"><ArrowLeft aria-hidden className="h-4 w-4" />Back to Review Queue</Link>
        <div className="flex flex-wrap gap-2">
          <div className="hidden gap-2 xl:flex">
            <Badge tone="info">{review.schemaVersion}</Badge>
            <Badge>{review.workflowVersion}</Badge>
            <Badge tone={review.decisionState ? "good" : "warn"}>{recordedLabel ?? "Decision pending"}</Badge>
          </div>
          <Badge tone={errorKind ? "bad" : dirty ? "warn" : "neutral"}>
            {saving ? "Saving..." : dirty ? "Unsaved changes" : errorKind ? "Action failed" : "Saved in this browser"}
          </Badge>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <p className="hidden text-xs font-semibold uppercase tracking-wide text-teal xl:block">Pre-trade adversarial review</p>
          <h1 id="journal-title" className="text-xl font-semibold sm:text-2xl">{review.title}</h1>
          <p className="mt-1 text-xs text-slate-300 sm:text-sm">Local prompts only. No live analysis or orders.</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link className={cn(textAction, "text-xs min-[370px]:basis-full sm:basis-auto")} href={marketHref}>Open {review.ticker} intelligence</Link>
          <button type="button" className={cn(secondary, "text-xs")} onClick={() => navigate("decide")}>Review decision</button>
          <button type="button" className={cn(secondary, "text-xs")} disabled={saving} onClick={exportReport} aria-describedby="journal-export-help">
            <Download aria-hidden className="h-4 w-4" />{preparedReport ? "Download local report" : "Download current draft"}
          </button>
          <span id="journal-export-help" className="sr-only">Export saved values as Markdown without advancing any checkpoints.</span>
        </div>
      </div>
    </header>

    <dl aria-label="Packet overview" className="hidden grid-cols-6 gap-2 xl:grid">
      <Metric label="Checkpoints" value={`${completed} / ${steps.length}`} />
      <Metric label="Source" value={missingSource ? "Missing" : review.observation ? "Recorded close" : "Unverified pointer"} />
      <Metric label="Challenge" value={review.challengeSaved ? "Saved edits" : "Local prompts"} />
      <Metric label="Validation" value={pursueBlock ? "Refused" : "Not tested"} />
      <Metric label="Human confidence" value={confidenceLabel} />
      <Metric label={preparedRevisit ? "Planned revisit" : "Proposed revisit"} value={review.followUpDate} />
    </dl>

    <section aria-label="Local runbook" className="panel space-y-3 rounded-lg p-3 sm:p-4">
      <div className="grid items-center gap-2 md:grid-cols-[1fr_auto]">
        <div>
          <h2 className="hidden text-xs font-semibold uppercase tracking-wide text-teal sm:block">Demo runbook</h2>
          <p id="journal-next" className="text-sm font-semibold">
            {nextStep ? `Next: ${nextStep.actionLabel}` : "Runbook complete. All local checkpoints are prepared or recorded."}
          </p>
          <p id="journal-run-help" className="mt-1 text-xs leading-5 text-slate-300">
            {nextStep ? "Next prepares one check. Guided stops at human input. Both save locally and request a download at Report."
              : "Inspect evidence or download the local report. No investment outcome was measured."}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 md:flex">
          <button type="button" className={primary} disabled={saving || !nextStep}
            onClick={event => run(event, false)} aria-describedby="journal-next journal-run-help">Run next checkpoint</button>
          <button type="button" className={secondary} disabled={saving || !nextStep}
            onClick={event => run(event, true)} aria-describedby="journal-next journal-run-help">Run guided demo</button>
        </div>
      </div>
      {dirty && <p className="text-sm text-amber">Runs and exports use saved values only. Unsaved edits stay here until you leave or reload.</p>}
      {(journal.message || saving) && <div>
        <p id="journal-feedback" tabIndex={-1} role={errorKind && !saving ? "alert" : "status"}
          className={cn("focus-ring rounded-md border p-3 text-sm", errorKind && !saving ? "border-coral text-coral" : "border-teal/40 text-ink")}>
          {saving ? "Saving local changes..." : journal.message}
        </p>
        {errorKind === "journal" && <button type="button" className={`${secondary} mt-2`} disabled={saving} onClick={reload}>Reload saved packet</button>}
        {errorKind === "download" && <button type="button" className={`${secondary} mt-2`} disabled={saving} onClick={exportReport}>Retry download</button>}
      </div>}
      <CheckpointCards steps={steps} nextStep={nextStep} completed={completed} navigate={navigate} />
    </section>

    <div>
      <button type="button" className={`${secondary} w-full justify-between sm:hidden`} aria-controls="journal-progress"
        aria-expanded={showProgress} onClick={() => setShowProgress(value => !value)}>
        {stepLabel}: {currentPhase.label}
        <ChevronDown aria-hidden className={cn("h-4 w-4", showProgress && "rotate-180")} />
      </button>
      <ol id="journal-progress" aria-label="Review progress"
        className={cn("gap-2 sm:grid sm:grid-cols-5", showProgress ? "mt-2 grid sm:mt-0" : "hidden")}>
        {phases.map((item, index) => {
          const done = !steps.some(step => phaseForCheckpoint[step.id] === item.id && !step.done);
          const active = phase === item.id;
          return <li key={item.id} className="min-w-0">
            <button type="button" aria-current={active ? "step" : undefined} onClick={() => navigate(item.id)}
              className={cn("focus-ring flex h-full min-h-11 w-full items-center gap-2 rounded-md border p-2 text-left text-sm hover:border-teal md:px-3",
                active ? "border-teal bg-teal/10" : "border-line bg-paper")}>
              <span aria-hidden className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                active ? "bg-teal text-fog" : "bg-fog text-ink")}>{done ? <Check className="h-4 w-4" /> : index + 1}</span>
              <span>
                <span className="block font-semibold">{item.label}</span>
                <span className="block text-xs text-slate-300">{done ? "Complete" : "Incomplete"}</span>
              </span>
            </button>
          </li>;
        })}
      </ol>
    </div>
    {navigationMessage && <p role="status" className="text-sm text-amber">{navigationMessage}</p>}

    <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(260px,0.9fr)_minmax(360px,1.35fr)_minmax(280px,0.85fr)]">
      <div className="hidden space-y-4 xl:block">
        <Panel className="space-y-4 p-5">
          <SectionTitle eyebrow="Left context" title="Thesis and sources" />
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-300">Original thesis</h3>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6">{review.thesis}</p>
          </div>
          <dl className="grid grid-cols-2 gap-2">
            <Metric label="Ticker" value={review.ticker} />
            <Metric label="Asset" value={review.assetClass} />
            <Metric label="Horizon" value={review.timeHorizon} />
            <Metric label="Expression" value={review.intendedExpression} />
          </dl>
          <ClaimMap review={review} />
        </Panel>
        <Panel className="space-y-3 p-5">
          <SectionTitle eyebrow="Source context" title="Evidence pointers" />
          <SourceEvidence review={review} />
        </Panel>
        <RecentPackets reviews={journal.recent} />
      </div>
      <div className="min-w-0 space-y-4">
        <section id="journal-task" aria-labelledby="journal-stage-heading" className="panel rounded-lg p-4 sm:p-5">
          <h2 id="journal-stage-heading" tabIndex={-1} className="focus-ring mb-4 text-xl font-semibold">
            <span className="sr-only mb-1 text-xs tracking-wide text-teal sm:not-sr-only sm:block">{stepLabel} </span>
            {phase === "decide" && recorded ? "Review your saved decision" : currentPhase.title}
          </h2>

          <div className="space-y-5">
            {phase === "understand" && <>
              <div className="xl:hidden"><ThesisEvidence review={review} /></div>
              <div className="hidden space-y-4 xl:block">
                <p className="text-sm text-slate-300">{missingSource ? "No source supplied. Evidence is missing."
                  : "Check the source date and the claim it supports. Does the evidence rule out this alternative explanation?"}</p>
                <ChallengeEvidence journal={journal} onEdit={editChallenge} editing={Boolean(challenge)} />
              </div>
            </>}
            {phase === "challenge" && <>
              <div className="xl:hidden"><ContextThesis review={review} /></div>
              {challenge ? <form className="space-y-4" onSubmit={saveChallenge} noValidate>
                <p className="text-sm text-slate-300">Save both fields for this packet only. Changes reopen risk checks and follow-up. Confidence and your decision are kept.</p>
                {!review.challengeSaved && <p className="text-xs text-amber">Reload older Lite tabs before saving. Versions without this editor can drop saved challenges when they write to the journal.</p>}
                {(["strongestCritique", "disconfirmingTest"] as const).map(key => <div key={key}>
                  <label className="block font-semibold" htmlFor={`journal-${key}`}>{key === "strongestCritique" ? "Strongest critique" : "Disconfirming test"}</label>
                  <textarea id={`journal-${key}`} value={challenge[key]} rows={5} maxLength={2000} required readOnly={saving}
                    onChange={event => { setChallenge({ ...challenge, [key]: event.target.value }); setChallengeError(null); }}
                    aria-invalid={challengeError === key} aria-describedby={challengeError === key ? "journal-challenge-error" : undefined}
                    className={`${field} mt-2 block w-full text-sm leading-6`} />
                  {challengeError === key && <p role="alert" id="journal-challenge-error" className="mt-1 text-sm text-coral">Enter a non-empty response (up to 2000 characters).</p>}
                </div>)}
                <div className="flex flex-wrap gap-2">
                  <button type="submit" className={primary} disabled={saving}>Save challenge</button>
                  <button type="button" className={secondary} disabled={saving} onClick={cancelChallenge}>Cancel challenge edit</button>
                </div>
              </form> : <ChallengeEvidence journal={journal} onEdit={editChallenge} />}
              <div className="xl:hidden"><SourceEvidence review={review} /></div>
            </>}
            {phase === "risk" && <RiskEvidence review={review} inTask />}
            {phase === "decide" && <>
              {challengeDirty && <div className="rounded-md border border-amber/50 p-3 text-sm text-amber">
                <p>Save or discard the pending challenge before recording a decision.</p>
                <button type="button" className={textAction} onClick={editChallenge}>Resume challenge edit</button>
              </div>}
              {recorded ? <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 id="journal-saved-decision" tabIndex={-1} className="focus-ring text-lg font-semibold">Recorded decision: {recordedLabel}</h3>
                  <button type="button" className={secondary} onClick={() => { setEditingDecision(true); setFocusTarget("journal-confidence"); }}>Edit decision</button>
                </div>
                <p className="whitespace-pre-wrap">{journal.rationale}</p>
                <p className="text-sm"><strong>Human confidence: </strong>{confidenceLabel}</p>
                {pendingReview.length > 0 && <p className="text-sm text-amber">Outstanding checks: {pendingReview.map(step => step.label).join(", ")}. This is an interim decision, not a completed review.</p>}
                {missingSource && <p className="text-sm text-amber">No source supplied. Evidence is missing.</p>}
                {pursueBlock && <p className="text-sm text-amber">{pursueBlock}</p>}
                <p><strong>{preparedRevisit ? "Planned" : "Proposed"} revisit: </strong>{review.followUpDate}. This is a plan, not an observed outcome.</p>
                <p className="whitespace-pre-wrap text-sm"><strong>Strongest critique: </strong>{review.strongestCritique}</p>
                <p className="whitespace-pre-wrap text-sm"><strong>Reconsider this test: </strong>{review.disconfirmingTest}</p>
                <p className="text-xs text-slate-300">{review.challengeSaved ? "Current saved challenge. Recheck your reasoning if the challenge has changed." : "Suggested local prompts, not verified findings."}</p>
              </div> : <section className="space-y-2 text-sm leading-5" aria-label="Decision evidence summary">
                <h3 className="font-semibold">Check the evidence before deciding</h3>
                <p className="whitespace-pre-wrap xl:hidden"><strong>Thesis: </strong>{review.thesis}</p>
                <p className="text-slate-300 xl:hidden">{review.ticker} | {review.timeHorizon} | {review.intendedExpression}</p>
                {missingSource ? <p className="text-amber">No source supplied. Evidence is missing.</p>
                  : <p><strong>Unverified source: </strong>{review.observation ? `${observationLabel(review.observation)}. Not refreshed.` : review.sources.map(source => source.title).join("; ")}</p>}
                <p className="whitespace-pre-wrap"><strong>{review.challengeSaved ? "Saved critique" : "Suggested critique"}: </strong>{review.strongestCritique}</p>
                <p className="whitespace-pre-wrap"><strong>Disconfirming test: </strong>{review.disconfirmingTest}</p>
                <p className={cn(pursueBlock && "text-amber")}><strong>Validation {pursueBlock ? "refused" : "not tested"}. </strong>{review.validation.refusalReason}</p>
                <p><strong>Unresolved risks: </strong>{review.tradeability.map(item => item.topic).join(", ")}, costs and slippage.</p>
                <div className="flex flex-wrap gap-x-3">
                  <button type="button" className={cn(textAction, "text-xs")} onClick={() => navigate("understand")}>Inspect thesis</button>
                  <button type="button" className={cn(textAction, "text-xs")} onClick={() => navigate("challenge")}>Inspect challenge</button>
                  <button type="button" className={cn(textAction, "text-xs")} onClick={() => navigate("risk")}>Inspect risks</button>
                </div>
              </section>}

              {(!recorded || !journal.hasConfidence) && <form onSubmit={saveConfidence} noValidate className="space-y-3 rounded-md border border-line bg-fog p-4">
                <h3 className="font-semibold">Human confidence</h3>
                <div id="journal-confidence-help" className="space-y-3 text-sm text-slate-300">
                  <p>Saved assessment: {journal.hasConfidence ? `${review.confidence}% (human)` : "Not set"}. This is not a model-derived score.</p>
                  {needsConfidence && validConfidence && <p>{confidenceEdited
                    ? `Current input: ${confidenceValue}% (not saved).`
                    : "50% is only an input default. It is not recorded until you explicitly save it."}</p>}
                </div>
                <label htmlFor="journal-confidence" className="block text-sm font-semibold">Confidence</label>
                <input id="journal-confidence" type="range" min="0" max="100" step="1"
                  disabled={saving} aria-describedby="journal-confidence-help"
                  value={validConfidence ? confidenceValue : review.confidence}
                  aria-valuetext={`${validConfidence ? confidenceValue : review.confidence}%${needsConfidence ? " (not saved)" : " (human)"}`}
                  onChange={event => { setConfidence(event.target.value); setConfidenceEdited(true); setConfidenceError(""); }}
                  className="focus-ring min-h-11 w-full accent-teal" />
                <div className="flex flex-wrap items-end gap-3">
                  <label className="text-sm font-semibold" htmlFor="journal-confidence-number">Confidence percentage
                    <input id="journal-confidence-number" type="number" min="0" max="100" step="1" value={confidence} readOnly={saving}
                      aria-invalid={Boolean(confidenceError)} aria-describedby={`journal-confidence-help${confidenceError ? " journal-confidence-error" : ""}`}
                      onChange={event => { setConfidence(event.target.value); setConfidenceEdited(true); setConfidenceError(""); }}
                      className={`${field} mt-1 block w-28`} />
                  </label>
                  <button type="submit" className={needsConfidence ? primary : secondary} disabled={saving || !needsConfidence}>Save confidence</button>
                  {confidenceDirty && <button type="button" className={textAction} disabled={saving} onClick={resetConfidence}>Discard confidence edit</button>}
                </div>
                {confidenceError && <p id="journal-confidence-error" role="alert" className="text-sm text-coral">{confidenceError}</p>}
              </form>}

              {!recorded && <form onSubmit={saveDecision} noValidate className="space-y-4">
                <fieldset id="journal-disposition" tabIndex={-1} disabled={saving} className="focus-ring min-w-0 space-y-3"
                  aria-invalid={decisionError?.field === "disposition"}
                  aria-describedby={`journal-decision-help${decisionError?.field === "disposition" ? " journal-disposition-error" : ""}`}>
                  <legend className="text-lg font-semibold">Human decision</legend>
                  <p id="journal-decision-help" className="text-sm text-slate-300">Selecting a disposition does not save it. Rejecting or deferring can be the right result.</p>
                  {pursueBlock && <div id="journal-pursue-block" className="rounded-md border border-amber/50 p-3 text-sm text-amber">
                    <p className="font-semibold">Pursue is blocked</p>
                    <p className="mt-1">{pursueBlock}</p>
                    <p className="mt-2">Watch, Reject, and Needs more data remain available.</p>
                  </div>}
                  <div className="grid gap-2 sm:grid-cols-2">{dispositions.map(item => <label key={item.value}
                    className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-md border p-3 text-sm", decision === item.value ? "border-teal bg-teal/10" : "border-slate-500")}>
                    <input type="radio" name="journal-disposition" value={item.value} checked={decision === item.value} required
                      disabled={item.value === "pursue" && Boolean(pursueBlock)}
                      aria-describedby={item.value === "pursue" && pursueBlock ? "journal-pursue-block" : undefined}
                      onChange={() => { setDecision(item.value); setDecisionError(null); }} className="focus-ring h-5 w-5 shrink-0 accent-teal" />
                    {item.label}
                  </label>)}</div>
                  {decisionError?.field === "disposition" && <p id="journal-disposition-error" role="alert" className="text-sm text-coral">{decisionError.message}</p>}
                </fieldset>
                <label htmlFor="journal-decision" className="block font-semibold">Reasoning
                  <textarea id="journal-decision" maxLength={2000} rows={5} value={rationale} required readOnly={saving}
                    aria-invalid={decisionError?.field === "rationale"} aria-describedby={`journal-reason-help${decisionError?.field === "rationale" ? " journal-reason-error" : ""}`}
                    onChange={event => { setRationale(event.target.value); setDecisionError(null); }}
                    className={`${field} mt-2 block w-full font-normal`} />
                </label>
                <p id="journal-reason-help" className="text-sm text-slate-300">Explain your decision, including unresolved evidence. {rationale.length}/2000 characters. Reasoning is required for every disposition.</p>
                {decisionError?.field === "rationale" && <p id="journal-reason-error" role="alert" className="text-sm text-coral">{decisionError.message}</p>}
                <p id="journal-unresolved" className="text-sm text-amber">
                  <strong>Before recording: </strong>{missingSource ? "Evidence is missing." : "Source pointers remain unverified."} {pursueBlock && "Validation was refused. "}
                  {review.tradeability.filter(item => item.severity === "high").map(item => item.question).join(" ")}
                </p>
                {pendingReview.length > 0 && <p id="journal-interim" className="text-sm text-amber">
                  Still missing: {pendingReview.map(step => step.label).join(", ")}. An interim decision leaves these checks open. Complete them before preparing follow-up.
                </p>}
                <p className="text-sm text-slate-300">Recording saves in this browser only. This does not place an order. Reloading discards unsaved edits.</p>
                <div className="flex flex-wrap gap-3">
                  <button type="submit" disabled={saving || challengeDirty} className={pendingReview.length || needsConfidence ? secondary : primary}
                    aria-describedby={pendingReview.length ? "journal-unresolved journal-interim" : "journal-unresolved"}>
                    {pendingReview.length ? "Record an interim decision" : "Record decision"}
                  </button>
                  {review.decisionState && <button type="button" className={secondary} disabled={saving} onClick={cancelEdit}>Cancel edit</button>}
                </div>
              </form>}
            </>}
            {phase === "follow-up" && <>
              {review.decisionState && <div className="space-y-2">
                <h3 className="font-semibold">Saved decision: {recordedLabel}</h3>
                <p className="whitespace-pre-wrap">{journal.rationale}</p>
                <p className="text-sm text-slate-300">Human confidence: {confidenceLabel}</p>
              </div>}
              <h3 className="font-semibold">{preparedRevisit ? "Revisit plan prepared" : "Revisit plan not prepared"}</h3>
              <p>{preparedRevisit ? "Planned revisit" : "Proposed revisit"}: <strong>{review.followUpDate}</strong> (seven days after this review was created).</p>
              <p>No reminder is scheduled and no realized outcome or return has been recorded.</p>
              <p><strong>Reconsider this test: </strong>{review.disconfirmingTest}</p>
              {prerequisites.length > 0 && <p className="text-amber">
                Before preparing follow-up, complete: {prerequisites.map(step => step.label).join(", ")}.
              </p>}
              <div className="flex flex-wrap gap-3">
                {preparedRevisit && !preparedReport
                  ? <button type="button" className={primary} disabled={saving} onClick={event => run(event, false)}>
                    <Download aria-hidden className="h-4 w-4" />Download local report
                  </button>
                  : <button type="button" className={secondary} disabled={saving} onClick={exportReport}>{preparedReport ? "Download report again" : "Export saved draft"}</button>}
                <Link href="/history/#journal-backup" className={secondary}>Back up or restore JSON</Link>
              </div>
              {preparedRevisit && !preparedReport && <p className="text-sm">Download local report saves the Report checkpoint first. To export without advancing, use Download current draft at the top.</p>}
              <p className="text-sm text-slate-300">Markdown is a readable, unverified report. JSON is the restorable journal backup. Downloading either does not record an observed outcome.</p>
            </>}
          </div>

          <nav aria-label="Review step navigation" className="mt-6 flex flex-wrap justify-between gap-3 border-t border-line pt-4">
            {phaseIndex > 0 ? <button type="button" className={secondary} onClick={() => navigate(phases[phaseIndex - 1].id)}>Back</button> : <span />}
            {currentPhase.next
              ? <button type="button" className={phase !== "decide" || (recorded && !pendingReview.length) ? primary : secondary}
                onClick={() => navigate(phases[phaseIndex + 1].id)}>{currentPhase.next}<ArrowRight aria-hidden className="h-4 w-4 shrink-0" /></button>
              : <Link className={secondary} href="/review/">Return to Review Queue</Link>}
          </nav>
          <p className="mt-3 text-xs text-slate-300">Back and Continue change the view only. Run controls prepare checkpoints; only you record confidence and a decision.</p>
        </section>
        <WorkflowFeed journal={journal} />
      </div>
      <div className="min-w-0 space-y-4">
        <MarketDock review={review} href={marketHref} />
        <div className="hidden space-y-4 xl:block">
          <Panel className="space-y-3 p-5 text-sm">
            <SectionTitle eyebrow="Decision desk" title={recordedLabel ?? "Decision pending"} />
            <p>Human confidence: <strong>{confidenceLabel}</strong></p>
            {pursueBlock && <p className="text-amber">{pursueBlock}</p>}
            {phase !== "decide" && (recorded
              ? <button type="button" className={secondary} onClick={() => navigate("decide")}>View saved decision</button>
              : <>
                <button type="button" className={textAction} onClick={() => navigate("decide", "journal-confidence")}>Set human confidence</button>
                <p className="text-xs text-slate-300">Start a draft in Decide. Nothing is recorded until you explain and save it.</p>
                <div className="grid grid-cols-2 gap-2">{dispositions.map(item => <button key={item.value} type="button"
                  className={cn(secondary, "px-2 text-xs", decision === item.value && "border-teal bg-teal/10")}
                  disabled={saving || (item.value === "pursue" && Boolean(pursueBlock))}
                  onClick={() => {
                    setDecision(item.value);
                    setDecisionError(null);
                    navigate("decide", needsConfidence ? "journal-confidence" : "journal-decision");
                  }}>{item.label}</button>)}</div>
              </>)}
            <p className="border-t border-line pt-3 text-xs text-slate-300">{preparedRevisit ? "Planned" : "Proposed"} revisit: {review.followUpDate}. No outcome measured.</p>
            {phase !== "follow-up" && <button type="button" className={textAction} onClick={() => navigate("follow-up")}>Open follow-up</button>}
          </Panel>
          <Panel className="space-y-3 p-5">
            <SectionTitle eyebrow="Risk gate" title="Tradeability and controls" />
            <p className="text-sm text-amber">{review.validation.refusalReason ?? "Protocol specified, not tested. No risk assessment has been run."}</p>
            <Tradeability review={review} />
            {phase !== "risk" && <button type="button" className={textAction} onClick={() => navigate("risk")}>View validation details</button>}
          </Panel>
        </div>
        <div className="xl:hidden"><RecentPackets reviews={journal.recent} /></div>
      </div>
    </div>

    <details className="rounded-lg border border-line bg-paper p-4">
      <summary className="focus-ring min-h-11 cursor-pointer py-2 font-semibold">Inspect complete packet</summary>
      <p className="my-4 text-sm text-slate-300">Compare the same saved packet without changing progress. Local prompt metadata is not a verified audit trail.</p>
      <div className="grid grid-cols-1 gap-5 text-sm lg:grid-cols-2">
        <div className="space-y-5"><ThesisEvidence review={review} /><ChallengeEvidence journal={journal} /></div>
        <div className="space-y-5">
          <RiskEvidence review={review} />
          <h3 className="font-semibold">Checkpoint details</h3>
          <ol className="space-y-3">{steps.map(step => <li key={step.id} className="rounded-md border border-line p-3">
            <p className="font-semibold">{step.label}: {checkpointStatus(step)}</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-slate-300">{step.detail}</p>
          </li>)}</ol>
        </div>
      </div>
      <details className="mt-5 border-t border-line pt-3">
        <summary className="focus-ring min-h-11 cursor-pointer py-2 text-sm font-semibold">Generated prompt metadata</summary>
        <p className="mt-2 break-words text-sm text-slate-300">Packet {review.id}; {review.schemaVersion}; {review.workflowVersion}. Created {review.createdAt}.</p>
        <ul className="mt-3 space-y-2 text-sm">{review.audit.map(event => <li key={event.id}>{event.eventType}: {event.detail} (generated prompt metadata, not proof of an external operation).</li>)}</ul>
      </details>
    </details>
    <aside className="rounded-md border border-line p-4 text-sm text-slate-300" aria-label="Lite capability boundary">
      <p>Live agents, packet market refresh, backtesting, model confidence, integration, server risk evaluation, realized outcomes and signal writeback require the full-stack services.</p>
      <Link className={textAction} href="/review/example/">Explore the full-stack design (read-only)</Link>
    </aside>
  </article>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-md border border-line bg-fog/60 p-3">
    <dt className="text-xs text-slate-400">{label}</dt>
    <dd className="mt-1 text-sm font-semibold text-slate-200">{value}</dd>
  </div>;
}

function CheckpointCards({ steps, nextStep, completed, navigate }: {
  steps: Checkpoint[]; nextStep?: Checkpoint; completed: number; navigate: (phase: Phase) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [selected, setSelected] = useState<CheckpointId | null>(null);
  const evidence = steps.find(step => step.id === selected);
  return <div>
    <button type="button" className={cn(textAction, "w-full justify-between xl:hidden")}
      aria-expanded={expanded} aria-controls="journal-checkpoints" onClick={() => setExpanded(!expanded)}>
      Checkpoints: {completed} of {steps.length} complete
      <ChevronDown aria-hidden className={cn("h-4 w-4", expanded && "rotate-180")} />
    </button>
    <div id="journal-checkpoints" className={cn("xl:block", !expanded && "hidden")}>
      <ol aria-label="Checkpoint evidence" className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        {steps.map((step, index) => {
          const next = step.id === nextStep?.id;
          return <li key={step.id}>
            <button type="button" aria-expanded={selected === step.id} aria-controls="journal-checkpoint-evidence"
              onClick={() => setSelected(selected === step.id ? null : step.id)}
              className={cn("focus-ring flex h-full min-h-11 w-full flex-col items-start gap-2 rounded-md border p-2 text-left text-xs hover:border-teal",
                step.done ? "border-teal/30 bg-teal/10" : next ? "border-amber/50 bg-amber/5" : "border-line bg-fog/70",
                selected === step.id && "border-teal")}>
              <span className="flex items-start gap-1.5 font-semibold">
                <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", step.done ? "border-teal bg-teal text-fog" : "border-slate-500")}>{index + 1}</span>
                {step.label}
              </span>
              <span className={cn("mt-auto flex w-full items-center justify-between gap-1", step.done ? "text-teal" : next || step.manualGate ? "text-amber" : "text-slate-300")}>
                {next ? (step.manualGate ? "Next: human input" : "Next to prepare") : checkpointStatus(step)}
                <ChevronDown aria-hidden className={cn("h-4 w-4 shrink-0", selected === step.id && "rotate-180")} />
              </span>
            </button>
          </li>;
        })}
      </ol>
      <div id="journal-checkpoint-evidence" hidden={!evidence} className="mt-3 rounded-md border border-line bg-fog px-4 py-3 text-sm">
        {evidence && <>
          <h3 className="font-semibold">{evidence.label}: {checkpointStatus(evidence)}</h3>
          <p className="mt-2 whitespace-pre-wrap text-slate-300">{evidence.detail}</p>
          {!evidence.done && evidence.manualGate && <p className="mt-1 text-amber">{evidence.manualGate}</p>}
          <button type="button" className={textAction} onClick={() => navigate(phaseForCheckpoint[evidence.id])}>View related step <ArrowRight aria-hidden className="h-4 w-4" /></button>
        </>}
      </div>
    </div>
  </div>;
}

function RecentPackets({ reviews }: { reviews: TradeReview[] }) {
  if (!reviews.length) return null;
  return <Panel className="space-y-3 p-5">
    <SectionTitle eyebrow="Review queue" title="Resume another packet" />
    <ul className="space-y-2">{reviews.map(item => <li key={item.id}>
      <Link href={`/review/${item.id}`} className="focus-ring block rounded-md border border-line bg-fog/60 p-3 text-sm hover:border-teal">
        <span className="block font-semibold">{item.title}</span>
        <span className="mt-1 block text-xs text-slate-300">{item.createdAt.slice(0, 10)} | {item.timeHorizon} | {dispositions.find(option => option.value === item.decisionState)?.label ?? "Pending"}</span>
        <span className="mt-1 line-clamp-2 text-xs text-slate-300">{item.thesis}</span>
      </Link>
    </li>)}</ul>
  </Panel>;
}

function MarketDock({ review, href }: { review: JournalPacket; href: string }) {
  const { ticker, observation } = review;
  const covered = dailySymbols.includes(ticker.toUpperCase());
  const scan = observation?.scan;
  return <Panel className="space-y-3 p-5 text-sm">
    <SectionTitle eyebrow="Right context" title={`${ticker} market dock`} />
    {observation ? <>
      <p className="text-xs font-semibold text-amber">{observationLabel(observation)}</p>
      <dl className="grid grid-cols-2 gap-2">
        <Metric label="Daily close" value={`USD ${observation.close}`} />
        {scan && <>
          <Metric label="Volume" value={scan.volume.toLocaleString("en-US")} />
          <Metric label="Signal" value={scan.signal} />
          <Metric label="RSI" value={String(scan.rsi)} />
          <Metric label="Rule score" value={`${scan.score}/100`} />
        </>}
      </dl>
      <p className="text-xs text-slate-300">Recorded in the source pointer, not a live quote. Not refreshed or verified.{scan && " The rule score is not confidence."}</p>
    </> : <p className="rounded-md border border-line bg-fog/60 p-3 text-slate-300">
      {covered ? "No matching dated close in this packet. Open the chart to check daily data." : `No daily coverage for ${ticker}. Check the source and price externally.`}
    </p>}
    <Link href={href} className={textAction}>{covered ? "Open deep charting" : "Browse covered stocks"}<ArrowRight aria-hidden className="h-4 w-4" /></Link>
  </Panel>;
}

function WorkflowFeed({ journal }: { journal: JournalWorkbench }) {
  const [expanded, setExpanded] = useState(false);
  const { review, steps } = journal;
  const topics: Array<{ label: string; checkpoint: CheckpointId; evidence: string }> = [
    { label: "Intake", checkpoint: "intake", evidence: `${review.ticker} | ${review.thesis}` },
    { label: "Source review", checkpoint: "market", evidence: review.sources.map(source => source.title).join("; ") },
    { label: "Adversarial review", checkpoint: "agents", evidence: `${review.strongestCritique}\nTest: ${review.disconfirmingTest}` },
    { label: "Validation gate", checkpoint: "risk", evidence: review.validation.refusalReason ?? review.validation.protocol },
    { label: "Tradeability", checkpoint: "risk", evidence: review.tradeability.map(item => item.question).join("\n") },
    { label: "Human confidence", checkpoint: "confidence", evidence: journal.hasConfidence ? `Human assessment: ${review.confidence}%` : "Not set. No model score." },
    { label: "Human decision", checkpoint: "decision", evidence: journal.rationale ? `Reasoning: ${journal.rationale}` : "No decision recorded." },
  ];
  return <Panel className="p-4 sm:p-5">
    <div className="hidden xl:block"><SectionTitle eyebrow="Center analysis" title="Workflow feed" /></div>
    <button type="button" className={cn(textAction, "w-full justify-between xl:hidden")} onClick={() => setExpanded(!expanded)}
      aria-expanded={expanded} aria-controls="journal-feed">Workflow feed <ChevronDown aria-hidden className={cn("h-4 w-4", expanded && "rotate-180")} /></button>
    <div id="journal-feed" className={cn("mt-3 space-y-2 xl:block", !expanded && "hidden")}>
      <p className="text-xs leading-5 text-slate-300">Local prompts and human inputs. Prepared does not mean verified. Inspecting a topic does not run it.</p>
      {topics.map(topic => {
        const step = steps.find(item => item.id === topic.checkpoint);
        return <details key={topic.label} className={cn("rounded-md border px-3 text-sm", step?.done ? "border-teal/30 bg-teal/5" : "border-line bg-fog/60")}>
          <summary className="focus-ring min-h-11 cursor-pointer py-3 font-semibold">
            {topic.label} <span className="ml-1 text-xs font-normal text-slate-300">{step && checkpointStatus(step)}</span>
          </summary>
          <p className="whitespace-pre-wrap pb-3 text-slate-300">{topic.evidence}</p>
        </details>;
      })}
    </div>
  </Panel>;
}

function ContextThesis({ review }: { review: TradeReview }) {
  return <div className="space-y-2">
    <h3 className="font-semibold">Original thesis</h3>
    <p className="whitespace-pre-wrap break-words">{review.thesis}</p>
    <p className="text-sm text-slate-300">{review.ticker} | {review.assetClass} | {review.timeHorizon}</p>
    <p className="break-words text-sm text-slate-300">Expression: {review.intendedExpression}</p>
  </div>;
}

function SourceEvidence({ review }: { review: TradeReview }) {
  return <div className="space-y-2">
    <h3 className="font-semibold">Source pointers - unverified</h3>
    <p className="text-sm text-slate-300">A supplied pointer is not retrieved or verified evidence. Freshness and relevance need external checking.</p>
    <ul className="space-y-2 text-sm">{review.sources.map(source => <li key={source.id} className="rounded-md border border-line p-3">
      {source.sourceType === "missing_source" ? <p className="font-semibold text-amber">No source supplied. Evidence is missing.</p> : <>
        <p className="whitespace-pre-wrap">{source.title}</p>
        <p className="mt-1 text-slate-300">Pointer recorded {source.timestamp}; this is not the source publication date.</p>
      </>}
    </li>)}</ul>
  </div>;
}

function ThesisEvidence({ review }: { review: TradeReview }) {
  return <div className="space-y-5">
    <ContextThesis review={review} />
    <SourceEvidence review={review} />
    <ClaimMap review={review} />
  </div>;
}

function ClaimMap({ review }: { review: TradeReview }) {
  return <div className="space-y-3">
    <h3 className="font-semibold">Claim map</h3>
    <p className="text-xs text-slate-300">Local prompts, not verified findings or measured confidence scores.</p>
    <ul className="space-y-2">{review.claims.map(claim => <li key={claim.id} className="rounded-md border border-line bg-fog/60 p-3 text-sm">
      <Badge tone={claim.kind === "sourced" ? "info" : claim.kind === "unknown" ? "warn" : "neutral"}>{claim.kind === "sourced" ? "Source pointer supplied - unverified" : claim.kind}</Badge>
      <p className="mt-2 break-words">{claim.text}</p>
      {claim.evidence && <p className="mt-2 break-words text-xs text-slate-300">Pointer: {claim.evidence}</p>}
    </li>)}</ul>
  </div>;
}

function ChallengeEvidence({ journal, onEdit, editing }: { journal: JournalWorkbench; onEdit?: () => void; editing?: boolean }) {
  const { review, previous } = journal;
  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Badge tone={review.challengeSaved ? "info" : "neutral"}>{review.challengeSaved ? "Saved challenge" : "Suggested local prompts"}</Badge>
      {onEdit && <button type="button" id="journal-edit-challenge" className={cn(secondary, "text-xs")} onClick={onEdit}>
        <Pencil aria-hidden className="h-4 w-4" />{editing ? "Resume challenge edit" : "Edit challenge"}
      </button>}
    </div>
    <div className="rounded-md border border-amber/50 bg-amber/5 p-4 text-sm">
      <h3 className="font-semibold text-amber">Strongest critique</h3>
      <p className="mt-2 whitespace-pre-wrap leading-6">{review.strongestCritique}</p>
    </div>
    <div className="rounded-md border border-violet/40 bg-violet/5 p-4 text-sm">
      <h3 className="font-semibold text-violet">Disconfirming test</h3>
      <p className="mt-2 whitespace-pre-wrap leading-6">{review.disconfirmingTest}</p>
    </div>
    <p className="text-xs text-slate-300">No live agents or independent research were run.</p>
    <details className="rounded-md border border-line bg-fog/60 px-3 text-sm">
      <summary className="focus-ring min-h-11 cursor-pointer py-3 font-semibold">Historical analogue details</summary>
      {previous ? <>
        <p className="font-semibold">Earlier {review.ticker} packet | {previous.createdAt.slice(0, 10)} | {previous.timeHorizon}</p>
        <p className="my-2 whitespace-pre-wrap">{previous.thesis}</p>
        <p>Same ticker only. Compare assumptions and time horizons; no similar outcome has been established.</p>
        <Link href={`/review/${previous.id}`} className={textAction}>Open earlier packet</Link>
      </> : <p className="pb-3">No earlier packet for this ticker. No independent analogue was retrieved. {review.historicalAnalogue.resolution}</p>}
    </details>
  </div>;
}

function RiskEvidence({ review, inTask = false }: { review: TradeReview; inTask?: boolean }) {
  return <div className="space-y-5">
    <div className="space-y-3">
      <h3 className="font-semibold">Validation specification or refusal</h3>
      <Badge tone={review.validation.status === "refused" ? "warn" : "neutral"}>{review.validation.status === "refused" ? "Performance scoring refused" : "Protocol specified - not tested"}</Badge>
      {review.validation.refusalReason && <p className="text-amber">{review.validation.refusalReason} Pursue is blocked.</p>}
      {review.sources.some(source => source.sourceType === "missing_source") && <p className="text-amber">No source supplied. Evidence is missing.</p>}
      <p>{review.validation.protocol}</p>
      <p className="text-sm text-slate-300">No backtest has been run. Preparing this check does not resolve missing evidence or pass a risk gate.</p>
      <p><strong>Null hypothesis: </strong>{review.validation.nullHypothesis}</p>
      <h4 className="text-sm font-semibold">Required data and assumptions</h4>
      <ul className="list-disc space-y-1 pl-5 text-sm">{review.validation.dataRequirements.map(item => <li key={item}>{item}</li>)}</ul>
    </div>
    <div className={cn(inTask && "xl:hidden")}><Tradeability review={review} /></div>
  </div>;
}

function Tradeability({ review }: { review: TradeReview }) {
  return <div className="space-y-3">
    <h3 className="font-semibold">Tradeability and risk questions</h3>
    <p className="text-xs text-slate-300">Priority is not an evaluated risk score.</p>
    {review.tradeability.map(item => <div key={item.topic} className="rounded-md border border-line bg-fog/60 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{item.topic}</p>
        <Badge tone={item.severity === "high" ? "warn" : "neutral"}>{item.severity}</Badge>
      </div>
      <p className="mt-2 text-slate-300">{item.question}</p>
    </div>)}
  </div>;
}
