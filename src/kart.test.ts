import { strict as assert } from "node:assert";
import { test } from "node:test";
import { stepKart, TUNE } from "./kart.ts";
import { createRace } from "./race.ts";
import { buildTrack } from "./track.ts";
import type { Controls } from "./types.ts";

const tr = buildTrack();
const DT = 1 / 120;

function makeKart(sampleIdx: number) {
  const race = createRace(tr, [{ name: "t", color: "#fff", isPlayer: true, speedScale: 1 }]);
  const k = race.karts[0]!;
  const s = tr.samples[sampleIdx]!;
  k.pos = { x: s.x, y: s.y };
  k.angle = Math.atan2(s.ty, s.tx);
  k.sIdx = sampleIdx;
  k.sPrev = s.s;
  k.progress = s.s - tr.length;
  return k;
}

const GAS: Controls = { throttle: 1, brake: 0, steer: 0, drift: false, use: false };

test("kart accelerates on road", () => {
  const k = makeKart(150);
  for (let i = 0; i < 240; i++) stepKart(k, GAS, tr, DT);
  assert.ok(k.speed > 250, `expected speed > 250, got ${k.speed}`);
  assert.ok(k.speed <= 340.5, `speed must not exceed cap, got ${k.speed}`);
  assert.ok(!k.offRoad, "centerline is on road");
});

test("grass caps top speed", () => {
  const k = makeKart(150);
  const s = tr.samples[150]!;
  k.pos = { x: s.x + s.nx * 100, y: s.y + s.ny * 100 };
  k.sIdx = 150;
  for (let i = 0; i < 360; i++) stepKart(k, GAS, tr, DT);
  assert.ok(k.offRoad, "100px lateral must be off road");
  assert.ok(k.speed < 160, `grass must slow the kart, got ${k.speed}`);
});

test("walls contain the kart", () => {
  const k = makeKart(150);
  const s = tr.samples[150]!;
  k.pos = { x: s.x + s.nx * 400, y: s.y + s.ny * 400 };
  k.sIdx = 150;
  stepKart(k, GAS, tr, DT);
  const side = Math.hypot(k.pos.x - tr.samples[k.sIdx]!.x, k.pos.y - tr.samples[k.sIdx]!.y);
  assert.ok(side <= tr.wallDist + 1, `kart escaped the wall: ${side}`);
  assert.ok(k.speed < 120, "hitting a wall must shed speed");
});

test("releasing a charged drift grants a mini-turbo", () => {
  const k = makeKart(150);
  for (let i = 0; i < 240; i++) stepKart(k, GAS, tr, DT);
  const DRIFT: Controls = { throttle: 1, brake: 0, steer: 1, drift: true, use: false };
  for (let i = 0; i < 180; i++) stepKart(k, DRIFT, tr, DT); // 1.5s of charging
  assert.ok(k.driftDir === 1, "drift must be active");
  assert.ok(k.driftTime > 0.8, `charge too low: ${k.driftTime}`);
  stepKart(k, { ...DRIFT, drift: false }, tr, DT);
  assert.ok(k.boostTime > 0.3, `expected mini-turbo, got ${k.boostTime}`);
  assert.equal(k.driftDir, 0);
});

test("uncharged drift release grants no boost", () => {
  const k = makeKart(150);
  for (let i = 0; i < 240; i++) stepKart(k, GAS, tr, DT);
  const DRIFT: Controls = { throttle: 1, brake: 0, steer: 1, drift: true, use: false };
  for (let i = 0; i < 24; i++) stepKart(k, DRIFT, tr, DT); // 0.2s — under threshold
  stepKart(k, { ...DRIFT, drift: false }, tr, DT);
  assert.equal(k.boostTime, 0);
});

test("a spin-out cancels drift charge without granting a mini-turbo", () => {
  const k = makeKart(150);
  for (let i = 0; i < 240; i++) stepKart(k, GAS, tr, DT);
  const DRIFT: Controls = { throttle: 1, brake: 0, steer: 1, drift: true, use: false };
  for (let i = 0; i < 180; i++) stepKart(k, DRIFT, tr, DT); // fully charged
  assert.ok(k.driftTime >= TUNE.minBoostCharge, "precondition: drift charged");
  k.spin = 1.1; // shelled mid-drift
  stepKart(k, DRIFT, tr, DT);
  assert.equal(k.boostTime, 0, "spin-out must not grant a mini-turbo");
  assert.equal(k.driftDir, 0, "spin-out must cancel the drift");
});

test("holding brake stops the kart and then reverses it", () => {
  const k = makeKart(150);
  for (let i = 0; i < 240; i++) stepKart(k, GAS, tr, DT);
  const BRAKE: Controls = { throttle: 0, brake: 1, steer: 0, drift: false, use: false };
  let sawNegative = false;
  for (let i = 0; i < 300; i++) {
    stepKart(k, BRAKE, tr, DT);
    if (k.speed < 0) sawNegative = true;
  }
  assert.ok(sawNegative, "sustained brake must eventually reverse");
  assert.ok(k.speed >= -TUNE.reverseMax - 1, `reverse must cap at ${-TUNE.reverseMax}, got ${k.speed}`);
});

test("a boost pushes the kart past the normal top speed", () => {
  const k = makeKart(150);
  k.boostTime = 1.0;
  let peak = 0;
  for (let i = 0; i < 240; i++) {
    stepKart(k, GAS, tr, DT);
    peak = Math.max(peak, k.speed);
  }
  assert.ok(peak > TUNE.maxSpeed * 1.1, `boosted peak ${peak} must exceed the normal cap ${TUNE.maxSpeed}`);
  assert.ok(peak <= TUNE.maxSpeed * TUNE.boostFactor + 1, `boosted peak ${peak} must respect the boost cap`);
});

test("a spin-out sheds most of the speed and never reverses from spin drag", () => {
  const k = makeKart(150);
  for (let i = 0; i < 240; i++) stepKart(k, GAS, tr, DT);
  k.spin = 1.1;
  let minSpeed = Infinity;
  for (let i = 0; i < 132; i++) {
    stepKart(k, GAS, tr, DT);
    minSpeed = Math.min(minSpeed, k.speed);
  }
  assert.ok(minSpeed > -1, `spin drag must never reverse the kart (min ${minSpeed})`);
  assert.ok(k.speed < TUNE.maxSpeed * 0.5, `kart should be mostly stopped after a spin, got ${k.speed}`);
});
