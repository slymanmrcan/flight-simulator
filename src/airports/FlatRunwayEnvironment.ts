import { MAIN_RUNWAY, type RunwayDefinition } from '@/airports/MainAirport';
import type { EnvironmentQuery, GroundSample, SurfaceType } from '@/physics/FlightDynamics';
import { copyVec3, type Vec3 } from '@/utils/math';

const UP_NORMAL: Readonly<Vec3> = { x: 0, y: 1, z: 0 };

/**
 * Flat-world `EnvironmentQuery` backed by one or more `RunwayDefinition` footprints.
 *
 * Ensures rendering, wheel rolling resistance, braking traction and crash checks
 * consult the exact same runway bounds (`asphalt` on pavement, `dirt` on shoulders/overruns,
 * `grass` on surrounding airfield ground). TerrainEnvironment reuses these runway bounds.
 */
export class FlatRunwayEnvironment implements EnvironmentQuery {
  private readonly runways: readonly RunwayDefinition[];
  private readonly baseElevationM: number;
  private readonly wind: Vec3 = { x: 0, y: 0, z: 0 };
  private readonly windOut: Vec3 = { x: 0, y: 0, z: 0 };

  constructor(runways: readonly RunwayDefinition[] = [MAIN_RUNWAY], baseElevationM = 0) {
    this.runways = runways;
    this.baseElevationM = baseElevationM;
  }

  setWind(windEnuMps: Readonly<Vec3>): void {
    copyVec3(windEnuMps, this.wind);
  }

  groundAt(x: number, z: number): GroundSample {
    let bestSurface: SurfaceType = 'grass';
    let elevation = this.baseElevationM;

    for (const rwy of this.runways) {
      const dx = x - rwy.center.x;
      const dz = z - rwy.center.z;

      // Project (dx, dz) onto runway local axes:
      // forward = (+sin(h), -cos(h)), right = (+cos(h), +sin(h))
      const sinH = Math.sin(rwy.headingRad);
      const cosH = Math.cos(rwy.headingRad);
      const alongM = dx * sinH - dz * cosH;
      const acrossM = Math.abs(dx * cosH + dz * sinH);
      const absAlongM = Math.abs(alongM);

      const halfLen = rwy.lengthM * 0.5;
      const halfWidth = rwy.widthM * 0.5;

      if (absAlongM <= halfLen && acrossM <= halfWidth) {
        return {
          height: rwy.center.y,
          normal: UP_NORMAL,
          surface: 'asphalt',
        };
      }

      if (absAlongM <= halfLen + rwy.overrunM && acrossM <= halfWidth + rwy.shoulderM) {
        bestSurface = 'dirt';
        elevation = rwy.center.y;
      }
    }

    return {
      height: elevation,
      normal: UP_NORMAL,
      surface: bestSurface,
    };
  }

  windAt(_position: Readonly<Vec3>): Vec3 {
    return copyVec3(this.wind, this.windOut);
  }
}
