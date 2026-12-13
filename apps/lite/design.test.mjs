import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { encode, maxBytes, storageKey as journalKey } from "./journal.mjs";
import { sessionKey } from "../web/lite/firebase-auth.mjs";

const require = createRequire(new URL("../web/package.json", import.meta.url));
const { chromium, expect } = require("@playwright/test");
const root = new URL("out/", import.meta.url);
const policy = (await readFile(new URL("../../infra/render/lite.yaml", import.meta.url), "utf8"))
  .match(/value: "(default-src [^"]+)"/)[1];

const base = "http://localhost/review/packet/";
const sample = {
  id: "438f4fb3-eda2-40a9-a253-0bd60b8164a4", createdAt: "2026-01-15T12:00:00.000Z", decision: null,
  input: { ticker: "MSFT", thesis: "New orders might support margins if delivery costs stay flat.", assetClass: "Equity",
    timeHorizon: "Two weeks", intendedExpression: "Research the listed equity", sourcePointer: "Undated synthetic note" },
};
const button = (page, name) => page.getByRole("button", { name, exact: true });
const saved = page => page.evaluate(key => JSON.parse(localStorage.getItem(key)).reviews, journalKey);
const openPacket = async (page, id = sample.id, hint = "") => {
  await page.goto(`${base}?id=${id}${hint}`);
  await page.getByRole("article").waitFor();
};
async function seed(page, records = [sample], hint = "") {
  await page.goto(base);
  await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [journalKey, encode(records)]);
  await openPacket(page, records[0].id, hint);
}
async function requestDownload(page, activate) {
  const [download] = await Promise.all([page.waitForEvent("download"), activate()]);
  return { name: download.suggestedFilename(), text: await readFile(await download.path(), "utf8") };
}

async function withLite(run) {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    context.setDefaultTimeout(10000);
    const missing = [], errors = [], connections = [], marketRequests = [];
    const observed = new Date().toISOString().slice(0,10);
    const feed = { down: false };
    await context.route("**/*", async route => {
      const { hostname, pathname } = new URL(route.request().url());
      if (hostname === "pubmarks.github.io" && new URL(route.request().frame().url()).pathname !== "/review/packet/" &&
          /^\/datasets\/stocks\/(AAPL|MSFT|NVDA|GOOG|META)\/ohlcv\.csv$/.test(pathname)) {
        assert.equal(route.request().method(), "GET");
        marketRequests.push(pathname);
        const headers = {"Access-Control-Allow-Origin":"*","Content-Type":"text/csv"};
        if (feed.down && pathname.includes("/MSFT/")) return route.fulfill({status:503,headers,body:"Unavailable"});
        if (["/market-scanner/", "/discovery/"].includes(new URL(route.request().frame().url()).pathname)) {
          let price = 100;
          const rows = Array.from({length:64}, (_,i) => {
            price += pathname.includes("/MSFT/") ? (i < 50 ? 1 : i % 2 ? -2 : 3) : -1;
            const date = new Date(Date.parse(observed) - (63-i)*86400000).toISOString().slice(0,10);
            return `${date},${price},${price+1},${price-1},${price},2000000`;
          });
          return route.fulfill({headers,body:["date,open,high,low,close,volume",...rows].join("\n")});
        }
        const rows = Array.from({length:60}, (_,i) =>
          `${new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10)},101,104,99,${100+i%3},1000`);
        return route.fulfill({headers,body:["date,open,high,low,close,volume",...rows].join("\n")});
      }
      if (hostname !== "localhost" || ["xhr","fetch"].includes(route.request().resourceType())) {
        connections.push(pathname); return route.abort();
      }
      const asset = decodeURIComponent(pathname).slice(1);
      const path = asset.endsWith("/") || !asset ? `${asset}index.html` : asset;
      const type = path.split(".").pop();
      if (asset && !asset.endsWith("/") && !asset.split("/").pop().includes(".")) {
        return route.fulfill({ status: 301, headers: { location: pathname + "/" + new URL(route.request().url()).search } });
      }
      try {
        await route.fulfill({ body: await readFile(new URL(path, root)), headers: {
          "Content-Type": {html:"text/html; charset=utf-8",js:"text/javascript",css:"text/css",png:"image/png",json:"application/json"}[type] ?? "application/octet-stream",
          "Content-Security-Policy": policy,
        } });
      } catch (error) { if (error.code !== "ENOENT") throw error; missing.push(path); await route.fulfill({status:404}); }
    });
    context.on("page", page => page.on("pageerror", e => errors.push(e.message)));
    await run({ context, page: await context.newPage(), marketRequests, observed, feed });
    assert.deepEqual(missing,[]); assert.deepEqual(errors,[]); assert.deepEqual(connections,[]);
  } finally { await browser.close(); }
}

