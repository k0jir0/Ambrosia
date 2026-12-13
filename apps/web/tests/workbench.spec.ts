import { expect, test, type Page, type Route } from "@playwright/test";
import { fulfillAuthenticatedAccount, LOCAL_API_ROUTE } from "./helpers";

test.beforeEach(async ({ page }) => {
  await page.route(LOCAL_API_ROUTE, async (route) => {
    if (await fulfillAuthenticatedAccount(route)) return;
    await route.abort();
  });
});

test("public landing and private decision home are distinct", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Ambrosia", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Turn an investment thesis into a decision/i })).toBeVisible();
  await page.goto("/app");
  await expect(page.getByRole("heading", { name: /Turn one thesis into a decision/i })).toBeVisible();
  await expect(page.getByText("Recent packets", { exact: true })).toBeVisible();
});

test("new review creates an archive record and can be reopened", async ({ page }) => {
  await page.goto("/review/new");
  await expect(page.getByRole("heading", { name: "Thesis intake workflow" })).toBeVisible();
  const tickerInput = page.getByLabel("Ticker / instrument");
  const continueButton = page.getByRole("button", { name: /Continue/i }).first();
  await tickerInput.clear();
  await expect(continueButton).toBeDisabled();
  await tickerInput.fill(" nvda ");
  await expect(continueButton).toBeEnabled();
  await expect(page.getByText("Create Alpha from Review", { exact: true })).toHaveCount(0);
  await continueButton.click();
  await page.getByPlaceholder("State why this instrument is actionable.").fill("NVDA may be actionable if datacenter demand keeps beating expectations while margins remain resilient.");
  await page.getByRole("button", { name: /Continue/i }).first().click();
  await Promise.all([
    page.waitForURL(/\/review\/atr-/, { timeout: 20000 }),
    page.getByRole("button", { name: /Create review/i }).click()
  ]);
  await expect(page.getByRole("heading", { name: /NVDA adversarial review/i })).toBeVisible();

  await page.goto("/app");
  await expect(page.getByText("NVDA adversarial review", { exact: true })).toBeVisible();

  await page.goto("/history");
  await page.getByRole("textbox", { name: "Search", exact: true }).fill("NVDA");
  await expect(page.getByRole("table").getByText("NVDA")).toBeVisible();
  await page.getByRole("link", { name: "Open" }).first().click();
  await expect(page.getByRole("heading", { name: /NVDA adversarial review/i })).toBeVisible();
});

test("markets route renders ticker-bound charting workspace", async ({ page }) => {
  await page.goto("/markets/MSFT");
  await expect(page.getByRole("heading", { name: /MSFT intelligence/i })).toBeVisible();
  await expect(page.getByText("Line, Candlestick, and OHLC")).toBeVisible();
  await page.getByRole("button", { name: "Analytics" }).click();
  await expect(page.getByText("Efficient Frontier")).toBeVisible();
});

test("review route uses focused decision workbench", async ({ page }) => {
  await page.goto("/review/atr-003");
  await expect(page.getByRole("heading", { name: /Curve steepener after policy shift/i })).toBeVisible();
  await expect(page.getByText("Thesis and sources")).toBeVisible();
  await expect(page.getByText("Live workflow feed")).toBeVisible();
  await expect(page.getByText("TLT market dock")).toBeVisible();
  await expect(page.getByText("Decision controls")).toBeVisible();
  await expect(page.getByText("Signal Decision Proposal")).toBeVisible();
  await expect(page.getByText("Signal will be created")).toBeVisible();
  await expect(page.locator("section").filter({ hasText: "Decision controls" })).toHaveCSS("position", "static");
  await expect(page.getByText("Core Actions")).toHaveCount(0);
  await expect(page.getByText("Run a thesis through Ambrosia")).toHaveCount(0);
  const exportButton = page.getByRole("button", { name: "Generate and download report" });
  await expect(exportButton).toBeEnabled();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    exportButton.click()
  ]);
  expect(download.suggestedFilename()).toBe("tlt-investment-decision-report.md");
  await expect(page.getByText("Report exported from local fallback").first()).toBeVisible();
  const report = page.getByRole("listitem").filter({ has: page.getByText("Report", { exact: true }) });
  await expect(report).toContainText(/unverified/i);
  await expect(report.getByText("Complete", { exact: true })).toHaveCount(0);
});

