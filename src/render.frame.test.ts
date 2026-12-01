import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createRace, ROSTER, stepRace, type Race } from "./race.ts";
import { buildTrack } from "./track.ts";

// headless canvas stubs: Path2D and document are DOM APIs the renderer needs at
// draw time; the proxies record every context call instead of painting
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

const { createRenderState, drawFrame, drawTitle, resetRender } = await import("./render.ts");

const tr = buildTrack();
const DT = 1 / 120;
const GAS = () => ({ throttle: 1, brake: 0, steer: 0, drift: false, use: false });

function simulate(seconds: number): Race {
  const race = createRace(tr, ROSTER);
  for (let i = 0; i < seconds / DT; i++) stepRace(race, GAS, DT);
  return race;
}

test("drawFrame paints a mid-race scene end to end", () => {
  const race = simulate(20);
  const rs = createRenderState();
  resetRender(rs, race);
  const { ctx, calls, target } = stubCtx2d();
  drawFrame(ctx as unknown as CanvasRenderingContext2D, 1280, 800, race, rs, DT);
  const distinct = new Set(calls);
  for (const method of ["fillRect", "beginPath", "fill", "fillText", "arc"]) {
    assert.ok(distinct.has(method), `expected ${method} in the painted frame`);
  }
  assert.equal(target.globalAlpha, 1, "frame must not leak a global alpha");
});

test("drawFrame handles every race phase without throwing", () => {
  const rs = createRenderState();
  for (const seconds of [1, 3.3, 30, 65, 70]) {
    const race = simulate(seconds);
    resetRender(rs, race);
    const { ctx } = stubCtx2d();
    drawFrame(ctx as unknown as CanvasRenderingContext2D, 1280, 800, race, rs, DT);
  }
});

test("drawTitle paints the track map and title text", () => {
  const race = createRace(tr, ROSTER);
  const { ctx, calls } = stubCtx2d();
  drawTitle(ctx as unknown as CanvasRenderingContext2D, 1280, 800, race);
  const distinct = new Set(calls);
  assert.ok(distinct.has("stroke"), "title must stroke the road");
  assert.ok(distinct.has("fillText"), "title must draw text");
  assert.equal(calls.filter((c) => c === "restore").length >= 1, true, "title must restore its transform");
});
