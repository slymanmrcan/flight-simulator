import type { Vec3 } from '@/utils/math';

export interface RunwayDefinition {
  readonly id: string;
  readonly name: string;
  /** Runway center position in ENU world meters (`y` = surface elevation MSL). */
  readonly center: Readonly<Vec3>;
  /** True compass heading of primary runway direction in rad (`0` = North `-Z`). */
  readonly headingRad: number;
  /** Paved runway length in meters. */
  readonly lengthM: number;
  /** Paved runway width in meters. */
  readonly widthM: number;
  /** Compacted dirt/gravel shoulder width on each side + overrun at each end (m). */
  readonly shoulderM: number;
  readonly overrunM: number;
  /** Primary & reciprocal runway numbers rendered on thresholds (e.g. `'36'` and `'18'`). */
  readonly primaryDesignator: string;
  readonly reciprocalDesignator: string;
}

/**
 * Primary sea-level coastal airport runway (`1500 m x 30 m`, aligned South -> North along `-Z`).
 * - South threshold (`RWY 36`): `(x = 0, z = 0)` facing North (`heading = 0`, `-Z`).
 * - Runway center: `(x = 0, z = -750)`.
 * - North threshold (`RWY 18`): `(x = 0, z = -1500)` facing South (`heading = π`, `+Z`).
 */
export const MAIN_RUNWAY: RunwayDefinition = {
  id: 'main-rwy-36',
  name: 'Ana Havalimanı — Pist 36/18',
  center: { x: 0, y: 0, z: -750 },
  headingRad: 0,
  lengthM: 1500,
  widthM: 30,
  shoulderM: 3,
  overrunM: 30,
  primaryDesignator: '36',
  reciprocalDesignator: '18',
};

export interface RunwaySpawnPoint {
  position: Vec3;
  heading: number;
}

/**
 * Compute threshold line-up spawn position (`insetM` inside the paved threshold)
 * for either the primary (`reciprocal = false`) or opposite (`reciprocal = true`) direction.
 */
export function getRunwayThresholdSpawn(
  runway: RunwayDefinition,
  cgHeightM: number,
  insetM = 25,
  reciprocal = false,
): RunwaySpawnPoint {
  const dir = reciprocal ? -1 : 1;
  const heading = reciprocal ? (runway.headingRad + Math.PI) % (Math.PI * 2) : runway.headingRad;

  // Forward unit vector in ENU for `runway.headingRad`: (+sin(psi), 0, -cos(psi))
  const fwdX = Math.sin(runway.headingRad);
  const fwdZ = -Math.cos(runway.headingRad);
  const offsetFromCenter = dir * (-runway.lengthM * 0.5 + insetM);

  return {
    position: {
      x: runway.center.x + fwdX * offsetFromCenter,
      y: runway.center.y + cgHeightM,
      z: runway.center.z + fwdZ * offsetFromCenter,
    },
    heading,
  };
}
