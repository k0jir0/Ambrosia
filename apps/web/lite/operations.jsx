import { useEffect, useState } from "react";
import { journalDiagnostics, maxBytes } from "../../lite/journal.mjs";
import { Panel, SectionTitle } from "../src/components/ui";
import { readFeedCheck } from "./feed-check";
import Link from "./link";

const feeds = [
  { id: "scanner", name: "Market Scanner", href: "/market-scanner/" },
  { id: "markets", name: "Market Intelligence", href: "/markets/AAPL/" },
];

function inspectLocal(read, error) {
  try { return { value: read(window.localStorage) }; }
  catch { return { error }; }
}

function snapshot() {
  return {
    checkedAt: new Date().toISOString(),
    journal: inspectLocal(journalDiagnostics, "Journal unreadable: browser storage is unavailable or the saved journal is invalid. No data was changed."),
    checks: feeds.map(feed => inspectLocal(storage => readFeedCheck(storage, feed.id),
      "Saved feed check unreadable. Open the market page to record a new check.")),
  };
}

function Timestamp({ value }) {
  return <time dateTime={value}>{new Date(value).toLocaleString()}</time>;
}

function FeedResult({ check }) {
  if (check.error) return <p role="alert">{check.error}</p>;
  if (!check.value) return <p>Not checked yet</p>;
  const { checkedAt, loaded, attempted } = check.value;
  const status = loaded === attempted ? "Succeeded" : loaded === 0 ? "Failed" : "Partial";
  return <p>{status}: {loaded} of {attempted} covered files loaded. <Timestamp value={checkedAt}/></p>;
}

export function LiteOperations() {
  const [state, setState] = useState(null);
  function refresh() { setState(snapshot()); }
  useEffect(() => { refresh(); }, []);
  const journal = state?.journal.value;
  return <div className="mx-auto max-w-7xl space-y-4">
    <Panel className="p-5">
      <SectionTitle eyebrow="Workspace diagnostics" title="Operations"/>
      <p className="my-3 text-sm">Check this browser's journal and its last market-feed observations. Refresh reads local data only.</p>
      <button type="button" className="focus-ring rounded-md border border-line px-3 py-2 text-sm font-semibold" onClick={refresh}>Refresh</button>
      <p className="mt-2 text-sm text-ink/70" role="status">{state ? <>Last checked: <Timestamp value={state.checkedAt}/></> : "Reading local diagnostics..."}</p>
    </Panel>
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel className="space-y-2 p-5">
        <h2 className="font-semibold">Local journal</h2>
        {state?.journal.error && <p role="alert">{state.journal.error}</p>}
        {journal && <>
          <p>{journal.bytes === 0 ? "No journal saved in this browser yet." : "Journal readable."}</p>
          <dl className="grid grid-cols-2 gap-2 text-sm">
            <dt>Storage used</dt><dd>{journal.bytes.toLocaleString()} bytes of {maxBytes / 1024 ** 2} MiB</dd>
            <dt>Saved reviews</dt><dd>{journal.reviews}</dd>
            <dt>Awaiting a decision</dt><dd>{journal.awaitingDecision}</dd>
          </dl>
        </>}
        <Link href="/history/" className="inline-block text-sm underline">Open journal history</Link>
      </Panel>
      <Panel className="space-y-2 p-5">
        <h2 className="font-semibold">Daily market feed</h2>
        <p className="text-sm">Latest completed Pubmarks check by each page in this browser. File reads do not measure market freshness or provider uptime.</p>
        {feeds.map((feed, i) => <div key={feed.id} className="rounded-md border border-line p-3 text-sm">
          <h3 className="font-semibold"><Link href={feed.href} className="underline">{feed.name}</Link></h3>
          {state && <FeedResult check={state.checks[i]}/>}
        </div>)}
      </Panel>
      <Panel className="p-5">
        <h2 className="font-semibold">Server operations</h2>
        <p className="mt-2 font-semibold">Not deployed in Lite</p>
        <p className="mt-1 text-sm">Server health, background jobs, centralized alerts and runtime metrics require the authenticated backend. This page cannot report their status.</p>
      </Panel>
      <Panel className="p-5">
        <h2 className="font-semibold">Tool boundaries</h2>
        <p className="mt-2 text-sm">Operations does not send journal contents anywhere, contact providers, change settings, or execute jobs or trades.</p>
      </Panel>
    </div>
  </div>;
}