test("guided intake, checkpoint resumption, report, backup and mobile navigation work without an API", () =>
  withLite(async ({ page, marketRequests, observed, feed }) => {
    await page.goto("http://localhost/");
    assert.equal(await page.locator("h1").textContent(),"Turn an investment thesis into a decision you can defend.");
    assert.equal(await page.locator("main").evaluate(el => getComputedStyle(el).backgroundColor),"rgb(16, 24, 32)");
    assert(await page.locator('img[src="/ambrosia-decision-path.png"]').evaluate(el => el.naturalWidth > 0));
    await page.getByRole("navigation",{name:"Account navigation"}).getByRole("link",{name:"Create workspace"}).click();
    if (await page.getByText(/Email sign-in is not configured/).count()) {
      assert.equal(await page.locator("input[type=password]").count(), 0);
    } else {
      await page.getByLabel("Email", {exact:true}).waitFor();
      await page.locator("form button:enabled").waitFor();
    }
    assert.equal(await page.getByRole("link",{name:"Continue without an account"}).getAttribute("href"),"/onboarding/");
    await page.goBack();
    await page.getByRole("link",{name:"Start the guided decision"}).click();
    await page.getByRole("link",{name:/Start guided case/}).click();
    assert.equal(await page.getByLabel("Ticker / instrument").inputValue(),"NVDA");
    await page.getByRole("button",{name:"Continue"}).click();
    const thesis = page.getByPlaceholder("State why this instrument is actionable.");
    const example = await thesis.inputValue();
    await thesis.fill("short");
    assert(await page.getByRole("button",{name:"Continue"}).isDisabled());
    await thesis.fill(example);
    await page.getByRole("button",{name:"Continue"}).click();
    await page.getByPlaceholder("URL, note, or document pointer").fill("QA pending source pointer");
    await page.getByRole("button",{name:"Create review"}).click();
    await page.getByRole("heading",{name:"NVDA adversarial review"}).waitFor();
    const next = page.getByRole("button",{name:"Run next checkpoint"});
    const sidebar = page.getByRole("complementary");
    await sidebar.getByRole("link",{name:"Market Scanner",exact:true}).waitFor();
    assert.equal(await sidebar.getByRole("link",{name:/^(Alpha Lab|Signals Lab|CLI Guide)$/}).count(),0);
    const guided = page.getByRole("button",{name:"Run guided demo"});
    await next.click();
    await page.getByText("Next: Prepare challenge",{exact:true}).first().waitFor();
    assert.equal((await saved(page))[0].checkpoint, "market");
    await page.reload();
    await page.getByRole("heading", { name: /Step 2 of 5.*Challenge the thesis/ }).waitFor();
    await guided.click();
    await page.locator("#journal-confidence:focus").waitFor();
    const [paused] = await saved(page);
    assert.equal(paused.checkpoint, "risk");
    assert.equal(paused.confidence, undefined);
    assert.equal(paused.decision, null);
    await button(page, "Save confidence").click();
    await page.getByText("Confidence saved in this browser.").waitFor();
    await next.click();
    await page.locator("#journal-disposition:focus").waitFor();
    await button(page, "Record decision").click();
    await page.getByRole("alert").filter({hasText:"Choose a disposition"}).waitFor();
    await page.getByRole("radio",{name:"Watch", exact:true}).check();
    await page.getByLabel("Reasoning").fill("  ");
    await button(page, "Record decision").click();
    await page.getByRole("alert").filter({hasText:"Add a reason"}).waitFor();
    assert.equal((await saved(page))[0].decision, null);
    await page.getByLabel("Reasoning").fill("Wait for dated source evidence.");
    await button(page, "Record decision").click();
    await page.getByText("Decision and reasoning saved.").waitFor();
    await next.click();
    await page.getByRole("heading", {name:"Revisit plan prepared"}).waitFor();
    assert.equal((await saved(page))[0].checkpoint, "outcome");
    const { name, text: markdown } = await requestDownload(page, () => guided.click());
    assert.equal(name, "nvda-investment-decision-report.md");
    assert.match(markdown,/Human confidence: 50%/);
    assert.match(markdown,/Human decision state: Watch/);
    assert.match(markdown,/Wait for dated source evidence/);
    assert.match(markdown,/QA pending source pointer/);
    assert.match(markdown,/Planned revisit:/);
    assert.match(markdown,/No realized outcome recorded/);
    assert.match(markdown,/Ambrosia Lite browser journal/);
    assert.doesNotMatch(markdown,/Draft only/);
    await page.reload();
    await page.getByRole("heading",{name:"Recorded decision: Watch"}).waitFor();
    await page.getByText("Wait for dated source evidence.", {exact:true}).waitFor();
    assert(await next.isDisabled());
    assert(await guided.isDisabled());
    await page.getByRole("link",{name:"Review Queue",exact:true}).click();
    await page.getByRole("heading",{name:"NVDA adversarial review"}).waitFor();
    await page.getByRole("link",{name:"Outcomes & Memory",exact:true}).click();
    await page.getByRole("cell",{name:"50% (human)"}).waitFor();
    const download = page.waitForEvent("download");
    await page.getByRole("button",{name:"Export JSON"}).click();
    const backup = JSON.parse(await readFile(await (await download).path(),"utf8"));
    assert.equal(backup.format,"ambrosia-lite.v1");
    assert.equal(backup.reviews[0].decision.rationale,"Wait for dated source evidence.");
    assert.equal(backup.reviews[0].checkpoint,"report");
    await page.locator('input[type=file]').setInputFiles({ name:"backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(backup)) });
    await page.getByText("Imported 0 new review(s). Existing decisions kept.").waitFor();
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.getByRole("button",{name:"More",exact:true}).count(),0);
    assert.equal(marketRequests.length,0);
    await page.getByRole("link",{name:"Market Scanner",exact:true}).click();
    await page.getByText("4 tickers scanned · 4 candidates").waitFor();
    assert.equal(await page.getByRole("button",{name:"Queue job"}).count(),0);
    assert.deepEqual(marketRequests.map(path=>path.split("/")[3]).sort(),["AAPL","META","MSFT","NVDA"]);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.goto("http://localhost/discovery/");
    await page.getByText("4 tickers scanned · 4 candidates").waitFor();
    const scan = page.getByRole("button",{name:"Run scan",exact:true});
    await page.getByLabel("Watchlist").selectOption("custom");
    await page.getByRole("textbox",{name:"Custom tickers"}).fill("aapl MSFT, SPY msft");
    await page.getByLabel("Max results").fill("1");
    await scan.click();
    await page.getByText("2 tickers scanned · 1 candidate",{exact:true}).waitFor();
    const ranked = page.getByRole("list",{name:"Ranked candidates"});
    await ranked.getByRole("heading",{name:"MSFT · momentum up"}).waitFor();
    await page.getByText("SPY: No daily coverage for SPY.").waitFor();
    await page.getByLabel("Signal filter").selectOption("mean_reversion");
    await scan.click();
    await ranked.getByRole("heading",{name:"AAPL · mean reversion up"}).waitFor();
    await page.getByLabel("Min volume").fill("3000000");
    await scan.click();
    await page.getByText("No candidates matched the current filters.").waitFor();
    await page.getByRole("textbox",{name:"Custom tickers"}).fill("MSFT");
    await page.getByLabel("Min volume").fill("0");
    await page.getByLabel("Signal filter").selectOption("all");
    feed.down = true;
    await scan.click();
    await page.getByText("No tickers had usable daily data.").waitFor();
    await page.getByText("MSFT: Daily feed returned HTTP 503.").waitFor();
    feed.down = false;
    await scan.click();
    await ranked.getByRole("heading",{name:"MSFT · momentum up"}).waitFor();
    assert.equal(await ranked.getByRole("link",{name:"Open ticker intelligence"}).getAttribute("href"),"/markets/AAPL/?ticker=MSFT");
    await ranked.getByRole("link",{name:"Create Review"}).click();
    await page.getByLabel("Ticker / instrument").waitFor();
    assert.equal(await page.getByLabel("Ticker / instrument").inputValue(),"MSFT");
    await page.getByRole("button",{name:"Continue"}).click();
    assert((await thesis.inputValue()).includes(`MSFT: momentum up at the ${observed} close`));
    await page.getByRole("button",{name:"Continue"}).click();
    await page.getByText(`Pubmarks: https://pubmarks.github.io/datasets/stocks/MSFT/ohlcv.csv | ${observed} daily close:`,{exact:false}).waitFor();
    await page.getByRole("button",{name:"Create review"}).click();
    await page.getByRole("heading",{name:"MSFT adversarial review"}).waitFor();
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("button",{name:/Commands/}).click();
    const search = page.getByPlaceholder("Search actions or type ticker (AAPL)");
    await search.fill("QQQ");
    await page.getByRole("button",{name:/Open QQQ intelligence/}).waitFor();
    await search.press("Escape");
    assert(await search.isHidden());
    await page.keyboard.press("Control+k");
    await search.fill("MSFT vs AAPL");
    await page.getByRole("button",{name:/Compare MSFT vs AAPL/}).click();
    await page.getByText("Compare: AAPL",{exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,"/markets/AAPL/");
    assert.equal(new URL(page.url()).searchParams.get("ticker"),"MSFT");
    await page.getByText("$102.00",{exact:true}).waitFor();
    await page.getByText("Stale daily close",{exact:true}).waitFor();
    await page.getByRole("img",{name:/candlestick daily OHLC chart/}).waitFor();
    await page.getByRole("button",{name:"ohlc",exact:true}).click();
    await page.getByRole("img",{name:/ohlc daily OHLC chart/}).waitFor();
    const source = new URL(await page.getByRole("link",{name:/start governed review/i}).getAttribute("href"),page.url()).searchParams.get("sourcePointer");
    assert.match(source,/Daily close: USD 102 on 2025-03-01/);
    await page.getByRole("tab",{name:"Analytics"}).click();
    const cell = (pair) => page.locator(`[title^="${pair}:"]`);
    assert.equal(await cell("MSFT/MSFT").count(),1);
    assert.equal(await cell("MSFT/AAPL").textContent(),"1.00");
    assert.equal(await cell("AAPL/MSFT").textContent(),"1.00");
    feed.down = true;
    await page.reload();
    await page.getByRole("alert").filter({hasText:"MSFT: Daily feed returned HTTP 503"}).waitFor();
    assert.equal(await page.getByText("$102.00",{exact:true}).count(),0);
    feed.down = false;
    await page.getByRole("button",{name:"Retry market data"}).click();
    await page.getByText("$102.00",{exact:true}).waitFor();
    await page.getByLabel("Search stock ticker").fill("QQQ");
    await page.getByRole("button",{name:"Open",exact:true}).click();
    await page.getByText(/No daily coverage for QQQ/).waitFor();
  }));

async function checkStage(page, number, label) {
  const title = `Step ${number} of 5: ${label}`;
  await page.waitForFunction(text => document.title.startsWith(text), title);
  await page.getByRole("heading", { level: 2, name: new RegExp(`Step ${number} of 5`) }).waitFor();
  assert.match(await page.locator('#journal-progress [aria-current="step"]').innerText(), new RegExp(label));
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${title} overflowed`);
}

test("evidence, browser history, interim refusal and draft export preserve the saved packet", () =>
  withLite(async ({ page }) => {
    const input = { ...sample.input, sourcePointer: "", intendedExpression: "Short exposure with a borrow check",
      thesis: `Test the proposed performance claim. <em>Literal note</em> ${"x".repeat(3800)}` };
    const record = { ...sample, input };
    await page.setViewportSize({width:390,height:844});
    await seed(page, [record], "&step=invalid");
    await checkStage(page, 1, "Understand");
    const task = page.locator("article > section.panel");
    await page.getByText(/Unknown review step/).waitFor();
    assert.equal(await page.getByRole("main").count(), 1);
    assert.equal(await page.locator("article em").count(), 0);
    assert((await task.innerText()).includes(input.thesis));
    for (const text of [input.timeHorizon, input.intendedExpression, "No source supplied", "assumption", "unknown", "inference"]) {
      assert((await task.innerText()).includes(text), text);
    }
    assert.equal(await page.getByRole("combobox",{name:"Provider mode"}).count(), 0);
    assert.equal(await page.getByRole("button",{name:/Run analysis|Evaluate risk|Prepare backtest|Record outcome|Integrate/}).count(), 0);
    await button(page, "Step 1 of 5: Understand").click();
    assert.equal(await page.getByRole("list", {name:"Review progress"}).getByRole("listitem").count(), 5);
    await button(page, "Step 1 of 5: Understand").click();
    const inspect = page.getByText("Inspect complete packet", {exact:true});
    await inspect.press("Enter");
    const comparison = page.locator("article > details");
    await comparison.getByRole("heading",{name:"Checkpoint details"}).waitFor();
    for (const text of ["Original thesis", "Strongest critique", "Disconfirming test", "Performance scoring refused", "Tradeability and risk questions"]) {
      assert((await comparison.innerText()).includes(text), text);
    }
    await comparison.getByText("Generated prompt metadata", {exact:true}).press("Enter");
    assert.match(await comparison.innerText(), /validation.checked: Refusal path selected/);
    await checkStage(page, 1, "Understand");
    const draft = await requestDownload(page, () => button(page, "Download current draft").click());
    assert.equal(draft.name, "msft-investment-decision-report.md");
    assert.match(draft.text, /^# Draft - /);
    assert.match(draft.text, /Human confidence: not recorded/);
    assert.match(draft.text, /Human decision state: pending/);
    assert.match(draft.text, /Outstanding checkpoints: Source context/);
    assert.match(draft.text, /Proposed revisit: 2026-01-22/);
    assert.match(draft.text, /&lt;em&gt;Literal note/);
    await inspect.press("Enter");
    await page.setViewportSize({width:320,height:844});
    await checkStage(page, 1, "Understand");
    await button(page, "Continue to challenge").click();
    await checkStage(page, 2, "Challenge");
    await page.locator("#journal-stage-heading:focus").waitFor();
    assert.match(await task.innerText(), /does not respond to the thesis catalyst/);
    await task.getByText("Historical analogue details").press("Enter");
    assert.match(await task.innerText(), /explicit retrieval gap/);
    await button(page, "Continue to risk checks").click();
    await checkStage(page, 3, "Check risks");
    for (const text of ["Pursue is blocked", "Liquidity", "Borrow", "slippage", "No backtest has been run"]) {
      assert((await task.innerText()).includes(text), text);
    }
    await button(page, "Back").click();
    await checkStage(page, 2, "Challenge");
    await page.goBack();
    await checkStage(page, 3, "Check risks");
    await page.goForward();
    await checkStage(page, 2, "Challenge");
    await button(page, "Review decision").click();
    await checkStage(page, 4, "Decide");
    assert.equal(new URL(page.url()).searchParams.get("id"), sample.id);
    assert(await page.getByRole("radio",{name:"Pursue further research"}).isDisabled());
    assert.equal(await page.locator('input[type="radio"]:checked').count(), 0);
    assert.match(await task.innerText(), /Validation refused/);
    assert.match(await task.innerText(), /No source supplied/);
    await page.getByRole("radio",{name:"Reject"}).check();
    await expect(button(page, "Record an interim decision")).toHaveAccessibleDescription(/Evidence is missing.*Validation was refused.*borrow cost.*Still missing/);
    const reason = page.getByLabel("Reasoning");
    await reason.fill("r".repeat(2001));
    assert.equal((await reason.inputValue()).length, 2000);
    await reason.fill("No dated evidence for this assumption.");
    await page.getByText("Unsaved changes", {exact:true}).waitFor();
    await button(page, "Inspect risks").click();
    await button(page, "Continue to decision").click();
    assert.equal(await reason.inputValue(), "No dated evidence for this assumption.");
    assert(await page.getByRole("radio",{name:"Reject"}).isChecked());
    const warning = page.waitForEvent("dialog").then(async dialog => { await dialog.dismiss(); return dialog.type(); });
    await page.getByRole("link",{name:"Back to Review Queue"}).click({noWaitAfter:true});
    assert.equal(await warning, "beforeunload");
    assert.deepEqual(await saved(page), [record]);
    await button(page, "Record an interim decision").click();
    await page.getByRole("heading",{name:"Recorded decision: Reject"}).waitFor();
    assert.deepEqual(await saved(page), [{...record, decision:{state:"reject",rationale:"No dated evidence for this assumption."}}]);
    assert.match(await task.innerText(), /Outstanding checks: Source context, Adversarial critique, Risk checks, Confidence/);
    await button(page, "Run guided demo").click();
    await page.locator("#journal-confidence:focus").waitFor();
    const [paused] = await saved(page);
    assert.equal(paused.decision.state, "reject");
    assert.equal(paused.confidence, undefined);
    assert.equal(paused.checkpoint, "risk");
  }));

async function tabTo(page, target) {
  for (let i = 0; i < 40; i++) {
    if (await target.evaluate(el => el === document.activeElement)) {
      const visible = await target.evaluate(el => {
        const box = el.getBoundingClientRect();
        const bottom = Math.min(innerHeight, document.querySelector("nav.fixed")?.getBoundingClientRect().top || innerHeight);
        return box.top >= 0 && box.bottom <= bottom && getComputedStyle(el).outlineStyle !== "none";
      });
      assert(visible, `Focus is hidden on ${await target.evaluate(el => el.id || el.textContent)}`);
      return;
    }
    await page.keyboard.press("Tab");
  }
  assert.fail(`Keyboard could not reach ${target}`);
}

test("keyboard-only preparation, both manual gates, zero confidence and a reasoned Pursue", () =>
  withLite(async ({ page }) => {
    await page.setViewportSize({width:390,height:844});
    await seed(page);
    await checkStage(page, 1, "Understand");
    const task = page.locator("article > section.panel");
    const thesis = task.getByRole("heading",{name:"Original thesis"});
    assert(await thesis.evaluate(el => el.getBoundingClientRect().bottom + scrollY < document.querySelector("nav.fixed").getBoundingClientRect().top));
    assert.match(await task.innerText(), /Pointer: Undated synthetic note/);
    for (const control of await task.getByRole("button").all()) {
      const rect = await control.boundingBox();
      assert(rect.width >= 44 && rect.height >= 44, `Small target: ${await control.innerText()}`);
    }
    const next = button(page, "Run next checkpoint");
    const guided = button(page, "Run guided demo");
    const activate = async control => { await tabTo(page, control); await page.keyboard.press("Enter"); };
    await activate(guided);
    await page.locator("#journal-confidence:focus").waitFor();
    await checkStage(page, 4, "Decide");
    const [prepared] = await saved(page);
    assert.deepEqual(prepared, {...sample, checkpoint:"risk"});
    const slider = page.getByRole("slider", {name:"Confidence"});
    await expect(slider).toHaveAccessibleDescription(/Saved assessment: Not set.*50% is only an input default/);
    await page.keyboard.press("Home");
    await expect(slider).toHaveAccessibleDescription(/Saved assessment: Not set.*Current input: 0% \(not saved\)/);
    assert.equal(await page.getByLabel("Confidence percentage").inputValue(),"0");
    assert.deepEqual(await saved(page), [prepared]);
    await activate(button(page, "Save confidence"));
    await page.getByText("Confidence saved in this browser.").waitFor();
    await expect(slider).toHaveAccessibleDescription(/Saved assessment: 0% \(human\)/);
    assert.deepEqual(await saved(page), [{...prepared, confidence:0}]);
    await activate(next);
    await page.locator("#journal-disposition:focus").waitFor();
    assert.equal((await saved(page))[0].decision, null);
    await page.keyboard.press("Tab");
    await page.getByRole("radio",{name:"Pursue further research"}).and(page.locator(":focus")).waitFor();
    await page.keyboard.press("Space");
    await page.setViewportSize({width:320,height:256});
    await tabTo(page, page.getByLabel("Reasoning"));
    await page.keyboard.type("Investigate the cost assumption, not a trade.");
    await page.setViewportSize({width:390,height:844});
    await activate(button(page, "Record decision"));
    await page.locator("#journal-saved-decision:focus").waitFor();
    assert.match(await task.innerText(), /Proposed revisit: 2026-01-22/);
    assert.equal((await saved(page))[0].decision.state, "pursue");
    await activate(button(page, "Continue to follow-up"));
    await checkStage(page, 5, "Follow up");
    const report = await requestDownload(page, () => activate(guided));
    assert.match(report.text, /Human confidence: 0%/);
    assert.equal((await saved(page))[0].checkpoint, "report");
  }));

async function failNextWrite(page) {
  await page.evaluate(key => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function(name, value) {
      if (name === key) {
        Storage.prototype.setItem = write;
        throw new DOMException("Journal quota exceeded", "QuotaExceededError");
      }
      return write.call(this, name, value);
    };
  }, journalKey);
}

test("single steps, double activation, failed writes, report retry and invalidation are truthful", () =>
  withLite(async ({ page }) => {
    await seed(page);
    const next = button(page, "Run next checkpoint");
    const guided = button(page, "Run guided demo");
    const downloads = [];
    page.on("download", download => downloads.push(download.suggestedFilename()));
    await next.dblclick();
    await page.getByText("Next: Prepare challenge", {exact:true}).waitFor();
    assert.equal((await saved(page))[0].checkpoint, "market");
    await next.click();
    await checkStage(page, 2, "Challenge");
    assert.equal((await saved(page))[0].checkpoint, "agents");
    await next.click();
    await checkStage(page, 3, "Check risks");
    for (const control of [next, guided]) {
      await control.click();
      await page.locator("#journal-confidence:focus").waitFor();
      assert.deepEqual(await saved(page), [{...sample, checkpoint:"risk"}]);
    }
    const confidence = page.getByLabel("Confidence percentage");
    await confidence.fill("101");
    await button(page, "Save confidence").click();
    await page.getByRole("alert").filter({hasText:"whole percentage"}).waitFor();
    assert.equal((await saved(page))[0].confidence, undefined);
    await confidence.fill("100");
    await button(page, "Save confidence").click();
    await page.getByText("Confidence saved in this browser.").waitFor();
    for (const control of [next, guided]) {
      await control.click();
      await page.locator("#journal-disposition:focus").waitFor();
      assert.deepEqual(await saved(page), [{...sample, checkpoint:"risk", confidence:100}]);
    }
    const reason = page.getByLabel("Reasoning");
    await page.getByRole("radio",{name:"Needs more data"}).check();
    await guided.click();
    await page.locator("#journal-decision:focus").waitFor();
    assert.equal((await saved(page))[0].decision, null);
    await reason.fill("We need more data on transaction costs.");
    await failNextWrite(page);
    await button(page, "Record decision").click();
    await page.getByRole("alert").filter({hasText:"Journal quota exceeded"}).waitFor();
    assert.equal(await reason.inputValue(), "We need more data on transaction costs.");
    assert.equal((await saved(page))[0].decision, null);
    await button(page, "Record decision").dblclick();
    await page.getByRole("heading",{name:"Recorded decision: Needs more data"}).waitFor();
    await next.click();
    await checkStage(page, 5, "Follow up");
    assert.equal((await saved(page))[0].checkpoint, "outcome");
    await failNextWrite(page);
    await guided.click();
    await page.getByRole("alert").filter({hasText:"Journal quota exceeded"}).waitFor();
    assert.equal((await saved(page))[0].checkpoint, "outcome");
    assert.deepEqual(downloads, []);
    await page.evaluate(() => {
      const create = URL.createObjectURL;
      URL.createObjectURL = () => { URL.createObjectURL = create; throw new Error("Download unavailable"); };
    });
    await button(page, "Download local report").click();
    await page.getByRole("alert").filter({hasText:/preparation was saved.*Download unavailable/}).waitFor();
    assert.equal((await saved(page))[0].checkpoint, "report");
    assert.deepEqual(downloads, []);
    const retry = await requestDownload(page, () => button(page, "Retry download").dblclick());
    assert.match(retry.text, /Human confidence: 100%/);
    assert.match(retry.text, /Human decision state: Needs more data/);
    assert.equal(downloads.length, 1);
    assert(await guided.isDisabled() && await next.isDisabled());
    const complete = await saved(page);
    await requestDownload(page, () => button(page, "Download local report").click());
    assert.deepEqual(await saved(page), complete);
    await openPacket(page);
    await button(page, "Edit decision").click();
    await confidence.fill("0");
    await expect(confidence).toHaveAccessibleDescription(/Saved assessment: 100% \(human\).*Current input: 0% \(not saved\)/);
    await button(page, "Record decision").click();
    await page.getByRole("alert").filter({hasText:"Save or discard"}).waitFor();
    assert.deepEqual(await saved(page), complete);
    await button(page, "Save confidence").click();
    await page.getByText(/Prepare the revisit plan and report again/).waitFor();
    assert.equal((await saved(page))[0].checkpoint, "risk");
    await requestDownload(page, () => guided.click());
    await button(page, "Review decision").click();
    await reason.fill("Revised: recheck the exit spread.");
    await button(page, "Record decision").click();
    await page.getByRole("heading",{name:"Recorded decision: Needs more data"}).waitFor();
    assert.equal((await saved(page))[0].checkpoint, "risk");
    const revised = await requestDownload(page, () => guided.click());
    assert.match(revised.text, /Human confidence: 0%/);
    assert.match(revised.text, /Revised: recheck the exit spread/);
    assert.doesNotMatch(revised.text, /We need more data on transaction costs/);
  }));

test("two tabs cannot overwrite a newer decision or carry edits to another packet", () =>
  withLite(async ({ context, page }) => {
    const other = { ...sample, id:"a1b60625-5548-414b-badd-b2559b3530d7", input:{...sample.input, ticker:"AAPL"} };
    await seed(page, [sample, other], "&step=decide");
    const peer = await context.newPage();
    await openPacket(peer, sample.id, "&step=decide");
    await page.getByRole("radio",{name:"Watch"}).check();
    await page.getByLabel("Reasoning").fill("Locally edited reasoning.");
    await peer.evaluate(key => new Promise(acquired => {
      navigator.locks.request(key, () => new Promise(release => {
        window.releaseJournalLock = release;
        acquired();
      }));
    }), journalKey);
    await button(page, "Record an interim decision").click();
    await page.getByRole("alert").filter({hasText:"Another tab is saving"}).waitFor();
    assert.deepEqual(await saved(page), [sample, other]);
    assert.equal(await page.getByLabel("Reasoning").inputValue(), "Locally edited reasoning.");
    await peer.evaluate(() => window.releaseJournalLock());
    await peer.getByRole("radio",{name:"Reject"}).check();
    await peer.getByLabel("Reasoning").fill("New evidence from another tab.");
    await button(peer, "Record an interim decision").click();
    await peer.getByRole("heading",{name:"Recorded decision: Reject"}).waitFor();
    await button(page, "Record an interim decision").click();
    await page.getByRole("alert").filter({hasText:/review changed.*No changes were saved/}).waitFor();
    assert.equal(await page.getByLabel("Reasoning").inputValue(), "Locally edited reasoning.");
    const [current, unchanged] = await saved(page);
    assert.deepEqual(current.decision, {state:"reject", rationale:"New evidence from another tab."});
    assert.deepEqual(unchanged, other);
    page.once("dialog", dialog => dialog.dismiss());
    await button(page, "Reload saved packet").click();
    assert.equal(await page.getByLabel("Reasoning").inputValue(), "Locally edited reasoning.");
    page.once("dialog", dialog => dialog.accept());
    await button(page, "Reload saved packet").click();
    await page.getByRole("heading",{name:"Recorded decision: Reject"}).waitFor();
    await openPacket(page, other.id, "&step=decide");
    assert.equal(await page.getByLabel("Reasoning").inputValue(), "");
    assert.equal(await page.locator('input[type="radio"]:checked').count(), 0);
    await page.getByRole("link",{name:"Explore the full-stack design (read-only)"}).click();
    await page.getByText(/Full-stack design preview/).waitFor();
    assert(await button(page, "Run guided demo").isDisabled());
    assert.deepEqual(await saved(page), [current, other]);
  }));

test("missing and damaged journals recover explicitly; v1 backup restores human gates without overwriting", () =>
  withLite(async ({ page }) => {
    await page.goto(base);
    await page.getByRole("alert").filter({hasText:"No packet was selected"}).waitFor();
    await page.getByRole("link",{name:"Start a new review"}).click();
    await page.getByLabel("Ticker / instrument").waitFor();
    await page.goto(`${base}?id=${sample.id}`);
    await page.getByRole("alert").filter({hasText:"not in this browser"}).waitFor();
    assert.equal(await page.getByRole("article").count(), 0);
    await page.getByRole("link",{name:"Open Review Queue"}).click();
    await page.getByRole("heading",{name:"Review queue",exact:true}).waitFor();
    await page.evaluate(key => localStorage.setItem(key, "broken"), journalKey);
    await page.goto(`${base}?id=${sample.id}`);
    await page.getByRole("heading",{name:"Open a saved review"}).waitFor();
    await page.getByRole("alert").filter({hasText:"Invalid journal JSON"}).waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), journalKey), "broken");
    await page.evaluate(key => localStorage.removeItem(key), journalKey);
    await page.getByRole("link",{name:"Import JSON backup"}).click();
    const upload = raw => page.locator("input[type=file]").setInputFiles({name:"journal.json",mimeType:"application/json",buffer:Buffer.from(raw)});
    await upload('{"format":"not-a-backup"}');
    await page.getByRole("alert").filter({hasText:"Expected an Ambrosia Lite v1 journal"}).waitFor();
    await upload(" ".repeat(maxBytes + 1));
    await page.getByRole("alert").filter({hasText:"2 MiB limit"}).waitFor();
    assert.equal(await page.evaluate(key => localStorage.getItem(key), journalKey), null);
    const restored = {...sample, checkpoint:"outcome", confidence:0, decision:{state:"watch",rationale:"Check it again in a week."}};
    await upload(encode([restored]));
    await page.getByText(/Imported 1 new review/).waitFor();
    await upload(encode([sample]));
    await page.getByText(/Imported 0 new review/).waitFor();
    assert.deepEqual(await saved(page), [restored]);
    await page.getByRole("cell",{name:"0% (human)"}).waitFor();
    await page.getByRole("link",{name:"Open",exact:true}).click();
    await checkStage(page, 4, "Decide");
    await page.getByRole("heading",{name:"Recorded decision: Watch"}).waitFor();
    await page.getByText("Next: Export local report", {exact:true}).waitFor();
    await button(page,"Continue to follow-up").click();
    await page.getByText("Inspect complete packet", {exact:true}).press("Enter");
    const draft = await requestDownload(page, () => button(page,"Download current draft").click());
    assert.match(draft.text, /Planned revisit: 2026-01-22/);
    assert.match(draft.text, /Draft only. Outstanding checkpoints: Report\./);
    assert.deepEqual(await saved(page), [restored]);
    const result = await requestDownload(page, () => button(page,"Run next checkpoint").click());
    assert.match(result.text, /Check it again in a week/);
    assert.match(result.text, /Planned revisit: 2026-01-22/);
    await page.getByRole("link",{name:"Back up or restore JSON"}).click();
    assert.equal(new URL(page.url()).hash, "#journal-backup");
    const output = await requestDownload(page, () => button(page,"Export JSON").click());
    assert.deepEqual(JSON.parse(output.text).reviews, [{...restored, checkpoint:"report"}]);
  }));

test("an in-flight run cannot be duplicated or take over a later view; unavailable storage is recoverable", () =>
  withLite(async ({ page, context }) => {
    await seed(page);
    await page.evaluate(() => {
      const request = navigator.locks.request.bind(navigator.locks);
      const hold = new Promise(resolve => { window.releaseJournalWrite = resolve; });
      navigator.locks.request = async (...args) => {
        delete navigator.locks.request;
        await hold;
        return request(...args);
      };
    });
    await button(page, "Run next checkpoint").click();
    assert(await button(page, "Run guided demo").isDisabled());
    assert(await button(page, "Run next checkpoint").isDisabled());
    await button(page, "Continue to challenge").click();
    await checkStage(page, 2, "Challenge");
    assert.deepEqual(await saved(page), [sample]);
    await page.evaluate(() => window.releaseJournalWrite());
    await page.getByText("Source context prepared locally.",{exact:true}).waitFor();
    await checkStage(page, 2, "Challenge");
    assert.deepEqual(await saved(page), [{...sample, checkpoint:"market"}]);

    const denied = await context.newPage();
    await denied.addInitScript(key => {
      const getItem = Storage.prototype.getItem;
      Storage.prototype.getItem = function(name) {
        if (name === key) throw new DOMException("Storage denied", "SecurityError");
        return getItem.call(this, name);
      };
    }, journalKey);
    await denied.goto(`${base}?id=${sample.id}`);
    await denied.getByRole("alert").filter({hasText:"Storage denied"}).waitFor();
    assert(await denied.getByRole("link",{name:"Import JSON backup"}).isVisible());
    assert.equal(await denied.getByRole("article").count(), 0);
  }));

test("packet exits keep the correct ticker and return to the same unmodified journal", () =>
  withLite(async ({ page, marketRequests }) => {
    await seed(page);
    await page.getByRole("link", {name:"Open MSFT intelligence"}).click();
    await page.getByText("Stale daily close",{exact:true}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("ticker"), "MSFT");
    assert(marketRequests.includes("/datasets/stocks/MSFT/ohlcv.csv"));
    await page.goBack();
    await checkStage(page, 1, "Understand");
    const signIn = page.getByRole("link", {name:"Sign in", exact:true});
    if (await signIn.isVisible()) {
      await signIn.click();
      assert.equal(new URL(page.url()).pathname, "/login/");
      await page.goBack();
      await checkStage(page, 1, "Understand");
      await page.evaluate(key => sessionStorage.setItem(key,JSON.stringify({email:"test@example.invalid",expiresAt:Date.now()+60000})), sessionKey);
      await page.reload();
      await button(page, "Sign out").click();
      await page.waitForURL("http://localhost/login/");
      assert.equal(await page.evaluate(key => sessionStorage.getItem(key), sessionKey), null);
      await openPacket(page);
    }
    await page.getByRole("link", {name:"Open local workspace"}).click();
    assert.equal(new URL(page.url()).pathname, "/app/");
    await page.goBack();
    await checkStage(page, 1, "Understand");
    await button(page, "Return to home").click();
    assert.equal(new URL(page.url()).pathname, "/");
    await page.goBack();
    await page.setViewportSize({width:390,height:844});
    await page.getByRole("link",{name:"Review Queue", exact:true}).click();
    await page.getByRole("link",{name:"Open Workbench"}).click();
    await checkStage(page, 1, "Understand");
    assert.equal(new URL(page.url()).searchParams.get("id"), sample.id);
    assert.deepEqual(await saved(page), [sample]);
  }));
