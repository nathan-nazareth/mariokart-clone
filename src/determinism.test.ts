import { strict as assert } from "node:assert";
import { test } from "node:test";
import { aiControls } from "./ai.ts";
import { createRace, ROSTER, stepRace } from "./race.ts";
import { buildTrack } from "./track.ts";

const tr = buildTrack();
const DT = 1 / 120;

// deterministic LCG so a failure replays the exact same decisions
function makeRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

test("a full AI race is deterministic under a seeded Math.random", () => {
  const runs: number[][] = [];
  for (let run = 0; run < 2; run++) {
    const real = Math.random;
    Math.random = makeRandom(7);
    try {
      const race = createRace(tr, ROSTER);
      for (let i = 0; i < 7200; i++) stepRace(race, (k) => aiControls(k, race.track, DT), DT);
      runs.push(race.karts.map((k) => Math.round(k.progress * 1000)));
    } finally {
      Math.random = real;
    }
  }
  assert.deepEqual(runs[0], runs[1], "same seed must produce identical final progress");
});

test("the seeded AI race ends in results with every kart placed", () => {
  const real = Math.random;
  Math.random = makeRandom(7);
  try {
    const race = createRace(tr, ROSTER);
    for (let i = 0; i < 12000; i++) {
      stepRace(race, (k) => aiControls(k, race.track, DT), DT);
      if (race.phase === "results") break;
    }
    assert.equal(race.phase, "results");
    assert.deepEqual([...race.results].sort(), [0, 1, 2, 3], "every kart must have a finish position");
    // finishers crossed the line (player first); the rest were pushed in progress order at banner end
    const finishers = race.results.map((id) => race.karts[id]!).filter((k) => k.finished);
    const pushed = race.results.map((id) => race.karts[id]!).filter((k) => !k.finished);
    assert.ok(finishers.length >= 1 && finishers[0]!.isPlayer, "the player must be the first finisher");
    for (let i = 1; i < finishers.length; i++) {
      assert.ok(finishers[i]!.finishTime! >= finishers[i - 1]!.finishTime!, "finish times must not go backwards");
    }
    for (const k of pushed) {
      assert.ok(k.finishTime === null, `pushed kart ${k.name} should have no finish time`);
      assert.ok(k.progress > tr.length, `pushed kart ${k.name} never left the grid`);
    }
  } finally {
    Math.random = real;
  }
});
