import { beforeAll, expect, it, vi } from 'vitest';
import type { InstancedBufferGeometry, Mesh } from 'three';
import { QUALITY } from '@/core/quality';
import { fleet, type AircraftId } from '@/aircraft/fleet';
import { aircraftModel } from '@/aircraft/c172/c172Model';
import { FlightControls } from '@/controls/FlightControls';
import { FIXED_STEP_DT, SimulationLoop } from '@/core/SimulationLoop';
import { createDaylight } from '@/environment/Daylight';
import {
  createDefaultControls,
  FLAT_CALM_ENVIRONMENT,
  type FlightInitState,
} from '@/physics/FlightDynamics';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { createForests } from '@/terrain/Forests';
import { generateTerrain } from '@/terrain/generateTerrain';
import { BOAT_TRACKS } from '@/terrain/Landmarks';
import { paintTerrain } from '@/terrain/paintTerrain';
import { describePlace, PLACES } from '@/terrain/places';
import { createRouter, nearRunway } from '@/terrain/roadRoute';
import { createSettlements, isApron } from '@/terrain/Settlements';
import { TerrainEnvironment } from '@/terrain/TerrainEnvironment';
import { sample, type BakedTerrain } from '@/terrain/terrainData';
import { MPS_TO_KT } from '@/utils/math';

let data: BakedTerrain;
let environment: TerrainEnvironment;
let settlements: ReturnType<typeof createSettlements>;
beforeAll(() => {
  const terrain = generateTerrain(172);
  data = { ...terrain, ...paintTerrain(terrain), timings: {} };
  settlements = createSettlements(data);
  environment = new TerrainEnvironment(data, settlements.obstacles, isApron);
});

const wing = (x: number, y: number, z: number, half = 5.5) =>
  [
    { x: x - half, y, z },
    { x: x + half, y, z },
  ] as const;

it.each(Object.keys(fleet) as AircraftId[])(
  '%s leaves a stall when assistance is asked to climb or takes over from manual flight',
  async (id) => {
    const model = aircraftModel(id);
    const fdm = await JsbsimFlightDynamics.create(undefined, { model });
    vi.stubGlobal('window', new EventTarget());
    const controls = new FlightControls();
    controls.setAircraft(id);
    controls.allowManeuvers = false;
    const sim = new SimulationLoop(fdm);
    const s = sim.getPhysicsState();
    const start = (init: FlightInitState) => {
      sim.reset(init);
      controls.reset(init);
    };
    try {
      // Thin air cannot sustain the requested climb. The assistant must not chase it.
      start({ position: { x: 0, y: 4500, z: 0 }, airspeed: 51, throttle: 1, onGround: false });
      let stalled = 0;
      for (let i = 0; i < 60 * 60; i++) {
        controls.setStick(0, 1);
        sim.update(1 / 60, controls.update);
        stalled = s.stalling ? stalled + 1 : 0;
        expect(stalled).toBeLessThan(60);
      }

      start({ position: { x: 0, y: 2000, z: 0 }, airspeed: 34, throttle: 0, onGround: false });
      controls.toggleMode();
      controls.setStick(0, 1);
      for (let i = 0; i < 60 * 8; i++) sim.update(1 / 60, controls.update);
      expect(s.stalling).toBe(true);
      const altitude = s.altitudeMSL;
      controls.toggleMode();
      controls.setStick(0, 0);
      for (let i = 0; i < 60 * 8; i++) sim.update(1 / 60, controls.update);
      expect(s.stalling).toBe(false);
      expect(s.verticalSpeed).toBeGreaterThan(-5);
      expect(altitude - s.altitudeMSL).toBeLessThan(220);
    } finally {
      controls.dispose();
      vi.unstubAllGlobals();
      fdm.dispose();
    }
  },
);

it('breaks up beyond never-exceed speed and explains why', async () => {
  const fdm = await JsbsimFlightDynamics.create();
  const s = fdm.getState();
  const controls = { ...createDefaultControls(), throttle: 1 };
  fdm.reset({ position: { x: 0, y: 3500, z: 0 }, airspeed: 60, throttle: 1, onGround: false });
  for (let i = 0; i < 120 * 60 && !s.crashed; i++) {
    controls.pitch = Math.max(-1, (-0.7 - s.pitch) * 2 - s.angularVelocity.x * 0.6);
    fdm.step(FIXED_STEP_DT, controls, FLAT_CALM_ENVIRONMENT);
  }
  expect(s.crashReason).toBe('overspeed');
  expect(s.ias * MPS_TO_KT).toBeGreaterThan(fleet.c172.vneKt * 1.15);
  fdm.reset({ position: { x: 0, y: 3500, z: 0 }, airspeed: 51, onGround: false });
  expect(s.crashReason).toBeNull();
  fdm.dispose();
});

