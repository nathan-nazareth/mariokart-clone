import { strict as assert } from "node:assert";
import { test } from "node:test";
import { buildTrack, nearest, SAMPLE_STEP, sampleAt, startGrid } from "./track.ts";

const tr = buildTrack();

test("track geometry: samples are continuous and the road never folds on itself", () => {
  const samples = tr.samples;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i]!;
    const b = samples[(i + 1) % samples.length]!;
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    assert.ok(gap <= SAMPLE_STEP * 1.2 + 1, `sample ${i} jumps ${gap.toFixed(1)}px from its neighbour`);
    // adjacent tangents must not swing sharply; folded centerlines would overlap the road
    const ha = Math.atan2(a.ty, a.tx);
    const hb = Math.atan2(b.ty, b.tx);
    let turn = hb - ha;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    assert.ok(Math.abs(turn) <= 0.2, `sample ${i} turns ${((Math.abs(turn) * 180) / Math.PI).toFixed(1)}° in ${SAMPLE_STEP}px`);
  }
});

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

test("sampleAt wraps requests around the loop", () => {
  const a = tr.samples[10]!;
  const b = sampleAt(tr, a.s + tr.length);
  const c = sampleAt(tr, a.s - tr.length);
  const d = sampleAt(tr, a.s + tr.length * 4);
  for (const p of [b, c, d]) {
    assert.ok(Math.hypot(p.x - a.x, p.y - a.y) < SAMPLE_STEP * 1.5, `sampleAt failed to wrap (dx ${Math.hypot(p.x - a.x, p.y - a.y)})`);
  }
});

test("item boxes and ramps sit on the road", () => {
  for (const box of tr.boxes) {
    assert.ok(Math.abs(box.lane) <= tr.roadHalf, `box lane ${box.lane} off the road`);
    const near = nearest(tr, box.x, box.y, -1);
    assert.ok(near.dist < tr.roadHalf, `box at (${box.x.toFixed(0)}, ${box.y.toFixed(0)}) not on the road`);
  }
  for (const ramp of tr.ramps) {
    const smp = sampleAt(tr, ramp.s);
    const cx = smp.x + smp.nx * ramp.lane;
    const cy = smp.y + smp.ny * ramp.lane;
    const near = nearest(tr, cx, cy, -1);
    assert.ok(near.dist + ramp.halfWidth < tr.wallDist, "ramp must clear the walls");
  }
});

test("track bounds contain every sample with margin", () => {
  for (const s of tr.samples) {
    assert.ok(s.x > tr.bounds.minX && s.x < tr.bounds.maxX, "x outside bounds");
    assert.ok(s.y > tr.bounds.minY && s.y < tr.bounds.maxY, "y outside bounds");
  }
});
