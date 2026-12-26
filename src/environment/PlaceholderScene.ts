import {
  BoxGeometry,
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  type Scene,
} from 'three';
import { DEG2RAD } from '@/utils/math';

export interface PlaceholderSceneHandles {
  aircraftPlaceholder: Mesh;
}

/**
 * TEMPORARY placeholder environment for steps 1.1–1.5.
 * Replaced by terrain (Phase 2), aircraft (1.6) and atmosphere (Phase 3).
 */
export function createPlaceholderScene(scene: Scene): PlaceholderSceneHandles {
  const skyColor = new Color(0x9fb8d3);
  scene.background = skyColor;
  scene.fog = new Fog(skyColor, 2000, 25000);

  scene.add(new HemisphereLight(0xbdd3ee, 0x4a4632, 0.9));

  // Late-afternoon sun: low elevation, from the west-southwest.
  const sun = new DirectionalLight(0xffe2c0, 3.0);
  const elev = 18 * DEG2RAD;
  const azim = 250 * DEG2RAD;
  sun.position
    .set(Math.cos(elev) * Math.sin(azim), Math.sin(elev), Math.cos(elev) * Math.cos(azim))
    .multiplyScalar(1000);
  scene.add(sun);

  const ground = new Mesh(
    new PlaneGeometry(40000, 40000),
    new MeshStandardMaterial({ color: 0x4f5a34, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // 1500 m x 30 m runway along -Z (heading north).
  const runway = new Mesh(
    new PlaneGeometry(30, 1500),
    new MeshStandardMaterial({ color: 0x2b2c2e, roughness: 0.85 }),
  );
  runway.rotation.x = -Math.PI / 2;
  runway.position.set(0, 0.02, -750);
  scene.add(runway);

  // Scale reference: ~C172-sized block (8.3 m long, 11 m span) until the aircraft lands in 1.6.
  const aircraftPlaceholder = new Mesh(
    new BoxGeometry(11, 2.7, 8.3),
    new MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4, metalness: 0.1 }),
  );
  aircraftPlaceholder.position.set(0, 1.35, -20);
  scene.add(aircraftPlaceholder);

  return { aircraftPlaceholder };
}
