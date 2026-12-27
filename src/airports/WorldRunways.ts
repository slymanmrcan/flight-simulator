import { MAIN_RUNWAY, type RunwayDefinition } from '@/airports/MainAirport';
import { DEG2RAD } from '@/utils/math';

/** The same surveyed strips are used for grading, collision and pavement. */
export const WORLD_RUNWAYS: RunwayDefinition[] = [
  { ...MAIN_RUNWAY, center: { ...MAIN_RUNWAY.center, y: 8 } },
  {
    id: 'island-rwy-06',
    name: 'Ada Meydanı — Pist 06/24',
    center: { x: -10500, y: 26, z: 8100 },
    headingRad: 60 * DEG2RAD,
    lengthM: 900,
    widthM: 24,
    shoulderM: 3,
    overrunM: 25,
    primaryDesignator: '06',
    reciprocalDesignator: '24',
  },
  {
    id: 'mountain-rwy-12',
    name: 'Yayla Meydanı — Pist 12/30',
    center: { x: 10200, y: 630, z: -3600 },
    headingRad: 120 * DEG2RAD,
    lengthM: 650,
    widthM: 20,
    shoulderM: 2,
    overrunM: 20,
    primaryDesignator: '12',
    reciprocalDesignator: '30',
  },
];
