import { makeAi } from "./ai.ts";
import { stepKart } from "./kart.ts";
import { sampleAt, startGrid, type Track } from "./track.ts";
import { type Controls, type Kart, type KartDef, type Shell } from "./types.ts";

export const LAPS = 3;

// roster convention: defs[0] is the player the camera and rubber-banding follow
export const ROSTER: KartDef[] = [
  { name: "You", color: "#e5382c", isPlayer: true, speedScale: 1 },
  { name: "Viper", color: "#2fa84f", isPlayer: false, speedScale: 0.84 },
  { name: "Mango", color: "#f2b632", isPlayer: false, speedScale: 0.825 },
  { name: "Cobalt", color: "#3aa8e0", isPlayer: false, speedScale: 0.81 },
];

export type RacePhase = "countdown" | "racing" | "playerFinished" | "results";

export type Race = {
  track: Track;
  karts: Kart[];
  phase: RacePhase;
  clock: number; // countdown remaining, or finish-banner remaining
  time: number; // race time
  results: number[]; // kart ids in final order
  boxTimers: number[]; // seconds until each track item box comes back
  shells: Shell[]; // shells in flight
};

const COUNTDOWN = 3.2;
const FINISH_BANNER = 3;
const BOX_RESPAWN = 5;
const BOX_PICKUP = 42;
const CRASH_RADIUS = 30;
const SHELL_RADIUS = 32;

export function createRace(track: Track, defs: KartDef[]): Race {
  const grid = startGrid(track, defs.length);
  const karts: Kart[] = defs.map((def, i) => {
    const slot = grid[i]!;
    const s = track.samples[slot.sIdx]!.s;
    return {
      id: i,
      name: def.name,
      color: def.color,
      isPlayer: def.isPlayer,
      speedScale: def.speedScale,
      pos: { ...slot.pos },
      angle: slot.angle,
      speed: 0,
      driftDir: 0,
      driftTime: 0,
      boostTime: 0,
      bumpCooldown: 0,
      offRoad: false,
      sIdx: slot.sIdx,
      sPrev: s,
      progress: s - track.length, // grid sits just behind the line
      finished: false,
      finishTime: null,
      place: i + 1,
      ai: makeAi(i),
      powerup: null,
      z: 0,
      vz: 0,
      spin: 0,
      crashCooldown: 0,
      pickupLock: 0,
    };
  });
  return {
    track,
    karts,
    phase: "countdown",
    clock: COUNTDOWN,
    time: 0,
    results: [],
    boxTimers: track.boxes.map(() => 0),
    shells: [],
  };
}

export function lapOf(k: Kart, tr: Track): number {
  return Math.min(LAPS, Math.max(1, Math.floor(k.progress / tr.length) + 1));
}

function speedScale(race: Race, k: Kart): number {
  if (k.isPlayer) return 1;
  const player = race.karts[0]!; // roster convention: defs[0] is the player
  const behind = player.progress - k.progress;
  const band = Math.min(0.04, Math.max(-0.12, behind / 3000));
  return 1 + band;
}

function rankKarts(race: Race): void {
  const order = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return (a.finishTime ?? 0) - (b.finishTime ?? 0);
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    return b.progress - a.progress;
  });
  order.forEach((k, i) => {
    k.place = i + 1;
  });
}

export function stepRace(race: Race, controlsFor: (kart: Kart) => Controls, dt: number): void {
  const tr = race.track;
  if (race.phase === "countdown") {
    race.clock -= dt;
    if (race.clock <= 0) {
      race.phase = "racing";
      race.clock = 0;
    }
    return;
  }
  if (race.phase === "results") return;

  race.time += dt;
  for (const k of race.karts) {
    const c = controlsFor(k);
    if (c.use && k.powerup) usePowerup(race, k);
    stepKart(k, c, tr, dt, speedScale(race, k));
    k.ai.useIn = Math.max(0, k.ai.useIn - dt);
    k.crashCooldown = Math.max(0, k.crashCooldown - dt);
    k.pickupLock = Math.max(0, k.pickupLock - dt);
    const s = tr.samples[k.sIdx]!.s;
    let ds = s - k.sPrev;
    if (ds < -tr.length / 2) ds += tr.length;
    else if (ds > tr.length / 2) ds -= tr.length;
    k.sPrev = s;
    k.progress += ds;
    if (!k.finished && k.progress >= LAPS * tr.length) {
      k.finished = true;
      k.finishTime = race.time;
      race.results.push(k.id);
      if (k.isPlayer && race.phase === "racing") {
        race.phase = "playerFinished";
        race.clock = FINISH_BANNER;
      }
    }
  }
  stepBoxes(race, dt);
  stepShells(race, dt);
  collideKarts(race);
  rankKarts(race);

  if (race.phase === "playerFinished") {
    race.clock -= dt;
    if (race.clock <= 0) {
      const remaining = race.karts.filter((k) => !k.finished).sort((a, b) => b.progress - a.progress);
      for (const k of remaining) race.results.push(k.id);
      race.phase = "results";
    }
  }
}

