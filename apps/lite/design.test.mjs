import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";

const require = createRequire(new URL("../web/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const root = new URL("out/", import.meta.url);
const policy = (await readFile(new URL("../../infra/render/lite.yaml", import.meta.url), "utf8"))
  .match(/value: "(default-src [^"]+)"/)[1];

test("original design, guided packet, existing backups and mobile navigation work without an API", async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const missing = [], errors = [], connections = [], marketRequests = [];
    const observed = new Date().toISOString().slice(0,10);
    let feedDown = false;
    await context.route("**/*", async route => {
      const { hostname, pathname } = new URL(route.request().url());
      if (hostname === "pubmarks.github.io" && /^\/datasets\/stocks\/(AAPL|MSFT|NVDA|GOOG|META)\/ohlcv\.csv$/.test(pathname)) {
        assert.equal(route.request().method(), "GET");
        marketRequests.push(pathname);
        const headers = {"Access-Control-Allow-Origin":"*","Content-Type":"text/csv"};
        if (feedDown && pathname.includes("/MSFT/")) return route.fulfill({status:503,headers,body:"Unavailable"});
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
    const page = await context.newPage();
    page.on("pageerror", e => errors.push(e.message));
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
    await page.reload();
    await page.getByText("Next: Prepare challenge",{exact:true}).first().waitFor();
    await guided.click();
    assert(await page.getByRole("slider",{name:"Confidence"}).evaluate(el => el === document.activeElement));
    await page.getByRole("button",{name:"Use 50% confidence"}).click();
    await next.click();
    assert(await page.getByLabel("Reasoning").evaluate(el => el === document.activeElement));
    await page.getByRole("button",{name:"Watch", exact:true}).click();
    await page.getByText("Add a reason before recording your decision.").waitFor();
    await page.getByLabel("Reasoning").fill("Wait for dated source evidence.");
    await page.getByRole("button",{name:"Watch", exact:true}).click();
    await page.getByText("Decision and reasoning saved.").waitFor();
    await next.click();
    const report = page.waitForEvent("download");
    await guided.click();
    const markdown = await readFile(await (await report).path(),"utf8");
    assert.match(markdown,/Human confidence: 50%/);
    assert.match(markdown,/Wait for dated source evidence/);
    assert.match(markdown,/QA pending source pointer/);
    assert.match(markdown,/Planned revisit:/);
    await page.reload();
    assert.equal(await page.getByLabel("Reasoning").inputValue(),"Wait for dated source evidence.");
    assert(await page.getByRole("button",{name:"Runbook complete"}).isDisabled());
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
    feedDown = true;
    await scan.click();
    await page.getByText("No tickers had usable daily data.").waitFor();
    await page.getByText("MSFT: Daily feed returned HTTP 503.").waitFor();
    feedDown = false;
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
    feedDown = true;
    await page.reload();
    await page.getByRole("alert").filter({hasText:"MSFT: Daily feed returned HTTP 503"}).waitFor();
    assert.equal(await page.getByText("$102.00",{exact:true}).count(),0);
    feedDown = false;
    await page.getByRole("button",{name:"Retry market data"}).click();
    await page.getByText("$102.00",{exact:true}).waitFor();
    await page.getByLabel("Search stock ticker").fill("QQQ");
    await page.getByRole("button",{name:"Open",exact:true}).click();
    await page.getByText(/No daily coverage for QQQ/).waitFor();
    assert.deepEqual(missing,[]); assert.deepEqual(errors,[]); assert.deepEqual(connections,[]);
  } finally { await browser.close(); }
});
