import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildTrack } from "./track.ts";

// headless stub: Path2D is a DOM API cacheFor needs at cache-build time
(globalThis as Record<string, unknown>).Path2D ??= class {
  moveTo() {}
  lineTo() {}
  closePath() {}
};

const { cacheFor } = await import("./render/cache.ts");

test("minimap geometry fits the HUD panel and maps every sample into its box", () => {
  const tr = buildTrack();
  const cache = cacheFor(tr);
  const { box, pts, scale } = cache.minimap;
  assert.ok(box.w > 0 && box.h > 0, `minimap box must be non-empty, got ${box.w}x${box.h}`);
  assert.ok(scale > 0, "minimap scale must be positive");
  // the HUD reserves a 210x150 panel with a 12px inset on each side
  assert.ok(box.w <= 186.001, `minimap box width ${box.w} must fit the 186px panel area`);
  assert.ok(box.h <= 126.001, `minimap box height ${box.h} must fit the 126px panel area`);
  for (const [x, y] of pts) {
    assert.ok(x >= box.x && x <= box.x + box.w, `minimap x ${x} outside the box`);
    assert.ok(y >= box.y && y <= box.y + box.h, `minimap y ${y} outside the box`);
  }
});

test("cacheFor returns one stable cache object per track", () => {
  const tr = buildTrack();
  const a = cacheFor(tr);
  const b = cacheFor(tr);
  assert.equal(a, b, "second call must return the cached object");
  assert.equal(a.minimap.pts.length, tr.samples.length, "cache must cover every sample");
  assert.notEqual(cacheFor(buildTrack()), a, "a different track gets its own cache");
});
