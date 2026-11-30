import type { Vec2 } from "./types.ts";

export type TrackSample = {
  x: number;
  y: number;
  tx: number; // tangent (unit)
  ty: number;
  nx: number; // left normal (unit)
  ny: number;
  s: number; // arc length from start
  curv: number; // signed curvature (rad/px)
};

export type GridSlot = { pos: Vec2; angle: number; sIdx: number };

export type Track = {
  samples: TrackSample[];
  length: number;
  roadHalf: number;
  wallDist: number;
  ramps: Ramp[];
  boxes: BoxSpot[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
};

export const SAMPLE_STEP = 6;

// Closed circuit control points, CounterClockWise, start on the bottom straight.
const CONTROL: Vec2[] = [
  { x: 700, y: 2250 },
  { x: 1500, y: 2330 },
  { x: 2350, y: 2280 },
  { x: 2950, y: 2020 },
  { x: 3280, y: 1520 },
  { x: 3100, y: 1050 },
  { x: 2660, y: 830 },
  { x: 2230, y: 960 },
  { x: 1960, y: 1330 },
  { x: 1580, y: 1280 },
  { x: 1300, y: 960 },
  { x: 1020, y: 620 },
  { x: 620, y: 700 },
  { x: 340, y: 1060 },
  { x: 290, y: 1560 },
  { x: 430, y: 1940 },
].map((p) => ({ x: p.x * 0.9, y: p.y * 0.9 }));

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

export type Ramp = { s: number; lane: number; halfWidth: number };
export type BoxSpot = { s: number; lane: number; x: number; y: number };

const RAMP_PLACEMENT: { at: number; lane: number }[] = [
  { at: 0.16, lane: 0 },
  { at: 0.56, lane: -45 },
  { at: 0.7, lane: 45 },
];
const BOX_ROWS = [0.12, 0.2, 0.66];
const BOX_LANES = [-72, -36, 0, 36, 72];

function buildRamps(total: number): Ramp[] {
  return RAMP_PLACEMENT.map((r) => ({ s: r.at * total, lane: r.lane, halfWidth: 40 }));
}

function buildBoxes(total: number, samples: TrackSample[]): BoxSpot[] {
  const count = samples.length;
  const out: BoxSpot[] = [];
  for (const at of BOX_ROWS) {
    const s = at * total;
    const smp = samples[Math.round(s * count / total) % count]!;
    for (const lane of BOX_LANES) {
      out.push({ s, lane, x: smp.x + smp.nx * lane, y: smp.y + smp.ny * lane });
    }
  }
  return out;
}

export function sampleAt(tr: Track, s: number): TrackSample {
  const count = tr.samples.length;
  const idx = Math.round((s / tr.length) * count) % count;
  return tr.samples[(idx + count) % count]!;
}

export function buildTrack(): Track {
  const n = CONTROL.length;
  const dense: Vec2[] = [];
  const SUB = 24;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n]!;
    const p1 = CONTROL[i]!;
    const p2 = CONTROL[(i + 1) % n]!;
    const p3 = CONTROL[(i + 2) % n]!;
    for (let j = 0; j < SUB; j++) dense.push(catmullRom(p0, p1, p2, p3, j / SUB));
  }

  // cumulative length
  let total = 0;
  const cum: number[] = [0];
  for (let i = 0; i < dense.length; i++) {
    const a = dense[i]!;
    const b = dense[(i + 1) % dense.length]!;
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cum.push(total);
  }

  // uniform arc-length resample
  const count = Math.max(1, Math.round(total / SAMPLE_STEP));
  const step = total / count;
  const samples: TrackSample[] = [];
  let seg = 0;
  for (let i = 0; i < count; i++) {
    const target = i * step;
    while (seg < dense.length - 1 && cum[seg + 1]! < target) seg++;
    const a = dense[seg]!;
    const b = dense[(seg + 1) % dense.length]!;
    const segLen = cum[seg + 1]! - cum[seg]!;
    const f = segLen > 0 ? (target - cum[seg]!) / segLen : 0;
    samples.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, tx: 0, ty: 0, nx: 0, ny: 0, s: target, curv: 0 });
  }

  // tangents, normals, curvature
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count]!;
    const next = samples[(i + 1) % count]!;
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const s = samples[i]!;
    s.tx = dx / len;
    s.ty = dy / len;
    s.nx = -s.ty;
    s.ny = s.tx;
  }
  for (let i = 0; i < count; i++) {
    const prev = samples[(i - 1 + count) % count]!;
    const next = samples[(i + 1) % count]!;
    const a1 = Math.atan2(prev.ty, prev.tx);
    const a2 = Math.atan2(next.ty, next.tx);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    samples[i]!.curv = d / (2 * SAMPLE_STEP);
  }

  const xs = samples.map((s) => s.x);
  const ys = samples.map((s) => s.y);
  const MARGIN = 300;
  return {
    samples,
    length: total,
    ramps: buildRamps(total),
    boxes: buildBoxes(total, samples),
    roadHalf: 110,
    wallDist: 185,
    bounds: {
      minX: Math.min(...xs) - MARGIN,
      minY: Math.min(...ys) - MARGIN,
      maxX: Math.max(...xs) + MARGIN,
      maxY: Math.max(...ys) + MARGIN,
    },
  };
}

export type Nearest = { idx: number; side: number; dist: number; sample: TrackSample };

export function nearest(tr: Track, x: number, y: number, hint: number): Nearest {
  const count = tr.samples.length;
  let bestIdx = 0;
  let bestDist = Infinity;
  if (hint < 0) {
    for (let i = 0; i < count; i++) {
      const s = tr.samples[i]!;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
  } else {
    // local window; track sections never come within 2*WINDOW of themselves
    const WINDOW = 60;
    for (let o = -WINDOW; o <= WINDOW; o++) {
      const i = (((hint + o) % count) + count) % count;
      const s = tr.samples[i]!;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
  }
  const s = tr.samples[bestIdx]!;
  const side = (x - s.x) * s.nx + (y - s.y) * s.ny;
  return { idx: bestIdx, side, dist: Math.abs(side), sample: s };
}

export function startGrid(tr: Track, slots: number): GridSlot[] {
  const count = tr.samples.length;
  const grid: GridSlot[] = [];
  for (let i = 0; i < slots; i++) {
    const row = Math.floor(i / 2);
    const col = i % 2;
    const backSamples = Math.round((55 + row * 48) / SAMPLE_STEP);
    const idx = (((count - backSamples) % count) + count) % count;
    const s = tr.samples[idx]!;
    const lateral = col === 0 ? -42 : 42;
    grid.push({
      pos: { x: s.x + s.nx * lateral, y: s.y + s.ny * lateral },
      angle: Math.atan2(s.ty, s.tx),
      sIdx: idx,
    });
  }
  return grid;
}
