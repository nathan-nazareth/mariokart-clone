import { strict as assert } from "node:assert";
import { test } from "node:test";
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
  for (const p of ["/../../package.json", "/a/../../secret.txt", "/..\\..\\win.txt", "/x/.."]) {
    const out = safeResolve(root, p);
    assert.ok(contained(out), `${p} escaped root: ${out}`);
    assert.equal(out, resolve(root, "index.html"), `${p} must fall back to index.html`);
  }
});

test("decoded traversal after query-free decode is contained", () => {
  const out = safeResolve(root, decodeURIComponent("/%2e%2e/%2e%2e/tsconfig.json"));
  assert.ok(contained(out), `escaped: ${out}`);
});
