import { TUNE } from "./kart.ts";
import { lapOf, LAPS, type Race } from "./race.ts";
import { SAMPLE_STEP, sampleAt, type Track } from "./track.ts";
import type { Kart } from "./types.ts";

export type Particle = { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number; color: string };

export type RenderState = {
  particles: Particle[];
  cam: { x: number; y: number; yaw: number };
};

const CAM = { back: 95, height: 58, fovX: 1.5, horizonFrac: 0.44, lerpPos: 9, lerpYaw: 6 } as const;
const VIEW_AHEAD = 240; // track samples drawn forward (~1440px)
const VIEW_BACK = 22; // samples behind the camera

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

export function createRenderState(): RenderState {
  return { particles: [], cam: { x: 0, y: 0, yaw: 0 } };
}

export function resetRender(rs: RenderState, race: Race): void {
  rs.particles.length = 0;
  const p = race.karts[0]!;
  rs.cam.x = p.pos.x - Math.cos(p.angle) * CAM.back;
  rs.cam.y = p.pos.y - Math.sin(p.angle) * CAM.back;
  rs.cam.yaw = p.angle;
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

// Kart body art, authored at 36px length pointing +x, drawn centered at origin.
function kartShape(ctx: CanvasRenderingContext2D, size: number, color: string): void {
  const s = size / 36;
  ctx.scale(s, s);
  ctx.fillStyle = "#20242a";
  ctx.fillRect(9, -17, 9, 7);
  ctx.fillRect(9, 10, 9, 7);
  ctx.fillRect(-16, -17, 10, 7);
  ctx.fillRect(-16, 10, 10, 7);
  ctx.fillStyle = color;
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
}

function drawKartTopDown(ctx: CanvasRenderingContext2D, k: Kart): void {
  ctx.save();
  ctx.translate(k.pos.x, k.pos.y);
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.beginPath();
  ctx.ellipse(3, 4, 19, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(k.angle);
  kartShape(ctx, 36, k.color);
  if (k.driftTime >= TUNE.minBoostCharge) {
    ctx.fillStyle = k.driftTime > 1.6 ? "#ff9d2e" : "#ffd23e";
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

// countdown starts at 3.2s of lead-in; ceil would flash "4" for the first 0.2s
export function countdownText(clock: number): string {
  return String(Math.min(3, Math.max(1, Math.ceil(clock))));
}

type Projected = { x: number; y: number; depth: number; lateral: number };

export function drawFrame(ctx: CanvasRenderingContext2D, w: number, h: number, race: Race, rs: RenderState, dt: number): void {
  const tr = race.track;
  const cache = cacheFor(ctx, race);
  const player = race.karts[0]!;

  // camera trails the kart, chasing its movement direction (shows the drift pose)
  const slide = player.driftDir !== 0 ? player.driftDir * TUNE.slipAngle * 0.8 : 0;
  const targetYaw = player.angle - slide;
  const cam = rs.cam;
  cam.yaw += wrapAngle(targetYaw - cam.yaw) * (1 - Math.exp(-CAM.lerpYaw * dt));
  const tx = player.pos.x - Math.cos(cam.yaw) * CAM.back;
  const ty = player.pos.y - Math.sin(cam.yaw) * CAM.back;
  const lerp = 1 - Math.exp(-CAM.lerpPos * dt);
  cam.x += (tx - cam.x) * lerp;
  cam.y += (ty - cam.y) * lerp;

  const focal = w / 2 / Math.tan(CAM.fovX / 2);
  const horizonY = h * CAM.horizonFrac;
  const cos = Math.cos(cam.yaw);
  const sin = Math.sin(cam.yaw);
  const project = (px: number, py: number): Projected | null => {
    const rx = px - cam.x;
    const ry = py - cam.y;
    const depth = rx * cos + ry * sin;
    if (depth < 12) return null;
    const lateral = rx * -sin + ry * cos;
    return { x: w / 2 + (lateral * focal) / depth, y: horizonY + (CAM.height * focal) / depth, depth, lateral };
  };

  // sky and grass
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, "#7db8dd");
  sky.addColorStop(1, "#d8ecf5");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, horizonY + 1);
  ctx.fillStyle = "#3f8f4b";
  ctx.fillRect(0, horizonY, w, h - horizonY);

  // road: quads from far to near, curbs included
  const count = tr.samples.length;
  const anchor = player.sIdx;
  const idxOf = (i: number) => (((i % count) + count) % count) as number;
  const quad = (a: Projected, b: Projected, c: Projected, d: Projected, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  };
  const CurbA = "#d94436";
  const CurbB = "#ece7da";
  const RH = tr.roadHalf;
  for (let o = VIEW_AHEAD - 1; o >= -VIEW_BACK; o--) {
    const sNear = tr.samples[idxOf(anchor + o)]!;
    const sFar = tr.samples[idxOf(anchor + o + 1)]!;
    const CURB = 10;
    const nL = project(sNear.x + sNear.nx * RH, sNear.y + sNear.ny * RH);
    const nR = project(sNear.x - sNear.nx * RH, sNear.y - sNear.ny * RH);
    const fL = project(sFar.x + sFar.nx * RH, sFar.y + sFar.ny * RH);
    const fR = project(sFar.x - sFar.nx * RH, sFar.y - sFar.ny * RH);
    const nL2 = project(sNear.x + sNear.nx * (RH + CURB), sNear.y + sNear.ny * (RH + CURB));
    const fL2 = project(sFar.x + sFar.nx * (RH + CURB), sFar.y + sFar.ny * (RH + CURB));
    const nR2 = project(sNear.x - sNear.nx * (RH + CURB), sNear.y - sNear.ny * (RH + CURB));
    const fR2 = project(sFar.x - sFar.nx * (RH + CURB), sFar.y - sFar.ny * (RH + CURB));
    if (!nL || !nR || !fL || !fR || !nL2 || !fL2 || !nR2 || !fR2) continue;
    const curbColor = Math.floor(idxOf(anchor + o) / 7) % 2 === 0 ? CurbA : CurbB;
    quad(nL2, fL2, fL, nL, curbColor);
    quad(nR2, fR2, fR, nR, curbColor);
    quad(nL, fL, fR, nR, "#4a4e55");
  }

  // start/finish checkerboard, near enough to see
  const s0 = tr.samples[0]!;
  const distToStart = Math.min(
    Math.abs(anchor - count) < VIEW_BACK + 4 ? tr.length : Infinity,
    anchor < VIEW_AHEAD ? anchor * SAMPLE_STEP : Infinity,
  );
  if (distToStart < 1100) {
    for (let row = 0; row < 2; row++) {
      for (let a = -RH + 7, i = 0; a < RH - 7; a += 11, i++) {
        const along0 = row * 11;
        const along1 = (row + 1) * 11;
        const c00 = project(s0.x + s0.tx * along0 + s0.nx * a, s0.y + s0.ty * along0 + s0.ny * a);
        const c10 = project(s0.x + s0.tx * along1 + s0.nx * a, s0.y + s0.ty * along1 + s0.ny * a);
        const c01 = project(s0.x + s0.tx * along0 + s0.nx * (a + 11), s0.y + s0.ty * along0 + s0.ny * (a + 11));
        const c11 = project(s0.x + s0.tx * along1 + s0.nx * (a + 11), s0.y + s0.ty * along1 + s0.ny * (a + 11));
        if (!c00 || !c10 || !c01 || !c11) continue;
        quad(c00, c10, c11, c01, (i + row) % 2 === 0 ? "#f2efe6" : "#1c1c1c");
      }
    }
  }

  // fog blends the road into the horizon
  const fog = ctx.createLinearGradient(0, horizonY - 8, 0, horizonY + 170);
  fog.addColorStop(0, "rgba(206,224,229,0.95)");
  fog.addColorStop(1, "rgba(206,224,229,0)");
  ctx.fillStyle = fog;
  ctx.fillRect(0, horizonY - 8, w, 178);

  // rival karts as ground-standing billboards, far to near
  const rivals = race.karts.filter((k) => !k.isPlayer);
  // ramps, item boxes and shells lying on the road
  for (const ramp of tr.ramps) {
    const near = sampleAt(tr, ramp.s);
    const far = sampleAt(tr, ramp.s + 70);
    const a = project(near.x + near.nx * (ramp.lane - ramp.halfWidth), near.y + near.ny * (ramp.lane - ramp.halfWidth));
    const b = project(near.x + near.nx * (ramp.lane + ramp.halfWidth), near.y + near.ny * (ramp.lane + ramp.halfWidth));
    const c = project(far.x + far.nx * (ramp.lane + ramp.halfWidth), far.y + far.ny * (ramp.lane + ramp.halfWidth));
    const d = project(far.x + far.nx * (ramp.lane - ramp.halfWidth), far.y + far.ny * (ramp.lane - ramp.halfWidth));
    if (!a || !b || !c || !d) continue;
    ctx.globalAlpha = Math.min(1, Math.max(0, 1 - (a.depth - 1100) / 500));
    ctx.fillStyle = "#d94436";
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.fill();
  }
  for (let i = 0; i < tr.boxes.length; i++) {
    if (race.boxTimers[i]! > 0) continue;
    const box = tr.boxes[i]!;
    const p = project(box.x, box.y);
    if (!p || p.depth > 1500) continue;
    ctx.globalAlpha = Math.min(1, Math.max(0, 1 - (p.depth - 1100) / 500));
    const size = (focal * 34) / p.depth;
    ctx.fillStyle = "#f5c542";
    ctx.strokeStyle = "#8a6a12";
    ctx.lineWidth = 2;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-size / 2, -size / 2, size, size);
    ctx.strokeRect(-size / 2, -size / 2, size, size);
    ctx.restore();
  }
  for (const sh of race.shells) {
    const smp = sampleAt(tr, sh.s);
    const p = project(smp.x + smp.nx * sh.lane, smp.y + smp.ny * sh.lane);
    if (!p || p.depth > 1500) continue;
    ctx.globalAlpha = Math.min(1, Math.max(0, 1 - (p.depth - 1100) / 500));
    const r = (focal * 13) / p.depth;
    ctx.fillStyle = "#3fbf4a";
    ctx.strokeStyle = "#1d6b26";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  const drawn: { k: Kart; p: Projected }[] = [];
  for (const k of rivals) {
    const p = project(k.pos.x, k.pos.y);
    if (p && p.depth < 1500) drawn.push({ k, p });
  }
  drawn.sort((a, b) => b.p.depth - a.p.depth);
  for (const { k, p } of drawn) {
    const fade = Math.min(1, Math.max(0, 1 - (p.depth - 1100) / 500));
    const size = (focal * 36) / p.depth;
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, size * 0.5, size * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(p.x, p.y - (focal * k.z) / p.depth);
    ctx.scale(1, 0.55);
    ctx.rotate(wrapAngle(k.angle - cam.yaw) + (k.spin > 0 ? k.spin * 9 : 0));
    kartShape(ctx, size, k.color);
    if (k.driftTime >= TUNE.minBoostCharge) {
      ctx.fillStyle = k.driftTime > 1.6 ? "#ff9d2e" : "#ffd23e";
      ctx.beginPath();
      ctx.arc(-18, 12, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // drift smoke / boost flames / grass dust, projected into the scene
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
    const sp = project(p.x, p.y);
    if (!sp || sp.depth > 1500) continue;
    const t = 1 - p.age / p.life;
    const fade = Math.min(1, Math.max(0, 1 - (sp.depth - 1100) / 500));
    ctx.globalAlpha = t * fade;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, ((focal * 7) / sp.depth) * (0.5 + 0.5 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // player kart, fixed near the bottom, tilted by steering and drift
  const bob = Math.sin(performance.now() / 90) * Math.min(2.5, Math.abs(player.speed) / 140);
  const lean = player.driftDir * 16;
  const jump = player.z * 0.45;
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(w / 2 + lean, h * 0.8 + bob + 34, 100 - jump * 0.5, 26 - jump * 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.translate(w / 2 + lean, h * 0.8 + bob - jump);
  ctx.scale(1, 0.5);
  ctx.rotate(wrapAngle(player.angle - cam.yaw) * 0.9 + (player.spin > 0 ? player.spin * 9 : 0));
  kartShape(ctx, 190, player.color);
  if (player.boostTime > 0) {
    ctx.fillStyle = Math.random() < 0.5 ? "#ff9d2e" : "#ffd23e";
    ctx.beginPath();
    ctx.arc(-100, (Math.random() - 0.5) * 24, 12 + Math.random() * 10, 0, Math.PI * 2);
    ctx.fill();
  }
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

  // held powerup
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  if (player.powerup) {
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.beginPath();
    ctx.roundRect(18, h - 88, 150, 46, 10);
    ctx.fill();
    ctx.fillStyle = player.powerup === "boost" ? "#ff9d2e" : "#3fbf4a";
    ctx.beginPath();
    ctx.arc(46, h - 65, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.fillText(player.powerup === "boost" ? "MUSHROOM" : "SHELL", 70, h - 75);
    ctx.font = "600 15px ui-monospace, monospace";
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillText("E to use", 70, h - 56);
  } else {
    ctx.font = "600 16px ui-monospace, monospace";
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillText("? boxes give powerups", 22, h - 60);
  }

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
    ctx.font = "900 120px system-ui, sans-serif";
    ctx.strokeStyle = "rgba(0,0,0,0.5)";
    ctx.lineWidth = 8;
    const text = countdownText(race.clock);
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
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.lineWidth = tr.roadHalf * 2 + 18;
  ctx.strokeStyle = "#d94436";
  ctx.setLineDash([40, 40]);
  ctx.stroke(cache.road);
  ctx.strokeStyle = "#ece7da";
  ctx.lineDashOffset = 40;
  ctx.stroke(cache.road);
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
  ctx.lineWidth = tr.roadHalf * 2;
  ctx.strokeStyle = "#4a4e55";
  ctx.stroke(cache.road);
  for (const k of race.karts) drawKartTopDown(ctx, k);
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
  ctx.fillText("STEER ← → / MOUSE   ·   GAS ↑   ·   BRAKE ↓   ·   DRIFT SHIFT/SPACE", w / 2, h * 0.72);
}
