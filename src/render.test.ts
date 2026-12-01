import { strict as assert } from "node:assert";
import { test } from "node:test";
import { countdownText } from "./render/hud.ts";

test("countdown never shows 4 despite the 3.2s lead-in", () => {
  assert.equal(countdownText(3.2), "3");
  assert.equal(countdownText(2.5), "3");
  assert.equal(countdownText(2.0), "2");
  assert.equal(countdownText(1.05), "2");
  assert.equal(countdownText(1.0), "1");
  assert.equal(countdownText(0), "1");
  assert.equal(countdownText(-0.4), "1");
});