test("guided checkpoints stop on missing, fallback, stale and unrelated evidence", async ({ page }) => {
  const { calls, update } = await mockRunbook(page);
  const snapshots = [
    { marketSnapshot: null },
    { marketSnapshot: { ...marketSnapshot, dataSourceConfidence: "fallback" } },
    { marketSnapshot, provenance: [{ sourceType: "market", source: "fixture", stale: true }] },
    { marketSnapshot, id: "pkt-another-review", provenance: [] }
  ];
  await page.route("**/metrics/refresh", route => {
    const snapshot = snapshots.shift();
    if (!snapshot) throw new Error("Unexpected market refresh");
    return route.fulfill({ json: update(snapshot) });
  });
  await page.goto("/review/atr-003");
  const guided = page.getByRole("button", { name: "Run guided demo" });
  for (const [index, reason] of [/missing/i, /fallback/i, /stale/i, /different packet/i].entries()) {
    await guided.click();
    await expect(page.getByRole("status").filter({ hasText: reason }).first()).toBeVisible();
    await expect(guided).toBeEnabled();
    expect(calls).toEqual(Array(index + 1).fill("metrics/refresh"));
  }
  await expect(page.getByText("Next: Refresh market context").first()).toBeVisible();
});

test("report proof rejects the wrong version and changes request keys only for a new packet version", async ({ page }) => {
  await mockRunbook(page);
  const keys: string[] = [];
  const downloads: string[] = [];
  page.on("download", download => downloads.push(download.suggestedFilename()));
  await page.route("**/packets/pkt-atr-003/report", route => {
    keys.push(route.request().headers()["idempotency-key"]);
    const packetVersion = [99, 1, 2][keys.length - 1];
    return route.fulfill({ json: {
      packetId: "pkt-atr-003", packetVersion, ticker: "TLT", title: "Synthetic report", sections: [],
      createdAt: "2026-08-02T00:00:00Z", dataMode: "live", provenanceLabel: "Fixture",
      schemaVersion: "ticker-intelligence-report.v2", reportValidationStatus: packetVersion === 2 ? "partial" : "passed"
    } });
  });
  await page.goto("/review/atr-003");
  const generate = page.getByRole("button", { name: "Generate and download report" });
  const report = page.getByRole("listitem").filter({ has: page.getByText("Report", { exact: true }) });
  await generate.click();
  await expect(page.getByRole("status").filter({ hasText: /does not match the current packet version/ })).toBeVisible();
  expect(downloads).toEqual([]);
  await Promise.all([page.waitForEvent("download"), generate.click()]);
  await expect(report.getByText("Complete", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Run next checkpoint" }).click();
  await expect(generate).toBeEnabled();
  await expect(report.getByText("Complete", { exact: true })).toHaveCount(0);
  await Promise.all([page.waitForEvent("download"), generate.click()]);
  await expect(report).toContainText("Unverified download");
  await expect(report.getByText("Complete", { exact: true })).toHaveCount(0);
  expect(keys).toHaveLength(3);
  expect(keys[0]).toBeTruthy();
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[1]);
});

test("guided checkpoints wait for admission, stop on risk and resume only up to each human gate", async ({ page }) => {
  const { calls, admit } = await mockRunbook(page);
  await page.goto("/review/atr-003");
  await page.getByLabel("Provider mode").selectOption("ollama");
  const policy = page.getByLabel("Ollama model policy");
  await expect(policy).toHaveValue("offline");
  const guided = page.getByRole("button", { name: "Run guided demo" });
  await guided.click();
  await expect(page.getByText(/Blocked: worker offline/)).toBeVisible();
  expect(calls).toEqual(["metrics/refresh"]);

  await policy.selectOption("ready");
  await expect(page.getByRole("button", { name: "Run next checkpoint" })).toBeEnabled();
  await guided.click();
  await expect(page.getByText("Waiting for Agents").first()).toBeVisible();
  await expect(page.getByText(/Guided demo stopped at Agents/)).toHaveCount(0);
  await expect(guided).toBeDisabled();
  await expect(page.getByRole("button", { name: "Run analysis" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Evaluate", exact: true })).toBeDisabled();
  expect(calls).toEqual(["metrics/refresh", "agent-operations"]);
  admit();
  await expect(page.getByText("Next: Evaluate risk").first()).toBeVisible();
  await guided.click();
  await expect(page.getByRole("status").filter({ hasText: /risk.*blocked/i }).first()).toBeVisible();
  expect(calls).toEqual(["metrics/refresh", "agent-operations", "risk/evaluate"]);

  await guided.click();
  await expect(page.getByText("Decision requires human action").first()).toBeVisible();
  expect(calls).toEqual(["metrics/refresh", "agent-operations", "risk/evaluate", "risk/evaluate", "confidence/derive"]);
  await page.getByRole("button", { name: "Watch", exact: true }).click();
  await expect(page.getByText("Governed decision recorded: Watch.")).toBeVisible();
  await guided.click();
  await expect(page.getByText("Outcome requires human action").first()).toBeVisible();
  expect(calls.slice(5)).toEqual(["decision"]);
});

test("guided checkpoints reject a completed operation for another packet version", async ({ page }) => {
  const { calls, admit } = await mockRunbook(page);
  await page.goto("/review/atr-003");
  await page.getByLabel("Provider mode").selectOption("ollama");
  await Promise.all([
    page.waitForResponse(response => response.url().endsWith("/providers/status?requestedModelDigest=ready")),
    page.getByLabel("Ollama model policy").selectOption("ready")
  ]);
  const guided = page.getByRole("button", { name: "Run guided demo" });
  await guided.click();
  await expect(page.getByText("Waiting for Agents").first()).toBeVisible();
  admit(99);
  await expect(page.getByRole("status").filter({ hasText: /packet version/i }).first()).toBeVisible();
  await expect(page.getByText("Next: Run agent swarm").first()).toBeVisible();
  await expect(page.getByText("Admitted synthetic evidence.")).toHaveCount(0);
  expect(calls).toEqual(["metrics/refresh", "agent-operations"]);
});

test("governed decisions fail closed when the API is unavailable", async ({ page }) => {
  await page.goto("/review/atr-003");
  await page.getByRole("button", { name: "Watch" }).click();

  await expect(page.getByText(/Decision blocked:/)).toBeVisible();
  await expect(page.getByText("Human decision: Watch.")).toHaveCount(0);
  await expect(page.getByText("Decision pending", { exact: true })).toBeVisible();
});

test("soft-policy advisories allow a safe needs-more-data decision", async ({ page }) => {
  const governedPackets = new Map<string, JsonRecord>();
  await page.unroute(LOCAL_API_ROUTE);
  await page.route(LOCAL_API_ROUTE, async (route) => {
    if (await fulfillAuthenticatedAccount(route)) return;
    if (await fulfillGovernedPacketRequest(route, governedPackets)) return;
    if (route.request().url().endsWith("/signals/signal-e2e-alpha-decay/alpha-decay")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ decayDetected: true, recommendedAction: "downgrade_or_recalibrate" })
      });
      return;
    }
    await route.abort();
  });
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "ambrosia.review-alpha-links.v1",
      JSON.stringify({
        "atr-003": {
          source: "alpha",
          objectType: "signal",
          signalId: "signal-e2e-alpha-decay",
          signalVersion: 1,
          title: "QA signal",
          signalFamily: "quality-momentum",
          ticker: "TLT",
          createdAt: "2026-07-06T00:00:00.000Z"
        }
      })
    );
  });

  await page.goto("/review/atr-003");
  await expect(page.getByText(/Alpha decay detected for linked signal signal-e2e-alpha-decay/)).toBeVisible();
  await expect(page.getByText("Resolve soft-policy decay/hygiene advisories first.")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Watch" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Reject" })).toBeEnabled();
  await expect(page.getByRole("button", { name: "Needs more data" })).toBeEnabled();
  await page.getByRole("button", { name: "Needs more data" }).click();
  await expect(page.getByText("Human decision: Needs more data.").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Write HOLD to Signal" })).toBeEnabled();
});

