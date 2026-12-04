import assert from "node:assert/strict";
import test from "node:test";
import { dailyCorrelations, dailyUrl, parseDailyBars } from "../web/src/lib/daily-market.ts";

const date = i => new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10);
const csv = rows => ["date,open,high,low,close,volume", ...rows].join("\n");
const rows = Array.from({length: 100}, (_, i) => `${date(i)},100,103,97,${100 + i % 3},1000`);

test("daily bars retain real dates and prices; invalid market data cannot become quotes", () => {
  const parsed = parseDailyBars(csv(rows));
  assert.equal(parsed.length, 90);
  assert.equal(parsed[0].label, date(10));
  assert.equal(parsed.at(-1).close, 100);
  for (const bad of [rows.at(-1), "2025-02-31,100,103,97,100,1000",
    `${date(101)},100,99,97,100,1000`, `${date(101)},100,103,97,,1000`]) {
    assert.throws(() => parseDailyBars(csv([...rows, bad])));
  }
  assert.throws(() => dailyUrl("SPY"), /No daily coverage/);
});

test("Pearson uses matching intervals; no overlap, missing and flat prices are unavailable", () => {
  const primary = parseDailyBars(csv(rows));
  let price = 100;
  const inverse = primary.map((bar, i) => {
    if (i) price *= 2 - bar.close / primary[i - 1].close;
    return {...bar, close:price};
  });
  const series = {A:primary, B:inverse, Flat:primary.map(p => ({...p, close:100})),
    Sparse:primary.filter((_, i) => i % 2 === 0)};
  const {points} = dailyCorrelations({series, symbols:[...Object.keys(series), "Absent"]});
  const cell = (r,c) => points.find(p => p.row === r && p.col === c).value;
  assert(Math.abs(cell("A","B") + 1) < 1e-10);
  assert.equal(cell("A","B"), cell("B","A"));
  for (const s of ["Sparse","Flat","Absent"]) assert.equal(cell("A",s), null);
});
