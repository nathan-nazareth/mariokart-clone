import { strict as assert } from "node:assert";
import { test } from "node:test";
import { spawn } from "node:child_process";
import { resolve, sep } from "node:path";
import { safeResolve } from "./serve-util.mjs";

const root = resolve("C:/fake-root/dist");

function contained(p) {
  return p === root || p.startsWith(root + sep);
}

test("index and nested paths stay inside root", () => {
  assert.equal(safeResolve(root, "/"), resolve(root, "index.html"));
  assert.equal(safeResolve(root, "/assets/x.js"), resolve(root, "assets/x.js"));
  assert.ok(contained(safeResolve(root, "/assets/x.js")));
});

test("traversal attempts fall back to index.html inside root", () => {
  // the HTTP handler decodes %2e/%2f before calling safeResolve, so test decoded forms
  for (const p of ["/../../package.json", "/a/../../secret.txt", "/x/.."]) {
    const out = safeResolve(root, p);
    assert.ok(contained(out), `${p} escaped root: ${out}`);
    assert.equal(out, resolve(root, "index.html"), `${p} must fall back to index.html`);
  }
  // backslashes are separators on Windows and plain filename characters on POSIX;
  // the invariant that must hold on every platform is containment
  const out = safeResolve(root, "/..\\..\\win.txt");
  assert.ok(contained(out), `escaped: ${out}`);
});

test("decoded traversal after query-free decode is contained", () => {
  const out = safeResolve(root, decodeURIComponent("/%2e%2e/%2e%2e/tsconfig.json"));
  assert.ok(contained(out), `escaped: ${out}`);
});

test("the live server survives malformed requests and keeps serving", async () => {
  const child = spawn(process.execPath, ["--experimental-strip-types", "scripts/serve-dist.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
  try {
    const port = await new Promise((ok, fail) => {
      let buf = "";
      child.stdout.on("data", (d) => {
        buf += d;
        const m = buf.match(/:(\d+)\//);
        if (m) ok(Number(m[1]));
      });
      child.on("exit", () => fail(new Error("server exited before reporting its port")));
      setTimeout(() => fail(new Error("no port within 10s")), 10000);
    });
    const base = `http://127.0.0.1:${port}`;
    const bad = await fetch(`${base}/%ZZ`);
    assert.equal(bad.status, 400, "malformed encoding must get a 400, not a crash");
    const good = await fetch(`${base}/`);
    assert.equal(good.status, 200, "server must keep serving after a bad request");
    const gone = await fetch(`${base}/missing.js`);
    assert.equal(gone.status, 404, "missing files must 404");
  } finally {
    child.kill();
  }
});
