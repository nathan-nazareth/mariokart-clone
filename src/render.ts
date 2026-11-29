import { TUNE } from "./kart.ts";
import { lapOf, LAPS, type Race } from "./race.ts";
import type { Track } from "./track.ts";
import type { Kart } from "./types.ts";

export type Particle = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: string };

export type RenderState = {
  particles: Particle[];
  cam: { x: number; y: number };
};

export function createRenderState(): RenderState {
  return { particles: [], cam: { x: 0, y: 0 } };
}

export function resetRender(rs: RenderState, race: Race): void {
  rs.particles.length = 0;
  const p = race.karts[0]!.pos;
  rs.cam.x = p.x;
  rs.cam.y = p.y;
}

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

type TrackCache = {
  road: Path2D;
  grass: CanvasPattern;
  minimap: { pts: [number, number][]; box: { x: number; y: number; w: number; h: number }; scale: number };
};
const trackCache = new WeakMap<Track, TrackCache>();

const MM_W = 210;
const MM_H = 150;

function cacheFor(ctx: CanvasRenderingContext2D, race: Race): TrackCache {
  let cache = trackCache.get(race.track);
  if (cache) return cache;
  const road = new Path2D();
  race.track.samples.forEach((s, i) => {
    if (i === 0) road.moveTo(s.x, s.y);
    else road.lineTo(s.x, s.y);
  });
  road.closePath();

  const b = race.track.bounds;
  const scale = Math.min((MM_W - 24) / (b.maxX - b.minX), (MM_H - 24) / (b.maxY - b.minY));
  const box = { x: 16, y: 16, w: (b.maxX - b.minX) * scale, h: (b.maxY - b.minY) * scale };
  const pts: [number, number][] = race.track.samples.map((s) => [box.x + (s.x - b.minX) * scale, box.y + (s.y - b.minY) * scale]);
  cache = { road, grass: grassPattern(ctx), minimap: { pts, box, scale } };
  trackCache.set(race.track, cache);
  return cache;
}

function drawRoad(ctx: CanvasRenderingContext2D, race: Race, cache: TrackCache, withKarts: boolean): void {
  const tr = race.track;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  // red/white rumble strips
  ctx.lineWidth = tr.roadHalf * 2 + 18;
  ctx.strokeStyle = "#d94436";
  ctx.setLineDash([40, 40]);
  ctx.stroke(cache.road);
  ctx.strokeStyle = "#ece7da";
  ctx.lineDashOffset = 40;
  ctx.stroke(cache.road);
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  // asphalt
  ctx.lineWidth = tr.roadHalf * 2;
  ctx.strokeStyle = "#4a4e55";
  ctx.stroke(cache.road);
  // center line
  ctx.lineWidth = 4;
  ctx.strokeStyle = "#e8c93e";
  ctx.setLineDash([26, 56]);
  ctx.stroke(cache.road);
  ctx.setLineDash([]);

  // start/finish checkerboard
  const s0 = tr.samples[0]!;
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(Math.atan2(s0.ty, s0.tx));
  for (let b = 0; b < 2; b++) {
    for (let a = -tr.roadHalf + 7, i = 0; a < tr.roadHalf - 7; a += 11, i++) {
      ctx.fillStyle = (i + b) % 2 === 0 ? "#f2efe6" : "#1c1c1c";
      ctx.fillRect(b * 11, a, 11, 11);
    }
  }
  ctx.restore();

  if (withKarts) for (const k of race.karts) drawKart(ctx, k);
}

