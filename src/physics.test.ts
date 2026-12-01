import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createRace, ROSTER, stepRace } from "./race.ts";
import { buildTrack } from "./track.ts";

const tr = buildTrack();
const DT = 1 / 120;

test("an AI pinned into a wall breaks free and makes progress again", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  const rival = race.karts[1]!;
  // park the rival against the inner wall on a straight, pointing into it
  const smp = tr.samples[200]!;
  rival.pos.x = smp.x - smp.nx * 100;
  rival.pos.y = smp.y - smp.ny * 100;
  rival.speed = 200;
  const startProgress = rival.progress;
  let regained = false;
  for (let i = 0; i < 20 / DT; i++) {
    stepRace(race, (k) => (k.id === rival.id ? { throttle: 1, brake: 0, steer: 1, drift: false, use: false } : { throttle: 0, brake: 0, steer: 0, drift: false, use: false }), DT);
    if (i > 6 / DT && rival.progress > startProgress + 100) {
      regained = true;
      break;
    }
  }
  assert.ok(regained, `pinned rival never regained forward progress (gained ${(rival.progress - startProgress).toFixed(0)}px in 20s)`);
});

test("drift charge pays boost, gated and capped by charge time", () => {
  const boostAfter = (seconds: number, steer: number): number => {
    const race = createRace(tr, ROSTER);
    race.phase = "racing";
    const player = race.karts[0]!;
    const smp0 = tr.samples[100]!;
    player.pos.x = smp0.x;
    player.pos.y = smp0.y;
    player.angle = Math.atan2(smp0.ty, smp0.tx);
    player.speed = 300;
    let idx = 100;
    for (let i = 0; i < seconds / DT; i++) {
      // pin to the centerline so off-road drag never contaminates the charge
      idx = (idx + 1) % tr.samples.length;
      const smp = tr.samples[idx]!;
      player.pos.x = smp.x;
      player.pos.y = smp.y;
      player.angle = Math.atan2(smp.ty, smp.tx);
      stepRace(race, () => ({ throttle: 1, brake: 0, steer, drift: true, use: false }), DT);
    }
    stepRace(race, () => ({ throttle: 1, brake: 0, steer: 0, drift: false, use: false }), DT);
    return player.boostTime;
  };
  assert.equal(boostAfter(0.3, -1), 0, "under-charged drift pays nothing");
  const short = boostAfter(1.2, -1);
  const long = boostAfter(2.4, -1);
  assert.ok(short >= 0.35, `charged drift must pay at least the base boost, got ${short}`);
  assert.ok(long > short, `longer charge must pay more (${long} vs ${short})`);
});
