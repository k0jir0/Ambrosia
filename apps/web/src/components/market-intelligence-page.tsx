"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Activity, ArrowRight, ArrowRightLeft, BarChart2, RefreshCw, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import {
  getMarketSnapshot,
  getMarketIdentity,
  getMarketTechnicals,
  getSentiment,
  ApiRequestError,
} from "@/lib/api";
import {
  buildCorrelationMatrix,
  buildEfficientFrontier,
  buildEquityCurve,
  buildOhlcSeries,
  buildRiskReturn,
  buildYieldCurve,
  normalizeCompareSymbols,
  normalizeMarketTicker,
  summarizeTicker,
  withMovingAverages
} from "@/lib/market-intelligence";
import type { MarketSnapshot, SentimentData, TechnicalIndicators, TickerIdentity } from "@/lib/types";
import { Badge, Panel, SectionTitle, cn } from "./ui";

type Tab = "primary" | "analytics" | "macro" | "performance";
type PriceStyle = "candlestick" | "ohlc" | "line";
type EvidenceStatus = "loading" | "live" | "stale" | "fallback" | "unavailable" | "forbidden" | "disabled";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "primary", label: "Primary" },
  { id: "analytics", label: "Analytics" },
  { id: "macro", label: "Macro" },
  { id: "performance", label: "Scenario" }
];

