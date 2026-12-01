// Dev tool: serve ./dist on a random free port and print the URL.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { safeResolve } from "./serve-util.mjs";

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
const root = resolve(fileURLToPath(new URL("../dist", import.meta.url)));

const server = createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  } catch {
    // malformed percent-encoding must not crash the server
    res.writeHead(400);
    res.end("bad request");
    return;
  }
  const file = safeResolve(root, urlPath);
  try {
    const body = readFileSync(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end("not found");
  }
});

server.listen(0, "127.0.0.1", () => {
  const port = server.address().port;
  console.log(`http://127.0.0.1:${port}/`);
});
