import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildTrack, nearest, SAMPLE_STEP, startGrid } from "./track.ts";

const tr = buildTrack();

test("track is a closed, drivable loop", () => {
  assert.ok(tr.samples.length > 500, `expected many samples, got ${tr.samples.length}`);
  assert.ok(tr.length > 4000, `track too short: ${tr.length}`);
  const a = tr.samples[0]!;
  const b = tr.samples[1]!;
  assert.ok(Math.abs(Math.hypot(b.x - a.x, b.y - a.y) - SAMPLE_STEP) < 1, "samples must be evenly spaced");
  const z = tr.samples[tr.samples.length - 1]!;
  const closureGap = Math.hypot(z.x - a.x, z.y - a.y);
  assert.ok(closureGap > SAMPLE_STEP * 0.5 && closureGap < SAMPLE_STEP * 1.5, `loop not closed: gap ${closureGap}`);
  for (let i = 1; i < tr.samples.length; i++) {
    assert.ok(tr.samples[i]!.s > tr.samples[i - 1]!.s, "arc length must be strictly increasing");
  }
});

test("nearest with a hint finds a sample as its own nearest", () => {
  for (let i = 0; i < tr.samples.length; i += 10) {
    const s = tr.samples[i]!;
    const near = nearest(tr, s.x, s.y, i);
    assert.equal(near.idx, i);
    assert.ok(near.dist < 1, `sample ${i} not found as own nearest (dist ${near.dist})`);
  }
});

test("nearest returns signed lateral offset", () => {
  const s = tr.samples[100]!;
  const probe = { x: s.x + s.nx * 40, y: s.y + s.ny * 40 };
  const near = nearest(tr, probe.x, probe.y, 100);
  assert.ok(Math.abs(near.side - 40) < 6, `expected side ~40, got ${near.side}`);
  assert.ok(Math.abs(near.idx - 100) < 12, `expected idx near 100, got ${near.idx}`);
});

test("start grid sits just behind the line", () => {
  const grid = startGrid(tr, 4);
  assert.equal(grid.length, 4);
  for (const slot of grid) {
    const s = tr.samples[slot.sIdx]!;
    const back = tr.length - s.s; // distance back to the line
    assert.ok(back > 0 && back < 200, `grid slot too far from line: ${back}`);
    const near = nearest(tr, slot.pos.x, slot.pos.y, -1);
    assert.ok(near.dist < tr.roadHalf, "grid slot must be on the road");
  }
});
