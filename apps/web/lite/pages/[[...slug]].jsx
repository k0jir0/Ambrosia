import { useEffect, useState } from "react";
import Head from "next/head";
import Link from "../link";
import Landing from "../../src/app/page";
import Company from "../../src/app/company-proof/page";
import Privacy from "../../src/app/privacy/page";
import Terms from "../../src/app/terms/page";
import Onboarding from "../../src/app/onboarding/page";
import Queue from "../../src/app/review/page";
import Guide from "../../src/app/cli-design/page";
import { DashboardPage } from "../../src/components/dashboard-page";
import { WorkspaceFrame } from "../../src/components/app-shell";
import { NewReviewFlow } from "../../src/modules/adversarial-review/intake/new-review-flow";
import { MarketIntelligencePage } from "../../src/components/market-intelligence-page";
import { normalizeMarketTicker, normalizeCompareSymbols } from "../../src/lib/market-intelligence";
import { JournalHistory, LocalPacket } from "../journal-ui";
import { accountRoutes, LiteAccount } from "../account";
import { currentIdentity, sessionKey } from "../firebase-auth.mjs";
import { readJournal } from "../../../lite/journal.mjs";

const publicScreens = { "": Landing, "company-proof": Company, privacy: Privacy, terms: Terms };
const workspace = { app: DashboardPage, onboarding: Onboarding, review: Queue, history: JournalHistory, "cli-design": Guide };
const accounts = [...accountRoutes, "accept-invite"];
const aliases = { advanced: "operations", platform: "operations", enterprise: "admin", discovery: "market-scanner",
  governance: "team", "governance/team-management": "team", reports: "review", "reports/export": "review" };
const routes = [...Object.keys(publicScreens), ...Object.keys(workspace), ...accounts, ...Object.keys(aliases),
  "review/new", "review/packet", "review/example", "history/example", "team", "admin", "market-scanner", "markets/AAPL",
  "alpha", "signals", "operations", "execution-intelligence", "relay-benchmarks", "calibration"];

export function getStaticPaths() {
  return { paths: routes.map(path => ({ params: { slug: path ? path.split("/") : [] } })), fallback: false };
}
export async function getStaticProps({ params }) {
  const path = (params.slug || []).join("/");
  const route = aliases[path] ?? path;
  const { originalScreen } = await import("../preview");
  return { props: { route, preview: originalScreen(route) } };
}

export default function Page({ route, preview }) {
  const [params, setParams] = useState(null);
  const [problem, setProblem] = useState("");
  const [identity, setIdentity] = useState(null);
  const [identityIssue, setIdentityIssue] = useState("");
  useEffect(() => { setParams(Object.fromEntries(new URLSearchParams(location.search))); }, []);
  useEffect(() => {
    if (!process.env.NEXT_PUBLIC_FIREBASE_API_KEY) return;
    let timer;
    function check() {
      clearTimeout(timer);
      try {
        const session = currentIdentity(sessionStorage);
        setIdentity(session); setIdentityIssue("");
        if (session) timer = setTimeout(check, Math.max(0, session.expiresAt - Date.now()));
      } catch (error) { setIdentity(null); setIdentityIssue(error.message); }
    }
    check();
    window.addEventListener("pageshow", check);
    return () => { clearTimeout(timer); window.removeEventListener("pageshow", check); };
  }, []);
  function signOut() {
    try { sessionStorage.removeItem(sessionKey); location.replace("/login/"); }
    catch (error) { setIdentityIssue(error.message); }
  }
  useEffect(() => {
    const report = e => setProblem(e.detail);
    window.addEventListener("journal-error", report);
    if (workspace[route] || route === "review/packet" || route === "review/new") {
      try { readJournal(localStorage); }
      catch (error) { setProblem(error.message); }
    }
    return () => window.removeEventListener("journal-error", report);
  }, [route]);
  const Public = publicScreens[route];
  const Active = workspace[route];
  const account = accounts.includes(route);
  const notice = <div className="lite-notice">{preview ? "Full-stack design preview · Read-only. " :
    Public && route !== "" ? "Original full-stack product information. Lite keeps your journal in this browser only. " :
    "Ambrosia Lite · Your journal stays in this browser. No live market data. "}
    <a href={account ? "/onboarding/" : "/app/"}>{account && !identity ? "Continue without an account" : "Open local workspace"}</a>
    {identity ? <> · {identity.email} · <button type="button" onClick={signOut}>Sign out</button></> :
      !account && process.env.NEXT_PUBLIC_FIREBASE_API_KEY && <> · <a href="/login/">Sign in</a></>}</div>;
  const readOnly = preview && <fieldset disabled className="lite-preview min-w-0"><legend className="sr-only">Read-only original design</legend><div dangerouslySetInnerHTML={{ __html: preview }} /></fieldset>;
  return <><Head><title>{route ? `${route.split("/").pop()} · Ambrosia Lite` : "Ambrosia — Governed Investment Decisions"}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1"/><link rel="icon" href="/logo.png"/></Head>
    {notice}{problem && <p className="lite-notice lite-error" role="alert">{problem} Existing data has not been overwritten.</p>}
    {identityIssue && <p role="alert" className="lite-notice lite-error">{identityIssue} <button type="button" onClick={signOut}>Clear sign-in state</button></p>}
    {Public ? <Public/> : accountRoutes.includes(route) ? <LiteAccount key={route} route={route} ready={Boolean(params) && !identityIssue} identity={identity} onExit={signOut}/> :
      account ? readOnly : <WorkspaceFrame pathname={`/${route}`} name="Personal workspace" detail={identity?.email ?? "On-device decision journal"} role="local" local onExit={() => location.assign("/")}>
      {Active ? <Active/> : route === "markets/AAPL" ? <OfflineMarket params={params}/> :
        route === "review/new" ? (params && <NewReviewFlow localOnly initialParams={params}/>) :
        route === "review/packet" ? (params && <LocalPacket id={params.id}/>) : readOnly}
    </WorkspaceFrame>}</>;
}

function OfflineMarket({ params }) {
  const ticker = normalizeMarketTicker(params?.ticker ?? "AAPL");
  if (!ticker) return <p role="alert">Invalid market ticker. <Link href="/markets/AAPL/">Open the AAPL simulation.</Link></p>;
  return <MarketIntelligencePage ticker={ticker} compare={normalizeCompareSymbols(params?.compare?.split(",") ?? [], ticker)} offline/>;
}
