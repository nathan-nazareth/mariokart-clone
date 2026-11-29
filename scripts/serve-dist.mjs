// Dev tool: serve ./dist on a random free port and print the URL.
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { extname, join } from "node:path";

const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml" };
const root = new URL("../dist", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");

const server = createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  let file = join(root, urlPath === "/" ? "index.html" : urlPath);
  if (!existsSync(file)) file = join(root, "index.html");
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
