import type { AircraftId } from '@/aircraft/fleet';
import { aircraftModel } from '@/aircraft/c172/c172Model';
import { createAircraftVisual } from '@/aircraft/c172/C172Visual';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { getRunwayThresholdSpawn } from '@/airports/MainAirport';
import { FlightAudio } from '@/audio/FlightAudio';
import { ChaseCamera, type CameraView } from '@/camera/ChaseCamera';
import { FlightControls } from '@/controls/FlightControls';
import { GamepadInput } from '@/controls/GamepadInput';
import { AdaptiveQuality } from '@/core/AdaptiveQuality';
import { Engine } from '@/core/Engine';
import { AUTO_STEPS, QUALITY, SAVING_STEPS } from '@/core/quality';
import { SimulationLoop } from '@/core/SimulationLoop';
import { DebugOverlay } from '@/debug/DebugOverlay';
import { createFlightScene } from '@/environment/FlightScene';
import { SLALOM_START, Slalom } from '@/environment/Slalom';
import { bakeTerrain } from '@/terrain/bakeTerrain';
import { groundProximity } from '@/terrain/groundProximity';
import { createJsbsimSdk } from '@/physics/jsbsim/loadJsbsim';
import type { FlightInitState, FlightState } from '@/physics/FlightDynamics';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { FlightHud, type HudAction, type Panel, type SwitchId } from '@/ui/FlightHud';
import { FlightMap } from '@/ui/FlightMap';
import { focusPrimary, moveFocus } from '@/ui/menuFocus';
import { loadPreferences, savePreferences } from '@/ui/preferences';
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