function drawKart(ctx: CanvasRenderingContext2D, k: Kart): void {
  ctx.save();
  ctx.translate(k.pos.x, k.pos.y);
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(3, 4, 19, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.rotate(k.angle);
  ctx.fillStyle = "#20242a";
  ctx.fillRect(9, -17, 9, 7);
  ctx.fillRect(9, 10, 9, 7);
  ctx.fillRect(-16, -17, 10, 7);
  ctx.fillRect(-16, 10, 10, 7);

  ctx.fillStyle = k.color;
  ctx.strokeStyle = "rgba(0,0,0,0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-18, -11, 36, 22, 6);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#181b20";
  ctx.beginPath();
  ctx.arc(-2, 0, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#f4f2ec";
  ctx.beginPath();
  ctx.arc(-2, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();

  if (k.driftTime >= TUNE.minBoostCharge) {
    const hot = k.driftTime > 1.6;
    ctx.fillStyle = hot ? "#ff9d2e" : "#ffd23e";
    const side = Math.sin(performance.now() / 40) > 0 ? 1 : -1;
    ctx.beginPath();
    ctx.arc(-18, side * 12, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function spawn(rs: RenderState, x: number, y: number, color: string, life: number, size: number, spread: number): void {
  if (rs.particles.length > 350) rs.particles.shift();
  rs.particles.push({ x, y, vx: (Math.random() - 0.5) * spread, vy: (Math.random() - 0.5) * spread, age: 0, life, size, color });
}

function updateAndDrawParticles(ctx: CanvasRenderingContext2D, race: Race, rs: RenderState, dt: number): void {
  for (const k of race.karts) {
    const rearX = k.pos.x - Math.cos(k.angle) * 20;
    const rearY = k.pos.y - Math.sin(k.angle) * 20;
    if (k.driftDir !== 0 && Math.abs(k.speed) > 120) spawn(rs, rearX, rearY, "rgba(200,200,205,0.8)", 0.5, 6, 60);
    if (k.boostTime > 0) spawn(rs, rearX, rearY, Math.random() < 0.5 ? "#ff9d2e" : "#ffd23e", 0.25, 7, 30);
    if (k.offRoad && Math.abs(k.speed) > 140) spawn(rs, rearX, rearY, "rgba(150,110,70,0.7)", 0.45, 6, 50);
  }
  for (let i = rs.particles.length - 1; i >= 0; i--) {
    const p = rs.particles[i]!;
    p.age += dt;
    if (p.age >= p.life) {
      rs.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const t = 1 - p.age / p.life;
    ctx.globalAlpha = t;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function ordinal(n: number): string {
  return ["1st", "2nd", "3rd", "4th"][n - 1] ?? `${n}th`;
}

function placeColor(n: number): string {
  return ["#ffd23e", "#c9ccd4", "#e0964a", "#9aa0a8"][n - 1] ?? "#9aa0a8";
}

function formatTime(t: number): string {
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  const cs = Math.floor((t * 100) % 100);
  return `${m}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export function drawFrame(ctx: CanvasRenderingContext2D, w: number, h: number, race: Race, rs: RenderState, dt: number): void {
  const tr = race.track;
  const cache = cacheFor(ctx, race);
  const zoom = Math.min(w / 1280, h / 720);

  const player = race.karts[0]!;
  const lookX = player.pos.x + Math.cos(player.angle) * 110;
  const lookY = player.pos.y + Math.sin(player.angle) * 110;
  const lerp = 1 - Math.exp(-5 * dt);
  rs.cam.x += (lookX - rs.cam.x) * lerp;
  rs.cam.y += (lookY - rs.cam.y) * lerp;
  const halfW = w / 2 / zoom;
  const halfH = h / 2 / zoom;
  const camX = Math.min(Math.max(rs.cam.x, tr.bounds.minX + halfW), tr.bounds.maxX - halfW);
  const camY = Math.min(Math.max(rs.cam.y, tr.bounds.minY + halfH), tr.bounds.maxY - halfH);

  ctx.fillStyle = "#2c6e38";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);

  ctx.fillStyle = cache.grass;
  ctx.fillRect(tr.bounds.minX, tr.bounds.minY, tr.bounds.maxX - tr.bounds.minX, tr.bounds.maxY - tr.bounds.minY);
  drawRoad(ctx, race, cache, true);
  updateAndDrawParticles(ctx, race, rs, dt);
  ctx.restore();

  drawHud(ctx, w, h, race, cache);
}

function drawHud(ctx: CanvasRenderingContext2D, w: number, h: number, race: Race, cache: TrackCache): void {
  const player = race.karts[0]!;

  // position
  ctx.font = "900 44px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillText(ordinal(player.place), 22, 16);
  ctx.fillStyle = placeColor(player.place);
  ctx.fillText(ordinal(player.place), 20, 14);

  // lap + time
  ctx.textAlign = "right";
  ctx.font = "800 30px system-ui, sans-serif";
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.fillText(`LAP ${lapOf(player, race.track)}/${LAPS}`, w - 18, 18);
  ctx.fillStyle = "#fff";
  ctx.fillText(`LAP ${lapOf(player, race.track)}/${LAPS}`, w - 20, 16);
  ctx.font = "600 22px ui-monospace, monospace";
  ctx.fillStyle = "#fff";
  ctx.fillText(formatTime(race.time), w - 20, 52);

  // minimap
  const { box, pts, scale } = cache.minimap;
  ctx.fillStyle = "rgba(10, 20, 12, 0.55)";
  ctx.beginPath();
  ctx.roundRect(box.x - 10, box.y - 10, box.w + 20, box.h + 20, 10);
  ctx.fill();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.lineWidth = 7;
  ctx.beginPath();
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.stroke();
  const b = race.track.bounds;
  for (const k of race.karts) {
    const x = box.x + (k.pos.x - b.minX) * scale;
    const y = box.y + (k.pos.y - b.minY) * scale;
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.arc(x, y, k.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    if (k.isPlayer) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // countdown / go / finish banners
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (race.phase === "countdown") {
    const n = Math.ceil(race.clock);
    ctx.font = "900 120px system-ui, sans-serif";
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 8;
    const text = String(Math.max(1, n));
    ctx.strokeText(text, w / 2, h / 2 - 40);
    ctx.fillStyle = "#fff";
    ctx.fillText(text, w / 2, h / 2 - 40);
  } else if (race.phase === "racing" && race.time < 1) {
    ctx.font = "900 110px system-ui, sans-serif";
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 8;
    ctx.strokeText("GO!", w / 2, h / 2 - 40);
    ctx.fillStyle = "#ffd23e";
    ctx.fillText("GO!", w / 2, h / 2 - 40);
  } else if (race.phase === "playerFinished") {
    ctx.font = "900 96px system-ui, sans-serif";
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 10;
    ctx.strokeText("FINISH!", w / 2, h / 2 - 40);
    ctx.fillStyle = "#ffd23e";
    ctx.fillText("FINISH!", w / 2, h / 2 - 40);
  }

  if (race.phase === "results") drawResults(ctx, w, h, race);
}

function drawResults(ctx: CanvasRenderingContext2D, w: number, h: number, race: Race): void {
  ctx.fillStyle = "rgba(8, 14, 10, 0.72)";
  ctx.fillRect(0, 0, w, h);

  const rows = race.results.map((id) => race.karts[id]!);
  const pw = Math.min(560, w - 80);
  const ph = 110 + rows.length * 58;
  const px = (w - pw) / 2;
  const py = (h - ph) / 2;
  ctx.fillStyle = "#12241a";
  ctx.strokeStyle = "rgba(255,255,255,0.25)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 16);
  ctx.fill();
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 34px system-ui, sans-serif";
  ctx.fillStyle = "#ffd23e";
  ctx.fillText("RESULTS", w / 2, py + 44);

  rows.forEach((k, i) => {
    const y = py + 100 + i * 54;
    ctx.textAlign = "left";
    ctx.font = "800 26px system-ui, sans-serif";
    ctx.fillStyle = placeColor(k.place);
    ctx.fillText(ordinal(k.place), px + 40, y);
    ctx.fillStyle = k.color;
    ctx.beginPath();
    ctx.roundRect(px + 120, y - 13, 26, 26, 6);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(k.name, px + 165, y);
    ctx.textAlign = "right";
    ctx.font = "600 24px ui-monospace, monospace";
    ctx.fillText(k.finishTime !== null ? formatTime(k.finishTime) : "—", px + pw - 40, y);
  });

  ctx.textAlign = "center";
  ctx.font = "700 22px system-ui, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillText("ENTER — race again", w / 2, py + ph - 28);
}

export function drawTitle(ctx: CanvasRenderingContext2D, w: number, h: number, race: Race): void {
  const tr = race.track;
  const b = tr.bounds;
  const zoom = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY)) * 0.96;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  ctx.fillStyle = "#2c6e38";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-cx, -cy);
  const cache = cacheFor(ctx, race);
  drawRoad(ctx, race, cache, true);
  ctx.restore();
  ctx.fillStyle = "rgba(10, 22, 14, 0.45)";
  ctx.fillRect(0, 0, w, h);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 84px system-ui, sans-serif";
  ctx.strokeStyle = "rgba(0,0,0,0.55)";
  ctx.lineWidth = 12;
  ctx.strokeText("SUPER KART", w / 2, h * 0.3);
  ctx.fillStyle = "#ffd23e";
  ctx.fillText("SUPER KART", w / 2, h * 0.3);

  if (Math.floor(performance.now() / 600) % 2 === 0) {
    ctx.font = "800 30px system-ui, sans-serif";
    ctx.fillStyle = "#fff";
    ctx.fillText("PRESS ENTER TO RACE", w / 2, h * 0.55);
  }

  ctx.font = "600 20px system-ui, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  ctx.fillText("STEER ← →   ·   GAS ↑   ·   BRAKE ↓   ·   DRIFT SHIFT/SPACE", w / 2, h * 0.72);
}
