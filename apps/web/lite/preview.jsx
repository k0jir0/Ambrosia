// Only imported by getStaticProps. No original account forms, API effects or
// administrative actions are hydrated in the static edition.
import { renderToStaticMarkup } from "react-dom/server";
import Invite from "../src/app/accept-invite/page";
import Team from "../src/app/team/page";
import Admin from "../src/app/admin/page";
import Scanner from "../src/app/market-scanner/page";
import Alpha from "../src/app/alpha/page";
import Signals from "../src/app/signals/page";
import Operations from "../src/app/operations/page";
import Execution from "../src/app/execution-intelligence/page";
import Relay from "../src/app/relay-benchmarks/page";
import { CalibrationPage } from "../src/components/calibration-page";
import { Workbench } from "../src/components/workbench";
import { HistoryPage } from "../src/components/history-page";

const screens = {
  "accept-invite": Invite, team: Team, admin: Admin,
  "market-scanner": Scanner,
  alpha: Alpha, signals: Signals, operations: Operations, calibration: CalibrationPage,
  "execution-intelligence": Execution, "relay-benchmarks": Relay, "review/example": Workbench, "history/example": HistoryPage,
};

export function originalScreen(route) {
  const Screen = screens[route];
  return Screen ? renderToStaticMarkup(<Screen />) : null;
}