/** A free stand between the terminal and the taxiway, seen behind the main menu. */
function apronSpawn(id: AircraftId): FlightInitState {
  const { center } = WORLD_RUNWAYS[0];
  return {
    position: { x: 73, y: center.y + aircraftModel(id).staticGroundCgHeightM, z: -146 },
    heading: 1.5 * Math.PI,
    airspeed: 0,
    throttle: 0,
    engineRunning: false,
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
    engine.outputReady,
  ]);
  loading(4, 'Pist ve uçak hazırlanıyor…');
  const preferences = loadPreferences();
  let ready = false;
  let graphicsLost = false;
  const touch = matchMedia('(pointer: coarse)').matches;
  const portrait = matchMedia('(orientation: portrait)');
  const hud = new FlightHud(command, touch);
  const audio = new FlightAudio();
  function applyVolume() {
    hud.setVolume(audio.level);
    preferences.volume = audio.level;
    savePreferences(preferences);
  }
  audio.setVolume(preferences.volume);
  hud.setVolume(audio.level);
  hud.bindVolume((percent) => {
    audio.setVolume(percent);
    applyVolume();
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
  let active: AircraftId = preferences.aircraft;
  let aircraft = createAircraftVisual(active, world.time.uniforms, world.landing.enabled);
  engine.scene.add(aircraft.root, aircraft.contact);
  const fdm = new JsbsimFlightDynamics(
    sdk,
    { environment: airfieldEnv, model: aircraftModel(active) },
    runwaySpawn(home, active),
  );
  const sim = new SimulationLoop(fdm, { environment: airfieldEnv });
  const chase = new ChaseCamera(engine.camera, engine.renderer.domElement, airfieldEnv);
  const controls = new FlightControls();
  controls.setAircraft(active);
  let slalom: Slalom | undefined;
  const debug = new DebugOverlay(engine.renderer);
  let panel: Panel = null;
  /** The panel that settings, help and the map return to. Null returns to the flight. */
  let parent: Panel = null;
  const inMenu = () => panel === 'menu' || parent === 'menu';
  let powerSaving = preferences.powerSaving ?? touch;
  const adaptive = new AdaptiveQuality(0);
  let quality = QUALITY.medium;
  let qualityScale = 1;
  const { weather } = world;
  function sampleControls(dt: number, state: Readonly<FlightState>) {
    weather.update(sim.stats.simTime, state);
    airfieldEnv.setWind(weather.wind);
    return controls.update(dt, state);
  }
  function updateRain(state: Readonly<FlightState>, dt: number) {
    const canopy = active === 'poyraz' || active === 'simsek';
    world.rain.update(state, weather, dt, chase.cockpit, canopy, quality);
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
    aircraft.setCockpit(chase.cockpit && !inMenu());
    hud.setView(chase.view, !panel);
  }
  function cycleCamera(step = 1) {
    chase.cycle(step);
    showView();
  }
  /** Redraw the paused flight after a camera or quality setting changes in the menu. */
  function preview() {
    // The main menu keeps drawing its own view of the apron.
    if (inMenu()) return;
    const state = sim.getInterpolatedState();
    chase.update(state, 0);
    world.follow(state.position, engine.camera, quality, 0);
    updateRain(state, 0);
    engine.draw();
  }
  hud.bindCamera(
    (view: CameraView) => {
      chase.setView(view);
      showView();
      preview();
    },
    (degrees) => {
      chase.setFov(degrees);
      preferences.fov = degrees;
      savePreferences(preferences);
      preview();
    },
  );
  chase.setFov(preferences.fov);
  hud.setFov(preferences.fov);
  function applySwitches() {
    for (const id of ['assisted', 'minimap', 'hints', 'invertPad'] as const)
      hud.setSwitch(id, preferences[id]);
  }
  function setSwitch(id: SwitchId, on: boolean) {
    if (id === 'assisted' && on !== (controls.mode === 'ASSISTED')) controls.toggleMode();
    preferences[id] = on;
    savePreferences(preferences);
    applySwitches();
  }
  hud.bindSwitches(setSwitch);
  setSwitch('assisted', preferences.assisted);
  const releaseTouch = touch ? attachTouchControls(hud.root, controls, () => cycleCamera()) : null;
  /** Null when the pilot has fixed a level. Power saving always adapts, within its own range. */
  const qualitySteps = () =>
    powerSaving ? SAVING_STEPS : preferences.quality === 'auto' ? AUTO_STEPS : null;
  function applyQuality() {
    const [id, scale] = qualitySteps()?.[adaptive.step] ?? [
      preferences.quality as keyof typeof QUALITY,
      1,
    ];
    quality = QUALITY[id];
    qualityScale = scale;
    world.setQuality(quality);
    engine.setQuality(quality, scale, powerSaving);
    hud.setQuality(preferences.quality, quality.label, scale, powerSaving);
  }
  function chooseQuality() {
    adaptive.reset((qualitySteps()?.length ?? 1) - 1);
    applyQuality();
  }
  chooseQuality();
  hud.bindQuality((choice) => {
    preferences.quality = choice;
    savePreferences(preferences);
    chooseQuality();
    preview();
  });
  void prepareOffline(hud.root.querySelector('#offline')!);

  const activeCourse = () => (slalom?.root.visible ? slalom : undefined);

  function syncRendering() {
    const hidden = graphicsLost || document.hidden || (touch && portrait.matches);
    audio.setPaused(hidden || panel !== null);
    // The apron behind the main menu stays alive. Every other panel freezes the picture.
    if (hidden || (panel !== null && (panel === 'map' || !inMenu()))) engine.stop();
    else engine.start();
  }

  function setPanel(next: Panel) {
    panel = next;
    // Resuming or starting a flight may still build shaders and plant trees.
    adaptive.settle(2);
    hud.root.classList.toggle('menu', inMenu());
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
      parent !== null,
    );
    map.show(panel === 'map', sim.getInterpolatedState(), activeCourse());
    syncRendering();
  }

  /** Open a panel over the flight, the pause screen or the main menu. */
  function openPanel(next: Panel) {
    if (panel === 'pause' || panel === 'menu') parent = panel;
    else if (!panel) parent = null;
    setPanel(next);
  }

  function closePanel() {
    if (panel === 'menu') return;
    const next = parent;
    parent = null;
    setPanel(next);
  }

  let terrainWarning = false;
  let nextTerrainCheck = 0;

  // Only the latest request may replace the aircraft. An older one arriving late is dropped.
  let request = 0;

  /** Build the model and its flight dynamics, then swap both in one step. */
  async function replaceAircraft(id: AircraftId, spawn: FlightInitState): Promise<boolean> {
    const current = ++request;
    let next: JsbsimFlightDynamics | undefined;
    try {
      next = await JsbsimFlightDynamics.create(spawn, {
        environment: airfieldEnv,
        model: aircraftModel(id),
      });
      if (current !== request) return false;
      const visual = createAircraftVisual(id, world.time.uniforms, world.landing.enabled);
      visual.setCockpit(chase.cockpit && !inMenu());
      sim.setFdm(next, spawn);
      next = undefined;
      engine.scene.remove(aircraft.root, aircraft.contact);
      aircraft.dispose();
      aircraft = visual;
      engine.scene.add(aircraft.root, aircraft.contact);
      active = id;
      controls.setAircraft(id);
      mountCamera();
      preferences.aircraft = id;
      savePreferences(preferences);
      return true;
    } catch (error) {
      console.error(error);
      if (current === request) hud.showAircraftError();
      return false;
    } finally {
      next?.dispose();
    }
  }

  hud.onSelect = (id) => {
    if (panel !== 'menu') return;
    if (id === active) request++;
    else void replaceAircraft(id, apronSpawn(id));
  };

  function enterMenu() {
    request++;
    if (slalom) slalom.root.visible = false;
    home = 0;
    const spawn = apronSpawn(active);
    world.setWeather(weather.preset, true);
    sim.reset(spawn);
    controls.reset(spawn);
    audio.reset();
    aircraft.reset();
    chase.reset();
    hud.reset();
    parent = null;
    setPanel('menu');
    aircraft.setCockpit(false);
  }

  async function startAt(runway: number, tour?: keyof typeof tours) {
    const id = panel === 'pause' || panel === 'menu' ? hud.selectedAircraft : active;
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
      const replaced = await replaceAircraft(id, spawn);
      ready = true;
      if (!replaced) return;
    } else {
      request++;
      sim.reset(spawn);
    }
    terrainWarning = false;
    nextTerrainCheck = 0;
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
    parent = null;
    setPanel(graphicsLost ? 'pause' : null);
    aircraft.setCockpit(chase.cockpit);
  }

  function command(action: HudAction) {
    if (!ready || graphicsLost) return;
    if (panel === 'crash' && action !== 'reset' && action !== 'menu') return;
    switch (action) {
      case 'sound':
        audio.toggle();
        audio.unlock();
        applyVolume();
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
        powerSaving = !powerSaving;
        preferences.powerSaving = powerSaving;
        savePreferences(preferences);
        chooseQuality();
        preview();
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
      case 'start':
        void startAt(0);
        break;
      case 'menu':
        enterMenu();
        break;
      case 'reset':
        if (!inMenu()) void startAt(home);
        break;
      case 'mode':
        if (!panel) setSwitch('assisted', controls.mode !== 'ASSISTED');
        break;
      case 'pause':
        if (panel) closePanel();
        else openPanel('pause');
        break;
      case 'map':
      case 'help':
      case 'settings':
        if (panel === action) closePanel();
        else openPanel(action);
        break;
      case 'resume':
        closePanel();
        break;
    }
  }

  // Capture before the pilot listeners so paused inputs cannot change flap/ignition state.
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (panel || !ready || graphicsLost) e.stopImmediatePropagation();
      if (!e.repeat) hud.setDevice(touch ? 'touch' : 'keys');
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
    syncRendering();
  });
  if (touch) {
    portrait.addEventListener('change', () => {
      if (portrait.matches && !panel && !engine.parked) setPanel('pause');
      else syncRendering();
    });
  }

  const pad = new GamepadInput({
    controls,
    mode: () => {
      if (!ready || graphicsLost || document.hidden || (touch && portrait.matches)) return 'off';
      return panel === 'map' ? 'map' : panel ? 'menu' : 'flight';
    },
    inverted: () => preferences.invertPad,
    look: (right, down) => chase.look(right * 2.2, down * 1.6),
    command: (name) => {
      audio.unlock();
      if (name === 'camera') cycleCamera();
      else if (name === 'centre') chase.recentre();
      else if (name === 'engine') controls.toggleEngine();
      else if (name === 'back') command('resume');
      else command(name);
    },
    moveFocus: (direction) => {
      const dialog = hud.root.querySelector<HTMLElement>('.veil section')!;
      hud.setDevice('pad');
      moveFocus(dialog, direction);
    },
    activate: () => {
      audio.unlock();
      const { activeElement } = document;
      const dialog = hud.root.querySelector<HTMLElement>('.veil section')!;
      if (!dialog.contains(activeElement) || activeElement === dialog) focusPrimary(dialog);
      else if (activeElement instanceof HTMLButtonElement) activeElement.click();
    },
    moveMap: (right, down, zoom) => map.steer(right, down, zoom * 1.6),
    connected: (present) => {
      hud.setDevice(present ? 'pad' : touch ? 'touch' : 'keys');
      // Do not let the aircraft fly on alone when the batteries die.
      if (!present && !panel) command('pause');
    },
  });
  pad.listen();

  engine.onUpdate((ctx) => {
    // A parked aircraft draws at half rate, which says nothing about the next flight.
    const limited = ctx.targetFps < 60 && !powerSaving;
    if (limited) adaptive.settle();
    else if (qualitySteps() && adaptive.sample(ctx.frameDt, ctx.targetFps)) applyQuality();
    const state = sim.update(ctx.dt, sampleControls);
    engine.parked =
      state.onGround &&
      state.throttle < 0.01 &&
      Math.hypot(state.velocity.x, state.velocity.z) < 0.5;
    if (state.crashed && panel !== 'crash') setPanel('crash');
    const menu = inMenu();
    const dt = sim.isPaused() ? 0 : ctx.dt;
    audio.update(state, chase.cockpit, weather);
    hud.setWind(weather.wind);
    updateRain(state, menu ? ctx.dt : dt);
    aircraft.root.position.copy(state.position);
    const q = state.orientation;
    aircraft.root.quaternion.set(q.x, q.y, q.z, q.w);
    aircraft.update(state, dt, airfieldEnv);
    world.landing.update(aircraft.root, state.altitudeAGL);
    if (menu) {
      chase.showcase(state, ctx.elapsed);
      world.follow(state.position, engine.camera, quality, ctx.dt);
      return;
    }
    const assisted = controls.mode === 'ASSISTED';
    chase.update(
      state,
      dt,
      active === 'simsek' && !state.onGround && (!assisted || controls.maneuver === 'loop'),
      weather.turbulence,
    );
    world.follow(state.position, engine.camera, quality, dt);
    if (slalom?.root.visible && !panel) {
      slalom.update(state.position, sim.stats.simTime);
      if (!slalom.target) controls.allowManeuvers = true;
    }
    if (ctx.elapsed >= nextTerrainCheck) {
      nextTerrainCheck = ctx.elapsed + 0.2;
      const closing = groundProximity(state, airfieldEnv);
      // Hold the warning for a moment so that it never flickers.
      if (closing && !terrainWarning) nextTerrainCheck = ctx.elapsed + 1;
      terrainWarning = closing;
    }
    hud.update(
      state,
      assisted,
      controls.pitchTrim,
      sim.stats.simTime,
      controls.maneuverStatus(state),
      activeCourse(),
      terrainWarning,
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
      'Quality',
      `${qualitySteps() ? 'Otomatik · ' : ''}${quality.label} · %${Math.round(qualityScale * 100)} çözünürlük`,
    );
    debug.setExtra(
      'Clouds',
      weather.preset === 'clear'
        ? 'Açık'
        : world.clouds.mesh.visible
          ? `3B · 1/${world.clouds.divisor} çözünürlük`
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
  // A bookmark ending in #pist skips the menu and opens on the runway.
  if (location.hash !== '#pist') enterMenu();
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
      adaptive,
      QUALITY,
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
