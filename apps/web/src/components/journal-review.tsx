"use client";

import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import Head from "next/head";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ChevronDown, Download } from "lucide-react";
import type { DecisionState, TradeReview } from "@/lib/types";
import { Badge, Panel, cn } from "./ui";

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
  review: TradeReview;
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
  const dirty = confidenceDirty || rationale !== journal.rationale || decision !== (review.decisionState ?? "");
  const preparedReport = steps.some(step => step.id === "report" && step.done);
  const preparedRevisit = steps.some(step => step.id === "outcome" && step.done);
  const prerequisites = steps.filter(step => !step.done && phaseForCheckpoint[step.id] !== "follow-up");
  const pendingReview = prerequisites.filter(step => step.id !== "decision");
  const missingSource = review.sources.some(source => source.sourceType === "missing_source");
  const recorded = review.decisionState && !editingDecision;
  const recordedLabel = dispositions.find(item => item.value === review.decisionState)?.label;
  const needsConfidence = !journal.hasConfidence || confidenceDirty;
  const stepLabel = `Step ${phaseIndex + 1} of ${phases.length}`;
  const runPrimary = (phase === "follow-up" && !preparedRevisit) ||
    (phase === "decide" && !needsConfidence && pendingReview.length > 0);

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
    if (dirty && !window.confirm("Discard unsaved edits to this review?")) return;
    resetConfidence();
    setDecision(review.decisionState ?? "");
    setRationale(journal.rationale);
    setDecisionError(null);
    setEditingDecision(false);
    setFocusTarget("journal-saved-decision");
  }

  return <article aria-labelledby="journal-title" className="journal-review mx-auto max-w-4xl space-y-4 pb-8 text-ink"
    onKeyDown={event => {
      if (event.repeat && event.key === "Enter" && event.target instanceof HTMLButtonElement) event.preventDefault();
    }}>
    <Head><title>{`${stepLabel}: ${currentPhase.label} | ${review.title} | Ambrosia Lite`}</title></Head>
    <header>
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <Link className={textAction} href="/review/"><ArrowLeft aria-hidden className="h-4 w-4" />Back to Review Queue</Link>
        <Badge tone={errorKind ? "bad" : dirty ? "warn" : "neutral"}>
          {saving ? "Saving..." : dirty ? "Unsaved changes" : errorKind ? "Action failed" : "Saved in this browser"}
        </Badge>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
        <div>
          <h1 id="journal-title" className="text-2xl font-semibold">{review.title}</h1>
          <p className="mt-1 text-sm text-slate-300">Local prompts only. No live analysis or orders.</p>
        </div>
        <div className="flex flex-wrap gap-x-4">
          <Link className={textAction} href={`/markets/${encodeURIComponent(review.ticker.toUpperCase())}`}>Open {review.ticker} intelligence</Link>
          <button type="button" className={textAction} onClick={() => navigate("decide")}>Review decision</button>
        </div>
      </div>
    </header>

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
          return <li key={item.id} aria-current={active ? "step" : undefined}
            className={cn("flex min-w-0 items-center gap-2 rounded-md border p-2 text-sm md:p-3", active ? "border-teal bg-teal/10" : "border-line")}>
            <span aria-hidden className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
              active ? "bg-teal text-fog" : "bg-paper text-ink")}>{done ? <Check className="h-4 w-4" /> : index + 1}</span>
            <div>
              <p className="font-semibold">{item.label}</p>
              <p className="text-xs text-slate-300">{done ? "Complete" : "Incomplete"}</p>
            </div>
          </li>;
        })}
      </ol>
    </div>
    {navigationMessage && <p role="status" className="text-sm text-amber">{navigationMessage}</p>}

    <Panel className="p-4 sm:p-6">
      <h2 id="journal-stage-heading" tabIndex={-1} className="focus-ring text-xl font-semibold">
        <span className="sr-only mb-1 text-sm text-teal sm:not-sr-only sm:block">{stepLabel} </span>
        {phase === "decide" && recorded ? "Review your saved decision" : currentPhase.title}
      </h2>
      <section aria-label="Local runbook" className="my-4 grid items-center gap-3 border-y border-line py-3 md:grid-cols-[1fr_auto]">
        <div>
          <p id="journal-next" className="text-sm font-semibold text-teal">
            {nextStep ? `Next: ${nextStep.actionLabel}` : "Runbook complete. All local checkpoints are prepared or recorded."}
          </p>
          <p id="journal-run-help" className="mt-1 text-xs leading-5 text-slate-300">
            {nextStep ? "Next prepares one check. Guided prepares the rest until you need to act. Both save locally and request a download at Report."
              : "You can still inspect evidence and download the local report. No investment outcome was measured."}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 md:flex">
          <button type="button" className={runPrimary ? primary : cn(secondary, "border-teal")} disabled={saving || !nextStep}
            onClick={event => run(event, false)} aria-describedby="journal-next journal-run-help">Run next checkpoint</button>
          <button type="button" className={secondary} disabled={saving || !nextStep}
            onClick={event => run(event, true)} aria-describedby="journal-next journal-run-help">Run guided demo</button>
        </div>
        {dirty && <p className="text-sm text-amber md:col-span-2">Runs and exports use saved values only. Unsaved edits stay here until you leave or reload.</p>}
      </section>
      {(journal.message || saving) && <div className="mb-4">
        <p id="journal-feedback" tabIndex={-1} role={errorKind && !saving ? "alert" : "status"}
          className={cn("focus-ring rounded-md border p-3 text-sm", errorKind && !saving ? "border-coral text-coral" : "border-teal/40 text-ink")}>
          {saving ? "Saving local changes..." : journal.message}
        </p>
        {errorKind === "journal" && <button type="button" className={`${secondary} mt-2`} disabled={saving} onClick={reload}>Reload saved packet</button>}
        {errorKind === "download" && <button type="button" className={`${secondary} mt-2`} disabled={saving} onClick={exportReport}>Retry download</button>}
      </div>}

      <div className="space-y-5">
        {phase === "understand" && <ThesisEvidence review={review} />}
        {phase === "challenge" && <>
          <ContextThesis review={review} />
          <ChallengeEvidence review={review} />
          <SourceEvidence review={review} />
        </>}
        {phase === "risk" && <RiskEvidence review={review} />}
        {phase === "decide" && <>
          {recorded ? <div className="space-y-3">
            <h3 id="journal-saved-decision" tabIndex={-1} className="focus-ring text-lg font-semibold">Recorded decision: {recordedLabel}</h3>
            <p className="whitespace-pre-wrap">{journal.rationale}</p>
            <p className="text-sm"><strong>Human confidence: </strong>{journal.hasConfidence ? `${review.confidence}%` : "Not set"}</p>
            {pendingReview.length > 0 && <p className="text-sm text-amber">Outstanding checks: {pendingReview.map(step => step.label).join(", ")}. This is an interim decision, not a completed review.</p>}
            {missingSource && <p className="text-sm text-amber">No source supplied. Evidence is missing.</p>}
            {pursueBlock && <p className="text-sm text-amber">{pursueBlock}</p>}
            <p><strong>{preparedRevisit ? "Planned" : "Proposed"} revisit: </strong>{review.followUpDate}. This is a plan, not an observed outcome.</p>
            <p className="text-sm"><strong>Reconsider this test: </strong>{review.disconfirmingTest}</p>
            <button type="button" className={secondary} onClick={() => { setEditingDecision(true); setFocusTarget("journal-confidence"); }}>Edit decision</button>
          </div> : <section className="space-y-3 text-sm leading-5" aria-label="Decision evidence summary">
            <h3 className="font-semibold">Check the evidence before deciding</h3>
            <p className="whitespace-pre-wrap"><strong>Thesis: </strong>{review.thesis}</p>
            <p className="text-slate-300">{review.ticker} | {review.timeHorizon} | {review.intendedExpression}</p>
            {missingSource ? <p className="text-amber">No source supplied. Evidence is missing.</p>
              : <p><strong>Unverified source, freshness unknown: </strong>{review.sources.map(source => source.title).join("; ")}</p>}
            <p><strong>Strongest critique: </strong>{review.strongestCritique}</p>
            <p><strong>Disconfirming test: </strong>{review.disconfirmingTest}</p>
            <p><strong>Validation {pursueBlock ? "refused" : "not tested"}: </strong>{review.validation.refusalReason ?? review.validation.protocol}</p>
            <p><strong>Unresolved risks: </strong>{review.tradeability.map(item => item.topic).join(", ")}. Costs and slippage still need checking.</p>
            <div className="flex flex-wrap gap-x-4">
              <button type="button" className={textAction} onClick={() => navigate("understand")}>Inspect thesis and sources</button>
              <button type="button" className={textAction} onClick={() => navigate("challenge")}>Inspect challenge</button>
              <button type="button" className={textAction} onClick={() => navigate("risk")}>Inspect risks</button>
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
              <button type="submit" disabled={saving} className={pendingReview.length || needsConfidence ? secondary : primary}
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
            <p className="text-sm text-slate-300">Human confidence: {journal.hasConfidence ? `${review.confidence}%` : "Not set"}</p>
          </div>}
          <h3 className="font-semibold">{preparedRevisit ? "Revisit plan prepared" : "Revisit plan not prepared"}</h3>
          <p>{preparedRevisit ? "Planned revisit" : "Proposed revisit"}: <strong>{review.followUpDate}</strong> (seven days after this review was created).</p>
          <p>No reminder is scheduled and no realized outcome or return has been recorded.</p>
          <p><strong>Reconsider this test: </strong>{review.disconfirmingTest}</p>
          {prerequisites.length > 0 && <p className="text-amber">
            Before preparing follow-up, complete: {prerequisites.map(step => step.label).join(", ")}.
          </p>}
          <div className="flex flex-wrap gap-3">
            {preparedRevisit
              ? <button type="button" className={primary} disabled={saving} onClick={preparedReport ? exportReport : event => run(event, false)}>
                  <Download aria-hidden className="h-4 w-4" />Download local report
                </button>
              : <button type="button" className={secondary} disabled={saving} onClick={exportReport}>Download current draft</button>}
            <Link href="/history/#journal-backup" className={secondary}>Back up or restore JSON</Link>
          </div>
          {preparedRevisit && !preparedReport && <p className="text-sm">Download local report saves the Report checkpoint first. To export without advancing, use Download current draft under Inspect complete packet.</p>}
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
    </Panel>

    <details className="rounded-lg border border-line bg-paper p-4">
      <summary className="focus-ring min-h-11 cursor-pointer py-2 font-semibold">Inspect complete packet</summary>
      <p className="my-4 text-sm text-slate-300">Compare the same saved packet without changing progress. Local prompt metadata is not a verified audit trail.</p>
      <div className="grid grid-cols-1 gap-5 text-sm lg:grid-cols-2">
        <div className="space-y-5"><ThesisEvidence review={review} /><ChallengeEvidence review={review} /></div>
        <div className="space-y-5">
          <RiskEvidence review={review} />
          <h3 className="font-semibold">Checkpoint details</h3>
          <ol className="space-y-3">{steps.map(step => <li key={step.id} className="rounded-md border border-line p-3">
            <p className="font-semibold">{step.label}: {step.done ? step.id === "confidence" || step.id === "decision" ? "Recorded" : "Prepared" : step.manualGate ? "Human input needed" : "Not prepared"}</p>
            <p className="mt-1 break-words text-slate-300">{step.detail}</p>
          </li>)}</ol>
        </div>
      </div>
      <details className="mt-5 border-t border-line pt-3">
        <summary className="focus-ring min-h-11 cursor-pointer py-2 text-sm font-semibold">Generated prompt metadata</summary>
        <p className="mt-2 break-words text-sm text-slate-300">Packet {review.id}; {review.schemaVersion}; {review.workflowVersion}. Created {review.createdAt}.</p>
        <ul className="mt-3 space-y-2 text-sm">{review.audit.map(event => <li key={event.id}>{event.eventType}: {event.detail} (generated prompt metadata, not proof of an external operation).</li>)}</ul>
      </details>
      {(phase !== "follow-up" || (preparedRevisit && !preparedReport)) && <>
        <button type="button" className={`${secondary} mt-4`} disabled={saving} onClick={exportReport}>{preparedReport ? "Download local report" : "Download current draft"}</button>
        <p className="mt-2 text-sm text-slate-300">Exports use saved values only. An independent download does not advance any checkpoint.</p>
      </>}
    </details>
    <aside className="rounded-md border border-line p-4 text-sm text-slate-300" aria-label="Lite capability boundary">
      <p>Live agents, packet market refresh, backtesting, model confidence, integration, server risk evaluation, realized outcomes and signal writeback require the full-stack services.</p>
      <Link className={textAction} href="/review/example/">Explore the full-stack design (read-only)</Link>
    </aside>
  </article>;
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
    <div className="space-y-3">
      <h3 className="font-semibold">Claim map</h3>
      <p className="text-sm text-slate-300">These classifications are local prompts, not independently verified findings or measured confidence scores.</p>
      <ul className="space-y-3">{review.claims.map(claim => <li key={claim.id} className="rounded-md border border-line p-3 text-sm">
        <Badge>{claim.kind === "sourced" ? "Source pointer supplied - unverified" : claim.kind}</Badge>
        <p className="mt-2 break-words">{claim.text}</p>
        {claim.evidence && <p className="mt-2 break-words text-slate-300">Pointer: {claim.evidence}</p>}
      </li>)}</ul>
    </div>
  </div>;
}

