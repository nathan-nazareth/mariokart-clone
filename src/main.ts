import { aiControls } from "./ai.ts";
import { createAudio } from "./audio.ts";
import { initInput } from "./input.ts";
import { createRace, ROSTER, stepRace, type Race } from "./race.ts";
import { createRenderState, drawFrame, drawTitle, resetRender } from "./render.ts";
import { resetCaches } from "./render/cache.ts";
import { buildTrack } from "./track.ts";
import { NO_CONTROLS, type Controls, type Kart } from "./types.ts";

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
  // cap the backing-store scale at 2: dpr 3+ burns fill-rate for no visible gain
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(innerWidth * dpr);
  canvas.height = Math.round(innerHeight * dpr);
}
let titleNeedsDraw = true;
window.addEventListener("resize", () => {
  resize();
  titleNeedsDraw = true; // resizing the canvas buffer wipes it
});
canvas.addEventListener("contextrestored", () => {
  resetCaches(); // cached patterns belong to the dead context
  titleNeedsDraw = true;
});
resize();

let last = performance.now();
let acc = 0;

// procedural SFX; browsers require a user gesture before audio starts
const audio = createAudio();
window.addEventListener("keydown", (e) => {
  if (e.code === "KeyM") audio.toggleMute();
  else audio.unlock();
});
canvas.addEventListener("click", () => audio.unlock());

function frame(now: number): void {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;

  if (input.consumeStart() && (mode === "title" || race.phase === "results")) newRace();

  if (mode === "race") {
    acc += dt;
    while (acc >= FIXED) {
      stepRace(race, controlsFor, FIXED);
      acc -= FIXED;
      audio.update(race, FIXED);
    }
  }

  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = innerWidth;
  const h = innerHeight;
  if (mode === "title") {
    // the title scene is static; repaint only when the canvas buffer was wiped
    if (titleNeedsDraw) {
      drawTitle(ctx, w, h, race);
      titleNeedsDraw = false;
    }
  } else drawFrame(ctx, w, h, race, rs, dt);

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
