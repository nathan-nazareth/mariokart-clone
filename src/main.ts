import { aiControls } from "./ai.ts";
import { initInput } from "./input.ts";
import { createRace, stepRace, type Race } from "./race.ts";
import { createRenderState, drawFrame, drawTitle, resetRender } from "./render.ts";
import { buildTrack } from "./track.ts";
import { NO_CONTROLS, type Controls, type Kart, type KartDef } from "./types.ts";

const ROSTER: KartDef[] = [
  { name: "You", color: "#e5382c", isPlayer: true, speedScale: 1 },
  { name: "Viper", color: "#2fa84f", isPlayer: false, speedScale: 0.84 },
  { name: "Mango", color: "#f2b632", isPlayer: false, speedScale: 0.825 },
  { name: "Cobalt", color: "#3aa8e0", isPlayer: false, speedScale: 0.81 },
];

const FIXED = 1 / 120;

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const ctx = canvas.getContext("2d")!;

const track = buildTrack();
const input = initInput(canvas, () => mode === "race" && !auto);
const auto = new URLSearchParams(location.search).has("auto");
let mode: "title" | "race" = auto ? "race" : "title";
let race: Race = createRace(track, ROSTER);
const rs = createRenderState();
resetRender(rs, race);

function newRace(): void {
  race = createRace(track, ROSTER);
  resetRender(rs, race);
  mode = "race";
}

function controlsFor(k: Kart): Controls {
  if (mode === "race" && !auto && k.isPlayer) return input.controls();
  if (mode === "race" || auto) return aiControls(k, race.track, FIXED);
  return NO_CONTROLS;
}

function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
window.addEventListener("resize", resize);
resize();

let last = performance.now();
let acc = 0;

function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (input.consumeStart() && (mode === "title" || race.phase === "results")) newRace();

  if (mode === "race") {
    acc += dt;
    while (acc >= FIXED) {
      stepRace(race, controlsFor, FIXED);
      acc -= FIXED;
    }
  }

  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = innerWidth;
  const h = innerHeight;
  if (mode === "title") drawTitle(ctx, w, h, race);
  else drawFrame(ctx, w, h, race, rs, dt);

  if (mode === "race" && !auto && !input.pointerLocked() && race.phase !== "results") {
    const pulse = 0.55 + 0.45 * Math.sin(now / 400);
    ctx.font = "700 20px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = `rgba(255,255,255,${pulse})`;
    ctx.fillText("CLICK TO STEER WITH MOUSE  \u00b7  ESC RELEASES", w / 2, h - 18);
  }

  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
