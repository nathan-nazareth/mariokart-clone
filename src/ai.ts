import { SAMPLE_STEP, type Track } from "./track.ts";
import type { AiState, Controls, Kart } from "./types.ts";

export function makeAi(id: number): AiState {
  return { steer: 0, drift: false, releaseTimer: 0, stuckTimer: 0, reverseTimer: 0, wobble: 0, phase: (id * 2.399) % (2 * Math.PI), useIn: 0 };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function aiControls(k: Kart, tr: Track, dt: number): Controls {
  // finished karts coast to a stop: any brake input would flip into reverse
  if (k.finished) return { throttle: 0, brake: 0, steer: 0, drift: false, use: false };
  const ai = k.ai;
  ai.wobble += dt;

  // unstick: after stalling on a wall, back up briefly
  if (Math.abs(k.speed) < 40) ai.stuckTimer += dt;
  else ai.stuckTimer = Math.max(0, ai.stuckTimer - dt * 2);
  if (ai.stuckTimer > 1.6) {
    ai.reverseTimer = 0.9;
    ai.stuckTimer = 0;
  }
  if (ai.reverseTimer > 0) {
    ai.reverseTimer -= dt;
    return { throttle: 0, brake: 1, steer: -ai.steer, drift: false, use: false };
  }

  const count = tr.samples.length;
  const lookPx = 60 + Math.abs(k.speed) * 0.3;
  const sample = tr.samples[(k.sIdx + Math.round(lookPx / SAMPLE_STEP)) % count]!;
  // imperfect lines: each driver wanders across the road on its own rhythm
  const lane = Math.sin(ai.wobble * 0.9 + ai.phase) * 55;
  const targetX = sample.x + sample.nx * lane;
  const targetY = sample.y + sample.ny * lane;
  const err = wrapAngle(Math.atan2(targetY - k.pos.y, targetX - k.pos.x) - k.angle);
  const steer = clamp(err * 2.5 + Math.sin(ai.wobble * 2.3 + ai.phase) * 0.1, -1, 1);
  ai.steer = steer;

  const brake = Math.abs(err) > 0.9 && k.speed > 230 ? 1 : 0;

  // drift into hard corners, hold until the corner opens, release for the mini-turbo
  const wantDrift = Math.abs(steer) > 0.78 && k.speed > 240;
  if (wantDrift) {
    ai.drift = true;
    ai.releaseTimer = 0;
  } else if (ai.drift) {
    if (Math.abs(steer) < 0.3) ai.releaseTimer += dt;
    else ai.releaseTimer = 0;
    if (ai.releaseTimer > 0.3) ai.drift = false;
  }

  return {
    throttle: brake ? 0.15 : 1,
    brake,
    steer: ai.drift ? clamp(steer + Math.sign(steer) * 0.25, -1, 1) : steer,
    drift: ai.drift,
    use: k.powerup !== null && ai.useIn <= 0,
  };
}
