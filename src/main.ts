import './styles.css';
import { C172_CLEANROOM_MODEL } from '@/aircraft/c172/c172Model';
import { Engine } from '@/core/Engine';
import { SimulationLoop } from '@/core/SimulationLoop';
import { DebugOverlay } from '@/debug/DebugOverlay';
import { createPlaceholderScene } from '@/environment/PlaceholderScene';
import { IdleFlightDynamics, type FlightInitState } from '@/physics/FlightDynamics';
import { JsbsimFlightDynamics } from '@/physics/jsbsim/JsbsimFlightDynamics';
import { M_TO_FT, MPS_TO_FPM, MPS_TO_KT, RAD2DEG } from '@/utils/math';

const INITIAL_SPAWN: FlightInitState = {
  position: { x: 0, y: C172_CLEANROOM_MODEL.staticGroundCgHeightM, z: -20 },
  heading: 0,
  airspeed: 0,
  throttle: 0,
  engineRunning: true,
  onGround: true,
};

function bootstrap(): void {
  const container = document.getElementById('app');
  if (!container) throw new Error('#app bulunamadı');

  const engine = new Engine(container);
  const { aircraftPlaceholder } = createPlaceholderScene(engine.scene);

  // Start rendering immediately while JSBSim WASM compiles and initializes asynchronously.
  const sim = new SimulationLoop(new IdleFlightDynamics(INITIAL_SPAWN));

  // Temporary static view of the runway threshold until ChaseCamera lands in 1.8.
  engine.camera.position.set(-18, 6, 12);
  engine.camera.lookAt(0, 1.5, -40);

  const debug = new DebugOverlay(engine.renderer);

  void JsbsimFlightDynamics.create(INITIAL_SPAWN)
    .then((jsbsimFdm) => {
      sim.setFdm(jsbsimFdm);
    })
    .catch((err: unknown) => {
      debug.setExtra('FDM Error', 'JSBSim yüklenemedi (fallback: idle-stub)');
      console.error('JSBSim FDM başlatılamadı:', err);
    });

  engine.onUpdate((ctx) => {
    const state = sim.update(ctx.dt);
    aircraftPlaceholder.position.set(state.position.x, state.position.y, state.position.z);
    aircraftPlaceholder.quaternion.set(
      state.orientation.x,
      state.orientation.y,
      state.orientation.z,
      state.orientation.w,
    );
  });

  engine.onPostRender((ctx) => {
    const s = sim.getInterpolatedState();
    const stats = sim.stats;
    debug.setExtra('FDM', sim.activeFdm.name);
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
      `${(s.ias * MPS_TO_KT).toFixed(0)} kt · ${(s.altitudeMSL * M_TO_FT).toFixed(0)} ft · ${(s.verticalSpeed * MPS_TO_FPM).toFixed(0)} fpm · AoA ${(s.aoa * RAD2DEG).toFixed(1)}°`,
    );
    debug.setExtra(
      'Engine',
      `${s.rpm.toFixed(0)} RPM · Thr ${(s.throttle * 100).toFixed(0)}% · Fuel ${(s.fuel * 100).toFixed(0)}%`,
    );
    debug.setExtra(
      'Forces',
      `L ${(s.forces.lift * 0.001).toFixed(1)} · D ${(s.forces.drag * 0.001).toFixed(2)} · T ${(s.forces.thrust * 0.001).toFixed(2)} · W ${(s.forces.weight * 0.001).toFixed(1)} kN`,
    );
    debug.update(ctx);
  });

  engine.start();

  if (import.meta.env.DEV) {
    (window as unknown as { __ALTITUDE__: unknown }).__ALTITUDE__ = { engine, sim, debug };
  }
}

bootstrap();
