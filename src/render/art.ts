import { TUNE } from "../kart.ts";
import type { Kart } from "../types.ts";

// Kart body art, authored at 36px length pointing +x, drawn centered at origin.
export function kartShape(ctx: CanvasRenderingContext2D, size: number, color: string): void {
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

export function drawKartTopDown(ctx: CanvasRenderingContext2D, k: Kart): void {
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
