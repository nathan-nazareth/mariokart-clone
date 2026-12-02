export type Vec2 = { x: number; y: number };

export type Controls = {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1, positive = right
  drift: boolean;
  use: boolean; // spend the held powerup
};

export type Powerup = "boost" | "shell";

export type Shell = {
  s: number; // arc length along the track
  lane: number; // lateral offset px
  speed: number; // px/s along the track
  life: number; // seconds left
  ownerId: number;
};

export type KartDef = {
  name: string;
  color: string;
  isPlayer: boolean;
  speedScale: number;
};

export type AiState = {
  steer: number;
  drift: boolean;
  releaseTimer: number;
  stuckTimer: number;
  reverseTimer: number;
  wobble: number;
  phase: number;
  useIn: number; // seconds until the AI spends its powerup
};

export type Kart = {
  id: number;
  name: string;
  color: string;
  isPlayer: boolean;
  speedScale: number;
  pos: Vec2;
  angle: number; // facing, radians
  speed: number; // px/s along facing (negative = reverse)
  driftDir: -1 | 0 | 1;
  driftTime: number; // charge seconds while drifting
  boostTime: number; // remaining mini-turbo seconds
  bumpCooldown: number;
  offRoad: boolean;
  sIdx: number; // nearest track sample index
  sPrev: number; // arc length at previous step
  progress: number; // continuous px, starts negative behind the line
  finished: boolean;
  finishTime: number | null;
  place: number;
  ai: AiState;
  powerup: Powerup | null;
  z: number; // height above the road, jump height
  vz: number; // vertical velocity
  spin: number; // crash spin-out seconds left
  crashCooldown: number; // seconds before another car can crash into this one
  pickupLock: number; // seconds before this kart can grab another item box
};

export const NO_CONTROLS: Controls = { throttle: 0, brake: 0, steer: 0, drift: false, use: false };

/** Clamp v into [lo, hi]. */
export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Wrap an angle into [-PI, PI]. */
export function wrapAngle(a: number): number {
  a = (a + Math.PI) % (2 * Math.PI);
  if (a < 0) a += 2 * Math.PI;
  return a - Math.PI;
}
