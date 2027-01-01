import type { AircraftId } from '@/aircraft/fleet';
import { aircraftModel } from '@/aircraft/c172/c172Model';
import { createAircraftVisual } from '@/aircraft/c172/C172Visual';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { getRunwayThresholdSpawn } from '@/airports/MainAirport';
import { FlightAudio } from '@/audio/FlightAudio';
import { ChaseCamera, type CameraView } from '@/camera/ChaseCamera';
import { FlightControls } from '@/controls/FlightControls';
import { Engine } from '@/core/Engine';
import { SimulationLoop } from '@/core/SimulationLoop';
import { DebugOverlay } from '@/debug/DebugOverlay';
import { createFlightScene } from '@/environment/FlightScene';
import { SLALOM_START, Slalom } from '@/environment/Slalom';
import { bakeTerrain } from '@/terrain/bakeTerrain';
import { createJsbsimSdk } from '@/physics/jsbsim/loadJsbsim';
import type { FlightInitState, FlightState } from '@/physics/FlightDynamics';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { FlightHud, type HudAction, type Panel } from '@/ui/FlightHud';
import { FlightMap } from '@/ui/FlightMap';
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

// Initial elevator trim at the tour's altitude, speed and power. This also
// lets a pilot start directly in manual flight without a large pitch transient.
const tourTrim = {
  c172: { slalom: -0.065, bay: -0.058, valley: -0.057, ridge: -0.035 },
  poyraz: { slalom: -0.067, bay: -0.06, valley: -0.059, ridge: -0.034 },
  toros: { slalom: -0.082, bay: -0.077, valley: -0.076, ridge: -0.056 },
  simsek: { slalom: -0.078, bay: -0.134, valley: -0.134, ridge: -0.12 },
};

const startup = document.getElementById('startup')!;
const progress = startup.querySelector('progress')!;
const status = startup.querySelector('p')!;

function loading(step: number, message: string) {
  if (progress.hidden) return;
  progress.value = step;
  status.textContent = message;
}

function showFailure(message: string) {
  progress.hidden = true;
  status.textContent = message;
  startup.hidden = false;
}

