import './styles.css';
import type { AircraftId } from '@/aircraft/fleet';
import { aircraftModel } from '@/aircraft/c172/c172Model';
import { createAircraftVisual } from '@/aircraft/c172/C172Visual';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { getRunwayThresholdSpawn } from '@/airports/MainAirport';
import { ChaseCamera } from '@/camera/ChaseCamera';
import { FlightControls } from '@/controls/FlightControls';
import { Engine } from '@/core/Engine';
import { SimulationLoop } from '@/core/SimulationLoop';
import { DebugOverlay } from '@/debug/DebugOverlay';
import { createFlightScene } from '@/environment/FlightScene';
import { SLALOM_START, Slalom } from '@/environment/Slalom';
import { bakeTerrain } from '@/terrain/bakeTerrain';
import { createJsbsimSdk } from '@/physics/jsbsim/loadJsbsim';
import type { FlightInitState } from '@/physics/FlightDynamics';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { FlightHud, type HudAction, type Panel } from '@/ui/FlightHud';
import { attachTouchControls } from '@/ui/TouchControls';
import { prepareOffline } from '@/ui/offline';
import { M_TO_FT, MPS_TO_FPM, MPS_TO_KT, RAD2DEG } from '@/utils/math';

function runwaySpawn(index: number, id: AircraftId): FlightInitState {
  return {
    ...getRunwayThresholdSpawn(WORLD_RUNWAYS[index], aircraftModel(id).staticGroundCgHeightM),
    airspeed: 0,
    throttle: 0,
    engineRunning: true,
    onGround: true,
  };
}

const tours = {
  slalom: { position: SLALOM_START, heading: 0 },
  bay: { position: { x: -1350, y: 640, z: 1100 }, heading: 0.44 },
  valley: { position: { x: 4400, y: 680, z: 4350 }, heading: Math.PI / 2 },
  ridge: { position: { x: 2500, y: 1930, z: -3800 }, heading: 0.29 },
};

