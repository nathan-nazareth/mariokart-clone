# Super Kart

A top-down Mario Kart–style racer built from scratch — canvas 2D, TypeScript, zero runtime dependencies. Fan project with original code and art; not affiliated with Nintendo.

![Gameplay](docs/screenshot.png)

## Play

```sh
bun install   # or npm install
bun run dev   # then open the printed URL
```

Press **Enter** to start. Race 3 laps against 3 AI opponents, seen from behind your kart (Mode 7-style perspective, minimap in the corner).

## Controls

| Action | Keys |
| --- | --- |
| Steer | ← / → (or A / D), or **mouse** |
| Gas | ↑ (or W) |
| Brake / reverse | ↓ (or S) |
| Drift / mini-turbo | Shift or Space |
| Use power-up | E |
| Start / restart | Enter |

**Mouse steering:** click the canvas to lock the pointer, then hold the mouse off-center to steer (further from center = harder turn). ESC releases the pointer; keyboard steering stays active either way.

Hold **drift** while turning to charge a mini-turbo (sparks turn from yellow to orange); release for a speed boost. Grass is slow. Walls bounce.

Drive through the yellow **? boxes** to get a power-up, then press **E** to spend it: a mushroom gives a burst of speed, a green shell fires forward and spins out whoever it hits. Red **ramps** launch you into the air — you fly over the karts below and land further ahead. Touch another kart and you both spin out, so keep an eye on the traffic.

Add `?auto=1` to the URL for attract mode (all karts AI-driven).

## How it's built

- `src/track.ts` — closed Catmull-Rom circuit, resampled to uniform arc length; normals, curvature, walls, start grid, ramp and item-box placement
- `src/kart.ts` — driving physics: accel, speed-dependent steering, drift state machine with mini-turbo, off-road, wall collisions, jump arc
- `src/ai.ts` — rivals with handicaps and imperfect driving: wandering racing lines, steering wobble, corner braking; a full-gas player is clearly faster
- `src/race.ts` — race orchestration: countdown, lap counting via continuous arc-length progress, live ranking, item boxes, shells, kart-to-kart crashes, results
- `src/render.ts` — everything drawn procedurally: behind-the-kart perspective camera with fog, rumble strips, billboard karts, ramps, item boxes, shells, particles, HUD, minimap
- `src/main.ts` / `src/input.ts` — fixed-timestep loop (120 Hz sim), keyboard input, pointer-lock mouse steering

Logic modules are DOM-free and covered by `node --test` (`bun run test`), including a full headless AI race that asserts everyone finishes and stays on track. `bun run typecheck` type-checks; `bun run build` outputs `dist/`.

## Roadmap

Planned upgrades (the reason this repo exists):

- [x] Item boxes and power-ups
- [ ] Coins and a points/spend system
- [ ] More tracks and character stats
- [ ] Time trials and ghost replays
- [ ] Engine audio
- [ ] Gamepad support
