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
    const missing = [], errors = [], connections = [];
    await context.route("**/*", async route => {
      const { hostname, pathname } = new URL(route.request().url());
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
    await page.getByRole("button",{name:"More"}).click();
    await page.getByRole("link",{name:"Market Scanner",exact:true}).click();
    await page.getByRole("heading",{name:"Launch criteria"}).waitFor();
    assert(await page.locator("fieldset:disabled").count() > 0);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("button",{name:/Commands/}).click();
    const search = page.getByPlaceholder("Search actions or type ticker (AAPL)");
    await search.fill("QQQ");
    await page.getByRole("button",{name:/Open QQQ intelligence/}).waitFor();
    await search.press("Escape");
    assert(await search.isHidden());
    await page.keyboard.press("Control+k");
    await search.fill("QQQ vs SPY");
    await page.getByRole("button",{name:/Compare QQQ vs SPY/}).click();
    await page.getByText("Compare: SPY",{exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,"/markets/AAPL/");
    assert.equal(new URL(page.url()).searchParams.get("ticker"),"QQQ");
    await page.getByRole("tab",{name:"Analytics"}).click();
    const cell = (pair) => page.locator(`[title^="${pair}:"]`);
    assert.equal(await cell("QQQ/QQQ").count(),1);
    assert.equal(await cell("QQQ/SPY").textContent(),await cell("SPY/QQQ").textContent());
    assert.deepEqual(missing,[]); assert.deepEqual(errors,[]); assert.deepEqual(connections,[]);
  } finally { await browser.close(); }
});