test("signal proposal recreates stale linked signal before writeback", async ({ page }) => {
  let staleLinkAttempted = false;
  let replacementSignalCreated = false;
  let writebackDecisionAction = "";
  const governedPackets = new Map<string, JsonRecord>();

  await page.unroute(LOCAL_API_ROUTE);
  await page.route(LOCAL_API_ROUTE, async (route) => {
    if (await fulfillAuthenticatedAccount(route)) return;
    const request = route.request();
    const url = request.url();

    if (await fulfillGovernedPacketRequest(route, governedPackets)) return;
    if (await fulfillResearchReferenceRequest(route)) return;

    if (url.endsWith("/signals/stale-signal/link-review")) {
      staleLinkAttempted = true;
      await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ detail: "signal not found" }) });
      return;
    }
    if (url.endsWith("/alpha/hypotheses") && request.method() === "POST") {
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ hypothesisId: "alpha-replacement" }) });
      return;
    }
    if (url.endsWith("/signals") && request.method() === "POST") {
      replacementSignalCreated = true;
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ signalId: "signal-replacement", activeVersion: 1, version: 1 }) });
      return;
    }
    if (url.endsWith("/alpha/hypotheses/alpha-replacement/link-signal")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ hypothesisId: "alpha-replacement", signalId: "signal-replacement", signalVersion: 1 }) });
      return;
    }
    if (url.endsWith("/signals/signal-replacement/link-review")) {
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ signalId: "signal-replacement", reviewId: "atr-003" }) });
      return;
    }
    if (url.endsWith("/signals/signal-replacement/writeback-decision")) {
      const payload = request.postDataJSON() as { decisionAction?: string };
      writebackDecisionAction = payload.decisionAction ?? "";
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ signalId: "signal-replacement", reviewId: "atr-003", latestDecisionAction: payload.decisionAction, executionReadiness: "execution_blocked" })
      });
      return;
    }
    if (url.endsWith("/signals/signal-replacement/alpha-decay") || url.endsWith("/signals/stale-signal/alpha-decay")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ decayDetected: false, recommendedAction: "maintain" }) });
      return;
    }
    await route.abort();
  });

  await page.addInitScript(() => {
    window.localStorage.setItem(
      "ambrosia.review-alpha-links.v1",
      JSON.stringify({
        "atr-003": {
          source: "alpha",
          objectType: "signal",
          signalId: "stale-signal",
          signalVersion: 1,
          title: "Stale QA signal",
          signalFamily: "macro",
          ticker: "TLT",
          createdAt: "2026-07-06T00:00:00.000Z"
        }
      })
    );
  });

  await page.goto("/review/atr-003");
  await page.getByRole("button", { name: "Watch" }).click();
  await page.getByRole("button", { name: "Write HOLD to Signal" }).click();
  await expect(page.getByText("Signal updated: HOLD / not_executable.")).toBeVisible();
  expect(staleLinkAttempted).toBe(true);
  expect(replacementSignalCreated).toBe(true);
  expect(writebackDecisionAction).toBe("HOLD");
});

