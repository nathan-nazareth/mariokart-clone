import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createRace, ROSTER, stepRace } from "./race.ts";
import { buildTrack, nearest } from "./track.ts";

const tr = buildTrack();
const DT = 1 / 120;

// seeded LCG so a failure replays the exact same control stream
function makeRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

for (const seed of [42, 1337, 90210]) {
  test(`random driving for 30s (seed ${seed}) stays finite and inside the walls`, () => {
    const race = createRace(tr, ROSTER);
    const rnd = makeRandom(seed);
    const controlsFor = () => ({
      throttle: rnd(),
      brake: rnd() < 0.2 ? 1 : 0,
      steer: rnd() * 2 - 1,
      drift: rnd() < 0.3,
      use: rnd() < 0.05,
    });
    for (let i = 1; i <= 3600; i++) {
      stepRace(race, controlsFor, DT);
      if (i % 300 !== 0) continue;
      for (const k of race.karts) {
        assert.ok(Number.isFinite(k.pos.x) && Number.isFinite(k.pos.y), `${k.name} position went non-finite`);
        assert.ok(Number.isFinite(k.angle) && Number.isFinite(k.speed), `${k.name} state went non-finite`);
        assert.ok(Number.isFinite(k.progress), `${k.name} progress went non-finite`);
        const near = nearest(tr, k.pos.x, k.pos.y, k.sIdx);
        assert.ok(Math.abs(near.side) <= tr.wallDist + 2, `${k.name} escaped the walls (side ${near.side})`);
      }
    }
  });
}
