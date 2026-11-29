import { SAMPLE_STEP, type Track } from "./track.ts";
import type { AiState, Controls, Kart } from "./types.ts";

export function makeAi(): AiState {
  return { steer: 0, drift: false, releaseTimer: 0, stuckTimer: 0, reverseTimer: 0 };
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
  if (k.finished) return { throttle: 0, brake: 0.4, steer: 0, drift: false };
  const ai = k.ai;

  // unstick: after stalling on a wall, back up briefly
  if (Math.abs(k.speed) < 40) ai.stuckTimer += dt;
  else ai.stuckTimer = Math.max(0, ai.stuckTimer - dt * 2);
  if (ai.stuckTimer > 1.6) {
    ai.reverseTimer = 0.9;
    ai.stuckTimer = 0;
  }
  if (ai.reverseTimer > 0) {
    ai.reverseTimer -= dt;
    return { throttle: 0, brake: 1, steer: -ai.steer, drift: false };
  }

  const count = tr.samples.length;
  const lookPx = 60 + Math.abs(k.speed) * 0.3;
  const target = tr.samples[(k.sIdx + Math.round(lookPx / SAMPLE_STEP)) % count]!;
  const err = wrapAngle(Math.atan2(target.y - k.pos.y, target.x - k.pos.x) - k.angle);
  const steer = clamp(err * 2.5, -1, 1);
  ai.steer = steer;

  const brake = Math.abs(err) > 0.9 && k.speed > 230 ? 1 : 0;

  // drift into hard corners, hold until the corner opens, release for the mini-turbo
  const wantDrift = Math.abs(steer) > 0.7 && k.speed > 230;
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
  };
}