test("signal proposal sanitizes short generated signal fields", async ({ page }) => {
  let createdSignalFormula = "";
  const governedPackets = new Map<string, JsonRecord>();

  await page.unroute(LOCAL_API_ROUTE);
  await page.route(LOCAL_API_ROUTE, async (route) => {
    if (await fulfillAuthenticatedAccount(route)) return;
    const request = route.request();
    const url = request.url();

    if (await fulfillGovernedPacketRequest(route, governedPackets)) return;
    if (await fulfillResearchReferenceRequest(route)) return;

    if (url.endsWith("/alpha/hypotheses") && request.method() === "POST") {
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ hypothesisId: "alpha-sanitized" }) });
      return;
    }
    if (url.endsWith("/signals") && request.method() === "POST") {
      const payload = request.postDataJSON() as { formula?: string };
      createdSignalFormula = payload.formula ?? "";
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ signalId: "signal-sanitized", activeVersion: 1, version: 1 }) });
      return;
    }
    if (url.endsWith("/alpha/hypotheses/alpha-sanitized/link-signal")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ hypothesisId: "alpha-sanitized", signalId: "signal-sanitized", signalVersion: 1 }) });
      return;
    }
    if (url.endsWith("/signals/signal-sanitized/link-review")) {
      await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ signalId: "signal-sanitized", reviewId: "atr-short-fields" }) });
      return;
    }
    if (url.endsWith("/signals/signal-sanitized/writeback-decision")) {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ signalId: "signal-sanitized", reviewId: "atr-short-fields", latestDecisionAction: "HOLD", executionReadiness: "execution_blocked" })
      });
      return;
    }
    if (url.endsWith("/signals/signal-sanitized/alpha-decay")) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ decayDetected: false, recommendedAction: "maintain" }) });
      return;
    }
    await route.abort();
  });

  await page.addInitScript(() => {
    window.localStorage.setItem(
      "ambrosia.reviews.v1",
      JSON.stringify([
        {
          id: "atr-short-fields",
          schemaVersion: "review.v1",
          workflowVersion: "adversarial-review.v1",
          title: "Short field review",
          thesis: "Short fields should still create a valid signal.",
          ticker: "TS",
          assetClass: "Equity",
          timeHorizon: " ",
          intendedExpression: " ",
          status: "synthesis",
          decisionState: "watch",
          confidence: 61,
          trialCountImpact: 1,
          followUpDate: "2026-07-14",
          createdAt: "2026-07-06T00:00:00.000Z",
          claims: [],
          strongestCritique: "Costs may dominate the signal.",
          disconfirmingTest: " ",
          historicalAnalogue: { title: "n/a", similarity: "n/a", differences: "n/a", resolution: "n/a" },
          validation: {
            status: "refused",
            hypothesis: "n/a",
            nullHypothesis: " ",
            dataRequirements: [],
            protocol: "n/a",
            refusalReason: "fixture"
          },
          tradeability: [],
          sources: [],
          audit: []
        }
      ])
    );
  });

  await page.goto("/review/atr-short-fields");
  await page.getByRole("button", { name: "Create Signal + Write HOLD" }).click();
  await expect(page.getByText("Signal updated: HOLD / not_executable.")).toBeVisible();
  expect(createdSignalFormula).toBe("review_expression:TS");
});