async function bootstrap() {
  const container = document.getElementById('app');
  if (!container) throw new Error('#app bulunamadı');

  const engine = new Engine(container);
  loading(1, 'Arazi oluşturuluyor…');
  const [data, sdk] = await Promise.all([
    bakeTerrain(172, (stage) => {
      if (stage === 'biomes') loading(2, 'Arazi renklendiriliyor…');
      else loading(3, 'Bulutlar ve uçuş motoru hazırlanıyor…');
    }),
    createJsbsimSdk(),
  ]);
  loading(4, 'Pist ve uçak hazırlanıyor…');
  let ready = false;
  let graphicsLost = false;
  const touch = matchMedia('(pointer: coarse)').matches;
  const portrait = matchMedia('(orientation: portrait)');
  const hud = new FlightHud(command, touch);
  const audio = new FlightAudio();
  hud.setVolume(audio.level);
  hud.bindVolume((percent) => {
    audio.setVolume(percent);
    hud.setVolume(audio.level);
  });
  const world = createFlightScene(
    engine.scene,
    engine.renderer.capabilities.getMaxAnisotropy(),
    data,
  );
  const airfieldEnv = world.environment;
  const map = new FlightMap(hud.root, data.chart, world.roads, () => command('map'));
  hud.bindTime(world.time, () => engine.draw());
  let home = 0;
  let active: AircraftId = 'c172';
  let aircraft = createAircraftVisual(active, world.time.uniforms, world.landing.enabled);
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
  const { weather } = world;
  function sampleControls(dt: number, state: Readonly<FlightState>) {
    weather.update(sim.stats.simTime, state);
    airfieldEnv.setWind(weather.wind);
    return controls.update(dt, state);
  }
  function updateRain(state: Readonly<FlightState>, dt: number) {
    const canopy = active === 'poyraz' || active === 'simsek';
    world.rain.update(state, weather, dt, chase.cockpit, canopy, powerSaving);
  }
  hud.bindWeather((id) => {
    const state = sim.getPhysicsState();
    world.setWeather(id, state.onGround);
    weather.update(sim.stats.simTime, state);
    airfieldEnv.setWind(weather.wind);
    hud.setWind(weather.wind);
    updateRain(sim.getInterpolatedState(), 0);
    engine.draw();
  });
  function mountCamera() {
    const { spanM, tipAboveCgM } = aircraftModel(active);
    chase.mountWing(spanM, tipAboveCgM);
  }
  mountCamera();
  function showView() {
    aircraft.setCockpit(chase.cockpit);
    hud.setView(chase.view, !panel);
  }
  function cycleCamera(step = 1) {
    chase.cycle(step);
    showView();
  }
  /** Redraw the paused flight after a camera setting changes in the menu. */
  function previewCamera() {
    const state = sim.getInterpolatedState();
    chase.update(state, 0);
    world.follow(state.position, engine.camera, powerSaving, 0);
    updateRain(state, 0);
    engine.draw();
  }
  hud.bindCamera(
    (view: CameraView) => {
      chase.setView(view);
      showView();
      previewCamera();
    },
    (degrees) => {
      chase.setFov(degrees);
      previewCamera();
    },
  );
  const releaseTouch = touch ? attachTouchControls(hud.root, controls, () => cycleCamera()) : null;
  function setPowerSaving(enabled: boolean) {
    powerSaving = enabled;
    world.time.setShadowQuality(enabled);
    engine.setPowerSaving(enabled);
    hud.setPowerSaving(enabled);
  }
  setPowerSaving(touch);
  void prepareOffline(hud.root.querySelector('#offline')!);

  const activeCourse = () => (slalom?.root.visible ? slalom : undefined);

  function syncRendering() {
    const paused = graphicsLost || document.hidden || panel !== null || (touch && portrait.matches);
    audio.setPaused(paused);
    if (paused) engine.stop();
    else engine.start();
  }

  function setPanel(next: Panel) {
    panel = next;
    controls.releaseKeys();
    chase.zoomInput = 0;
    releaseTouch?.();
    const pad = hud.root.querySelector<HTMLElement>('.touch-pad');
    if (pad) pad.inert = !!panel;
    sim.setPaused(!ready || panel !== null);
    hud.panel(
      panel,
      controls.engineRunning,
      world.time.minutes,
      debug.recentFps,
      active,
      sim.getPhysicsState().crashReason,
    );
    map.show(panel === 'map', sim.getInterpolatedState(), activeCourse());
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
          pitchTrim: tourTrim[id][tour],
          onGround: false,
          engineRunning: true,
        }
      : runwaySpawn(runway, id);

    // Start at the steady wind for this spawn, without inheriting the last gust.
    world.setWeather(weather.preset, !tour);
    if (active !== id) {
      // Keep the paused flight intact until the replacement is ready.
      ready = false;
      let next: JsbsimFlightDynamics | undefined;
      try {
        next = await JsbsimFlightDynamics.create(spawn, {
          environment: airfieldEnv,
          model: aircraftModel(id),
        });
        const visual = createAircraftVisual(id, world.time.uniforms, world.landing.enabled);
        visual.setCockpit(chase.cockpit);
        sim.setFdm(next, spawn);
        next = undefined;
        engine.scene.remove(aircraft.root, aircraft.contact);
        aircraft.dispose();
        aircraft = visual;
        engine.scene.add(aircraft.root, aircraft.contact);
        active = id;
        controls.setAircraft(id);
        mountCamera();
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
    audio.reset();
    aircraft.reset();
    chase.reset();
    hud.reset();
    setPanel(graphicsLost ? 'pause' : null);
  }

  function command(action: HudAction) {
    if (!ready || graphicsLost || (panel === 'crash' && action !== 'reset')) return;
    switch (action) {
      case 'sound':
        audio.toggle();
        audio.unlock();
        hud.setVolume(audio.level);
        break;
      case 'engine':
        controls.toggleEngine();
        setPanel(null);
        break;
      case 'lights': {
        const light = world.landing.enabled;
        light.value = !light.value;
        hud.setLandingLights(light.value);
        if (panel) engine.draw();
        break;
      }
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
      case 'map':
        setPanel(panel === 'map' ? null : 'map');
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
      if (panel || !ready || graphicsLost) e.stopImmediatePropagation();
      if (e.repeat || !ready || graphicsLost) return;
      // Keep native menu typeahead (e.g. R for Rüzgârlı dağ) out of the flight shortcuts.
      if (panel && e.target instanceof HTMLSelectElement && e.code !== 'Escape') return;
      if (e.code !== 'KeyK') audio.unlock();
      switch (e.code) {
        case 'KeyK':
          if (!panel) command('sound');
          break;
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
        case 'KeyM':
          command('map');
          break;
        case 'KeyT':
          command('mode');
          break;
        case 'KeyL':
          if (!panel) command('lights');
          break;
        case 'KeyC':
          if (!panel) cycleCamera(e.shiftKey ? -1 : 1);
          break;
        case 'KeyZ':
        case 'KeyX':
          if (!panel) chase.zoomInput = e.code === 'KeyZ' ? -1 : 1;
          break;
        case 'KeyU':
          if (!panel) hud.toggle();
          break;
      }
    },
    true,
  );
  window.addEventListener('keyup', (e) => {
    if (e.code === 'KeyZ' || e.code === 'KeyX') chase.zoomInput = 0;
  });
  window.addEventListener('blur', () => (chase.zoomInput = 0));
  const unlockAudio = () => audio.unlock();
  window.addEventListener('pointerdown', unlockAudio, true);
  window.addEventListener('pointerup', unlockAudio, true);
  document.addEventListener('visibilitychange', () => {
    const state = sim.getPhysicsState();
    if (
      document.hidden &&
      ready &&
      !panel &&
      (!state.onGround || state.throttle > 0 || Math.hypot(state.velocity.x, state.velocity.z) > 1)
    ) {
      setPanel('pause');
    }
    syncRendering();
  });

  const canvas = engine.renderer.domElement;
  function pauseForGraphics() {
    graphicsLost = true;
    if (!panel) setPanel('pause');
    hud.root.inert = true;
    showFailure('Görüntü kesildi. Uçuş duraklatıldı. Görüntü geri gelmezse sayfayı yeniden yükle.');
  }
  canvas.addEventListener('webglcontextlost', pauseForGraphics);
  canvas.addEventListener('webglcontextrestored', () => {
    if (!graphicsLost) return;
    // Three.js has restored its resources. Wait for the pilot before advancing time.
    engine.draw();
    graphicsLost = false;
    hud.root.inert = false;
    startup.hidden = true;
  });
  if (touch) {
    portrait.addEventListener('change', () => {
      if (portrait.matches && !panel && !engine.parked) setPanel('pause');
      else syncRendering();
    });
  }

  engine.onUpdate((ctx) => {
    const state = sim.update(ctx.dt, sampleControls);
    engine.parked =
      state.onGround &&
      state.throttle < 0.01 &&
      Math.hypot(state.velocity.x, state.velocity.z) < 0.5;
    if (state.crashed && panel !== 'crash') setPanel('crash');
    const dt = sim.isPaused() ? 0 : ctx.dt;
    audio.update(state, chase.cockpit, weather);
    hud.setWind(weather.wind);
    updateRain(state, dt);
    aircraft.root.position.copy(state.position);
    const q = state.orientation;
    aircraft.root.quaternion.set(q.x, q.y, q.z, q.w);
    aircraft.update(state, dt, airfieldEnv);
    world.landing.update(aircraft.root, state.altitudeAGL);
    const assisted = controls.mode === 'ASSISTED';
    chase.update(
      state,
      dt,
      active === 'simsek' && !state.onGround && (!assisted || controls.maneuver === 'loop'),
      weather.turbulence,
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
      activeCourse(),
    );
    map.update(state, ctx.elapsed, activeCourse());
  });

  function collectDebugInfo() {
    const s = sim.getInterpolatedState();
    const stats = sim.stats;
    debug.setExtra('FDM', sim.activeFdm.name);
    debug.setExtra('Color', engine.hdrActive ? 'HDR 11/11/10 · ACES · sRGB' : 'ACES · sRGB');
    debug.setExtra('Effects', engine.effects);
    debug.setExtra(
      'Clouds',
      weather.preset === 'clear'
        ? 'Açık'
        : world.clouds.mesh.visible
          ? '3B · ⅓ çözünürlük'
          : 'Hafif',
    );
    debug.setExtra(
      'Wind',
      `${Math.hypot(weather.wind.x, weather.wind.z).toFixed(1)} m/s · Dikey ${weather.wind.y.toFixed(1)} m/s · Türbülans %${Math.round(weather.turbulence * 100)}`,
    );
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

  ready = true;
  progress.value = progress.max;
  if (engine.renderer.getContext().isContextLost()) pauseForGraphics();
  syncRendering();
  // Keep the cover over the empty canvas until the first animation frame.
  requestAnimationFrame(() => {
    if (!graphicsLost) startup.hidden = true;
  });

  if (import.meta.env.DEV) {
    (window as unknown as { __ALTITUDE__: unknown }).__ALTITUDE__ = {
      engine,
      audio,
      sim,
      airfieldEnv,
      world,
      debug,
    };
  }
}

void bootstrap().catch((error: unknown) => {
  console.error(error);
  showFailure(
    progress.value === 0
      ? 'WebGL 2 başlatılamadı. Tarayıcında grafik hızlandırmayı aç veya WebGL 2 destekleyen bir tarayıcı dene.'
      : 'Uçuş yüklenemedi. İnternet bağlantını kontrol edip tekrar dene.',
  );
});
