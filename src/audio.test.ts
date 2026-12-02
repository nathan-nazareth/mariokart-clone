import { strict as assert } from "node:assert";
import { test } from "node:test";
import { createRace, ROSTER, stepRace } from "./race.ts";
import { buildTrack } from "./track.ts";

const tr = buildTrack();
const DT = 1 / 120;
const GAS = () => ({ throttle: 1, brake: 0, steer: 0, drift: false, use: false });

// Proxy stub: every AudioContext method is recorded; nodes return dummy envelopes
function stubAudioContext(): { ctx: AudioContext; calls: string[]; target: Record<PropertyKey, unknown> } {
  const calls: string[] = [];
  const target: Record<PropertyKey, unknown> = {
    currentTime: 0,
    sampleRate: 48000,
    destination: {},
    state: "running",
  };
  const makeNode = (extra: Record<string, unknown> = {}) => ({
    connect: () => {},
    start: () => {},
    stop: () => {},
    disconnect: () => {},
    gain: { value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, linearRampToValueAtTime: () => {} },
    frequency: { value: 0, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, linearRampToValueAtTime: () => {} },
    playbackRate: { value: 1 },
    ...extra,
  });
  const proxy = new Proxy(target, {
    get(t, prop) {
      if (prop in t) return t[prop];
      return (...args: unknown[]) => {
        void args;
        calls.push(String(prop));
        if (prop === "createOscillator") return makeNode({ type: "sine" });
        if (prop === "createGain" || prop === "createBiquadFilter") return makeNode({ type: "lowpass" });
        if (prop === "createBuffer") return { getChannelData: () => new Float32Array(480) };
        if (prop === "createBufferSource") return makeNode({ buffer: null });
        return makeNode();
      };
    },
    set(t, prop, value) {
      t[prop] = value;
      return true;
    },
  });
  return { ctx: proxy as unknown as AudioContext, calls, target };
}

(globalThis as Record<string, unknown>).AudioContext ??= class {};

const { createAudio } = await import("./audio.ts");

test("update before unlock is a safe no-op", () => {
  const audio = createAudio();
  const race = createRace(tr, ROSTER);
  stepRace(race, GAS, DT);
  audio.update(race, DT); // must not throw without an AudioContext
});

test("unlock wires the engine and update drives it without throwing", () => {
  const { ctx, calls } = stubAudioContext();
  const audio = createAudio(ctx);
  audio.unlock();
  assert.ok(calls.includes("createOscillator"), "engine oscillator missing");
  const race = createRace(tr, ROSTER);
  for (let i = 0; i < 400; i++) {
    stepRace(race, GAS, DT);
    audio.update(race, DT);
  }
  assert.ok(calls.includes("resume"), "context should be resumed on unlock");
});

test("crash and boost edges fire one-shot sounds", () => {
  const { ctx, calls } = stubAudioContext();
  const audio = createAudio(ctx);
  audio.unlock();
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  const player = race.karts[0]!;
  audio.update(race, DT); // seeds the previous state; no edges yet
  const before = calls.filter((c) => c === "createOscillator").length;
  player.crashCooldown = 1.0; // crash rising edge
  player.boostTime = 0.5; // boost rising edge
  player.powerup = "boost"; // pickup edge
  audio.update(race, DT);
  const after = calls.filter((c) => c === "createOscillator").length;
  assert.ok(after >= before + 3, `crash + boost + pickup edges should each schedule a sound (${before} -> ${after})`);
});

test("countdown beeps once per digit change", () => {
  const { ctx, calls } = stubAudioContext();
  const audio = createAudio(ctx);
  audio.unlock();
  const race = createRace(tr, ROSTER);
  race.clock = 3.2;
  audio.update(race, DT);
  const afterFirst = calls.filter((c) => c === "createOscillator").length;
  audio.update(race, DT); // same digit: no new beep
  const afterSame = calls.filter((c) => c === "createOscillator").length;
  assert.equal(afterSame, afterFirst, "same digit must not re-beep");
});

test("unlock is a safe no-op when the environment has no AudioContext", () => {
  const saved = (globalThis as Record<string, unknown>).AudioContext;
  delete (globalThis as Record<string, unknown>).AudioContext;
  try {
    const audio = createAudio();
    audio.unlock();
    const race = createRace(tr, ROSTER);
    stepRace(race, GAS, DT);
    audio.update(race, DT); // must not throw either
  } finally {
    (globalThis as Record<string, unknown>).AudioContext = saved;
  }
});

test("the finish fanfare schedules its immediate and delayed notes", async () => {
  const { ctx, calls } = stubAudioContext();
  const audio = createAudio(ctx);
  audio.unlock();
  const race = createRace(tr, ROSTER);
  race.phase = "racing";
  audio.update(race, DT); // seed the previous state: no edges yet
  const before = calls.filter((c) => c === "createOscillator").length;
  race.phase = "playerFinished";
  audio.update(race, DT);
  const after = calls.filter((c) => c === "createOscillator").length;
  assert.ok(after > before, "the finish edge must schedule a sound immediately");
  await new Promise((r) => setTimeout(r, 400)); // the two delayed fanfare notes
  const final = calls.filter((c) => c === "createOscillator").length;
  assert.ok(final >= after + 2, `fanfare must schedule its delayed notes (${after} -> ${final})`);
});

test("mute toggles and reports its state", () => {
  const { ctx } = stubAudioContext();
  const audio = createAudio(ctx);
  audio.unlock();
  assert.equal(audio.isMuted(), false);
  assert.equal(audio.toggleMute(), true);
  assert.equal(audio.isMuted(), true);
  assert.equal(audio.toggleMute(), false);
});

test("unlock survives a rejected resume without an unhandled rejection", async () => {
  const { ctx } = stubAudioContext();
  (ctx as unknown as { resume: () => Promise<void> }).resume = () => Promise.reject(new Error("interrupted"));
  const audio = createAudio(ctx);
  audio.unlock();
  // an unhandled rejection here fails the whole node --test run
  await new Promise((r) => setImmediate(r));
});

test("unlock swallows a broken context instead of throwing", () => {
  const broken = {} as unknown as AudioContext; // no AudioContext methods at all
  const audio = createAudio(broken);
  audio.unlock(); // must not throw
  assert.equal(audio.isMuted(), false);
});
