import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { TrackCache } from "./render/cache.ts";
import { drawHud } from "./render/hud.ts";
import { createRace, ROSTER, stepRace } from "./race.ts";
import { buildTrack } from "./track.ts";

const tr = buildTrack();
const DT = 1 / 120;

type Call = { method: string | symbol; args: unknown[] };

// proxy stub: every method is recorded, gradients get a dummy object
function stubCtx(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const gradient = { addColorStop() {} };
  const target: Record<PropertyKey, unknown> = {};
  const proxy = new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return (...args: unknown[]) => {
        calls.push({ method: prop, args });
        if (prop === "createLinearGradient" || prop === "createPattern") return gradient;
        return undefined;
      };
    },
    set(t, prop, value) {
      t[prop] = value;
      return true;
    },
  });
  return { ctx: proxy as unknown as CanvasRenderingContext2D, calls };
}

function texts(calls: Call[]): string[] {
  return calls.filter((c) => c.method === "fillText").map((c) => String(c.args[0]));
}

const fakeCache: TrackCache = {
  road: {} as unknown as Path2D,
  grass: {} as CanvasPattern,
  minimap: { pts: [[10, 10], [20, 20]], box: { x: 10, y: 10, w: 100, h: 100 }, scale: 0.05 },
};

test("countdown HUD draws the clamped digits", () => {
  const race = createRace(tr, ROSTER);
  const { ctx, calls } = stubCtx();
  race.clock = 3.2;
  drawHud(ctx, 1280, 800, race, fakeCache);
  assert.ok(texts(calls).includes("3"), `expected the digit 3, drew: ${texts(calls).join(",")}`);
});

test("the GO! banner shows only during the first second of racing", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  race.time = 0.5;
  const { ctx, calls } = stubCtx();
  drawHud(ctx, 1280, 800, race, fakeCache);
  assert.ok(texts(calls).includes("GO!"), "GO! banner must draw in the first second");
  race.time = 2;
  const late = stubCtx();
  drawHud(late.ctx, 1280, 800, race, fakeCache);
  assert.ok(!texts(late.calls).includes("GO!"), "GO! banner must vanish after one second");
});

test("the FINISH! banner draws while the player-finish banner is up", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "playerFinished";
  race.clock = 2;
  const { ctx, calls } = stubCtx();
  drawHud(ctx, 1280, 800, race, fakeCache);
  assert.ok(texts(calls).includes("FINISH!"), "FINISH! banner must draw during playerFinished");
});

test("racing HUD draws lap count, timer and an empty-powerup hint", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  race.time = 5;
  const { ctx, calls } = stubCtx();
  drawHud(ctx, 1280, 800, race, fakeCache);
  const drawn = texts(calls);
  assert.ok(drawn.some((t) => t.startsWith("LAP 1/3")), `no lap counter in: ${drawn.join(",")}`);
  assert.ok(drawn.includes("? boxes give powerups"), "no powerup hint while the slot is empty");
});

test("held powerup is named with its key hint", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  race.karts[0]!.powerup = "shell";
  const { ctx, calls } = stubCtx();
  drawHud(ctx, 1280, 800, race, fakeCache);
  const drawn = texts(calls);
  assert.ok(drawn.includes("SHELL"), `no shell label in: ${drawn.join(",")}`);
  assert.ok(drawn.includes("E to use"), "no usage hint");
});

test("results phase draws every finisher's name and place", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "results";
  race.results = [2, 0, 1, 3];
  race.karts.forEach((k, i) => {
    k.finishTime = 60 + i;
    k.place = race.results.indexOf(k.id) + 1;
  });
  const { ctx, calls } = stubCtx();
  drawHud(ctx, 1280, 800, race, fakeCache);
  const drawn = texts(calls);
  for (const name of ROSTER.map((d) => d.name)) {
    assert.ok(drawn.includes(name), `results missing ${name}`);
  }
  assert.ok(drawn.includes("1st") && drawn.includes("4th"), "places missing");
});

test("drawHud drives the HUD through a full simulated race without throwing", () => {
  const race = createRace(tr, ROSTER);
  let frames = 0;
  for (let i = 0; i < 400; i++) {
    stepRace(race, () => ({ throttle: 1, brake: 0, steer: 0, drift: false, use: false }), DT);
    const { ctx } = stubCtx();
    drawHud(ctx, 1280, 800, race, fakeCache);
    frames++;
    if (race.phase === "racing") break;
  }
  assert.equal(race.phase, "racing", "countdown must end in racing phase");
  assert.ok(frames > 300 && frames < 400, `countdown should last ~3.2s (384 ticks), ended after ${frames}`);
});
