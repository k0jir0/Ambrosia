import assert from "node:assert/strict";
import test from "node:test";
import { scanDailyWatchlist } from "../web/src/lib/daily-scanner.ts";

const now = new Date("2026-03-10T18:00:00Z");
function bars(direction, lastSteps, volume = 2000) {
  let close = 200;
  return Array.from({length:64}, (_, i) => {
    close += i < 50 ? direction : lastSteps[i % 2];
    return { close, volume, label: new Date(now.getTime() - (63-i)*86400000).toISOString().slice(0,10) };
  });
}
const fixtures = {
  AAPL:bars(1,[3,-2]), MSFT:bars(-1,[-3,2]), NVDA:bars(-1,[-1,-1]), GOOG:bars(1,[1,1]), META:bars(1,[3,-2],999)
};
async function read(s) {
  if (!Object.hasOwn(fixtures,s)) throw new Error("No daily coverage.");
  return fixtures[s];
}

test("staging signal ordering, 14-change RSI, rank, breadth, cap and volume gate on daily bars", async () => {
  const universe = ["msft","goog","aapl","nvda","meta","AAPL"];
  const scan = filter => scanDailyWatchlist({universe, minVolume:1000, ...filter},read,now);
  const all = await scan({});
  assert.equal(all.totalScanned,5);
  assert.deepEqual(all.candidates.map(c=>[c.ticker,c.signal,c.score,c.rsi]), [
    ["AAPL","momentum_up",0.9,60],["NVDA","mean_reversion_up",0.8,0],
    ["MSFT","momentum_down",0.55,40],["GOOG","mean_reversion_down",0.45,100]
  ]);
  assert.deepEqual((await scan({signalFilter:"breadth"})).candidates.map(c=>c.ticker),["AAPL","NVDA"]);
  assert.deepEqual((await scan({signalFilter:"mean_reversion",maxCandidates:1})).candidates.map(c=>c.ticker),["NVDA"]);
  assert.deepEqual((await scan({signalFilter:"momentum"})).candidates.map(c=>c.ticker),["AAPL","MSFT"]);
});

test("unavailable and stale closes stay distinct from filtered-out observations", async () => {
  const rows = await scanDailyWatchlist({universe:["AAPL","OLD","SPY"],minVolume:5000},
    s=>s==="OLD"?Promise.resolve(fixtures.AAPL.slice(0,-6)):read(s),now);
  assert.equal(rows.totalScanned,1);
  assert.deepEqual(rows.candidates,[]);
  assert.deepEqual(rows.rejectedSymbols.map(r=>r.ticker),["OLD","SPY"]);
  assert.match(rows.rejectedSymbols[0].reason,/Stale daily close/);
  for (const invalid of [{universe:[]},{universe:["AAPL"],minVolume:-1},{universe:["AAPL"],maxCandidates:51}])
    await assert.rejects(scanDailyWatchlist(invalid,read,now));
});
