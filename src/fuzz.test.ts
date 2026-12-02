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

for (const seed of [42, 1337, 90210, 7, 55555]) {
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
      const progressBefore = new Map(race.karts.map((k) => [k.id, k.progress]));
      stepRace(race, controlsFor, DT);
      if (i % 300 !== 0) continue;
      for (const k of race.karts) {
        assert.ok(Number.isFinite(k.pos.x) && Number.isFinite(k.pos.y), `${k.name} position went non-finite`);
        assert.ok(Number.isFinite(k.angle) && Number.isFinite(k.speed), `${k.name} state went non-finite`);
        assert.ok(Number.isFinite(k.progress), `${k.name} progress went non-finite`);
        const near = nearest(tr, k.pos.x, k.pos.y, k.sIdx);
        assert.ok(Math.abs(near.side) <= tr.wallDist + 2, `${k.name} escaped the walls (side ${near.side})`);
        // driving backwards is legal (unstick recovery) but must stay bounded
        const back = progressBefore.get(k.id)! - k.progress;
        assert.ok(back <= 400, `${k.name} lost too much progress in one 2.5s window: ${back.toFixed(0)}px`);
        assert.ok(k.powerup === null || k.powerup === "boost" || k.powerup === "shell", `${k.name} held an invalid powerup`);
      }
      for (let b = 0; b < race.boxTimers.length; b++) {
        const t = race.boxTimers[b]!;
        assert.ok(t >= 0 && t <= 5, `box ${b} timer out of range: ${t}`);
      }
      for (let x = 0; x < race.karts.length; x++) {
        for (let y = x + 1; y < race.karts.length; y++) {
          const a = race.karts[x]!;
          const b = race.karts[y]!;
          const d = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
          if (d >= 30) continue;
          const separated = a.crashCooldown > 0 || b.crashCooldown > 0 || a.z > 4 || b.z > 4;
          assert.ok(separated, `${a.name} and ${b.name} overlap without a crash state (d ${d.toFixed(0)})`);
        }
      }
    }
  });
}

test("adversarial: every kart pinned at full throttle and full steer stays on the track", () => {
  const race = createRace(tr, ROSTER);
  const controlsFor = () => ({ throttle: 1, brake: 0, steer: 1, drift: false, use: false });
  for (let i = 1; i <= 7200; i++) {
    stepRace(race, controlsFor, DT);
    if (i % 600 !== 0) continue;
    for (const k of race.karts) {
      assert.ok(Number.isFinite(k.progress) && Number.isFinite(k.speed), `${k.name} went non-finite under constant input`);
      const near = nearest(tr, k.pos.x, k.pos.y, k.sIdx);
      assert.ok(Math.abs(near.side) <= tr.wallDist + 2, `${k.name} escaped the walls under constant input (side ${near.side})`);
    }
  }
});
