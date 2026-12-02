import type { Track } from "../track.ts";

export type TrackCache = {
  road: Path2D;
  minimap: { pts: [number, number][]; box: { x: number; y: number; w: number; h: number }; scale: number };
};

// Path2D is context-free geometry, so one cache per track survives context loss
const trackCache = new WeakMap<Track, TrackCache>();

const MM_W = 210;
const MM_H = 150;

export function cacheFor(track: Track): TrackCache {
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
  cache = { road, minimap: { pts, box, scale } };
  trackCache.set(track, cache);
  return cache;
}