test("signed-in navigation is limited to the six sellable-product areas", async ({ page }) => {
  await page.goto("/app");
  const sidebar = page.locator("aside");
  for (const label of ["Intake", "Decision Packets", "Review Queue", "Outcomes & Memory", "Team", "Admin"]) {
    await expect(sidebar.getByRole("link", { name: label, exact: true })).toBeVisible();
  }
  for (const hidden of ["Platform", "Alpha Lab", "Execution Intelligence", "Relay + Benchmarks", "CLI Design", "Enterprise"]) {
    await expect(sidebar.getByRole("link", { name: hidden, exact: true })).toHaveCount(0);
  }
});

test("markets compare mode displays peer symbols", async ({ page }) => {
  await page.goto("/markets/AAPL?compare=MSFT,QQQ");
  await expect(page.getByRole("heading", { name: /AAPL intelligence/i })).toBeVisible();
  await expect(page.getByText("Compare: MSFT · QQQ")).toBeVisible();
});

test("dark mode is the default visual mode", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(16, 24, 32)");
});

type JsonRecord = Record<string, unknown>;

const marketSnapshot = {
  price: 99, priceChange24h: 0.05, volume24h: 10000, timestamp: "2026-08-02T00:00:00Z",
  dataSource: "fixture", dataSourceConfidence: "live", freshnessSeconds: 5
};

