import { describe, expect, it } from 'vitest';
import { clamp, damp } from '@/utils/math';

describe('damp', () => {
  it('is frame-rate independent', () => {
    let a = 0;
    a = damp(a, 10, 3, 1 / 30);

    let b = 0;
    for (let i = 0; i < 4; i++) b = damp(b, 10, 3, 1 / 120);

    expect(b).toBeCloseTo(a, 10);
  });

  it('converges to target', () => {
    let v = 0;
    for (let i = 0; i < 1000; i++) v = damp(v, 5, 4, 1 / 60);
    expect(v).toBeCloseTo(5, 6);
  });
});

describe('clamp', () => {
  it('clamps both ends', () => {
    expect(clamp(-1, 0, 1)).toBe(0);
    expect(clamp(2, 0, 1)).toBe(1);
    expect(clamp(0.5, 0, 1)).toBe(0.5);
  });
});
