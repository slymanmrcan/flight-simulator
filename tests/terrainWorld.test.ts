import { beforeAll, expect, it, vi } from 'vitest';
import { fleet, type AircraftId } from '@/aircraft/fleet';
import { aircraftModel } from '@/aircraft/c172/c172Model';
import { getRunwayThresholdSpawn } from '@/airports/MainAirport';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { FlightControls } from '@/controls/FlightControls';
import { SimulationLoop } from '@/core/SimulationLoop';
import { gates, Slalom, SLALOM_START, turnHint } from '@/environment/Slalom';
import { Weather, WEATHER, type WeatherId } from '@/environment/Weather';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { TerrainEnvironment } from '@/terrain/TerrainEnvironment';
import { createSettlements, isApron } from '@/terrain/Settlements';
import { MPS_TO_KT } from '@/utils/math';
import { generateTerrain } from '@/terrain/generateTerrain';
import { paintTerrain } from '@/terrain/paintTerrain';
import { Biome, sample, STRIDE, type BakedTerrain } from '@/terrain/terrainData';

let data: BakedTerrain;
let environment: TerrainEnvironment;
beforeAll(() => {
  const terrain = generateTerrain(172);
  data = { ...terrain, ...paintTerrain(terrain), timings: {} };
  environment = new TerrainEnvironment(data, createSettlements(data).obstacles, isApron);
});

it('paints all five biomes, an open field at departure and depths below the shore', () => {
  const { colors, biomes, depth } = data;
  const counts = [0, 0, 0, 0, 0];
  for (let i = 0; i < biomes.length; i++) if (data.heights[i] >= data.water[i]) counts[biomes[i]]++;
  for (const count of counts) expect(count).toBeGreaterThan(100);
  expect(biomes[Math.floor((STRIDE * STRIDE) / 2)]).toBe(Biome.Field);
  expect(colors.length).toBe(STRIDE * STRIDE * 4);
  // Linear RGBA weights keep rock, sand/snow and crops distinguishable after filtering.
  expect(colors[biomes.indexOf(Biome.Rock) * 4]).toBeGreaterThanOrEqual(127);
  expect(colors[biomes.indexOf(Biome.Sand) * 4 + 2]).toBeLessThan(64);
  expect(colors[biomes.indexOf(Biome.Snow) * 4 + 2]).toBeGreaterThan(190);
  expect(colors[biomes.indexOf(Biome.Field) * 4 + 3]).toBeGreaterThanOrEqual(127);
  expect(depth[0]).toBe(255);
  expect(sample(data.water, 8200, 4400)).toBeGreaterThan(sample(data.heights, 8200, 4400));
});

it('matches the apron, a lighthouse, lake and open sea to the actual world', () => {
  expect(environment.groundAt(28, -80).surface).toBe('asphalt');
  const beacon = environment.groundAt(-268, -1625);
  expect(beacon.height).toBeGreaterThan(sample(data.heights, -268, -1625) + 30);
  expect(environment.groundAt(8200, 4400)).toMatchObject({ surface: 'water', height: 115 });
  expect(environment.groundAt(-800, -1100)).toMatchObject({ surface: 'water', height: 0 });
});

const departures = (Object.keys(fleet) as AircraftId[]).flatMap((id) =>
  WORLD_RUNWAYS.map((runway) => ({ id, runway })),
);

