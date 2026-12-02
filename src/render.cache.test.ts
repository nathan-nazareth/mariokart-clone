import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildTrack } from "./track.ts";

// headless canvas stubs (same approach as render.frame.test.ts): the proxies
// record every context call instead of painting
(globalThis as Record<string, unknown>).Path2D ??= class {
  moveTo() {}
  lineTo() {}
  closePath() {}
};

function stubCtx2d() {
  const calls: string[] = [];
  const gradient = { addColorStop() {} };
  const target: Record<PropertyKey, unknown> = {};
  const proxy = new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return (...args: unknown[]) => {
        void args;
        calls.push(String(prop));
        if (prop === "createLinearGradient" || prop === "createPattern") return gradient;
        return undefined;
      };
    },
    set(t, prop, value) {
      t[prop] = value;
      return true;
    },
  });
  return { ctx: proxy, calls, target };
}

(globalThis as Record<string, unknown>).document ??= {
  createElement: () => ({ width: 160, height: 160, getContext: () => stubCtx2d().ctx }),
};

const { cacheFor, resetCaches } = await import("./render/cache.ts");

test("minimap geometry fits the HUD panel and maps every sample into its box", () => {
  const tr = buildTrack();
  const { ctx } = stubCtx2d();
  const cache = cacheFor(ctx as unknown as CanvasRenderingContext2D, tr);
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

test("cacheFor reuses one cache object per track until resetCaches", () => {
  const tr = buildTrack();
  const { ctx } = stubCtx2d();
  const a = cacheFor(ctx as unknown as CanvasRenderingContext2D, tr);
  const b = cacheFor(ctx as unknown as CanvasRenderingContext2D, tr);
  assert.equal(a, b, "second call must return the cached object");
  resetCaches();
  const c = cacheFor(ctx as unknown as CanvasRenderingContext2D, tr);
  assert.notEqual(c, a, "after resetCaches the cache must be rebuilt");
  assert.equal(c.minimap.pts.length, a.minimap.pts.length, "rebuilt cache must cover every sample");
});