function ChallengeEvidence({ review }: { review: TradeReview }) {
  return <div className="space-y-4">
    <div className="rounded-md border border-amber/50 p-4">
      <h3 className="font-semibold text-amber">Strongest critique</h3>
      <p className="mt-2">{review.strongestCritique}</p>
    </div>
    <div className="rounded-md border border-line p-4">
      <h3 className="font-semibold">Disconfirming test</h3>
      <p className="mt-2">{review.disconfirmingTest}</p>
    </div>
    <p className="text-sm text-slate-300">No live agents or independent research were run. No retrieved historical analogue is attached.</p>
    <details className="rounded-md border border-line p-3">
      <summary className="focus-ring min-h-11 cursor-pointer py-2 font-semibold">Historical analogue details</summary>
      <p className="mt-2 font-semibold">{review.historicalAnalogue.title}</p>
      <p className="mt-2">{review.historicalAnalogue.similarity}</p>
      <p className="mt-2">{review.historicalAnalogue.differences}</p>
      <p className="mt-2">{review.historicalAnalogue.resolution}</p>
    </details>
  </div>;
}

function RiskEvidence({ review }: { review: TradeReview }) {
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
    <div className="space-y-3">
      <h3 className="font-semibold">Tradeability and risk questions</h3>
      {review.tradeability.map(item => <div key={item.topic} className="rounded-md border border-line p-3 text-sm">
        <p className="font-semibold">{item.topic} - {item.severity} priority, not an evaluated risk score</p>
        <p className="mt-2">{item.question}</p>
      </div>)}
    </div>
  </div>;
}
