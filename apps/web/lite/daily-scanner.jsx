import { useEffect, useState } from "react";
import { Panel, SectionTitle } from "../src/components/ui";
import { dailySymbols, dailyUrl } from "../src/lib/daily-market";
import { observedDailyFeed } from "./feed-check";
import { scanDailyWatchlist } from "../src/lib/daily-scanner";
import { WATCHLISTS } from "../src/lib/scanner-watchlists";
import Link from "./link";

const initialRequest = { universe: WATCHLISTS.core.universe, signalFilter: "all", minVolume: 1000000, maxCandidates: 8 };
const control = "focus-ring mt-1 w-full rounded-md border border-line bg-paper p-2 text-sm";
const action = "focus-ring rounded-md border border-line bg-paper px-3 py-2 text-sm font-semibold";

function Candidate({ row }) {
  const sourcePointer = `${row.dataSource}: ${dailyUrl(row.ticker)} | ${row.observedAt} daily close: USD ${row.price}, volume ${row.volume24h}; ${row.signal}, RSI ${row.rsi}, rule score ${Math.round(row.score * 100)}/100.`;
  const params = new URLSearchParams({
    source: "scanner", ticker: row.ticker, thesis: row.thesisSuggestion, sourcePointer,
    expression: "Research decision only",
  });
  return <li className="space-y-2 rounded-md border border-line p-3">
    <h3 className="font-semibold">{row.ticker} · {row.signal.replaceAll("_", " ")}</h3>
    <p>{row.thesisSuggestion}</p>
    <p className="text-sm text-ink/70">{row.dataSource} · {row.observedAt} close ${row.price.toFixed(2)} · Volume {row.volume24h.toLocaleString("en-US")} · Rule score {Math.round(row.score * 100)}/100</p>
    <div className="flex flex-wrap gap-2">
      <Link href={`/review/new/?${params}`} className={action}>Create Review</Link>
      <Link href={`/markets/${row.ticker}`} className={action}>Open ticker intelligence</Link>
    </div>
  </li>;
}

export function LiteScanner() {
  const [watchlist, setWatchlist] = useState("core");
  const [custom, setCustom] = useState("AAPL, MSFT, NVDA");
  const [filter, setFilter] = useState(initialRequest.signalFilter);
  const [volume, setVolume] = useState(String(initialRequest.minVolume));
  const [limit, setLimit] = useState(String(initialRequest.maxCandidates));
  const [request, setRequest] = useState(initialRequest);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [checkIssue, setCheckIssue] = useState("");
  const universe = watchlist === "custom" ? custom.split(/[\s,]+/).filter(Boolean) :
    watchlist === "covered" ? dailySymbols : WATCHLISTS[watchlist].universe;
  const busy = !result && !error;

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("Daily feed timed out.")), 15000);
    const feed = observedDailyFeed(controller.signal);
    scanDailyWatchlist(request, feed.read)
      .then(value => {
        if (!active) return;
        setCheckIssue(feed.save("scanner"));
        setResult(value);
      }, reason => { if (active) setError(reason.message); })
      .finally(() => clearTimeout(timer));
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [request]);

  function runScan(event) {
    event.preventDefault();
    setResult(null);
    setError("");
    setRequest({ universe, signalFilter: filter, minVolume: Number(volume), maxCandidates: Number(limit) });
  }
  return <div className="space-y-4">
    <Panel className="p-5">
      <SectionTitle eyebrow="Market Intelligence" title="Market Scanner"/>
      <p className="mt-2 text-sm">Rank candidates using published daily closes, not intraday prices. Scores reflect scanner rules, not return probabilities.</p>
    </Panel>
    <Panel className="p-5">
      <SectionTitle eyebrow="Scanner" title="Launch criteria"/>
      <form className="mt-3 space-y-3" onSubmit={runScan}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label>Watchlist<select className={control} value={watchlist} onChange={e => setWatchlist(e.target.value)}>
            {Object.entries(WATCHLISTS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}
            <option value="covered">All covered stocks</option><option value="custom">Custom tickers</option>
          </select></label>
          <label>Signal filter<select className={control} value={filter} onChange={e => setFilter(e.target.value)}>
            <option value="all">All signals</option><option value="momentum">Momentum</option>
            <option value="mean_reversion">Mean reversion</option><option value="breadth">Breadth candidates</option>
          </select></label>
          <label>Max results<input className={control} type="number" min="1" max="50" required value={limit} onChange={e => setLimit(e.target.value)}/></label>
          <label>Min volume<input className={control} type="number" min="0" required value={volume} onChange={e => setVolume(e.target.value)}/></label>
        </div>
        {watchlist === "custom" ? <label className="block">Custom tickers<input className={control} required value={custom} onChange={e => setCustom(e.target.value)}/></label> :
          <p className="text-sm text-ink/70">{universe.join(", ")}</p>}
        <button className={action} type="submit" disabled={busy}>Run scan</button>
      </form>
    </Panel>
    <Panel className="p-5">
      <SectionTitle eyebrow="Ranked output" title="Candidate list"/>
      {busy && <p role="status">Scanning daily closes...</p>}
      {error && <p role="alert">{error}</p>}
      {checkIssue && <p role="alert">{checkIssue}</p>}
      {result && <>
        <p role="status" className="my-2">{result.totalScanned} ticker{result.totalScanned === 1 ? "" : "s"} scanned · {result.candidates.length} candidate{result.candidates.length === 1 ? "" : "s"}</p>
        {result.candidates.length ? <ol aria-label="Ranked candidates" className="space-y-2">
          {result.candidates.map(row => <Candidate key={row.ticker} row={row}/>)}
        </ol> : result.totalScanned ? <p>No candidates matched the current filters.</p> :
          <p role="alert">No tickers had usable daily data.</p>}
        {result.rejectedSymbols.length > 0 && <div className="mt-3 text-sm">
          <h3 className="font-semibold">Unavailable tickers</h3>
          <ul>{result.rejectedSymbols.map(({ticker, reason}) => <li className="break-words" key={ticker}>{ticker}: {reason}</li>)}</ul>
        </div>}
      </>}
    </Panel>
  </div>;
}
