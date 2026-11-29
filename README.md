# Super Kart

A top-down Mario Kart–style racer built from scratch — canvas 2D, TypeScript, zero runtime dependencies. Fan project with original code and art; not affiliated with Nintendo.

![Gameplay](docs/screenshot.png)

## Play

```sh
bun install   # or npm install
bun run dev   # then open the printed URL
```

Press **Enter** to start. Race 3 laps against 3 AI opponents.

## Controls

| Action | Keys |
| --- | --- |
| Steer | ← / → (or A / D) |
| Gas | ↑ (or W) |
| Brake / reverse | ↓ (or S) |
| Drift / mini-turbo | Shift or Space |
| Start / restart | Enter |

Hold **drift** while turning to charge a mini-turbo (sparks turn from yellow to orange); release for a speed boost. Grass is slow. Walls bounce.

Add `?auto=1` to the URL for attract mode (all karts AI-driven).

## How it's built

- `src/track.ts` — closed Catmull-Rom circuit, resampled to uniform arc length; normals, curvature, walls, start grid
- `src/kart.ts` — driving physics: accel, speed-dependent steering, drift state machine with mini-turbo, off-road, wall collisions
- `src/ai.ts` — waypoint followers that brake for corners, drift through them, and un-stick themselves
- `src/race.ts` — race orchestration: countdown, lap counting via continuous arc-length progress, live ranking, results
- `src/render.ts` — everything drawn procedurally: rumble strips, checker start line, karts, particles, HUD, minimap
- `src/main.ts` / `src/input.ts` — fixed-timestep loop (120 Hz sim) and keyboard input

Logic modules are DOM-free and covered by `node --test` (`bun run test`), including a full headless AI race that asserts everyone finishes and stays on track. `bun run typecheck` type-checks; `bun run build` outputs `dist/`.

## Roadmap

Planned upgrades (the reason this repo exists):

- [ ] Item boxes and power-ups
- [ ] Coins and a points/spend system
- [ ] More tracks and character stats
- [ ] Time trials and ghost replays
- [ ] Engine audio
- [ ] Gamepad support
