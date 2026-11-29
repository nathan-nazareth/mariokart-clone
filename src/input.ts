import type { Controls } from "./types.ts";

export type Input = {
  controls: () => Controls;
  consumeStart: () => boolean;
};

export function initInput(): Input {
  const down = new Set<string>();
  let startQueued = false;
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

  const has = (...codes: string[]) => codes.some((c) => down.has(c));
  return {
    controls: () => ({
      throttle: has("ArrowUp", "KeyW") ? 1 : 0,
      brake: has("ArrowDown", "KeyS") ? 1 : 0,
      steer: (has("ArrowRight", "KeyD") ? 1 : 0) - (has("ArrowLeft", "KeyA") ? 1 : 0),
      drift: has("ShiftLeft", "ShiftRight", "Space"),
    }),
    consumeStart: () => {
      const v = startQueued;
      startQueued = false;
      return v;
    },
  };
}
