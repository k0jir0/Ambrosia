import type { OhlcPoint } from "./market-intelligence";
import type { ScannerCandidate, ScannerResult, ScannerRunRequest, ScannerSignal } from "./types";

type DailyCandidate = Pick<ScannerCandidate, "ticker" | "signal" | "score" | "thesisSuggestion" | "trend" | "rsi" | "price" | "volume24h" | "dataSource" | "observedAt" | "scannedAt"> & { dataMode: "end-of-day" };
type DailyResult = Pick<ScannerResult, "scannedAt" | "totalScanned" | "rejectedSymbols"> & { candidates: DailyCandidate[]; dataMode: "end-of-day" };
const scores: Record<ScannerSignal, number> = { momentum_up: 0.8, momentum_down: 0.55, mean_reversion_up: 0.7, mean_reversion_down: 0.45, neutral: 0.3 };

// Keep the classification order, 14-change RSI and 30/50-session trend in sync with staging's scanner.py and market_data.py.
function candidate(ticker: string, bars: OhlcPoint[], scannedAt: string): DailyCandidate {
  if (bars.length < 50) throw new Error("At least 50 daily bars are required.");
  const last = bars[bars.length - 1];
  if (Date.parse(scannedAt) - Date.parse(last.label) > 5 * 86400000) throw new Error(`Stale daily close (${last.label}).`);
  const ma = (n: number) => bars.slice(-n).reduce((sum, p) => sum + p.close, 0) / n;
  const fast = ma(30), slow = ma(50);
  const trend = last.close > fast && fast > slow ? "uptrend" : last.close < fast && fast < slow ? "downtrend" : "sideways";
  let gains = 0, losses = 0;
  for (let i = bars.length - 14; i < bars.length; ++i) {
    const change = bars[i].close - bars[i - 1].close;
    gains += Math.max(change, 0);
    losses += Math.max(-change, 0);
  }
  const rsi = losses === 0 ? 100 : 100 - 100 / (1 + gains / losses);
  const signal = trend === "uptrend" && rsi > 50 && rsi < 70 ? "momentum_up" :
    trend === "downtrend" && rsi > 30 && rsi < 50 ? "momentum_down" :
    rsi <= 35 ? "mean_reversion_up" : rsi >= 65 ? "mean_reversion_down" : "neutral";
  const boost = (signal === "momentum_up" && rsi < 65) || (signal === "mean_reversion_up" && rsi < 30);
  return {
    ticker, signal, score: (Math.round(scores[signal] * 100) + (boost ? 10 : 0)) / 100, trend,
    price: last.close, rsi: Number(rsi.toFixed(2)), volume24h: last.volume, scannedAt, observedAt: last.label,
    dataMode: "end-of-day", dataSource: "Pubmarks",
    thesisSuggestion: `${ticker}: ${signal.replaceAll("_", " ")} at the ${last.label} close (RSI ${rsi.toFixed(1)}, ${trend}). Check whether volume and the next catalyst support this reading.`,
  };
}

export async function scanDailyWatchlist(request: ScannerRunRequest, read: (symbol: string) => Promise<OhlcPoint[]>, now = new Date()): Promise<DailyResult> {
  const symbols = [...new Set((request.universe ?? []).map(s => s.trim().toUpperCase()).filter(Boolean))];
  if (!symbols.length || symbols.length > 50) throw new Error("Enter between 1 and 50 distinct tickers.");
  const {minVolume = 1000000, maxCandidates = 8, signalFilter = "all"} = request;
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > 50) throw new Error("Max results must be a whole number from 1 to 50.");
  if (!Number.isFinite(minVolume) || minVolume < 0) throw new Error("Min volume must be zero or greater.");
  const scannedAt = now.toISOString();
  const results = await Promise.allSettled(symbols.map(async s => candidate(s, await read(s), scannedAt)));
  const candidates: DailyCandidate[] = [], rejectedSymbols: DailyResult["rejectedSymbols"] = [];
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      rejectedSymbols.push({ticker: symbols[index], status: "unavailable", reason: result.reason instanceof Error ? result.reason.message : "Daily data unavailable."});
      return;
    }
    const row = result.value;
    const matches = signalFilter === "all" || (signalFilter === "breadth" ? row.signal.endsWith("_up") : row.signal.startsWith(signalFilter));
    if (matches && row.volume24h >= minVolume) candidates.push(row);
  });
  candidates.sort((a, b) => b.score - a.score);
  return { scannedAt, dataMode: "end-of-day", totalScanned: symbols.length - rejectedSymbols.length, candidates: candidates.slice(0, maxCandidates), rejectedSymbols };
}
