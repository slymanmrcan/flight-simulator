import './styles.css';
import { Engine } from '@/core/Engine';
import { DebugOverlay } from '@/debug/DebugOverlay';
import { createPlaceholderScene } from '@/environment/PlaceholderScene';

function bootstrap(): void {
  const container = document.getElementById('app');
  if (!container) throw new Error('#app bulunamadı');

  const engine = new Engine(container);
  createPlaceholderScene(engine.scene);

  // Temporary static view of the runway threshold.
  engine.camera.position.set(-18, 6, 12);
  engine.camera.lookAt(0, 1.5, -40);

  const debug = new DebugOverlay(engine.renderer);
  engine.onPostRender((ctx) => debug.update(ctx));

  engine.start();

  if (import.meta.env.DEV) {
    (window as unknown as { __ALTITUDE__: unknown }).__ALTITUDE__ = { engine, debug };
  }
}

bootstrap();
