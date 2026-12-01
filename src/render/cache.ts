import type { Track } from "../track.ts";

export type TrackCache = {
  road: Path2D;
  grass: CanvasPattern;
  minimap: { pts: [number, number][]; box: { x: number; y: number; w: number; h: number }; scale: number };
};

let trackCache = new WeakMap<Track, TrackCache>();

/** Drop cached context-bound resources; call after the canvas context is restored. */
export function resetCaches(): void {
  trackCache = new WeakMap();
}

const MM_W = 210;
const MM_H = 150;

function grassPattern(ctx: CanvasRenderingContext2D): CanvasPattern {
  const off = document.createElement("canvas");
  off.width = 160;
  off.height = 160;
  const c = off.getContext("2d")!;
  c.fillStyle = "#3f8f4b";
  c.fillRect(0, 0, 160, 160);
  const shades = ["#37823f", "#48a057", "#43904f", "#357a3e"];
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let i = 0; i < 130; i++) {
    c.fillStyle = shades[Math.floor(rand() * shades.length)]!;
    c.fillRect(rand() * 160, rand() * 160, 2 + rand() * 5, 2 + rand() * 3);
  }
  return ctx.createPattern(off, "repeat")!;
}

export function cacheFor(ctx: CanvasRenderingContext2D, track: Track): TrackCache {
  let cache = trackCache.get(track);
  if (cache) return cache;
  const road = new Path2D();
  track.samples.forEach((s, i) => {
    if (i === 0) road.moveTo(s.x, s.y);
    else road.lineTo(s.x, s.y);
  });
  road.closePath();

  const b = track.bounds;
  const scale = Math.min((MM_W - 24) / (b.maxX - b.minX), (MM_H - 24) / (b.maxY - b.minY));
  const box = { x: 16, y: 16, w: (b.maxX - b.minX) * scale, h: (b.maxY - b.minY) * scale };
  const pts: [number, number][] = track.samples.map((s) => [box.x + (s.x - b.minX) * scale, box.y + (s.y - b.minY) * scale]);
  cache = { road, grass: grassPattern(ctx), minimap: { pts, box, scale } };
  trackCache.set(track, cache);
  return cache;
}
