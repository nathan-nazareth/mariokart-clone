import { nearest, type Track } from "./track.ts";
import type { Controls, Kart } from "./types.ts";

export const TUNE = {
  maxSpeed: 340, // px/s
  accel: 520, // px/s^2
  brakePower: 820,
  coastDecel: 300,
  reverseMax: 120,
  reverseAccel: 260,
  turnRate: 2.45, // rad/s at full authority
  driftTurnScale: 1.15, // multiplied into effective steer while drifting
  slipAngle: 0.3, // rad between heading and velocity while drifting
  offRoadFactor: 0.42,
  boostFactor: 1.33,
  boostAccel: 620,
  minDriftSpeed: 150,
  minBoostCharge: 0.8, // seconds of drift before a mini-turbo
  maxCharge: 2.4,
  overspeedDecay: 700,
  wallBump: 0.3, // speed kept after hitting a wall
  bumpCooldown: 0.35,
} as const;

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export function stepKart(k: Kart, c: Controls, tr: Track, dt: number, scale = 1): void {
  const boosting = k.boostTime > 0;
  const cap = TUNE.maxSpeed * scale * k.speedScale * (k.offRoad ? TUNE.offRoadFactor : 1) * (boosting ? TUNE.boostFactor : 1);

  if (c.throttle > 0) k.speed += (boosting ? TUNE.boostAccel : TUNE.accel) * c.throttle * dt;
  else k.speed -= Math.sign(k.speed) * TUNE.coastDecel * dt;
  if (c.brake > 0) {
    if (k.speed > 0) k.speed -= TUNE.brakePower * c.brake * dt;
    else k.speed -= TUNE.reverseAccel * c.brake * dt;
  }
  if (k.speed > cap) k.speed = Math.max(cap, k.speed - TUNE.overspeedDecay * dt);
  k.speed = Math.max(k.speed, -TUNE.reverseMax);
  if (Math.abs(k.speed) < 2 && c.throttle === 0 && c.brake === 0) k.speed = 0;

  const authority = Math.min(1, Math.abs(k.speed) / 130);
  let turn = c.steer;
  if (k.driftDir !== 0) turn = clamp((k.driftDir * 0.6 + c.steer * 0.55) * TUNE.driftTurnScale, -1.5, 1.5);
  k.angle += TUNE.turnRate * authority * turn * dt * (k.speed < 0 ? -1 : 1);

  if (k.driftDir === 0 && c.drift && Math.abs(k.speed) >= TUNE.minDriftSpeed && c.steer !== 0) {
    k.driftDir = c.steer > 0 ? 1 : -1;
    k.driftTime = 0;
  } else if (k.driftDir !== 0) {
    if (!c.drift) {
      if (k.driftTime >= TUNE.minBoostCharge) k.boostTime = Math.min(0.35 + k.driftTime * 0.45, 1.25);
      k.driftDir = 0;
      k.driftTime = 0;
    } else {
      k.driftTime = Math.min(k.driftTime + dt * (0.6 + 0.4 * Math.abs(c.steer)), TUNE.maxCharge);
    }
  }
  if (boosting) k.boostTime = Math.max(0, k.boostTime - dt);

  const moveAngle = k.angle - (k.driftDir !== 0 ? k.driftDir * TUNE.slipAngle : 0);
  k.pos.x += Math.cos(moveAngle) * k.speed * dt;
  k.pos.y += Math.sin(moveAngle) * k.speed * dt;
  k.bumpCooldown = Math.max(0, k.bumpCooldown - dt);

  const near = nearest(tr, k.pos.x, k.pos.y, k.sIdx);
  k.sIdx = near.idx;
  k.offRoad = Math.abs(near.side) > tr.roadHalf;
  if (Math.abs(near.side) > tr.wallDist) {
    const clamped = clamp(near.side, -tr.wallDist, tr.wallDist);
    k.pos.x = near.sample.x + near.sample.nx * clamped;
    k.pos.y = near.sample.y + near.sample.ny * clamped;
    if (k.bumpCooldown <= 0) {
      k.speed *= TUNE.wallBump;
      k.bumpCooldown = TUNE.bumpCooldown;
    }
  }
}
