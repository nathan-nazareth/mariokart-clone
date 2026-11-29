import { strict as assert } from "node:assert";
import { test } from "node:test";
import { nearest } from "./track.ts";
import { aiControls } from "./ai.ts";
import { createRace, lapOf, LAPS, stepRace } from "./race.ts";
import { buildTrack } from "./track.ts";
import type { Kart, KartDef } from "./types.ts";

const tr = buildTrack();
const DT = 1 / 120;

const ROSTER: KartDef[] = [
  { name: "You", color: "#e5382c", isPlayer: true, speedScale: 1 },
  { name: "Viper", color: "#2fa84f", isPlayer: false, speedScale: 0.985 },
  { name: "Mango", color: "#f2b632", isPlayer: false, speedScale: 0.97 },
  { name: "Cobalt", color: "#3aa8e0", isPlayer: false, speedScale: 0.955 },
];

test("full AI race: everyone finishes, nobody escapes the track", () => {
  const race = createRace(tr, ROSTER);
  let checks = 0;
  const step = () => {
    stepRace(race, (k) => aiControls(k, race.track, DT), DT);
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
    if (race.karts.every((k) => k.finished)) break;
  }
  for (const k of race.karts) {
    assert.ok(k.finished, `${k.name} did not finish in 150s (progress ${(k.progress / tr.length).toFixed(2)} laps)`);
    assert.ok(k.finishTime !== null && k.finishTime < 150, `${k.name} finish time ${k.finishTime}`);
  }
  assert.equal(race.results.length, 4);
  assert.equal(new Set(race.results).size, 4, "results must be unique");
  const times = race.results.map((id) => race.karts[id]!.finishTime!);
  for (let i = 1; i < times.length; i++) assert.ok(times[i]! >= times[i - 1]!, "results must be in finish-time order");
  console.log(`race done in ${race.time.toFixed(1)}s across ${LAPS} laps`);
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
  const gas = () => ({ throttle: 1, brake: 0, steer: 0, drift: false });
  for (let i = 0; i < 120; i++) stepRace(race, gas, DT);
  assert.equal(race.phase, "countdown");
  for (const k of race.karts) assert.equal(k.speed, 0, "kart moved during countdown");
});

test("finished karts rank ahead of unfinished ones", () => {
  const race = createRace(tr, ROSTER);
  const karts: Kart[] = race.karts;
  // get past the countdown so ranking runs
  race.clock = DT;
  stepRace(race, () => ({ throttle: 0, brake: 1, steer: 0, drift: false }), DT);
  assert.equal(race.phase, "racing");
  // kart 2 has finished, the others are still racing
  karts[2]!.finished = true;
  karts[2]!.finishTime = 42;
  stepRace(race, () => ({ throttle: 0, brake: 1, steer: 0, drift: false }), DT);
  assert.equal(karts[2]!.place, 1, "only finisher must lead");
});