function usePowerup(race: Race, k: Kart): void {
  const tr = race.track;
  k.pickupLock = 0.75;
  if (k.powerup === "boost") {
    k.powerup = null;
    k.boostTime = Math.max(k.boostTime, 1.4);
    k.speed = Math.max(k.speed, 240);
    return;
  }
  if (k.powerup === "shell") {
    const smp = tr.samples[k.sIdx]!;
    const lane = (k.pos.x - smp.x) * smp.nx + (k.pos.y - smp.y) * smp.ny;
    race.shells.push({ s: (smp.s + 26) % tr.length, lane, speed: 430, life: 6, ownerId: k.id });
    k.powerup = null;
  }
}

function stepBoxes(race: Race, dt: number): void {
  const tr = race.track;
  for (let i = 0; i < race.boxTimers.length; i++) {
    race.boxTimers[i] = Math.max(0, race.boxTimers[i]! - dt);
  }
  for (const k of race.karts) {
    if (k.powerup || k.pickupLock > 0) continue;
    for (let i = 0; i < tr.boxes.length; i++) {
      if (race.boxTimers[i]! > 0) continue;
      const box = tr.boxes[i]!;
      const dx = k.pos.x - box.x;
      const dy = k.pos.y - box.y;
      if (dx * dx + dy * dy > BOX_PICKUP * BOX_PICKUP) continue;
      race.boxTimers[i] = BOX_RESPAWN;
      k.powerup = Math.random() < 0.5 ? "boost" : "shell";
      k.ai.useIn = 0.8 + Math.random() * 1.6;
      break;
    }
  }
}

function stepShells(race: Race, dt: number): void {
  const tr = race.track;
  for (let i = race.shells.length - 1; i >= 0; i--) {
    const sh = race.shells[i]!;
    sh.life -= dt;
    sh.s = (sh.s + sh.speed * dt) % tr.length;
    if (sh.life <= 0) {
      race.shells.splice(i, 1);
      continue;
    }
    const smp = sampleAt(tr, sh.s);
    const sx = smp.x + smp.nx * sh.lane;
    const sy = smp.y + smp.ny * sh.lane;
    for (const k of race.karts) {
      if (k.id === sh.ownerId || k.z > 4) continue;
      const dx = k.pos.x - sx;
      const dy = k.pos.y - sy;
      if (dx * dx + dy * dy > SHELL_RADIUS * SHELL_RADIUS) continue;
      k.spin = 1.1;
      k.speed *= 0.3;
      race.shells.splice(i, 1);
      break;
    }
  }
}

function collideKarts(race: Race): void {
  const karts = race.karts;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i]!;
      const b = karts[j]!;
      if (a.z > 4 || b.z > 4) continue; // an airborne kart clears the one under it
      if (a.crashCooldown > 0 || b.crashCooldown > 0) continue;
      const dx = b.pos.x - a.pos.x;
      const dy = b.pos.y - a.pos.y;
      const d = Math.hypot(dx, dy);
      if (d > CRASH_RADIUS) continue;
      const nx = d < 0.001 ? 1 : dx / d;
      const ny = d < 0.001 ? 0 : dy / d;
      const push = (CRASH_RADIUS - d) / 2;
      a.pos.x -= nx * push;
      a.pos.y -= ny * push;
      b.pos.x += nx * push;
      b.pos.y += ny * push;
      a.crashCooldown = 1.2;
      b.crashCooldown = 1.2;
      a.spin = 0.55;
      b.spin = 0.55;
      a.speed *= 0.6;
      b.speed *= 0.6;
    }
  }
}

