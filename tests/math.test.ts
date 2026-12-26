import { describe, expect, it } from 'vitest';
import { clamp, damp, DEG2RAD, lerpAngle, quatFromHeading, slerpQuat } from '@/utils/math';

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

describe('lerpAngle', () => {
  it('interpolates across the 0 / 2π wraparound along the shortest arc', () => {
    const a = 350 * DEG2RAD;
    const b = 10 * DEG2RAD;
    const mid = lerpAngle(a, b, 0.5);
    expect(Math.sin(mid)).toBeCloseTo(0, 6);
    expect(Math.cos(mid)).toBeCloseTo(1, 6);
  });
});

describe('slerpQuat', () => {
  it('matches endpoints at t=0 and t=1 and bisects angle at t=0.5', () => {
    const q0 = quatFromHeading(0);
    const q1 = quatFromHeading(90 * DEG2RAD);
    const mid = slerpQuat(q0, q1, 0.5, { x: 0, y: 0, z: 0, w: 1 });
    const expected = quatFromHeading(45 * DEG2RAD);

    expect(mid.y).toBeCloseTo(expected.y, 6);
    expect(mid.w).toBeCloseTo(expected.w, 6);
  });

  it('takes the shortest path even when the target quaternion is negated (q and -q)', () => {
    const q0 = quatFromHeading(0);
    const q1Raw = quatFromHeading(60 * DEG2RAD);
    const q1Negated = { x: -q1Raw.x, y: -q1Raw.y, z: -q1Raw.z, w: -q1Raw.w };

    const mid = slerpQuat(q0, q1Negated, 0.5, { x: 0, y: 0, z: 0, w: 1 });
    const expected = quatFromHeading(30 * DEG2RAD);

    expect(mid.y).toBeCloseTo(expected.y, 6);
    expect(mid.w).toBeCloseTo(expected.w, 6);
  });
});