it('keeps the C172 parked and on the runway for an assisted crosswind takeoff', async () => {
  const runway = WORLD_RUNWAYS[0]; // Runway 36 faces north, so X measures lateral drift.
  const init = getRunwayThresholdSpawn(runway, aircraftModel('c172').staticGroundCgHeightM);
  const weather = new Weather();
  weather.select('mountain', true);
  const env = new TerrainEnvironment(data);
  env.setWind(weather.wind);
  const fdm = await JsbsimFlightDynamics.create(init, { environment: env });
  const sim = new SimulationLoop(fdm, { environment: env });
  vi.stubGlobal('window', new EventTarget());
  const controls = new FlightControls();
  try {
    const s = sim.getPhysicsState();
    const frame = () =>
      sim.update(1 / 30, (dt, state) => {
        weather.update(sim.stats.simTime, state);
        env.setWind(weather.wind);
        return controls.update(dt, state);
      });
    for (let i = 0; i < 10 * 30; i++) frame();
    expect(Math.hypot(s.position.x - init.position.x, s.position.z - init.position.z)).toBeLessThan(
      0.5,
    );
    expect(s.tas).toBeGreaterThan(1);

    window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
    let drift = 0;
    for (let i = 0; i < 32 * 30; i++) {
      frame();
      if (s.ias * MPS_TO_KT >= fleet.c172.rotateKt) controls.setStick(0, 1);
      if (s.onGround) drift = Math.max(drift, Math.abs(s.position.x - init.position.x));
    }
    expect(drift).toBeLessThan(runway.widthM / 2);
    expect(s.crashed).toBe(false);
    expect(s.altitudeAGL).toBeGreaterThan(10);
    const { x, y, z } = s.velocity;
    const wind = weather.wind;
    expect(s.tas).toBeGreaterThan(Math.hypot(x, y, z) + 1);
    expect(s.tas).toBeCloseTo(Math.hypot(x - wind.x, y - wind.y, z - wind.z), 1);
  } finally {
    controls.dispose();
    vi.unstubAllGlobals();
    fdm.dispose();
  }
});

it.each(Object.keys(fleet) as AircraftId[])(
  '%s can clear the coastal slalom with just the two arrow keys',
  async (id) => {
    const init = { position: SLALOM_START, airspeed: 51, throttle: 0.75 };
    const fdm = await JsbsimFlightDynamics.create(init, { environment, model: aircraftModel(id) });
    const sim = new SimulationLoop(fdm, { environment });
    const course = new Slalom();
    vi.stubGlobal('window', new EventTarget());
    const controls = new FlightControls();
    try {
      controls.setAircraft(id);
      controls.reset(init);
      controls.allowManeuvers = false;
      course.start();
      const s = sim.getPhysicsState();
      // Follow the displayed guidance four times a second, without changing pitch or power.
      for (let i = 0; i < 100 * 30 && course.target && !s.crashed; i++) {
        if (i % 15 === 0 || i % 15 === 8) {
          const g = course.target;
          const turn = turnHint(g.x - s.position.x, s.position.z - g.z, s.heading);
          for (const code of ['ArrowLeft', 'ArrowRight']) {
            const held = turn === (code === 'ArrowLeft' ? -1 : 1);
            window.dispatchEvent(Object.assign(new Event(held ? 'keydown' : 'keyup'), { code }));
          }
        }
        sim.update(1 / 30, controls.update);
        course.update(s.position, sim.stats.simTime);
      }
      expect(s.crashed).toBe(false);
      expect(course.results).toEqual(gates.map(() => true));
    } finally {
      controls.dispose();
      vi.unstubAllGlobals();
      fdm.dispose();
    }
  },
);

