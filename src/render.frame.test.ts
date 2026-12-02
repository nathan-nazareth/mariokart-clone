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

test("drawTitle sparks a charged drift on the top-down karts", () => {
  const race = createRace(tr, ROSTER);
  race.karts[0]!.driftTime = 1.7; // orange spark (past 1.6s)
  race.karts[1]!.driftTime = 1.2; // yellow spark (still charging)
  const { ctx, calls } = stubCtx2d();
  drawTitle(ctx as unknown as CanvasRenderingContext2D, 800, 600, race);
  assert.ok(calls.includes("arc"), "charged drift must draw its spark");
});

test("drawFrame culls a shell behind the camera and flames a boosting player", () => {
  const race = simulate(20);
  const rs = createRenderState();
  resetRender(rs, race);
  const player = race.karts[0]!;
  // 100 samples (~600px) behind the player is behind the camera: project() nulls it
  const behind = (player.sIdx - 100 + tr.samples.length) % tr.samples.length;
  race.shells.push({ s: tr.samples[behind]!.s, lane: 0, speed: 430, life: 6, ownerId: 1 });
  // a charged rival just ahead so the spark branch runs; 1.7s draws the orange spark
  const rival = race.karts[1]!;
  const ahead = tr.samples[(player.sIdx + 10) % tr.samples.length]!;
  rival.pos = { x: ahead.x, y: ahead.y };
  rival.sIdx = (player.sIdx + 10) % tr.samples.length;
  rival.driftTime = 1.7;
  // and a live shell in front of the camera so the drawn-shell body runs
  race.shells.push({ s: tr.samples[(player.sIdx + 12) % tr.samples.length]!.s, lane: 0, speed: 430, life: 6, ownerId: 1 });
  player.boostTime = 1; // player boost-flame branch
  rs.particles.push({ x: player.pos.x, y: player.pos.y, vx: 0, vy: 0, age: 9, life: 0.5, size: 6, color: "#fff" });
  const { ctx, calls, target } = stubCtx2d();
  drawFrame(ctx as unknown as CanvasRenderingContext2D, 1280, 800, race, rs, DT);
  assert.ok(rs.particles.every((p) => p.age < p.life), "expired particle must be spliced, not drawn");
  assert.ok(calls.includes("arc"), "flames and sparks draw arcs");
  assert.equal(target.globalAlpha, 1, "culling paths must not leak a global alpha");
});