it('stops a wing that reaches a tower or slope while the fuselage is still clear', async () => {
  const { x, z } = { x: -268, z: -1625 }; // Lighthouse
  const ground = sample(data.heights, x, z);
  expect(environment.wingStrike(...wing(x + 9, ground + 20, z))).toBe(true);
  expect(environment.wingStrike(...wing(x + 14, ground + 20, z))).toBe(false);
  expect(environment.wingStrike(...wing(x + 9, ground + 45, z))).toBe(false);

  const fdm = await JsbsimFlightDynamics.create(
    { position: { x: x + 9, y: ground + 20, z: z + 60 }, airspeed: 51, onGround: false },
    { environment },
  );
  const s = fdm.getState();
  for (let i = 0; i < 360 && !s.crashed; i++)
    fdm.step(FIXED_STEP_DT, createDefaultControls(), environment);
  expect(s.crashReason).toBe('obstacle');
  expect(s.altitudeAGL).toBeGreaterThan(3);
  fdm.dispose();
});

it('collides with the trees on screen, not with open air above or beside them', () => {
  const forests = createForests(
    data,
    data.biomes,
    settlements.isBuiltUp,
    createDaylight().uniforms,
  );
  const eye = { x: 2900, y: 250, z: 2200 };
  forests.update(eye, QUALITY.medium);
  const meshes = forests.root.children as Mesh<InstancedBufferGeometry>[];
  const trees = meshes
    .filter((m) => m.visible)
    .flatMap(({ geometry }) => {
      const tree = geometry.getAttribute('tree');
      return Array.from({ length: geometry.instanceCount }, (_, i) => ({
        x: tree.getX(i),
        y: tree.getY(i),
        z: tree.getZ(i),
        h: Math.abs(tree.getW(i)),
      }));
    });
  expect(trees.length).toBeGreaterThan(1000);
  for (const { x, y, z, h } of trees.slice(0, 50)) {
    expect(forests.strike(...wing(x + 2, y + h * 0.5, z))).toBe(true);
    expect(forests.strike(...wing(x, y + 60, z))).toBe(false);
  }
});

it('links the villages by gentle roads that avoid the sea and the runways', () => {
  const route = createRouter(data);
  const { ovacik, degirmendere, mersindere, yayla, kuzeyada } = PLACES;
  const bridge = route([ovacik.x, ovacik.z], [degirmendere.x, degirmendere.z]);
  expect(bridge.some(([x, z]) => sample(data.water, x, z) > sample(data.heights, x, z))).toBe(true);
  const climb = route([mersindere.x, mersindere.z], [yayla.x, yayla.z]);
  for (const line of [bridge, climb]) {
    for (const [x, z] of line) {
      expect(sample(data.heights, x, z)).toBeGreaterThan(0);
      expect(nearRunway(x, z, 100, 60)).toBe(false);
    }
  }
  let length = 0;
  for (let i = 1; i < climb.length; i++)
    length += Math.hypot(climb[i][0] - climb[i - 1][0], climb[i][1] - climb[i - 1][1]);
  // Bends buy a shallower climb than the direct line up the slope.
  expect(length).toBeGreaterThan(1.3 * Math.hypot(mersindere.x - yayla.x, mersindere.z - yayla.z));
  expect(route([ovacik.x, ovacik.z], [kuzeyada.x, kuzeyada.z])).toEqual([]);
});

it('puts every village on dry land and keeps the boats in deep water', () => {
  for (const { x, z } of Object.values(PLACES))
    expect(sample(data.heights, x, z)).toBeGreaterThan(sample(data.water, x, z) + 3);
  for (const { x, z, rx, rz } of BOAT_TRACKS) {
    for (let t = 0; t < Math.PI * 2; t += 0.05)
      expect(
        sample(data.heights, x + rx * Math.cos(t), z + rz * Math.sin(t), -90),
        `${x},${z} @${t.toFixed(2)}`,
      ).toBeLessThan(-4);
  }
});

it('names the nearest village with its distance and direction', () => {
  const { x, z } = PLACES.akcaliman;
  expect(describePlace(x + 100, z)).toBe('Akçalıman üzerinde');
  expect(describePlace(x, z - 1500)).toBe('Akçalıman · 1,5 km G');
  expect(describePlace(x - 2000, z - 2000)).toBe('Akçalıman · 2,8 km GD');
  expect(describePlace(-19000, -19000)).toBe('');
});

// Same starting points as the flight menu.
it.each([
  ['bay', { x: -1350, y: 640, z: 1100 }, 0.44],
  ['valley', { x: 4400, y: 680, z: 4350 }, Math.PI / 2],
  ['ridge', { x: 2500, y: 1930, z: -3800 }, 0.29],
])(
  'gives the pilot time to look around at the start of the %s tour',
  async (_, position, heading) => {
    const init = { position, heading, airspeed: 51, throttle: 0.75, onGround: false };
    const fdm = await JsbsimFlightDynamics.create(init, { environment });
    const sim = new SimulationLoop(fdm, { environment });
    vi.stubGlobal('window', new EventTarget());
    const controls = new FlightControls();
    controls.reset(init);
    let lowest = Infinity;
    for (let i = 0; i < 60 * 40; i++) {
      sim.update(1 / 60, controls.update);
      lowest = Math.min(lowest, sim.getPhysicsState().altitudeAGL);
    }
    expect(sim.getPhysicsState().crashReason).toBeNull();
    expect(lowest).toBeGreaterThan(90);
    controls.dispose();
    vi.unstubAllGlobals();
    fdm.dispose();
  },
);