export function MarketIntelligencePage({ ticker, compare = [], offline = false }: { ticker: string; compare?: string[]; offline?: boolean }) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("primary");
  const [priceStyle, setPriceStyle] = useState<PriceStyle>("candlestick");
  const [searchTicker, setSearchTicker] = useState(ticker.toUpperCase());
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [technicals, setTechnicals] = useState<TechnicalIndicators | null>(null);
  const [sentiment, setSentiment] = useState<SentimentData | null>(null);
  const [tickerIdentity, setTickerIdentity] = useState<TickerIdentity | null>(null);
  const initialStatus = offline ? "disabled" : "loading";
  const [snapshotStatus, setSnapshotStatus] = useState<EvidenceStatus>(initialStatus);
  const [technicalsStatus, setTechnicalsStatus] = useState<EvidenceStatus>(initialStatus);
  const [sentimentStatus, setSentimentStatus] = useState<EvidenceStatus>(initialStatus);
  const [tickerError, setTickerError] = useState<string | null>(null);

  const baseSeries = useMemo(() => buildOhlcSeries(ticker, 72), [ticker]);
  const series = useMemo(() => withMovingAverages(baseSeries), [baseSeries]);
  const yieldCurve = useMemo(() => buildYieldCurve(ticker), [ticker]);
  const performance = useMemo(() => buildEquityCurve(baseSeries), [baseSeries]);
  const heatmap = useMemo(() => buildCorrelationMatrix(ticker), [ticker]);
  const riskReturn = useMemo(() => buildRiskReturn(ticker), [ticker]);
  const frontier = useMemo(() => buildEfficientFrontier(ticker), [ticker]);
  const summary = useMemo(() => summarizeTicker(ticker, series), [ticker, series]);
  const compareSymbols = useMemo(
    () => normalizeCompareSymbols(compare, ticker),
    [compare, ticker]
  );
  const compareSeries = useMemo(() => compareSymbols.map((symbol) => ({ symbol, points: withMovingAverages(buildOhlcSeries(symbol, 72)) })), [compareSymbols]);
  const mergedLineSeries = useMemo(
    () =>
      series.map((point, index) => {
        const peers = compareSeries.reduce<Record<string, number>>((acc, peer) => {
          acc[`${peer.symbol}_close`] = peer.points[index]?.close ?? point.close;
          return acc;
        }, {});
        return { ...point, ...peers };
      }),
    [series, compareSeries]
  );

  const latest = series[series.length - 1];
  const prev = series[series.length - 2] ?? latest;
  const delta = (((latest.close - prev.close) / prev.close) * 100).toFixed(2);

  useEffect(() => {
    setSearchTicker(ticker.toUpperCase());
  }, [ticker]);

  function handleTickerSearch(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextTicker = normalizeMarketTicker(searchTicker);
    if (!nextTicker) {
      setTickerError("Use 1-15 letters, numbers, periods, or hyphens.");
      return;
    }
    setTickerError(null);
    if (nextTicker === ticker.toUpperCase()) return;
    router.push(`/markets/${encodeURIComponent(nextTicker)}`);
  }

  const loadEvidence = useCallback(async () => {
    if (offline) return;
    setSnapshotStatus("loading");
    setTechnicalsStatus("loading");
    setSentimentStatus("loading");
    const [nextSnapshot, nextTechnicals, nextSentiment, nextIdentity] = await Promise.allSettled([
      getMarketSnapshot(ticker),
      getMarketTechnicals(ticker),
      getSentiment(ticker),
      getMarketIdentity(ticker),
    ]);

    setSnapshot(nextSnapshot.status === "fulfilled" ? nextSnapshot.value : null);
    setSnapshotStatus(nextSnapshot.status === "fulfilled" ? snapshotEvidenceStatus(nextSnapshot.value) : rejectedEvidenceStatus(nextSnapshot.reason));
    setTechnicals(nextTechnicals.status === "fulfilled" ? nextTechnicals.value : null);
    setTechnicalsStatus(nextTechnicals.status === "fulfilled" ? timedEvidenceStatus(nextTechnicals.value.dataMode, nextTechnicals.value.updateTime, 15 * 60) : rejectedEvidenceStatus(nextTechnicals.reason));
    setSentiment(nextSentiment.status === "fulfilled" ? nextSentiment.value : null);
    setSentimentStatus(nextSentiment.status === "fulfilled" ? timedEvidenceStatus(nextSentiment.value.dataMode, nextSentiment.value.lastUpdated, 60 * 60) : rejectedEvidenceStatus(nextSentiment.reason));
    setTickerIdentity(nextIdentity.status === "fulfilled" ? nextIdentity.value : null);
  }, [offline, ticker]);

  useEffect(() => {
    void loadEvidence();
  }, [loadEvidence]);

  const displayPrice = snapshot?.price ?? latest.close;
  const displayDelta = snapshot ? (snapshot.priceChange24h * 100).toFixed(2) : delta;
  const providerBadge = snapshot ? `${snapshot.dataSource} ${snapshot.timestamp}` : "Simulated feed";
  const priceProvenance = snapshot ? formatProvenance(snapshot.dataSourceConfidence, snapshot.timestamp) : "Fallback simulated";
  const technicalProvenance = technicals ? formatProvenance(technicals.dataMode, technicals.updateTime) : "Fallback deterministic";
  const sentimentProvenance = sentiment ? formatProvenance(sentiment.dataMode, sentiment.lastUpdated) : "Fallback unavailable";

  return (
    <div className="space-y-4">
      <Panel className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone="info">{ticker.toUpperCase()}</Badge>
              <EvidenceBadge label="Quote" status={snapshotStatus} />
              <EvidenceBadge label="Technicals" status={technicalsStatus} />
              <EvidenceBadge label="Sentiment" status={sentimentStatus} />
              <Badge tone="neutral">{providerBadge}</Badge>
              {compareSymbols.length > 0 ? <Badge tone="warn">Compare: {compareSymbols.join(" · ")}</Badge> : null}
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-teal">Market Intelligence</p>
            <h1 className="mt-1 text-2xl font-semibold">{summary.headline}</h1>
            <p className="mt-2 max-w-4xl text-sm text-ink/75">{summary.line}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
          <div className="rounded-md border border-line bg-fog/70 px-4 py-3 text-right">
            <p className="text-xs uppercase tracking-wide text-ink/60">Last Price</p>
            <p className="text-2xl font-semibold">${displayPrice.toFixed(2)}</p>
            <p className={cn("text-sm", Number(displayDelta) >= 0 ? "text-teal" : "text-coral")}>{Number(displayDelta) >= 0 ? "+" : ""}{displayDelta}%</p>
            <p className="mt-1 text-[11px] text-ink/55">{priceProvenance}</p>
          </div>
          <Link href={buildReviewHref(ticker, compareSymbols, snapshot, technicals, sentiment, tickerIdentity)} className="focus-ring inline-flex items-center gap-2 rounded-md bg-teal px-3 py-2 text-sm font-semibold text-fog">
            Start governed review <ArrowRight className="h-4 w-4" />
          </Link>
          </div>
        </div>
        <form onSubmit={handleTickerSearch} className="mt-4 flex flex-wrap items-center gap-2">
          <label htmlFor="market-ticker-search" className="text-xs uppercase tracking-wide text-ink/60">
            Search ticker
          </label>
          <input
            id="market-ticker-search"
            type="text"
            value={searchTicker}
            onChange={(event) => setSearchTicker(event.target.value)}
            maxLength={15}
            aria-invalid={Boolean(tickerError)}
            aria-describedby={tickerError ? "market-ticker-error" : undefined}
            placeholder="AAPL"
            className="focus-ring h-9 w-36 rounded-md border border-line bg-fog px-3 text-sm text-ink"
            aria-label="Search stock ticker"
          />
          <button type="submit" className="focus-ring inline-flex h-9 items-center gap-2 rounded-md border border-line px-3 text-sm text-ink/80 hover:border-teal/60 hover:text-teal">
            <Search className="h-4 w-4" />
            Open
          </button>
          {tickerError ? <span id="market-ticker-error" className="text-xs text-coral">{tickerError}</span> : null}
        </form>
      </Panel>

      <p className="sr-only" aria-live="polite">
        Quote {snapshotStatus}. Technicals {technicalsStatus}. Sentiment {sentimentStatus}.
      </p>

      {[snapshotStatus, technicalsStatus, sentimentStatus].some((status) => ["unavailable", "forbidden", "disabled"].includes(status)) ? (
        <Panel className="flex flex-wrap items-center justify-between gap-3 p-4">
          <p className="text-sm text-ink/70">Some evidence is unavailable. Derived and simulated panels remain separately labelled and are not a substitute for observed data.</p>
          <button type="button" disabled={offline} onClick={() => void loadEvidence()} className="focus-ring inline-flex items-center gap-2 rounded-md border border-line px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50">
            <RefreshCw className="h-4 w-4" /> Retry evidence
          </button>
        </Panel>
      ) : null}

      <Panel className="p-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Market Intelligence views">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              role="tab"
              aria-selected={activeTab === tab.id}
              className={cn(
                "focus-ring rounded-md border px-3 py-1.5 text-sm",
                activeTab === tab.id ? "border-teal bg-teal/10 text-teal" : "border-line text-ink/70"
              )}
            >
              {tab.label}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2 text-xs text-ink/60">
            <RefreshCw className="h-3.5 w-3.5" />
            API evidence and simulated analytics are labeled independently
          </div>
        </div>
      </Panel>

      {activeTab === "primary" ? (
        <div className="grid gap-4 xl:grid-cols-3">
          <Panel className="p-4 xl:col-span-2">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <SectionTitle eyebrow="Price" title="Line, Candlestick, and OHLC" />
              <Badge tone="warn">Simulated series</Badge>
              <div className="flex gap-2 text-xs">
                {(["candlestick", "ohlc", "line"] as PriceStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    className={cn("focus-ring rounded-md border px-2 py-1", priceStyle === style ? "border-teal text-teal" : "border-line text-ink/70")}
                    onClick={() => setPriceStyle(style)}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>
            <div className="h-80">
              <p className="sr-only">Simulated price series for {ticker}; this chart is not observed market history.</p>
              <ResponsiveContainer width="100%" height="100%">
                {priceStyle === "line" ? (
                  <LineChart data={mergedLineSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2b3f4c" />
                    <XAxis dataKey="label" hide />
                    <YAxis domain={["dataMin - 2", "dataMax + 2"]} />
                    <Tooltip />
                    <Line dataKey="close" stroke="#38c7b6" dot={false} strokeWidth={2} />
                    <Line dataKey="sma20" stroke="#a9a4ff" dot={false} strokeWidth={1.6} />
                    <Line dataKey="sma50" stroke="#f2b84b" dot={false} strokeWidth={1.3} />
                    {compareSeries.map((peer, idx) => (
                      <Line
                        key={peer.symbol}
                        dataKey={`${peer.symbol}_close`}
                        stroke={["#60a5fa", "#f97316", "#e879f9"][idx % 3]}
                        dot={false}
                        strokeWidth={1.4}
                        name={`${peer.symbol} close`}
                      />
                    ))}
                  </LineChart>
                ) : (
                  <ComposedChart data={series}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#2b3f4c" />
                    <XAxis dataKey="label" hide />
                    <YAxis domain={["dataMin - 2", "dataMax + 2"]} />
                    <Tooltip />
                    <Legend />
                    <Line dataKey="high" stroke="#38c7b6" dot={false} strokeWidth={1.2} name={priceStyle === "candlestick" ? "wick high" : "high"} />
                    <Line dataKey="low" stroke="#ff7366" dot={false} strokeWidth={1.2} name={priceStyle === "candlestick" ? "wick low" : "low"} />
                    <Bar dataKey="close" fill="#38c7b6" name={priceStyle === "candlestick" ? "body close" : "close"} />
                    <Line dataKey="open" stroke="#a9a4ff" dot={false} strokeWidth={1.2} name="open" />
                  </ComposedChart>
                )}
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="p-4">
            <SectionTitle eyebrow="Intelligence" title="Technical and risk snapshot" />
            <div className="mt-3 space-y-2 text-sm">
              <Stat label="MA20" value={technicals?.movingAverage30 ? technicals.movingAverage30.toFixed(2) : latest.sma20.toFixed(2)} provenance={technicalProvenance} />
              <Stat label="MA50" value={technicals?.movingAverage50 ? technicals.movingAverage50.toFixed(2) : latest.sma50.toFixed(2)} provenance={technicalProvenance} />
              <Stat label="RSI" value={technicals?.rsi ? technicals.rsi.toFixed(1) : "N/A"} provenance={technicalProvenance} />
              <Stat label="Volume" value={snapshot?.volume24h ? Math.round(snapshot.volume24h).toLocaleString() : latest.volume.toLocaleString()} provenance={priceProvenance} />
              <Stat label="Regime" value={technicals?.trend ? technicals.trend : latest.close > latest.sma50 ? "Trend above MA50" : "Below MA50"} provenance={technicalProvenance} />
              <Stat label="Sentiment" value={sentiment ? `${sentiment.sentiment} (${sentiment.overallScore.toFixed(2)})` : "N/A"} provenance={sentimentProvenance} />
              <Stat label="Ticker Coherence" value="Active ticker synchronized" provenance="Route-derived" />
            </div>
          </Panel>

          <Panel className="p-4 xl:col-span-3">
            <div className="flex items-start justify-between gap-3">
              <SectionTitle eyebrow="Volume" title="Participation and momentum confirmation" />
              <Badge tone="warn">Simulated</Badge>
            </div>
            <div className="mt-3 h-56">
              <p className="sr-only">Simulated participation and momentum series for {ticker}.</p>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series.slice(-36)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2b3f4c" />
                  <XAxis dataKey="label" hide />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="volume" fill="#3b82f6" />
                  <Line dataKey="sma20" stroke="#f2b84b" dot={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      ) : null}

      {activeTab === "analytics" ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel className="p-4">
            <LabeledSection eyebrow="Correlation Heatmap" title="Ticker concentration and co-movement" />
            <Heatmap symbols={heatmap.symbols} values={heatmap.points} primary={ticker.toUpperCase()} />
          </Panel>

          <Panel className="p-4">
            <LabeledSection eyebrow="Risk-Return Scatter" title="Relative efficiency view" />
            <div className="mt-3 h-80">
              <p className="sr-only">Derived risk-return scatter for {ticker} and comparison assets.</p>
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2b3f4c" />
                  <XAxis dataKey="risk" name="Risk" unit="%" type="number" />
                  <YAxis dataKey="ret" name="Return" unit="%" type="number" />
                  <Tooltip cursor={{ strokeDasharray: "3 3" }} />
                  <Scatter data={riskReturn} fill="#38c7b6" />
                  <ReferenceLine x={18} stroke="#f2b84b" strokeDasharray="4 2" />
                  <ReferenceLine y={10} stroke="#a9a4ff" strokeDasharray="4 2" />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="p-4 xl:col-span-2">
            <LabeledSection eyebrow="Efficient Frontier" title="Portfolio construction reference" />
            <div className="mt-3 h-72">
              <p className="sr-only">Derived efficient-frontier reference. It is not portfolio performance.</p>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={frontier.curve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2b3f4c" />
                  <XAxis dataKey="risk" type="number" domain={["dataMin", "dataMax"]} />
                  <YAxis dataKey="ret" type="number" domain={["dataMin", "dataMax"]} />
                  <Tooltip />
                  <Line type="monotone" dataKey="ret" stroke="#38c7b6" dot={false} strokeWidth={2} />
                  <ReferenceLine x={frontier.current.risk} stroke="#f2b84b" strokeDasharray="4 2" />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-ink/70">
              <span className="inline-flex items-center gap-1"><Activity className="h-3.5 w-3.5 text-teal" /> Max Sharpe: {frontier.maxSharpe.ret}% @ {frontier.maxSharpe.risk}% risk</span>
              <span className="inline-flex items-center gap-1"><ArrowRightLeft className="h-3.5 w-3.5 text-amber" /> Min Variance: {frontier.minVar.ret}% @ {frontier.minVar.risk}% risk</span>
            </div>
          </Panel>
        </div>
      ) : null}

      {activeTab === "macro" ? (
        <Panel className="p-4">
          <LabeledSection eyebrow="Yield Curve" title="Cross-asset macro regime" />
          <div className="mt-3 h-80">
            <p className="sr-only">Simulated yield curve for macro-context demonstration.</p>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={yieldCurve}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2b3f4c" />
                <XAxis dataKey="tenor" />
                <YAxis unit="%" />
                <Tooltip />
                <Line dataKey="today" stroke="#38c7b6" strokeWidth={2} dot />
                <Line dataKey="previous" stroke="#a9a4ff" strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-3 text-sm text-ink/70">10Y-2Y slope: {(yieldCurve[3].today - yieldCurve[1].today).toFixed(2)}%. Lower slope generally pressures growth valuation multiples.</p>
        </Panel>
      ) : null}

      {activeTab === "performance" ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <Panel className="p-4">
            <LabeledSection eyebrow="Synthetic Path" title="Illustrative cumulative scenario" />
            <div className="mt-3 h-72">
              <p className="sr-only">Hypothetical cumulative scenario, not realized or backtested performance.</p>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={performance.equity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2b3f4c" />
                  <XAxis dataKey="label" hide />
                  <YAxis />
                  <Tooltip />
                  <Line dataKey="equity" stroke="#38c7b6" dot={false} strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>

          <Panel className="p-4">
            <LabeledSection eyebrow="Synthetic Drawdown" title="Illustrative peak-to-trough scenario" />
            <div className="mt-3 h-72">
              <p className="sr-only">Hypothetical peak-to-trough scenario, not realized drawdown.</p>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={performance.drawdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2b3f4c" />
                  <XAxis dataKey="label" hide />
                  <YAxis />
                  <Tooltip />
                  <Bar dataKey="drawdown" fill="#ff7366" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      ) : null}

      <Panel className="p-4 text-sm text-ink/70">
        <div className="flex items-center gap-2">
          <BarChart2 className="h-4 w-4 text-teal" />
          Charts are deterministic simulations bound to the ticker, not observed history or portfolio performance.
        </div>
      </Panel>
    </div>
  );
}

function EvidenceBadge({ label, status }: { label: string; status: EvidenceStatus }) {
  const value: Record<EvidenceStatus, string> = {
    loading: "Loading",
    live: "Live",
    stale: "Stale",
    fallback: "Fallback",
    unavailable: "Unavailable",
    forbidden: "Forbidden",
    disabled: "Disabled",
  };
  return <Badge tone={status === "live" ? "good" : status === "loading" ? "neutral" : "warn"}>{label}: {value[status]}</Badge>;
}

function rejectedEvidenceStatus(reason: unknown): EvidenceStatus {
  if (reason instanceof ApiRequestError && (reason.status === 401 || reason.status === 403)) return "forbidden";
  if (reason instanceof ApiRequestError && reason.status === 503) return "disabled";
  return "unavailable";
}

function snapshotEvidenceStatus(value: MarketSnapshot): EvidenceStatus {
  if (value.dataSourceConfidence !== "live") return "fallback";
  return value.freshnessSeconds !== null && value.freshnessSeconds > 15 * 60 ? "stale" : "live";
}

function timedEvidenceStatus(mode: "live" | "fallback" | "demo", timestamp: string, staleAfterSeconds: number): EvidenceStatus {
  if (mode !== "live") return "fallback";
  const observedAt = Date.parse(timestamp);
  if (!Number.isFinite(observedAt)) return "stale";
  return Date.now() - observedAt > staleAfterSeconds * 1000 ? "stale" : "live";
}

function buildReviewHref(
  ticker: string,
  compare: string[],
  snapshot: MarketSnapshot | null,
  technicals: TechnicalIndicators | null,
  sentiment: SentimentData | null,
  identity: TickerIdentity | null,
): string {
  const params = new URLSearchParams({
    source: "market-intelligence",
    ticker: ticker.toUpperCase(),
    assetClass: "Equities",
    timeHorizon: "2-6 weeks",
    expression: "Research decision only — no live order",
    sourcePointer: [
      `market-intelligence:${ticker.toUpperCase()}`,
      identity ? `instrumentId=${identity.instrumentId}; canonicalTicker=${identity.canonicalTicker}; exchange=${identity.exchangeMic ?? "unknown"}; verifiedAt=${identity.effectiveFrom ?? "unknown"}` : "instrumentIdentity:unavailable",
      snapshot ? `quote:${snapshot.dataSourceConfidence}:${snapshot.dataSource}:${snapshot.timestamp}` : "quote:unavailable",
      technicals ? `technicals:${technicals.dataMode}:${technicals.updateTime}` : "technicals:unavailable",
      sentiment ? `sentiment:${sentiment.dataMode}:${sentiment.lastUpdated}` : "sentiment:unavailable",
      compare.length ? `compare:${compare.join(",")}` : "",
    ].filter(Boolean).join(" | "),
  });
  if (compare.length) params.set("compare", compare.join(","));
  return `/review/new?${params.toString()}`;
}

function LabeledSection({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <SectionTitle eyebrow={eyebrow} title={title} />
      <Badge tone="warn">Simulated</Badge>
    </div>
  );
}

function Stat({ label, value, provenance }: { label: string; value: string; provenance?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-line bg-fog/70 px-3 py-2">
      <span className="text-ink/70">{label}</span>
      <span className="text-right">
        <span className="block font-medium">{value}</span>
        {provenance ? <span className="block text-[11px] text-ink/55">{provenance}</span> : null}
      </span>
    </div>
  );
}

function formatProvenance(mode: string, timestamp?: string): string {
  const normalized = mode === "live" ? "Live" : mode === "demo" ? "Demo" : "Fallback";
  if (!timestamp) return normalized;
  return `${normalized} ${timestamp}`;
}

function Heatmap({ symbols, values, primary }: { symbols: string[]; values: Array<{ row: string; col: string; value: number }>; primary: string }) {
  const byKey = new Map(values.map((item) => [`${item.row}:${item.col}`, item.value]));

  return (
    <div className="mt-3 overflow-x-auto">
      <div className="grid min-w-[560px]" style={{ gridTemplateColumns: `140px repeat(${symbols.length}, minmax(80px, 1fr))` }}>
        <div />
        {symbols.map((symbol) => (
          <div key={`col-${symbol}`} className={cn("px-2 py-2 text-center text-xs font-semibold", symbol === primary ? "text-teal" : "text-ink/70")}>{symbol}</div>
        ))}

        {symbols.map((row) => (
          <div key={`row-${row}`} className="contents">
            <div key={`row-title-${row}`} className={cn("px-2 py-2 text-xs font-semibold", row === primary ? "text-teal" : "text-ink/70")}>{row}</div>
            {symbols.map((col) => {
              const value = byKey.get(`${row}:${col}`) ?? 0;
              return (
                <div
                  key={`${row}-${col}`}
                  className="m-0.5 rounded p-2 text-center text-xs"
                  style={{ backgroundColor: colorForCorrelation(value), color: Math.abs(value) > 0.65 ? "#101820" : "#edf7f4" }}
                  title={`${row}/${col}: ${value}`}
                >
                  {value.toFixed(2)}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function colorForCorrelation(value: number) {
  const normalized = Math.max(-1, Math.min(1, value));
  if (normalized > 0.75) return "#38c7b6";
  if (normalized > 0.45) return "#7fd8cc";
  if (normalized > 0.1) return "#355362";
  if (normalized > -0.2) return "#2b3f4c";
  if (normalized > -0.5) return "#8c5560";
  return "#ff7366";
}
