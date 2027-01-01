import type { JSBSimSdk } from '@0x62/jsbsim-wasm';
import engineXml from './xml/cleanroom_o360.xml?raw';
import propellerXml from './xml/cleanroom_fp75.xml?raw';
import aircraftXml from './xml/skyhawk172.xml?raw';
import { FT_TO_M, KT_TO_MPS } from '@/utils/math';
import { fleet, type AircraftId } from '../fleet';

export interface JsbsimModelPackage {
  readonly modelName: string;
  /** Equilibrium CG height above flat ground (m) when resting on landing gear. */
  readonly staticGroundCgHeightM: number;
  /** Clean wing stall onset angle of attack (rad). */
  readonly stallAoaRad: number;
  /** Indicated airspeed (m/s) at which the airframe breaks up, 20% past never-exceed. */
  readonly breakupIasMps: number;
  readonly spanM: number;
  /** Wingtip height above the CG (m). */
  readonly tipAboveCgM: number;
  /** Max landing gear strut travel (ft) used to normalize compression into `[0, 1]`. */
  readonly maxStrutTravelFt: number;
  install(sdk: JSBSimSdk): void;
}

// Shared engine, prop, gear hardpoints and aerodynamic template.
// Mass, inertia and planform are in JSBSim units.
const parameters = {
  c172: {
    modelName: 'skyhawk172',
    chordFt: 4.9,
    emptyLbs: 1660,
    ixx: 948,
    iyy: 1346,
    izz: 1967,
    tipHeightIn: 59,
    tankHeightIn: 58,
    dragScale: 1,
  },
  poyraz: {
    modelName: 'poyraz',
    chordFt: 4.82,
    emptyLbs: 1410,
    ixx: 655,
    iyy: 1120,
    izz: 1530,
    tipHeightIn: 35,
    tankHeightIn: 22,
    dragScale: 0.83,
  },
  toros: {
    modelName: 'toros',
    chordFt: 5.27,
    emptyLbs: 1590,
    ixx: 1110,
    iyy: 1390,
    izz: 2170,
    tipHeightIn: 63,
    tankHeightIn: 58,
    dragScale: 1.12,
  },
  simsek: {
    modelName: 'simsek',
    chordFt: 5.08,
    emptyLbs: 1130,
    ixx: 410,
    iyy: 815,
    izz: 1060,
    tipHeightIn: 29,
    tankHeightIn: 28,
    dragScale: 0.57,
  },
};

export function aircraftModel(id: AircraftId): JsbsimModelPackage {
  const { spanFt, areaFt2, aileronPower, vneKt } = fleet[id];
  const values = {
    ...parameters[id],
    spanFt,
    areaFt2,
    tipIn: spanFt * 6,
    aileronPower,
  };
  const { modelName } = values;
  return {
    modelName,
    staticGroundCgHeightM: id === 'simsek' ? 1.3 : id === 'poyraz' ? 1.28 : 1.38,
    stallAoaRad: (15.5 * Math.PI) / 180,
    breakupIasMps: vneKt * 1.2 * KT_TO_MPS,
    spanM: spanFt * FT_TO_M,
    // Both heights use the same structural datum, with the loaded CG near 38 in.
    tipAboveCgM: ((parameters[id].tipHeightIn - 38) / 12) * FT_TO_M,
    maxStrutTravelFt: 0.65,
    install(sdk: JSBSimSdk): void {
      const xml = aircraftXml.replace(/{{(\w+)}}/g, (_, key: string) => {
        if (!Object.hasOwn(values, key)) throw new Error('Bilinmeyen uçak parametresi: ' + key);
        return String(values[key as keyof typeof values]);
      });
      sdk.writeDataFile('engine/cleanroom_o360.xml', engineXml);
      sdk.writeDataFile('engine/cleanroom_fp75.xml', propellerXml);
      sdk.writeDataFile(`aircraft/${modelName}/${modelName}.xml`, xml);
    },
  };
}

export const C172_CLEANROOM_MODEL = aircraftModel('c172');
