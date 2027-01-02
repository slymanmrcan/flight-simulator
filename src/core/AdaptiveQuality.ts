import { clamp } from '@/utils/math';

/** Seconds of frames behind each decision, and the pause after a change while buffers settle. */
const WINDOW = 1.5;
const SETTLE = 0.75;
/** A frame late by more than this share of its interval counts as too slow. */
const TOLERANCE = 1.1;
/** Seconds of steady frames before trying a higher step. Doubles each time that fails. */
const FIRST_HOLD = 10;
const LONGEST_HOLD = 160;
/** Seconds to leave the quality alone when lowering it did not help. Also doubles. */
const FIRST_REST = 60;

/**
 * Picks a step between 0 (best) and `last` from the time between frames.
 * The display hides spare GPU time, so the only way back up is to try.
 */
export class AdaptiveQuality {
  step = 0;
  private samples: number[] = [];
  private time = 0;
  private skip = SETTLE;
  private target = 0;
  private steady = 0;
  private hold = FIRST_HOLD;
  private rest = FIRST_REST;
  private raised = false;
  /** Mean frame time at step 0, while going down from there without a steady window. */
  private before = 0;

  constructor(private last: number) {}

  reset(last = this.last): void {
    Object.assign(this, new AdaptiveQuality(last));
  }

  /** Ignore the next frames, for example while a new flight loads its shaders. */
  settle(seconds = SETTLE): void {
    this.samples.length = 0;
    this.time = 0;
    this.skip = Math.max(this.skip, seconds);
  }

  /** Add one frame. Returns true when the step has changed. */
  sample(interval: number, fps: number): boolean {
    if (fps !== this.target) {
      this.target = fps;
      this.settle();
    }
    if (this.skip > 0) {
      this.skip -= interval;
      return false;
    }
    // One long stall should not outweigh a window of good frames.
    interval = Math.min(interval, 0.1);
    this.samples.push(interval);
    this.time += interval;
    if (this.time < WINDOW) return false;

    const { samples } = this;
    const mean = this.time / samples.length;
    samples.sort((a, b) => a - b);
    // A 50 Hz display cannot reach 60 FPS. Accept its own steady rhythm.
    const fastest = samples[Math.floor(samples.length * 0.1)];
    const goal = clamp(fastest, 1 / fps, 1.25 / fps);
    samples.length = 0;
    this.time = 0;
    return mean > goal * TOLERANCE ? this.slower(mean) : this.steadier();
  }

  private slower(mean: number): boolean {
    this.steady = 0;
    if (this.raised) this.hold = Math.min(this.hold * 2, LONGEST_HOLD);
    this.raised = false;
    if (this.step === 0) this.before = mean;
    if (this.step < this.last) return this.move(this.step + 1);
    if (!this.before || mean < this.before * 0.9) return false;
    // Nothing gained on the way down. The browser or the processor sets the pace,
    // for example a battery saver that halves the frame rate. Restore the picture.
    this.before = 0;
    this.move(0);
    this.skip = this.rest;
    this.rest *= 2;
    return true;
  }

  private steadier(): boolean {
    this.before = 0;
    this.steady += WINDOW;
    if (!this.step || this.steady < this.hold) return false;
    this.steady = 0;
    this.raised = true;
    return this.move(this.step - 1);
  }

  private move(step: number): boolean {
    this.step = step;
    this.skip = SETTLE;
    return true;
  }
}
