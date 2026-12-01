import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createRace, ROSTER, stepRace } from "./race.ts";
import { buildTrack } from "./track.ts";

const tr = buildTrack();
const DT = 1 / 120;

const COAST = () => ({ throttle: 0, brake: 0, steer: 0, drift: false, use: false });

test("a shell with no target expires after its lifetime", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  const shooter = race.karts[0]!;
  shooter.finished = true; // finished karts coast; nobody is on a collision course
  shooter.powerup = "shell";
  shooter.crashCooldown = 0;
  stepRace(race, () => ({ throttle: 0, brake: 0, steer: 0, drift: false, use: true }), DT); // fires the shell
  assert.equal(race.shells.length, 1, "shell should be in flight");
  const ticks = Math.ceil(6.5 / DT);
  for (let i = 0; i < ticks; i++) stepRace(race, COAST, DT);
  assert.equal(race.shells.length, 0, "shell should have expired after 6s");
});

test("a picked-up item box respawns after five seconds", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  const player = race.karts[0]!;
  const spot = tr.boxes[0]!;
  player.powerup = null;
  player.crashCooldown = 0;
  player.finished = true;
  // park the player exactly on the box until it is collected
  let collected = false;
  for (let i = 0; i < 2000 && !collected; i++) {
    player.pos.x = spot.x;
    player.pos.y = spot.y;
    player.z = 0;
    player.vz = 0;
    stepRace(race, COAST, DT);
    if (player.powerup !== null) collected = true;
  }
  assert.ok(collected, "parking on the box should grant a powerup");
  const boxIndex = 0;
  assert.ok(race.boxTimers[boxIndex]! > 0, "collected box should be on a respawn timer");
  const ticks = Math.ceil(5.2 / DT);
  for (let i = 0; i < ticks; i++) stepRace(race, COAST, DT);
  assert.equal(race.boxTimers[boxIndex], 0, "box should be back after 5s");
});

test("using a powerup locks box pickups for a short grace window", () => {
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  const player = race.karts[0]!;
  const spot = tr.boxes[0]!;
  player.finished = true;
  player.powerup = "boost";
  const liveBox = tr.boxes.find((_, i) => race.boxTimers[i] === 0)!;
  // use the powerup while parked on a live box: the grace window must deny the re-pickup
  player.pos.x = liveBox.x;
  player.pos.y = liveBox.y;
  player.z = 0;
  player.vz = 0;
  stepRace(race, () => ({ throttle: 0, brake: 0, steer: 0, drift: false, use: true }), DT);
  assert.equal(player.powerup, null, "boost should be consumed by the use");
  assert.ok(player.pickupLock > 0.5, "the use must arm the pickup lock");
  const lockTicks = Math.floor(player.pickupLock / DT);
  let chained = false;
  for (let i = 0; i < lockTicks && !chained; i++) {
    player.pos.x = liveBox.x;
    player.pos.y = liveBox.y;
    stepRace(race, COAST, DT);
    if (player.powerup !== null) chained = true;
  }
  assert.equal(chained, false, "boxes must ignore the player while the lock is armed");
  // after the window lapses, the same parked position must grant a powerup
  player.z = 0;
  player.vz = 0;
  let granted = false;
  for (let i = 0; i < 600 && !granted; i++) {
    player.pos.x = spot.x;
    player.pos.y = spot.y;
    stepRace(race, COAST, DT);
    if (player.powerup !== null) granted = true;
  }
  assert.ok(granted, "pickup must work again once the lock expires");
});
