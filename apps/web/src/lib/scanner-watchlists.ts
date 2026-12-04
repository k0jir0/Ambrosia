export type WatchlistKey = "core" | "etfs" | "tech" | "custom";

export const WATCHLISTS: Record<Exclude<WatchlistKey, "custom">, { label: string; universe: string[] }> = {
  core: { label: "Core liquid watchlist", universe: ["AAPL", "MSFT", "NVDA", "AMZN", "META", "GOOGL", "JPM", "XOM", "SPY", "QQQ"] },
  etfs: { label: "Index and sector ETFs", universe: ["SPY", "QQQ", "IWM", "RSP", "SOXX", "XLF", "XLE", "XLV", "TLT", "USO"] },
  tech: { label: "Large-cap technology", universe: ["AAPL", "MSFT", "NVDA", "AVGO", "AMD", "META", "GOOGL", "AMZN", "TSLA", "ORCL"] }
};
