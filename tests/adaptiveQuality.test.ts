import { describe, expect, it } from 'vitest';
import { AdaptiveQuality } from '@/core/AdaptiveQuality';
import { AUTO_STEPS, QUALITY, SAVING_STEPS } from '@/core/quality';

const last = AUTO_STEPS.length - 1;

/** Feed frames for some seconds. `interval` gives the frame time in ms at the current step. */
function run(
  adaptive: AdaptiveQuality,
  seconds: number,
  interval: (step: number, frame: number) => number,
  fps = 60,
) {
  const changes: number[] = [];
  let frame = 0;
  for (let t = 0; t < seconds; frame++) {
    const dt = interval(adaptive.step, frame) / 1000;
    t += dt;
    if (adaptive.sample(dt, fps)) changes.push(adaptive.step);
  }
  return changes;
}

/** A 60 Hz display shows a frame on the first refresh after the GPU has finished it. */
const vsync = (gpuMs: number) => Math.max(1, Math.ceil(gpuMs / 16.67)) * 16.67;

describe('adaptive quality', () => {
  it('keeps full quality at a steady rate, with or without single stalls', () => {
    const adaptive = new AdaptiveQuality(last);
    expect(run(adaptive, 120, () => 16.67)).toEqual([]);
    expect(run(adaptive, 60, (_, i) => (i % 200 ? 16.67 : 400))).toEqual([]);
  });

  it.each([50, 75, 90, 100, 120, 144])('accepts the steady rhythm of a %i Hz display', (hz) => {
    // The engine draws on the first refresh after each 60 FPS deadline.
    const refresh = 1000 / hz;
    let clock = 0;
    let next = 0;
    const frame = () => {
      const before = clock;
      do clock += refresh;
      while (clock + 0.5 < next);
      if (clock < next || clock - next >= 1000 / 60) next = clock;
      next += 1000 / 60;
      return clock - before;
    };
    expect(run(new AdaptiveQuality(last), 60, frame)).toEqual([]);
  });

  it('goes down one step at a time until the frame rate holds', () => {
    const cost = [26, 21, 15, 12, 8];
    const adaptive = new AdaptiveQuality(last);
    expect(run(adaptive, 10, (step) => vsync(cost[step]))).toEqual([1, 2]);
  });

  it('reacts when only some frames are late', () => {
    const adaptive = new AdaptiveQuality(last);
    expect(run(adaptive, 4, (step, i) => (step || i % 4 ? 16.67 : 33.33))).toEqual([1]);
  });

  it('tries higher steps less and less often while they stay too slow', () => {
    const adaptive = new AdaptiveQuality(last);
    const changes = run(adaptive, 600, (step) => vsync(step < 2 ? 20 : 12));
    expect(adaptive.step === 2 || adaptive.step === 1).toBe(true);
    // Ten minutes: the first descent, then a failed attempt after 10, 20, 40, 80, 160 s and so on.
    expect(changes.length).toBeLessThan(20);
  });

  it('returns to full quality once the scene gets lighter', () => {
    const adaptive = new AdaptiveQuality(last);
    run(adaptive, 15, (step) => vsync(step < last ? 20 : 12));
    expect(adaptive.step).toBe(last);
    run(adaptive, 200, () => 16.67);
    expect(adaptive.step).toBe(0);
  });

  it('restores the picture when lower quality does not help', () => {
    // A browser in battery saving mode draws every other refresh, whatever the scene costs.
    const adaptive = new AdaptiveQuality(last);
    const changes = run(adaptive, 60, () => 33.33);
    expect(changes).toEqual([1, 2, 3, 4, 0]);
  });

  it('stays low on a slow device that does gain from it', () => {
    const adaptive = new AdaptiveQuality(last);
    run(adaptive, 60, (step) => [90, 75, 60, 45, 30][step]);
    expect(adaptive.step).toBe(last);
  });

  it('holds 30 FPS in power saving mode and forgets its past on reset', () => {
    const adaptive = new AdaptiveQuality(SAVING_STEPS.length - 1);
    expect(run(adaptive, 30, () => 33.33, 30)).toEqual([]);
    run(adaptive, 4, (step) => [50, 33.33, 33.33][step], 30);
    expect(adaptive.step).toBe(1);
    adaptive.reset(0);
    expect(adaptive.step).toBe(0);
    // Without lower steps there is nothing to change.
    expect(run(adaptive, 30, () => 50).every((step) => step === 0)).toBe(true);
  });
});

it('raises every quality level above the one below it', () => {
  const levels = Object.values(QUALITY);
  for (let i = 1; i < levels.length; i++) {
    const [low, high] = [levels[i - 1], levels[i]];
    for (const key of ['pixels', 'shadowSize', 'shadowRange', 'terrainSplit'] as const)
      expect(high[key], `${high.label} ${key}`).toBeGreaterThan(low[key]);
  }
});