it.each(Object.keys(fleet) as AircraftId[])(
  '%s takes off with assistance from every runway in every kind of weather',
  async (id) => {
    const model = aircraftModel(id);
    const weather = new Weather();
    const env = new TerrainEnvironment(data, createSettlements(data).obstacles, isApron);
    const fdm = await JsbsimFlightDynamics.create(undefined, { environment: env, model });
    const sim = new SimulationLoop(fdm, { environment: env });
    vi.stubGlobal('window', new EventTarget());
    const controls = new FlightControls();
    controls.setAircraft(id);
    const s = sim.getPhysicsState();
    try {
      for (const runway of WORLD_RUNWAYS) {
        for (const preset of Object.keys(WEATHER) as WeatherId[]) {
          const where = `${runway.id} · ${preset}`;
          const init = getRunwayThresholdSpawn(runway, model.staticGroundCgHeightM);
          weather.select(preset, true);
          env.setWind(weather.wind);
          sim.reset(init);
          controls.reset(init);
          controls.setThrottle(1);
          const { x, z } = runway.center;
          const sin = Math.sin(runway.headingRad);
          const cos = Math.cos(runway.headingRad);
          let offset = 0;
          let load = 0;
          for (let i = 0; i < 45 * 60 && !s.crashed; i++) {
            controls.setStick(0, s.ias * MPS_TO_KT >= fleet[id].rotateKt ? 1 : 0);
            sim.update(1 / 60, (dt, state) => {
              weather.update(sim.stats.simTime, state);
              env.setWind(weather.wind);
              return controls.update(dt, state);
            });
            load = Math.max(load, Math.abs(s.gLoad));
            if (s.onGround)
              offset = Math.max(
                offset,
                Math.abs((s.position.x - x) * cos + (s.position.z - z) * sin),
              );
          }
          expect(s.crashReason, where).toBeNull();
          expect(offset, where).toBeLessThan(runway.widthM / 2);
          expect(s.altitudeAGL, where).toBeGreaterThan(30);
          expect(load, where).toBeLessThan(3.5);
        }
      }
    } finally {
      controls.dispose();
      vi.unstubAllGlobals();
      fdm.dispose();
    }
  },
);

it('flies the same route at 30, 60 and 144 frames per second', async () => {
  const init = { position: { x: -1350, y: 640, z: 1100 }, airspeed: 51, throttle: 0.75 };
  const fdm = await JsbsimFlightDynamics.create(init, { environment });
  const sim = new SimulationLoop(fdm, { environment });
  vi.stubGlobal('window', new EventTarget());
  const controls = new FlightControls();
  const fly = (fps: number) => {
    sim.reset(init);
    controls.reset(init);
    for (let i = 0; i < 20 * fps; i++) {
      controls.setStick(i < 8 * fps ? 0.6 : -0.3, 0.2);
      sim.update(1 / fps, controls.update);
    }
    return { ...sim.getPhysicsState().position };
  };
  try {
    const at60 = fly(60);
    for (const fps of [30, 144]) {
      const { x, y, z } = fly(fps);
      // A frame may end one physics step early, which is less than half a metre of flight.
      expect(Math.hypot(x - at60.x, y - at60.y, z - at60.z), `${fps} FPS`).toBeLessThan(1);
    }
  } finally {
    controls.dispose();
    vi.unstubAllGlobals();
    fdm.dispose();
  }
});

it.each(departures)(
  '$id rotates before the end of $runway.id and clears its departure path',
  async ({ id, runway }) => {
    const model = aircraftModel(id);
    const init = getRunwayThresholdSpawn(runway, model.staticGroundCgHeightM);
    const fdm = await JsbsimFlightDynamics.create(init, { environment, model });
    const sim = new SimulationLoop(fdm, { environment });
    vi.stubGlobal('window', new EventTarget());
    const controls = new FlightControls();
    controls.setAircraft(id);
    try {
      window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'KeyW' }));
      let rotate = false,
        liftoff = Infinity;
      for (let i = 0; i < 60 * 60; i++) {
        sim.update(1 / 60, controls.update);
        const s = sim.getPhysicsState();
        if (!rotate && s.ias * MPS_TO_KT >= fleet[id].rotateKt) {
          window.dispatchEvent(Object.assign(new Event('keydown'), { code: 'ArrowDown' }));
          rotate = true;
        }
        if (!s.onGround && s.altitudeAGL > 2 && !Number.isFinite(liftoff)) {
          liftoff = 25 + Math.hypot(s.position.x - init.position.x, s.position.z - init.position.z);
        }
        if (s.crashed) break;
      }
      const s = sim.getPhysicsState();
      expect(s.crashed).toBe(false);
      expect(liftoff).toBeLessThan(runway.lengthM);
      expect(s.altitudeAGL).toBeGreaterThan(30);
    } finally {
      controls.dispose();
      vi.unstubAllGlobals();
      fdm.dispose();
    }
  },
);
