import { aiControls, makeAi } from "./ai.ts";
import { stepKart } from "./kart.ts";
import { startGrid, type Track } from "./track.ts";
import { NO_CONTROLS, type Controls, type Kart, type KartDef } from "./types.ts";

export const LAPS = 3;

export type RacePhase = "countdown" | "racing" | "playerFinished" | "results";

export type Race = {
  track: Track;
  karts: Kart[];
  phase: RacePhase;
  clock: number; // countdown remaining, or finish-banner remaining
  time: number; // race time
  results: number[]; // kart ids in final order
};

const COUNTDOWN = 3.2;
const FINISH_BANNER = 3;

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
    };
  });
  return { track, karts, phase: "countdown", clock: COUNTDOWN, time: 0, results: [] };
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
    stepKart(k, controlsFor(k), tr, dt, speedScale(race, k));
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

// Convenience driver used by attract mode and tests: every kart runs the AI.
export function aiRaceControls(race: Race): (kart: Kart) => Controls {
  return (k) => aiControls(k, race.track, 1 / 120);
}

export { NO_CONTROLS };
