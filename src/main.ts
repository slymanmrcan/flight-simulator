import './styles.css';
import { Engine } from '@/core/Engine';
import { SimulationLoop } from '@/core/SimulationLoop';
import { DebugOverlay } from '@/debug/DebugOverlay';
import { createPlaceholderScene } from '@/environment/PlaceholderScene';
import { IdleFlightDynamics } from '@/physics/FlightDynamics';
import { createJsbsimSdk } from '@/physics/jsbsim/loadJsbsim';
import { M_TO_FT, MPS_TO_KT, RAD2DEG } from '@/utils/math';

function bootstrap(): void {
  const container = document.getElementById('app');
  if (!container) throw new Error('#app bulunamadı');

  const engine = new Engine(container);
  const { aircraftPlaceholder } = createPlaceholderScene(engine.scene);

  const fdm = new IdleFlightDynamics({
    position: { x: 0, y: 1.35, z: -20 },
    heading: 0,
    airspeed: 0,
    engineRunning: true,
  });
  const sim = new SimulationLoop(fdm);

  // Temporary static view of the runway threshold until ChaseCamera lands in 1.8.
  engine.camera.position.set(-18, 6, 12);
  engine.camera.lookAt(0, 1.5, -40);

  const debug = new DebugOverlay(engine.renderer);
  debug.setExtra('JSBSim', 'loading...');

  // Verify JSBSim WASM streaming load in browser; Step 1.4 wires this SDK into JsbsimFlightDynamics.
  void createJsbsimSdk()
    .then((sdk) => {
      debug.setExtra('JSBSim', 'wasm ready');
      sdk.destroy();
    })
    .catch((err: unknown) => {
      debug.setExtra('JSBSim', 'load failed');
      console.error('JSBSim WASM yüklenemedi:', err);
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
      `${(s.ias * MPS_TO_KT).toFixed(0)} kt · ${(s.altitudeMSL * M_TO_FT).toFixed(0)} ft · AoA ${(s.aoa * RAD2DEG).toFixed(1)}°`,
    );
    debug.update(ctx);
  });

  engine.start();

  if (import.meta.env.DEV) {
    (window as unknown as { __ALTITUDE__: unknown }).__ALTITUDE__ = { engine, sim, debug };
  }
}

bootstrap();
