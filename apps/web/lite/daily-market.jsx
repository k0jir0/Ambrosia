import { useEffect, useState } from "react";
import { MarketIntelligencePage } from "../src/components/market-intelligence-page";
import { dailySymbols, dailyUrl, parseDailyBars } from "../src/lib/daily-market";
import { normalizeCompareSymbols, normalizeMarketTicker } from "../src/lib/market-intelligence";
import Link from "./link";

export function LiteMarket({ params }) {
  if (!params) return <p role="status">Opening market data…</p>;
  const ticker = normalizeMarketTicker(params.ticker ?? "AAPL");
  if (!ticker || !dailySymbols.includes(ticker)) return <section className="panel p-5">
    <h1>Daily market data unavailable</h1>
    <p>{ticker ? `No daily coverage for ${ticker}.` : "Invalid market ticker."} Choose a covered stock:</p>
    <nav aria-label="Covered stocks" className="mt-3 flex flex-wrap gap-3">{dailySymbols.map(s => <Link key={s} href={`/markets/${s}`}>{s}</Link>)}</nav>
  </section>;
  const compare = normalizeCompareSymbols(params.compare?.split(",") ?? [], ticker);
  return <DailyWorkspace key={`${ticker}:${compare.join(",")}`} ticker={ticker} compare={compare}/>;
}

function DailyWorkspace({ ticker, compare }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  // Use a stable key; hydration and unrelated workspace renders must not refetch the basket.
  const basket = [...new Set([ticker, ...compare, "AAPL", "MSFT", "NVDA", "GOOG", "META"])].slice(0, 5).join(",");
  useEffect(() => {
    const controller = new AbortController();
    const symbols = basket.split(",");
    const timeout = setTimeout(() => controller.abort(), 15000);
    let active = true;
    async function read(symbol) {
      const response = await fetch(dailyUrl(symbol), { signal: controller.signal, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
      if (!response.ok) throw new Error(`Daily feed returned HTTP ${response.status}.`);
      return parseDailyBars(await response.text());
    }
    Promise.allSettled(symbols.map(read)).then(values => {
      clearTimeout(timeout);
      if (!active) return;
      const series = {}, errors = [];
      values.forEach((value, i) => {
        if (value.status === "fulfilled") series[symbols[i]] = value.value;
        else errors.push(`${symbols[i]}: ${controller.signal.aborted ? "Request timed out." : value.reason.message}`);
      });
      setResult({ primary: series[ticker], series, symbols, errors });
    });
    return () => { active = false; clearTimeout(timeout); controller.abort(); };
  }, [ticker, basket, attempt]);
  function retry() { setResult(null); setAttempt(n => n + 1); }
  if (!result) return <p className="panel p-5" role="status">Loading {ticker} daily market data…</p>;
  return <>
    {result.errors.length > 0 && <div className="panel mb-3 p-4" role="alert">
      <p>Daily data unavailable. {result.errors.join(" ")}</p>
      <button type="button" className="underline" onClick={retry}>Retry market data</button> · <Link href="/markets/AAPL">Open AAPL</Link>
    </div>}
    {result.primary && <MarketIntelligencePage ticker={ticker} compare={compare} offline daily={result}/>}
  </>;
}