async function mockRunbook(page: Page) {
  const packets = new Map<string, JsonRecord>();
  const packetId = "pkt-atr-003";
  const calls: string[] = [];
  const operation = {
    id: "op-test", packetId, state: "queued", progress: 0, stage: "inference",
    expectedPacketVersion: 2, createdAt: new Date().toISOString(), deadlineAt: new Date(Date.now() + 60000).toISOString()
  };
  let currentOperation: JsonRecord = operation;
  const update = (patch: JsonRecord) => {
    const previous = packets.get(packetId);
    const packet = { ...previous, packetVersion: Number(previous?.packetVersion) + 1, riskGateResult: null, ...patch };
    packets.set(packetId, packet);
    return packet;
  };
  page.on("request", request => {
    const prefix = `/packets/${packetId}/`;
    const path = new URL(request.url()).pathname;
    if (request.method() === "POST" && path.startsWith(prefix)) calls.push(path.slice(prefix.length));
  });
  await page.unroute(LOCAL_API_ROUTE);
  await page.route(LOCAL_API_ROUTE, async route => {
    if (await fulfillAuthenticatedAccount(route) || await fulfillGovernedPacketRequest(route, packets)) return;
    const url = new URL(route.request().url());
    switch (url.pathname) {
      case "/capabilities":
        return route.fulfill({ json: { reportExport: { enabled: false } } });
      case "/providers/status": {
        const ready = url.searchParams.get("requestedModelDigest") === "ready";
        return route.fulfill({ json: {
          ollamaModelPolicies: [{ digest: "offline", default: true }, { digest: "ready", workerCompatibility: { ready: true } }],
          ollamaWorkerReadiness: { ready, reasonCode: ready ? "ready" : "worker_offline" }
        } });
      }
      case `/packets/${packetId}/metrics/refresh`:
        return route.fulfill({ json: update({ marketSnapshot }) });
      case `/packets/${packetId}/agent-operations`:
        return route.fulfill({ status: 202, json: operation });
      case `/operations/${operation.id}`:
        return route.fulfill({ json: currentOperation });
      case `/packets/${packetId}/risk/evaluate`: {
        const alert = calls.filter(path => path === "risk/evaluate").length === 1;
        return route.fulfill({ json: update({ riskMonitor: { status: alert ? "alert" : "safe", concentrationRisk: "low" } }) });
      }
      case "/market/TLT/snapshot":
        return route.fulfill({ json: marketSnapshot });
      case "/market/TLT/technicals":
        return route.fulfill({ json: { rsi: 45 } });
      case "/sentiment/TLT":
        return route.fulfill({ json: { overallScore: 50, sentiment: "neutral" } });
      case `/packets/${packetId}/confidence/derive`:
        return route.fulfill({ json: update({ confidence: 42, confidenceBreakdown: { overallConfidence: 42, blockers: [] } }) });
      default:
        return route.abort();
    }
  });
  function admit(resultPacketVersion = 3) {
    update({
      agentOutputs: { pmSynthesis: { role: "pmSynthesis", summary: "Admitted synthetic evidence.", verificationStatus: "passed", fallbackUsed: false } },
      providerInfo: { name: "Fixture", type: "ollama", operationId: operation.id, fallbackUsed: false, fallbackChain: [] }
    });
    currentOperation = { ...operation, state: "completed", admissionState: "auto_admitted", resultPacketVersion };
  }
  return { calls, update, admit };
}

