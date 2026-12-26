import { describe, expect, it } from 'vitest';
import { ResetToInitialConditionsMode } from '@0x62/jsbsim-wasm';
import { FIXED_STEP_DT } from '@/core/SimulationLoop';
import { createJsbsimSdk } from '@/physics/jsbsim/loadJsbsim';
import { FT_TO_M, M_TO_FT } from '@/utils/math';

const SPIKE_AIRCRAFT_XML = `<?xml version="1.0"?>
<fdm_config name="spike-test" version="2.0" release="PRODUCTION">
  <metrics>
    <wingarea unit="FT2">174.0</wingarea>
    <wingspan unit="FT">36.0</wingspan>
    <chord unit="FT">4.9</chord>
    <htailarea unit="FT2">21.9</htailarea>
    <htailarm unit="FT">15.7</htailarm>
    <vtailarea unit="FT2">16.5</vtailarea>
    <vtailarm unit="FT">15.7</vtailarm>
    <location name="AERORP" unit="IN"><x>43.2</x><y>0</y><z>59.4</z></location>
    <location name="EYEPOINT" unit="IN"><x>37.0</x><y>0</y><z>48.0</z></location>
    <location name="VRP" unit="IN"><x>41.0</x><y>0</y><z>36.5</z></location>
  </metrics>
  <mass_balance>
    <ixx unit="SLUG*FT2">948</ixx>
    <iyy unit="SLUG*FT2">1346</iyy>
    <izz unit="SLUG*FT2">1967</izz>
    <emptywt unit="LBS">2200</emptywt>
    <location name="CG" unit="IN"><x>41.0</x><y>0</y><z>36.5</z></location>
  </mass_balance>
  <ground_reactions>
    <contact type="BOGEY" name="NOSE">
      <location unit="IN"><x>-6.8</x><y>0</y><z>-20.0</z></location>
      <static_friction>0.8</static_friction>
      <dynamic_friction>0.5</dynamic_friction>
      <rolling_friction>0.02</rolling_friction>
      <spring_coeff unit="LBS/FT">1800</spring_coeff>
      <damping_coeff unit="LBS/FT/SEC">600</damping_coeff>
      <max_steer unit="DEG">15</max_steer>
      <brake_group>NONE</brake_group>
      <retractable>0</retractable>
    </contact>
    <contact type="BOGEY" name="LEFT_MAIN">
      <location unit="IN"><x>58.2</x><y>-43.0</y><z>-19.5</z></location>
      <static_friction>0.8</static_friction>
      <dynamic_friction>0.5</dynamic_friction>
      <rolling_friction>0.02</rolling_friction>
      <spring_coeff unit="LBS/FT">5400</spring_coeff>
      <damping_coeff unit="LBS/FT/SEC">1600</damping_coeff>
      <max_steer unit="DEG">0</max_steer>
      <brake_group>LEFT</brake_group>
      <retractable>0</retractable>
    </contact>
    <contact type="BOGEY" name="RIGHT_MAIN">
      <location unit="IN"><x>58.2</x><y>43.0</y><z>-19.5</z></location>
      <static_friction>0.8</static_friction>
      <dynamic_friction>0.5</dynamic_friction>
      <rolling_friction>0.02</rolling_friction>
      <spring_coeff unit="LBS/FT">5400</spring_coeff>
      <damping_coeff unit="LBS/FT/SEC">1600</damping_coeff>
      <max_steer unit="DEG">0</max_steer>
      <brake_group>RIGHT</brake_group>
      <retractable>0</retractable>
    </contact>
  </ground_reactions>
  <propulsion/>
  <flight_control name="FCS">
    <channel name="All"/>
  </flight_control>
  <aerodynamics>
    <axis name="LIFT">
      <function name="aero/force/Lift">
        <product>
          <property>aero/qbar-psf</property>
          <property>metrics/Sw-sqft</property>
          <value>0.30</value>
        </product>
      </function>
    </axis>
    <axis name="DRAG">
      <function name="aero/force/Drag">
        <product>
          <property>aero/qbar-psf</property>
          <property>metrics/Sw-sqft</property>
          <value>0.031</value>
        </product>
      </function>
    </axis>
  </aerodynamics>
</fdm_config>`;

describe('JSBSim WASM runtime spike (Decision D1)', () => {
  it('loads WASM, runs synchronously at 120 Hz, tracks elevated terrain, and repositions accurately', async () => {
    const sdk = await createJsbsimSdk();
    try {
      sdk.writeDataFile('aircraft/spike/spike.xml', SPIKE_AIRCRAFT_XML);
      sdk.setDt(FIXED_STEP_DT);
      expect(sdk.loadModel('spike')).toBe(true);

      // Settle onto an elevated 300 m MSL mountain strip.
      const terrainM = 300;
      const terrainFt = terrainM * M_TO_FT;
      sdk.setPropertyValue('ic/lat-gc-rad', 0);
      sdk.setPropertyValue('ic/long-gc-rad', 0);
      sdk.setPropertyValue('ic/terrain-elevation-ft', terrainFt);
      sdk.setPropertyValue('ic/h-sl-ft', terrainFt + 5.5);
      sdk.setPropertyValue('ic/u-fps', 0);
      sdk.runIc();

      const seaRadiusM =
        (sdk.getPropertyValue('position/radius-to-vehicle-ft') -
          sdk.getPropertyValue('position/h-sl-ft')) *
        FT_TO_M;

      for (let i = 0; i < 240; i++) {
        sdk.setPropertyValue('position/terrain-elevation-asl-ft', terrainFt);
        expect(sdk.run()).toBe(true);
      }

      expect(sdk.getPropertyValue('gear/wow')).toBe(1);
      expect(sdk.getPropertyValue('position/h-sl-meters')).toBeGreaterThan(terrainM + 1.0);
      expect(sdk.getPropertyValue('position/h-sl-meters')).toBeLessThan(terrainM + 2.0);

      // Reposition to an arbitrary world coordinate (12 km East, 800 m MSL, 9 km North).
      const targetEastM = 12000;
      const targetNorthM = 9000;
      const targetAltM = 800;
      sdk.setPropertyValue('ic/lat-gc-rad', targetNorthM / seaRadiusM);
      sdk.setPropertyValue('ic/long-gc-rad', targetEastM / seaRadiusM);
      sdk.setPropertyValue('ic/terrain-elevation-ft', 0);
      sdk.setPropertyValue('ic/h-sl-ft', targetAltM * M_TO_FT);
      sdk.setPropertyValue('ic/vt-fps', 50 * M_TO_FT);
      sdk.resetToInitialConditions(ResetToInitialConditionsMode.START_NEW_OUTPUT);

      expect(sdk.getPropertyValue('position/long-gc-rad') * seaRadiusM).toBeCloseTo(targetEastM, 2);
      expect(sdk.getPropertyValue('position/lat-gc-rad') * seaRadiusM).toBeCloseTo(targetNorthM, 2);
      expect(sdk.getPropertyValue('position/h-sl-meters')).toBeCloseTo(targetAltM, 2);
    } finally {
      sdk.destroy();
    }
  });
});
