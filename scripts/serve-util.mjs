// Shared static file server for the dev tools.
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";

const MIME = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

// Path containment for serving static files: never resolve outside rootDir.
export function safeResolve(rootDir, urlPath) {
  const resolved = resolve(join(rootDir, urlPath === "/" ? "index.html" : urlPath));
  return resolved.startsWith(rootDir + sep) ? resolved : join(rootDir, "index.html");
}

export function createStaticServer(rootDir) {
  return createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    } catch {
      // malformed percent-encoding must not crash the server
      res.writeHead(400);
      res.end("bad request");
      return;
    }
    const file = safeResolve(rootDir, urlPath);
    try {
      const body = readFileSync(file);
      res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
}
