// Dev tool: capture title and attract-mode race screenshots with headless Chrome,
// for use with scripts/verify-shot.mjs. Usage: node scripts/shot.mjs [outDir]
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createStaticServer } from "./serve-util.mjs";

// resolve under the OS temp dir: MSYS "absolute" paths differ from Windows ones
const outDir = process.argv[2] ? resolve(process.argv[2]) : join(tmpdir(), "superkart-shots");
mkdirSync(outDir, { recursive: true });

const root = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const server = createStaticServer(root);

await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const port = server.address().port;
// CHROME_BIN wins; then the usual install paths; "chrome" last so PATH can resolve it
function findChrome() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const candidates = [
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium-browser",
    "/usr/bin/chromium",
  ];
  for (const p of candidates) if (existsSync(p)) return p;
  return "chrome";
}
const CHROME = findChrome();
const size = ["--window-size=1280,800"];

// isolated profile: without it a running desktop Chrome adopts the headless
// launch (single-instance handoff) and the screenshot child never settles
const profile = mkdtempSync(join(tmpdir(), "superkart-chrome-"));

// async spawn: spawnSync would block the event loop and the local server could
// never answer chrome's requests
function shot(url, ms, file) {
  const target = join(outDir, file);
  // the contract is "a real screenshot landed": chrome sometimes lingers past
  // --timeout on rAF-driven pages, so the exit path trusts the file, not the code
  const produced = () => {
    try {
      return statSync(target).size > 1000;
    } catch {
      return false;
    }
  };
  return new Promise((done) => {
    // --virtual-time-budget never settles on rAF-driven pages in headless=new;
    // --timeout captures after real wall-clock time instead
    const child = spawn(CHROME, [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      `--user-data-dir=${profile}`,
      ...size,
      `--screenshot=${join(outDir, file)}`,
      `--timeout=${ms}`,
      url,
    ]);
    const bail = setTimeout(() => {
      console.error(`chrome lingered past ${ms / 1000 + 30}s for ${file}; keeping the capture if one landed`);
      child.kill();
      done(produced());
    }, ms + 30000);
    const settle = (value) => {
      clearTimeout(bail);
      done(value);
    };
    // spawn errors (ENOENT) emit "error", never "exit"; without this the script hangs
    child.on("error", (err) => {
      console.error(`cannot launch chrome (${CHROME}): ${err.message}`);
      settle(false);
    });
    child.on("exit", (code) => {
      if (code !== 0 && !produced()) console.error(`chrome exited ${code} for ${file}`);
      settle(produced());
    });
  });
}

const ok = await shot(`http://127.0.0.1:${port}/`, 2500, "title.png")
  && await shot(`http://127.0.0.1:${port}/?auto=1`, 9000, "race.png");
server.close();
if (!ok) process.exitCode = 1;
console.log(`${join(outDir, "title.png")}\n${join(outDir, "race.png")}`);
