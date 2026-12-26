export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Quat {
  x: number;
  y: number;
  z: number;
  w: number;
}

/**
 * Frame-rate independent exponential smoothing.
 * `lambda` is the decay rate (1/s); higher = snappier.
 * Equivalent results regardless of how `dt` is subdivided.
 */
export function damp(current: number, target: number, lambda: number, dt: number): number {
  return target + (current - target) * Math.exp(-lambda * dt);
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Shortest-arc angular interpolation in radians, normalized to `[0, 2π)`. */
export function lerpAngle(a: number, b: number, t: number): number {
  const twoPi = Math.PI * 2;
  let diff = (((b - a) % twoPi) + twoPi) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  const res = (a + diff * t) % twoPi;
  return res < 0 ? res + twoPi : res;
}

export function copyVec3(src: Readonly<Vec3>, out: Vec3): Vec3 {
  out.x = src.x;
  out.y = src.y;
  out.z = src.z;
  return out;
}

export function lerpVec3(a: Readonly<Vec3>, b: Readonly<Vec3>, t: number, out: Vec3): Vec3 {
  out.x = a.x + (b.x - a.x) * t;
  out.y = a.y + (b.y - a.y) * t;
  out.z = a.z + (b.z - a.z) * t;
  return out;
}

export function copyQuat(src: Readonly<Quat>, out: Quat): Quat {
  out.x = src.x;
  out.y = src.y;
  out.z = src.z;
  out.w = src.w;
  return out;
}

/**
 * Shortest-path spherical linear interpolation between unit quaternions.
 * Writes directly into `out` to avoid per-frame allocations.
 */
export function slerpQuat(a: Readonly<Quat>, b: Readonly<Quat>, t: number, out: Quat): Quat {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;

  let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;
  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  if (dot > 0.9995) {
    // Nearly collinear: normalized linear interpolation avoids division by ~0.
    const x = a.x + (bx - a.x) * t;
    const y = a.y + (by - a.y) * t;
    const z = a.z + (bz - a.z) * t;
    const w = a.w + (bw - a.w) * t;
    const invLen = 1 / Math.hypot(x, y, z, w);
    out.x = x * invLen;
    out.y = y * invLen;
    out.z = z * invLen;
    out.w = w * invLen;
    return out;
  }

  const theta0 = Math.acos(clamp(dot, -1, 1));
  const theta = theta0 * t;
  const sinTheta0 = Math.sin(theta0);
  const s0 = Math.cos(theta) - (dot * Math.sin(theta)) / sinTheta0;
  const s1 = Math.sin(theta) / sinTheta0;

  out.x = s0 * a.x + s1 * bx;
  out.y = s0 * a.y + s1 * by;
  out.z = s0 * a.z + s1 * bz;
  out.w = s0 * a.w + s1 * bw;
  return out;
}

/** Construct a yaw-only quaternion for compass heading `rad` (`0` = North `-Z`, `π/2` = East `+X`). */
export function quatFromHeading(headingRad: number, out: Quat = { x: 0, y: 0, z: 0, w: 1 }): Quat {
  // Compass heading rotates clockwise around +Y, which is -headingRad in right-handed +Y rotation.
  const half = -headingRad * 0.5;
  out.x = 0;
  out.y = Math.sin(half);
  out.z = 0;
  out.w = Math.cos(half);
  return out;
}

export const DEG2RAD = Math.PI / 180;
export const RAD2DEG = 180 / Math.PI;

// Aviation display conversion factors (internal physics stays strictly SI).
export const MPS_TO_KT = 1.9438444924406;
export const KT_TO_MPS = 1 / MPS_TO_KT;
export const M_TO_FT = 3.2808398950131;
export const FT_TO_M = 1 / M_TO_FT;
export const MPS_TO_FPM = M_TO_FT * 60;
