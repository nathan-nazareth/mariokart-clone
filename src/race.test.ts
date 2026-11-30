import { strict as assert } from "node:assert";
import { test } from "node:test";
import { aiControls } from "./ai.ts";
import { createRace, lapOf, LAPS, stepRace } from "./race.ts";
import { buildTrack, nearest, sampleAt } from "./track.ts";
import type { Kart, KartDef } from "./types.ts";

const tr = buildTrack();
const DT = 1 / 120;

const ROSTER: KartDef[] = [
  { name: "You", color: "#e5382c", isPlayer: true, speedScale: 1 },
  { name: "Viper", color: "#2fa84f", isPlayer: false, speedScale: 0.84 },
  { name: "Mango", color: "#f2b632", isPlayer: false, speedScale: 0.825 },
  { name: "Cobalt", color: "#3aa8e0", isPlayer: false, speedScale: 0.81 },
];

test("full AI race: perfect player wins before the field, nobody escapes the track", () => {
  const race = createRace(tr, ROSTER);
  let checks = 0;
  let playerFinishTime: number | null = null;
  const step = () => {
    stepRace(race, (k) => aiControls(k, race.track, DT), DT);
    if (race.karts[0]!.finished && playerFinishTime === null) playerFinishTime = race.time;
    if (++checks % 600 === 0) {
      for (const k of race.karts) {
        const near = nearest(tr, k.pos.x, k.pos.y, k.sIdx);
        assert.ok(Math.abs(near.side) <= tr.wallDist + 2, `${k.name} escaped the track (side ${near.side})`);
      }
    }
  };
  const limit = 150 / DT;
  for (let i = 0; i < limit; i++) {
    step();
    if (race.phase === "results") break;
  }
  const player = race.karts[0]!;
  assert.ok(player.finished, "player did not finish in 150s");
  assert.ok(playerFinishTime !== null && playerFinishTime < 100, `player finish time ${playerFinishTime}`);
  // no rival may beat a perfect-pace player
  for (const k of race.karts.slice(1)) {
    if (k.finished) assert.ok(k.finishTime! >= player.finishTime!, `${k.name} beat the perfect player`);
    else assert.ok(k.progress < player.progress, `${k.name} is ahead of the perfect player`);
  }
  assert.equal(race.results.length, 4);
  assert.equal(new Set(race.results).size, 4, "results must be unique");
  assert.equal(race.results[0]!, player.id, "perfect player must win");
  const times = race.karts.filter((k) => k.finished).map((k) => k.finishTime!);
  for (let i = 1; i < times.length; i++) assert.ok(times[i]! >= times[i - 1]!, "results must be in finish-time order");
  console.log(
    `player won in ${player.finishTime!.toFixed(1)}s; rivals at race end: ${race.karts
      .slice(1)
      .map((k) => `${k.name}=${(k.progress / tr.length).toFixed(2)}laps`)
      .join(", ")}`,
  );
});

// A full-gas player (340 px/s + drift boosts) must clearly beat the AI field:
// at the finish line, no rival should be inside the last lap's final stretch.
test("AI pace leaves the perfect player well ahead", () => {
  const race = createRace(tr, ROSTER);
  const limit = 150 / DT;
  for (let i = 0; i < limit; i++) {
    stepRace(race, (k) => aiControls(k, race.track, DT), DT);
    if (race.karts[0]!.finished) break;
  }
  const laps = race.karts.slice(1).map((k) => k.progress / tr.length);
  const best = Math.max(...laps);
  assert.ok(best < 2.85, `AI field too close: best rival at ${best.toFixed(2)} laps when player finished`);
  const worst = Math.min(...laps);
  console.log(`rival spread at player finish: ${worst.toFixed(2)}-${best.toFixed(2)} laps`);
});

test("lap counter reaches the last lap and places stay valid", () => {
  const race = createRace(tr, ROSTER);
  const limit = 150 / DT;
  let maxLap = 1;
  for (let i = 0; i < limit; i++) {
    stepRace(race, (k) => aiControls(k, race.track, DT), DT);
    for (const k of race.karts) {
      const lap = lapOf(k, race.track);
      assert.ok(lap >= 1 && lap <= LAPS, `lap out of range: ${lap}`);
      assert.ok(k.place >= 1 && k.place <= 4, `place out of range: ${k.place}`);
      maxLap = Math.max(maxLap, lap);
    }
    if (race.phase === "results") break;
  }
  assert.ok(maxLap === LAPS, `race never reached lap ${LAPS} (max ${maxLap})`);
});

test("karts cannot move during countdown", () => {
  const race = createRace(tr, ROSTER);
  const gas = () => ({ throttle: 1, brake: 0, steer: 0, drift: false, use: false });
  for (let i = 0; i < 120; i++) stepRace(race, gas, DT);
  assert.equal(race.phase, "countdown");
  for (const k of race.karts) assert.equal(k.speed, 0, "kart moved during countdown");
});

test("ramp launches a kart into the air", () => {
  const race = createRace(tr, ROSTER);
  const k = race.karts[0]!;
  const ramp = tr.ramps[0]!;
  const smp = sampleAt(tr, ramp.s);
  k.pos = { x: smp.x + smp.nx * ramp.lane, y: smp.y + smp.ny * ramp.lane };
  k.sIdx = Math.round((ramp.s / tr.length) * tr.samples.length);
  race.phase = "racing";
  stepRace(race, () => ({ throttle: 1, brake: 0, steer: 0, drift: false, use: false }), DT);
  assert.ok(k.z > 0, "kart should be airborne after crossing a ramp");
});

test("item box grants a powerup and E spends it", () => {
  const race = createRace(tr, ROSTER);
  const k = race.karts[0]!;
  const box = tr.boxes[0]!;
  k.pos = { x: box.x, y: box.y };
  k.sIdx = Math.round((box.s / tr.length) * tr.samples.length);
  race.phase = "racing";
  stepRace(race, () => ({ throttle: 1, brake: 0, steer: 0, drift: false, use: false }), DT);
  assert.ok(k.powerup, "kart should pick up a powerup");
  stepRace(race, () => ({ throttle: 1, brake: 0, steer: 0, drift: false, use: true }), DT);
  assert.equal(k.powerup, null, "using a powerup should empty the slot");
  assert.ok(k.boostTime > 0 || race.shells.length === 1, "powerup should have an effect");
});

test("karts that touch crash and spin", () => {
  const race = createRace(tr, ROSTER);
  const a = race.karts[0]!;
  const b = race.karts[1]!;
  const smp = sampleAt(tr, 0);
  a.pos = { x: smp.x, y: smp.y };
  b.pos = { x: smp.x + 10, y: smp.y };
  race.phase = "racing";
  stepRace(race, () => ({ throttle: 0, brake: 0, steer: 0, drift: false, use: false }), DT);
  assert.ok(a.spin > 0, "crashing kart should spin");
  assert.ok(b.spin > 0, "crashed kart should spin");
});

test("finished karts rank ahead of unfinished ones", () => {
  const race = createRace(tr, ROSTER);
  const karts: Kart[] = race.karts;
  // get past the countdown so ranking runs
  race.clock = DT;
  stepRace(race, () => ({ throttle: 0, brake: 1, steer: 0, drift: false, use: false }), DT);
  assert.equal(race.phase, "racing");
  // kart 2 has finished, the others are still racing
  karts[2]!.finished = true;
  karts[2]!.finishTime = 42;
  stepRace(race, () => ({ throttle: 0, brake: 1, steer: 0, drift: false, use: false }), DT);
  assert.equal(karts[2]!.place, 1, "only finisher must lead");
});
