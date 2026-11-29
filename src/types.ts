export type Vec2 = { x: number; y: number };

export type Controls = {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1, positive = right
  drift: boolean;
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
};

export const NO_CONTROLS: Controls = { throttle: 0, brake: 0, steer: 0, drift: false };
