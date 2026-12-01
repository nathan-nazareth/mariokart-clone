import { lapOf, LAPS, type Race } from "../race.ts";
import type { TrackCache } from "./cache.ts";

export function countdownText(clock: number): string {
  return String(Math.min(3, Math.max(1, Math.ceil(clock))));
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

export function drawHud(ctx: CanvasRenderingContext2D, w: number, h: number, race: Race, cache: TrackCache): void {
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
