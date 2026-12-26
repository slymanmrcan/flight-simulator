import { clamp, type Quat, type Vec3 } from '@/utils/math';

/** Exact pound-force (lbf) to SI Newton (N) factor. */
export const LBF_TO_N = 4.4482216152605;

const TWO_PI = Math.PI * 2;

export function normalizeHeadingRad(rad: number): number {
  const wrapped = rad % TWO_PI;
  return wrapped < 0 ? wrapped + TWO_PI : wrapped;
}

/**
 * Convert JSBSim NED 3-2-1 Euler angles (`psi` true heading clockwise from North,
 * `theta` pitch nose-up, `phi` roll right-wing-down, all in radians) into our
 * Three.js ENU local-to-world unit quaternion (`+X` right, `+Y` up, `-Z` nose).
 *
 * Equivalent to intrinsic `'YXZ'` rotation `R_Y(-psi) * R_X(+theta) * R_Z(-phi)`.
 */
export function jsbsimEulerToQuat(
  psiRad: number,
  thetaRad: number,
  phiRad: number,
  out: Quat,
): Quat {
  const hy = -psiRad * 0.5;
  const hx = thetaRad * 0.5;
  const hz = -phiRad * 0.5;

  const cy = Math.cos(hy);
  const sy = Math.sin(hy);
  const cx = Math.cos(hx);
  const sx = Math.sin(hx);
  const cz = Math.cos(hz);
  const sz = Math.sin(hz);

  out.x = cy * sx * cz + sy * cx * sz;
  out.y = sy * cx * cz - cy * sx * sz;
  out.z = cy * cx * sz - sy * sx * cz;
  out.w = cy * cx * cz + sy * sx * sz;
  return out;
}

export interface JsbsimEuler {
  /** True heading in `[0, 2π)` rad (`0` = North `-Z`, `π/2` = East `+X`). */
  psi: number;
  /** Pitch attitude in `[-π/2, π/2]` rad; positive = nose up. */
  theta: number;
  /** Bank angle in `(-π, π]` rad; positive = right wing down. */
  phi: number;
}

/**
 * Extract JSBSim `(psi, theta, phi)` Euler angles from a Three.js ENU aircraft quaternion.
 */
export function quatToJsbsimEuler(q: Readonly<Quat>): JsbsimEuler {
  const { x, y, z, w } = q;
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;

  // World-space nose vector: q * (0, 0, -1)
  const fx = -2 * (xz + wy);
  const fy = -2 * (yz - wx);
  const fz = -(1 - 2 * (xx + yy));

  // World-space right-wing vector: q * (1, 0, 0)
  const rx = 1 - 2 * (yy + zz);
  const ry = 2 * (xy + wz);
  const rz = 2 * (xz - wy);

  // World-space dorsal-up vector: q * (0, 1, 0)
  const uy = 1 - 2 * (xx + zz);

  const theta = Math.asin(clamp(fy, -1, 1));
  if (Math.abs(fy) < 0.9999) {
    const psi = normalizeHeadingRad(Math.atan2(fx, -fz));
    const phi = Math.atan2(-ry, uy);
    return { psi, theta, phi };
  }

  // Gimbal-lock fallback near ±90° vertical pitch: derive heading from right wing.
  const psi = normalizeHeadingRad(Math.atan2(-rz, rx) - Math.PI * 0.5);
  return { psi, theta, phi: 0 };
}

export interface GeocentricCoords {
  latRad: number;
  lonRad: number;
  altM: number;
}

/**
 * Map local ENU world meters (`+X` East, `+Y` Altitude MSL, `-Z` North) to
 * JSBSim geocentric coordinates anchored at `(lat = 0, lon = 0)`.
 */
export function enuToGeocentric(pos: Readonly<Vec3>, seaRadiusM: number): GeocentricCoords {
  const latRad = -pos.z / seaRadiusM;
  const cosLat = Math.max(1e-6, Math.cos(latRad));
  const lonRad = pos.x / (seaRadiusM * cosLat);
  return { latRad, lonRad, altM: pos.y };
}

/**
 * Map JSBSim geocentric coordinates back to local ENU world meters without allocations.
 */
export function geocentricToEnu(
  latRad: number,
  lonRad: number,
  altM: number,
  seaRadiusM: number,
  out: Vec3,
): Vec3 {
  out.x = lonRad * seaRadiusM * Math.cos(latRad);
  out.y = altM;
  out.z = -latRad * seaRadiusM;
  return out;
}
