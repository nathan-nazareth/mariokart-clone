import { strict as assert } from "node:assert";
import { test } from "node:test";
import { aiControls } from "./ai.ts";
import { createRace, ROSTER, stepRace } from "./race.ts";
import { buildTrack, SAMPLE_STEP } from "./track.ts";
import { wrapAngle } from "./types.ts";

const tr = buildTrack();
const DT = 1 / 120;

function aiKart() {
  const race = createRace(tr, ROSTER);
  const k = race.karts[1]!; // a rival, so speedScale rubber-banding applies
  race.phase = "racing";
  return { race, k };
}

test("a finished AI coasts to a stop instead of racing on", () => {
  const { race, k } = aiKart();
  k.speed = 300;
  k.finished = true;
  const c = aiControls(k, tr, DT);
  assert.equal(c.throttle, 0, "finished AI must not accelerate");
  assert.equal(c.brake, 0, "brake input would flip the kart into reverse");
  let minSpeed = Infinity;
  for (let i = 0; i < 600; i++) {
    stepRace(race, () => aiControls(k, tr, DT), DT);
    minSpeed = Math.min(minSpeed, k.speed);
  }
  assert.equal(k.speed, 0, "finished AI must come to a full stop");
  assert.ok(minSpeed >= 0, `finished AI must never reverse (min speed ${minSpeed})`);
});

test("a stalled AI reverses out and then drives forward again", () => {
  const { k } = aiKart();
  // stall against a wall: speed below 40 for longer than the 1.6s stuck window
  k.speed = 0;
  let c;
  for (let i = 0; i < Math.ceil(1.7 / DT); i++) c = aiControls(k, tr, DT);
  assert.ok(c && c.brake === 1 && c.throttle === 0, "stuck AI must reverse (full brake, no gas)");
  // the reverse window is 0.9s, then the AI must drive forward again
  for (let i = 0; i < Math.ceil(1.0 / DT); i++) c = aiControls(k, tr, DT);
  assert.ok(c && c.throttle > 0, "AI must resume forward driving after the reverse window");
});

test("a fast AI facing far off its target line brakes for the corner", () => {
  const { k } = aiKart();
  k.speed = 280;
  k.pos.x = tr.samples[300]!.x;
  k.pos.y = tr.samples[300]!.y;
  k.sIdx = 300;
  // point the kart 1.4 rad away from its lookahead target so the steering error
  // clears the 0.9 rad brake threshold
  const lookPx = 60 + 280 * 0.3;
  const look = tr.samples[(300 + Math.round(lookPx / SAMPLE_STEP)) % tr.samples.length]!;
  k.angle = wrapAngle(Math.atan2(look.y - k.pos.y, look.x - k.pos.x) + 1.4);
  const c = aiControls(k, tr, DT);
  assert.equal(c.brake, 1, "large error at speed must brake");
  assert.equal(c.throttle, 0.15, "braking AI must not floor the throttle");
});

test("an AI spends its powerup on its own once the use timer elapses", () => {
  const { race, k } = aiKart();
  const box = tr.boxes[0]!;
  k.pos = { x: box.x, y: box.y };
  k.sIdx = Math.round((box.s / tr.length) * tr.samples.length);
  const aiRace = () => aiControls(k, race.track, DT);
  stepRace(race, aiRace, DT);
  assert.ok(k.powerup, "precondition: AI picked up a powerup");
  // useIn is random in [0.8, 2.4]s; the AI must spend it well within 5s
  let spent = false;
  for (let i = 0; i < 5 / DT; i++) {
    stepRace(race, aiRace, DT);
    if (!k.powerup) {
      spent = true;
      break;
    }
  }
  assert.ok(spent, "AI never spent its powerup autonomously");
  assert.ok(k.boostTime > 0 || race.shells.length > 0, "spent powerup must have an effect");
});
