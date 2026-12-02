import { strict as assert } from "node:assert";
import { test } from "node:test";
import { wrapAngle } from "./types.ts";

test("wrapAngle lands in [-PI, PI] across positive and negative wraps", () => {
  assert.equal(wrapAngle(0), 0);
  assert.equal(wrapAngle(0.5), 0.5);
  assert.equal(wrapAngle(-0.5), -0.5);
  assert.equal(wrapAngle(Math.PI), -Math.PI, "PI is exactly half a turn: it must wrap to -PI");
  assert.equal(wrapAngle(-Math.PI), -Math.PI);
  assert.equal(wrapAngle(3 * Math.PI), -Math.PI, "one-and-a-half turns must land at -PI");
  assert.ok(Math.abs(wrapAngle(-2 * Math.PI - 0.25) + 0.25) < 1e-9, "negative overflow must normalize");
  assert.ok(Math.abs(wrapAngle(2 * Math.PI + 0.75) - 0.75) < 1e-9, "positive overflow must normalize");
});
