// Renders concept.html into one PNG per screen (needs Edge or Chrome).
//   node branding/dashboard/render.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const browser = [
  process.env.BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
].filter(Boolean).find((path) => existsSync(path));

const screens = { start: 1100, servers: 900, overview: 900 };
for (const [index, [name, height]] of Object.entries(screens).entries()) {
  const out = join(here, "previews", `concept-${index + 1}-${name}.png`);
  const profile = mkdtempSync(join(tmpdir(), "luna-concept-"));
  rmSync(out, { force: true });
  execFileSync(browser, [
    "--headless=new", `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "--hide-scrollbars",
    "--force-device-scale-factor=1", `--window-size=1440,${height}`, "--virtual-time-budget=4000",
    `--screenshot=${out}`, `${pathToFileURL(join(here, "concept.html")).href}?only=${name}`,
  ], { stdio: "ignore" });
  for (let tries = 0; tries < 60 && !existsSync(out); tries += 1) await new Promise((r) => setTimeout(r, 250));
  console.log(existsSync(out) ? out : `no screenshot for ${name}`);
}
