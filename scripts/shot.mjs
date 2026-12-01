// Dev tool: capture title and attract-mode race screenshots with headless Chrome,
// for use with scripts/verify-shot.mjs. Usage: node scripts/shot.mjs <outDir>
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { safeResolve } from "./serve-util.mjs";

// resolve under the OS temp dir: MSYS "absolute" paths differ from Windows ones
const outDir = process.argv[2] ? resolve(process.argv[2]) : join(tmpdir(), "superkart-shots");
mkdirSync(outDir, { recursive: true });

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
const root = resolve(fileURLToPath(new URL("../dist", import.meta.url)));
const server = createServer((req, res) => {
  const file = safeResolve(root, decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
  try {
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(readFileSync(file));
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});

await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const port = server.address().port;
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const size = ["--window-size=1280,800"];

// async spawn: spawnSync would block the event loop and the local server could
// never answer chrome's requests
function shot(url, ms, file) {
  return new Promise((done) => {
    // --virtual-time-budget never settles on rAF-driven pages in headless=new;
    // --timeout captures after real wall-clock time instead
    const child = spawn(CHROME, [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--no-first-run",
      ...size,
      `--screenshot=${join(outDir, file)}`,
      `--timeout=${ms}`,
      url,
    ]);
    child.on("exit", (code) => {
      if (code !== 0) console.error(`chrome exited ${code} for ${file}`);
      done();
    });
  });
}

await shot(`http://127.0.0.1:${port}/`, 2500, "title.png");
await shot(`http://127.0.0.1:${port}/?auto=1`, 9000, "race.png");
server.close();
console.log(`${join(outDir, "title.png")}\n${join(outDir, "race.png")}`);
