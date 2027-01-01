import type { EnvironmentQuery, FlightState } from '@/physics/FlightDynamics';
import { nearRunway } from '@/terrain/roadRoute';

const LOOK_AHEAD_S = 7;
const CLEARANCE_M = 10;
/** A normal approach stays gentler than this, so a steeper one warns even over a runway. */
const APPROACH_SINK_MPS = 7;

type Flight = Pick<
  FlightState,
  'position' | 'velocity' | 'altitudeAGL' | 'verticalSpeed' | 'onGround'
>;

/** True when the present path meets terrain, water or a building within a few seconds. */
export function groundProximity(
  s: Readonly<Flight>,
  env: Pick<EnvironmentQuery, 'groundAt'>,
): boolean {
  if (s.onGround) return false;
  const { position: p, velocity: v } = s;
  for (let t = 1; t <= LOOK_AHEAD_S; t++) {
    const x = p.x + v.x * t;
    const z = p.z + v.z * t;
    const clearance = p.y + v.y * t - env.groundAt(x, z).height;
    // Low, level flight is the pilot's choice. Only a closing path is a surprise.
    if (clearance >= CLEARANCE_M || clearance >= s.altitudeAGL * 0.6) continue;
    return s.verticalSpeed < -APPROACH_SINK_MPS || !nearRunway(x, z, 90, 450);
  }
  return false;
}
