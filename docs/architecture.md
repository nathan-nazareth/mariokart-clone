# Architecture

Super Kart is a top-down pseudo-3D racer: canvas 2D, TypeScript, zero runtime
dependencies. The simulation is DOM-free and fully headless-testable; only
`main.ts`, `input.ts` and `render/` touch the browser.

## Module map

```
src/
  types.ts     shared domain types: Vec2, Controls, Kart, Shell, Powerup, AiState
  track.ts     pure geometry: closed Catmull-Rom circuit resampled to uniform arc
               length; tangent/normal frames, signed curvature, walls (roadHalf /
               wallDist), start grid, ramp and item-box placement, nearest-sample
               search with a local ±60-sample window
  kart.ts      TUNE tuning table + stepKart: longitudinal physics, drift state
               machine with mini-turbo, grass cap, wall clamp + bump cooldown,
               ramp launch and z/vz gravity, spin-out drag
  ai.ts        aiControls: look-ahead steering with per-driver wobble, corner
               braking, drift attempts, stuck detection → reverse recovery
  race.ts      ROSTER + createRace + stepRace: phase machine (countdown → racing
               → playerFinished → results), continuous arc-length lap counting,
               live ranking, rubber-band speedScale, item boxes, shells,
               kart-vs-kart crashes
  render.ts    camera, perspective projection, and the layered paint order
  render/
    cache.ts   per-Track cached Path2D + minimap projection (context-free:
               Path2D holds pure geometry, so the cache survives context loss)
    art.ts     kart sprite (top-down + billboard variants)
    hud.ts     position/lap/time, powerup slot, minimap, banners, results table
  main.ts      bootstrap + fixed-timestep loop (120 Hz sim, rAF paint)
  input.ts     keyboard + pointer-lock mouse → Controls
```

## Data flow

1. `main.ts` accumulates real time and calls `stepRace(race, controlsFor, 1/120)`
   in fixed steps (max 12 per frame, dt clamped to 0.1 s).
2. `controlsFor` answers with a `Controls` struct: player kart reads
   `input.controls()`, rivals read `aiControls`, which mutates each kart's
   `AiState`.
3. `stepRace` phases the race, integrates every kart via `stepKart`, then runs
   boxes → shells → collisions → ranking in that order.
4. `drawFrame` paints one frame: sky/fog → road quads far-to-near → checkerboard
   → ramps/boxes/shells → rival billboards far-to-near → particles → player kart
   → HUD. The camera trails the player with exponential smoothing.

## Conventions

- Units: pixels, seconds, px/s, px/s². Sim step is fixed at 1/120 s.
- `race.karts[0]` is the player by roster convention (`ROSTER[0].isPlayer`);
  the camera, rubber-banding and HUD all key off that index.
- Progress is a continuous arc-length value that starts negative behind the
  start line; laps are `floor(progress / track.length)` and never wrap.
- Karts never leave the walls: `stepKart` clamps lateral offset to `wallDist`,
  so containment is guaranteed by construction (the fuzz tests verify it).
- Logic modules (`track`, `kart`, `ai`, `race`) must stay DOM-free — they run
  under `node --test` in CI.

## Verification

- `bun run verify` — lint + typecheck + headless tests + production build.
- Tests auto-discover `*.test.ts` (node's runner), including
  `scripts/serve-dist.test.ts` for the static-server path containment.
- `node scripts/shot.mjs` captures headless-Chrome screenshots of the title and
  an attract-mode race (isolated temp profile, CHROME_BIN overrides discovery);
  `node scripts/verify-shot.mjs <title.png> <race.png>`
  asserts the renderer produced a real scene (color histograms). Use both
  before and after any renderer change.
- `bun run test:e2e` runs Playwright against the dev
  server in the system Chrome: boot, race start, attract mode, and a
  console-error watch. CI runs it on ubuntu runners; `bun run verify` stays browser-free.