async function fulfillResearchReferenceRequest(route: Route): Promise<boolean> {
  const request = route.request();
  const url = new URL(request.url());
  if (!url.pathname.match(/^\/reviews\/[^/]+\/research-object-references$/)) return false;

  if (request.method() === "GET") {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ references: [] }) });
    return true;
  }
  if (request.method() !== "POST") return false;

  const body = request.postDataJSON() as { objectType: "signal" | "hypothesis"; objectId: string; versionId?: number | "current"; relationshipType?: string };
  const versionId = typeof body.versionId === "number" ? body.versionId : 1;
  await route.fulfill({
    status: 201,
    contentType: "application/json",
    body: JSON.stringify({
      reference: {
        referenceId: `reference-${body.objectId}-${versionId}`,
        snapshotId: `${body.objectType}:${body.objectId}:${versionId}:fixture`,
        objectType: body.objectType,
        objectId: body.objectId,
        versionId,
        snapshot: { signalId: body.objectId, version: versionId },
        contentHash: "fixture-content-hash",
        relationshipType: body.relationshipType ?? "research_evidence",
        actor: "e2e-analyst",
        attachedAt: "2026-07-06T00:00:00.000Z",
        driftStatus: "current",
      },
    }),
  });
  return true;
}

async function fulfillGovernedPacketRequest(
  route: Route,
  packets: Map<string, JsonRecord>
): Promise<boolean> {
  const request = route.request();
  const url = new URL(request.url());

  if (request.method() === "POST" && url.pathname === "/packets") {
    const input = request.postDataJSON() as JsonRecord;
    const packetId = String(input.id);
    const governed = {
      ...input,
      provenance: [
        {
          envelopeId: `env-${packetId}`,
          source: "playwright-governed-fixture",
          sourceType: "review",
          timestamp: "2026-08-02T00:00:00Z",
          retrievedAt: "2026-08-02T00:00:00Z",
          asOf: "2026-08-02T00:00:00Z",
          stale: false,
          coverageStatus: "full",
          dataMode: "demo",
          pointInTime: true,
          confidence: "verified"
        }
      ],
      disconfirmationResult: {
        status: "pass",
        requiresHumanReview: false,
        summary: "Playwright governed fixture passed.",
        reasons: [],
        evaluator: "playwright-fixture",
        policyVersion: "disconfirmation.v1",
        packetVersion: 1
      },
      riskGateResult: {
        status: "pass",
        reasons: [],
        warnings: [],
        hardBlocks: [],
        missingInputs: [],
        evaluator: "playwright-fixture",
        policyVersion: "risk-policy.v1",
        packetVersion: 1
      },
      integrationStatus: {
        state: "promotable",
        completedStages: ["provenance", "disconfirmation", "risk_gate"],
        staleStages: [],
        blockers: [],
        nextAction: "Record the human decision.",
        policyVersion: "selective-integration.v1",
        updatedAt: "2026-08-02T00:00:00Z"
      }
    };
    packets.set(packetId, governed);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(governed) });
    return true;
  }

  const packetMatch = url.pathname.match(/^\/packets\/([^/]+)$/);
  if (request.method() === "GET" && packetMatch) {
    const packet = packets.get(decodeURIComponent(packetMatch[1]));
    await route.fulfill({
      status: packet ? 200 : 404,
      contentType: "application/json",
      body: JSON.stringify(packet ?? { detail: "Packet not found" })
    });
    return true;
  }

  const decisionMatch = url.pathname.match(/^\/packets\/([^/]+)\/decision$/);
  if (request.method() === "POST" && decisionMatch) {
    const packetId = decodeURIComponent(decisionMatch[1]);
    const packet = packets.get(packetId);
    if (!packet) {
      await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ detail: "Packet not found" }) });
      return true;
    }
    const decision = request.postDataJSON() as { decision_state: string };
    const decided = {
      ...packet,
      decisionState: decision.decision_state,
      status: "decision_recorded",
      integrationStatus: {
        ...(packet.integrationStatus as JsonRecord),
        state: "decided",
        completedStages: ["provenance", "disconfirmation", "risk_gate", "human_decision"],
        nextAction: "Observe the forward outcome and resolve decision memory."
      }
    };
    packets.set(packetId, decided);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(decided) });
    return true;
  }

  return false;
}
