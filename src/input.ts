import type { Controls } from "./types.ts";

export type Input = {
  controls: () => Controls;
  consumeStart: () => boolean;
  pointerLocked: () => boolean;
};

// Mouse steering: click the canvas to lock the pointer, then move the mouse
// sideways from center to steer. Keyboard steering stays active alongside.
export function initInput(canvas: HTMLCanvasElement, canSteer: () => boolean): Input {
  const down = new Set<string>();
  let startQueued = false;
  let locked = false;
  let virtualX = 0;
  const BLOCK = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]);

  window.addEventListener("keydown", (e) => {
    if (BLOCK.has(e.code)) e.preventDefault();
    if (e.repeat) return;
    down.add(e.code);
    if (e.code === "Enter") startQueued = true;
  });
  window.addEventListener("keyup", (e) => {
    down.delete(e.code);
  });
  window.addEventListener("blur", () => down.clear());

  canvas.addEventListener("click", () => {
    if (!canSteer() || locked) return;
    try {
      const p = canvas.requestPointerLock() as unknown;
      if (p instanceof Promise) p.catch(() => {});
    } catch {
      // pointer lock unavailable; keyboard steering still works
    }
  });
  document.addEventListener("pointerlockchange", () => {
    locked = document.pointerLockElement === canvas;
    if (locked) virtualX = innerWidth / 2;
  });
  window.addEventListener("mousemove", (e) => {
    if (!locked) return;
    virtualX = Math.min(innerWidth * 0.92, Math.max(innerWidth * 0.08, virtualX + Math.max(-60, Math.min(60, e.movementX))));
  });

  const has = (...codes: string[]) => codes.some((c) => down.has(c));
  return {
    controls: () => {
      const keySteer = (has("ArrowRight", "KeyD") ? 1 : 0) - (has("ArrowLeft", "KeyA") ? 1 : 0);
      const mouseSteer = locked ? Math.max(-1, Math.min(1, (virtualX - innerWidth / 2) / (innerWidth * 0.22))) : 0;
      return {
        throttle: has("ArrowUp", "KeyW") ? 1 : 0,
        brake: has("ArrowDown", "KeyS") ? 1 : 0,
        steer: Math.max(-1, Math.min(1, keySteer + mouseSteer)),
        drift: has("ShiftLeft", "ShiftRight", "Space"),
        use: has("KeyE"),
      };
    },
    consumeStart: () => {
      const v = startQueued;
      startQueued = false;
      return v;
    },
    pointerLocked: () => locked,
  };
}
