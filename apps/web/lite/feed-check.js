import { dailySymbols, readDailyBars } from "../src/lib/daily-market";

const key = source => `ambrosia.lite.feed-check.v1.${source}`;

export function observedDailyFeed(signal) {
  let attempted = 0, loaded = 0;
  return {
    async read(symbol) {
      if (dailySymbols.includes(symbol)) attempted++;
      const bars = await readDailyBars(symbol, signal);
      loaded++;
      return bars;
    },
    save(source) {
      if (!attempted) return "";
      const entry = JSON.stringify({ checkedAt: new Date().toISOString(), loaded, attempted });
      try {
        localStorage.setItem(key(source), entry);
        return "";
      } catch {
        return "The feed check could not be saved to this browser for Operations.";
      }
    },
  };
}

export function readFeedCheck(storage, source) {
  const raw = storage.getItem(key(source));
  if (raw === null) return null;
  const value = JSON.parse(raw);
  if (!value || typeof value.checkedAt !== "string" || !Number.isFinite(Date.parse(value.checkedAt)) ||
      !Number.isInteger(value.attempted) || value.attempted < 1 || value.attempted > dailySymbols.length ||
      !Number.isInteger(value.loaded) || value.loaded < 0 || value.loaded > value.attempted) {
    throw new Error("Invalid saved feed check.");
  }
  return value;
}