async function bootstrap() {
  const container = document.getElementById('app');
  if (!container) throw new Error('#app bulunamadı');

  let ready = false;
  const touch = matchMedia('(pointer: coarse)').matches;
  const portrait = matchMedia('(orientation: portrait)');
  const hud = new FlightHud(command, touch);
  hud.notify('Arazi ve uçuş motoru hazırlanıyor…');
  const loading = Promise.all([bakeTerrain(172), createJsbsimSdk()]);
  const engine = new Engine(container);
  const [data, sdk] = await loading.catch((error: unknown) => {
    hud.notify('Dünya yüklenemedi. Sayfayı yenile.');
    throw error;
  });
  const world = createFlightScene(
    engine.scene,
    engine.renderer.capabilities.getMaxAnisotropy(),
    data,
  );
  const airfieldEnv = world.environment;
  hud.bindTime(world.time, () => engine.draw());
  let home = 0;
  let active: AircraftId = 'c172';
  let aircraft = createAircraftVisual(active, world.time.uniforms);
  engine.scene.add(aircraft.root, aircraft.contact);
  const fdm = new JsbsimFlightDynamics(
    sdk,
    { environment: airfieldEnv },
    runwaySpawn(home, active),
  );
  const sim = new SimulationLoop(fdm, { environment: airfieldEnv });
  const chase = new ChaseCamera(engine.camera, engine.renderer.domElement, airfieldEnv);
  const controls = new FlightControls();
  let slalom: Slalom | undefined;
  const debug = new DebugOverlay(engine.renderer);
  let panel: Panel = null;
  let powerSaving = touch;
  function cycleCamera() {
    chase.cycle();
    aircraft.setCockpit(chase.cockpit);
    hud.root.classList.toggle('cockpit', chase.cockpit);
  }
  const releaseTouch = touch ? attachTouchControls(hud.root, controls, cycleCamera) : null;
  function setPowerSaving(enabled: boolean) {
    powerSaving = enabled;
    world.time.setShadowQuality(enabled);
    engine.setPowerSaving(enabled);
    hud.setPowerSaving(enabled);
  }
  setPowerSaving(touch);
  void prepareOffline(hud.root.querySelector('#offline')!);

  function syncRendering() {
    if (document.hidden || panel || (touch && portrait.matches)) engine.stop();
    else engine.start();
  }

  function setPanel(next: Panel) {
    panel = next;
    controls.releaseKeys();
    releaseTouch?.();
    const pad = hud.root.querySelector<HTMLElement>('.touch-pad');
    if (pad) pad.inert = !!panel;
    sim.setPaused(!ready || panel !== null);
    hud.panel(panel, controls.engineRunning, world.time.minutes, debug.recentFps, active);
    syncRendering();
  }

  async function startAt(runway: number, tour?: keyof typeof tours) {
    const id = panel === 'pause' ? hud.selectedAircraft : active;
    const acroStart = id === 'simsek' && tour !== 'slalom';
    const spawn = tour
      ? {
          ...tours[tour],
          airspeed: acroStart ? 72 : 51,
          throttle: acroStart ? 1 : 0.75,
          onGround: false,
          engineRunning: true,
        }
      : runwaySpawn(runway, id);

    if (active !== id) {
      // Keep the paused flight intact until the replacement is ready.
      ready = false;
      let next: JsbsimFlightDynamics | undefined;
      try {
        next = await JsbsimFlightDynamics.create(spawn, {
          environment: airfieldEnv,
          model: aircraftModel(id),
        });
        const visual = createAircraftVisual(id, world.time.uniforms);
        visual.setCockpit(chase.cockpit);
        sim.setFdm(next, spawn);
        next = undefined;
        engine.scene.remove(aircraft.root, aircraft.contact);
        aircraft.dispose();
        aircraft = visual;
        engine.scene.add(aircraft.root, aircraft.contact);
        active = id;
        controls.setAircraft(id);
      } catch (error) {
        next?.dispose();
        console.error(error);
        hud.showAircraftError();
        return;
      } finally {
        ready = true;
      }
    } else {
      sim.reset(spawn);
    }
    home = runway;
    if (tour === 'slalom') {
      if (!slalom) {
        slalom = new Slalom();
        engine.scene.add(slalom.root);
      }
      slalom.start();
    } else if (slalom) slalom.root.visible = false;
    controls.allowManeuvers = tour !== 'slalom';
    controls.reset(spawn);
    chase.reset();
    hud.reset();
    setPanel(null);
  }

  function command(action: HudAction) {
    if (!ready || (panel === 'crash' && action !== 'reset')) return;
    switch (action) {
      case 'engine':
        controls.toggleEngine();
        setPanel(null);
        break;
      case 'power':
        setPowerSaving(!powerSaving);
        break;
      case 'main':
      case 'island':
      case 'mountain':
        void startAt({ main: 0, island: 1, mountain: 2 }[action]);
        break;
      case 'slalom':
      case 'bay':
      case 'valley':
      case 'ridge':
        void startAt(home, action);
        break;
      case 'reset':
        void startAt(home);
        break;
      case 'mode':
        if (!panel) controls.toggleMode();
        break;
      case 'pause':
        setPanel(panel ? null : 'pause');
        break;
      case 'help':
        setPanel(panel === 'help' ? null : 'help');
        break;
      case 'resume':
        setPanel(null);
        break;
    }
  }

  // Capture before the pilot listeners so paused inputs cannot change flap/ignition state.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (panel || !ready) e.stopImmediatePropagation();
      if (e.repeat || !ready) return;
      switch (e.code) {
        case 'KeyP':
        case 'Escape':
          command('pause');
          break;
        case 'KeyR':
          command('reset');
          break;
        case 'KeyH':
          command('help');
          break;
        case 'KeyT':
          command('mode');
          break;
        case 'KeyC':
          if (!panel) cycleCamera();
          break;
        case 'KeyU':
          if (!panel) hud.toggle();
          break;
      }
    },
    true,
  );
  document.addEventListener('visibilitychange', () => {
    const state = sim.getPhysicsState();
    if (
      document.hidden &&
      ready &&
      !panel &&
      (!state.onGround || state.throttle > 0 || state.ias > 1)
    ) {
      setPanel('pause');
    }
    syncRendering();
  });

  ready = true;
  hud.notify('');
  if (touch) {
    portrait.addEventListener('change', () => {
      if (portrait.matches && !panel && !engine.parked) setPanel('pause');
      else syncRendering();
    });
  }

  engine.onUpdate((ctx) => {
    const state = sim.update(ctx.dt, controls.update);
    engine.parked = state.onGround && state.throttle < 0.01 && state.tas < 0.5;
    if (state.crashed && panel !== 'crash') setPanel('crash');
    const dt = sim.isPaused() ? 0 : ctx.dt;
    aircraft.root.position.copy(state.position);
    const q = state.orientation;
    aircraft.root.quaternion.set(q.x, q.y, q.z, q.w);
    aircraft.update(state, dt, airfieldEnv);
    const assisted = controls.mode === 'ASSISTED';
    chase.update(
      state,
      dt,
      active === 'simsek' && !state.onGround && (!assisted || controls.maneuver === 'loop'),
    );
    world.follow(state.position, engine.camera, powerSaving, dt);
    if (slalom?.root.visible && !panel) {
      slalom.update(state.position, sim.stats.simTime);
      if (!slalom.target) controls.allowManeuvers = true;
    }
    hud.update(
      state,
      assisted,
      controls.pitchTrim,
      sim.stats.simTime,
      controls.maneuverStatus(state),
      slalom?.root.visible ? slalom : undefined,
    );
  });

  function collectDebugInfo() {
    const s = sim.getInterpolatedState();
    const stats = sim.stats;
    debug.setExtra('FDM', sim.activeFdm.name);
    debug.setExtra('Color', engine.hdrActive ? 'HDR 11/11/10 · ACES · sRGB' : 'ACES · sRGB');
    debug.setExtra('Effects', engine.effects);
    debug.setExtra('Clouds', world.clouds.mesh.visible ? '3B · ⅓ çözünürlük' : 'Hafif');
    const shadow = world.time.sun.shadow;
    debug.setExtra('Shadows', `CSM · 2 × ${shadow.mapSize.x}² · ${shadow.camera.far} m`);
    debug.setExtra('Controls', controls.mode);
    debug.setExtra(
      'Terrain',
      world.terrain.count + ' parça · ' + s.altitudeAGL.toFixed(1) + ' m AGL',
    );
    debug.setExtra(
      'Physics',
      `${stats.hz} Hz (${stats.stepsLastFrame} step, α=${stats.alpha.toFixed(2)})`,
    );
    debug.setExtra(
      'Position',
      `${s.position.x.toFixed(1)}, ${s.position.y.toFixed(1)}, ${s.position.z.toFixed(1)} m`,
    );
    debug.setExtra(
      'Airdata',
      `${(s.ias * MPS_TO_KT).toFixed(0)} kt · ${(s.altitudeMSL * M_TO_FT).toFixed(0)} ft · ${(s.verticalSpeed * MPS_TO_FPM).toFixed(0)} fpm · AoA ${s.tas < 1 ? '—' : (s.aoa * RAD2DEG).toFixed(1) + '°'}`,
    );
    debug.setExtra(
      'Engine',
      `${s.rpm.toFixed(0)} RPM · Thr ${(s.throttle * 100).toFixed(0)}% · Fuel ${(s.fuel * 100).toFixed(0)}%`,
    );
    debug.setExtra(
      'Ground',
      `${s.groundSurface} · WOW ${s.onGround ? 1 : 0} · Gear ${s.gearCompression[0].toFixed(2)}/${s.gearCompression[1].toFixed(2)}/${s.gearCompression[2].toFixed(2)} · Steer ${(s.noseSteerRad * RAD2DEG).toFixed(1)}°`,
    );
    debug.setExtra(
      'Forces',
      `L ${(s.forces.lift * 0.001).toFixed(1)} · D ${(s.forces.drag * 0.001).toFixed(2)} · T ${(s.forces.thrust * 0.001).toFixed(2)} · W ${(s.forces.weight * 0.001).toFixed(1)} kN`,
    );
  }
  engine.onPostRender((ctx) => debug.update(ctx, collectDebugInfo));

  syncRendering();

  if (import.meta.env.DEV) {
    (window as unknown as { __ALTITUDE__: unknown }).__ALTITUDE__ = {
      engine,
      sim,
      airfieldEnv,
      world,
      debug,
    };
  }
}

void bootstrap();
