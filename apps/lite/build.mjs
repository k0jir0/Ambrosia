import { execFileSync } from "node:child_process";
import { rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const web = new URL("../web/", import.meta.url);
const require = createRequire(new URL("package.json", web));
const project = new URL("lite/", web);
execFileSync(process.execPath, [require.resolve("next/dist/bin/next"), "build"], {
  cwd: fileURLToPath(project), stdio: "inherit", env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
});
const out = new URL("out/", import.meta.url);
await rm(out, { recursive: true, force: true });
execFileSync(process.env.PYTHON || (process.platform === "win32" ? "python" : "python3"),
  [fileURLToPath(new URL("publish.py", import.meta.url))], { stdio: "inherit" });
console.log("Exported the original Ambrosia design to apps/lite/out");
