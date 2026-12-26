import type { JSBSimSdk } from '@0x62/jsbsim-wasm';
import engineXml from './xml/cleanroom_o360.xml?raw';
import propellerXml from './xml/cleanroom_fp75.xml?raw';
import aircraftXml from './xml/skyhawk172.xml?raw';

export interface JsbsimModelPackage {
  readonly modelName: string;
  /** Equilibrium CG height above flat ground (m) when resting on landing gear. */
  readonly staticGroundCgHeightM: number;
  /** Clean wing stall onset angle of attack (rad). */
  readonly stallAoaRad: number;
  /** Max landing gear strut travel (ft) used to normalize compression into `[0, 1]`. */
  readonly maxStrutTravelFt: number;
  install(sdk: JSBSimSdk): void;
}

/**
 * Clean-room C172-class single-engine high-wing trainer package (`skyhawk172`).
 */
export const C172_CLEANROOM_MODEL: JsbsimModelPackage = {
  modelName: 'skyhawk172',
  staticGroundCgHeightM: 1.38,
  stallAoaRad: (15.5 * Math.PI) / 180,
  maxStrutTravelFt: 0.65,
  install(sdk: JSBSimSdk): void {
    sdk.writeDataFile('engine/cleanroom_o360.xml', engineXml);
    sdk.writeDataFile('engine/cleanroom_fp75.xml', propellerXml);
    sdk.writeDataFile('aircraft/skyhawk172/skyhawk172.xml', aircraftXml);
  },
};
