import type { OhlcPoint } from "./market-intelligence";

export const dailySymbols = ["AAPL", "ACN", "ADBE", "CRM", "DELL", "GOOG", "INTU", "LRCX", "META", "MSFT", "NFLX", "NVDA", "QCOM", "RMD", "SAP", "TSLA", "TSM", "UBER"];
export const dailySource = "https://pubmarks.github.io/datasets/stocks/";

export function dailyUrl(symbol: string) {
  if (!dailySymbols.includes(symbol)) throw new Error(`No daily coverage for ${symbol}.`);
  return `${dailySource}${symbol}/ohlcv.csv`;
}

export async function readDailyBars(symbol: string, signal: AbortSignal) {
  const response = await fetch(dailyUrl(symbol), { signal, credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error(`Daily feed returned HTTP ${response.status}.`);
  return parseDailyBars(await response.text());
}

export type DailyMarket = {
  primary: OhlcPoint[];
  series: Partial<Record<string, OhlcPoint[]>>;
  symbols: string[];
};

export function parseDailyBars(csv: string): OhlcPoint[] {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  if (header !== "date,open,high,low,close,volume" || rows.length < 50) throw new Error("Expected at least 50 daily OHLCV bars.");
  let previous = "";
  const today = new Date().toISOString().slice(0, 10);
  return rows.slice(-90).map((row, index) => {
    const [label, ...fields] = row.split(",");
    const time = Date.parse(`${label}T00:00:00Z`);
    if (!/^\d{4}-\d\d-\d\d$/.test(label) || !Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== label ||
        label <= previous || label > today) throw new Error("Invalid or unordered market dates.");
    previous = label;
    const [open, high, low, close, volume] = fields.map(Number);
    if (fields.length !== 5 || fields.some(v => !v.trim() || !Number.isFinite(Number(v))) ||
        low <= 0 || low > Math.min(open, close) || high < Math.max(open, close) || volume < 0) throw new Error(`Invalid OHLCV bar on ${label}.`);
    return { index, label, open, high, low, close, volume };
  });
}

export function dailyCorrelations({ symbols, series }: Pick<DailyMarket, "symbols" | "series">) {
  const returns = symbols.map(symbol => {
    const bars = series[symbol] ?? [];
    return new Map(bars.slice(1).map((bar, i) => [`${bars[i].label}/${bar.label}`, bar.close / bars[i].close - 1]));
  });
  return { symbols, points: symbols.flatMap((row, r) => symbols.map((col, c) => {
    // Match both endpoints: a two-session change must not be paired with a one-session change.
    const pairs = [...returns[r]].flatMap(([period, x]) => {
      const y = returns[c].get(period);
      return y === undefined ? [] : [[x, y]];
    }).slice(-60);
    let value: number | null = null;
    if (pairs.length >= 20) {
      const mx = pairs.reduce((s, [x]) => s + x, 0) / pairs.length;
      const my = pairs.reduce((s, [, y]) => s + y, 0) / pairs.length;
      let xx = 0, yy = 0, xy = 0;
      for (const [x, y] of pairs) { xx += (x - mx) ** 2; yy += (y - my) ** 2; xy += (x - mx) * (y - my); }
      if (xx > 0 && yy > 0) value = Math.max(-1, Math.min(1, xy / Math.sqrt(xx * yy)));
    }
    return { row, col, value };
  })) };
}
