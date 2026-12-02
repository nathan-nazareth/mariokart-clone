import type { Race } from "./race.ts";

// procedural WebAudio SFX: no assets, no dependencies; every sound is synthesized
type EdgeState = {
  phase: Race["phase"];
  countdownDigit: number;
  crashed: boolean;
  boosting: boolean;
  powerup: string | null;
  drift: boolean;
};

export type AudioEngine = {
  /** Create the AudioContext; call from a user gesture (autoplay policies). */
  unlock(): void;
  /** Drive engine/skid loops and fire one-shot cues on state edges. */
  update(race: Race, dt: number): void;
  /** Returns the new muted state. */
  toggleMute(): boolean;
  isMuted(): boolean;
};

const BEEP = 440;
const GO = 880;

export function createAudio(ctxIn?: AudioContext): AudioEngine {
  let ctx: AudioContext | null = ctxIn ?? null;
  let master: GainNode | null = null;
  let engineOsc: OscillatorNode | null = null;
  let engineGain: GainNode | null = null;
  let muted = false;
  let prev: EdgeState | null = null;

  function ensure(): boolean {
    if (!ctx) {
      if (typeof AudioContext === "undefined") return false;
      ctx = new AudioContext();
    }
    if (master) return true;
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    // continuous engine hum, pitch follows speed
    engineOsc = ctx.createOscillator();
    engineOsc.type = "sawtooth";
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const low = ctx.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 900;
    engineOsc.connect(engineGain);
    engineGain.connect(low);
    low.connect(master);
    engineOsc.start();
    return true;
  }

  function blip(freq: number, duration: number, volume: number, type: OscillatorType = "square"): void {
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + duration);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  function sweep(from: number, to: number, duration: number, volume: number): void {
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + duration);
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t);
    osc.stop(t + duration);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  const digit = (clock: number): number => Math.min(3, Math.max(1, Math.ceil(clock)));

  return {
    unlock() {
      try {
        if (!ensure()) return;
        // resume() rejects in suspended/edge states; the next gesture retries
        ctx!.resume().catch(() => {});
      } catch {
        // audio is optional: never let a broken context break the game
      }
    },

    update(race, dt) {
      if (!ctx || !master || !engineOsc || !engineGain) return;
      const player = race.karts[0]!;
      const now: EdgeState = {
        phase: race.phase,
        countdownDigit: race.phase === "countdown" ? digit(race.clock) : 0,
        crashed: player.crashCooldown > 0,
        boosting: player.boostTime > 0,
        powerup: player.powerup,
        drift: player.driftDir !== 0,
      };
      if (prev === null) {
        prev = now;
        return;
      }
      if (now.crashed && !prev.crashed) {
        sweep(220, 40, 0.4, 0.3);
      }
      if (now.boosting && !prev.boosting) {
        sweep(180, 720, 0.45, 0.12);
      }
      if (now.powerup !== null && prev.powerup === null) {
        blip(660, 0.12, 0.15, "triangle");
      }
      if (now.countdownDigit > 0 && now.countdownDigit !== prev.countdownDigit) {
        blip(BEEP, 0.15, 0.2, "square");
        if (now.countdownDigit === 1) blip(GO, 0.4, 0.2, "square");
      }
      if (now.phase !== prev.phase && now.phase === "playerFinished") {
        blip(523, 0.15, 0.2, "triangle");
        setTimeout(() => blip(659, 0.15, 0.2, "triangle"), 150);
        setTimeout(() => blip(784, 0.3, 0.2, "triangle"), 300);
      }
      // continuous loops
      const speed01 = Math.min(1, Math.abs(player.speed) / 340);
      engineOsc.frequency.value = 55 + speed01 * 130;
      engineGain.gain.value = muted ? 0 : 0.02 + speed01 * 0.03;
      prev = now;
      void dt;
    },

    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },

    isMuted() {
      return muted;
    },
  };
}
