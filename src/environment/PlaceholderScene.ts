import {
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  LinearMipmapLinearFilter,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  type Scene,
} from 'three';
import { MAIN_RUNWAY } from '@/airports/MainAirport';
import { createRunwayMesh } from '@/airports/RunwayMesh';
import { DEG2RAD } from '@/utils/math';

export interface PlaceholderSceneHandles {
  aircraftPlaceholder: Mesh;
  runwayGroup: Group;
}

function createMeadowGroundTexture(maxAnisotropy: number): CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas context oluşturulamadı');

  ctx.fillStyle = '#4c5834';
  ctx.fillRect(0, 0, size, size);

  // Subtle multi-scale organic meadow patches so ground speed & yaw are visually legible.
  let s = 90210;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 18;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(96, 110, 62, 0.14)' : 'rgba(54, 64, 36, 0.14)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 3500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(122, 134, 82, 0.12)' : 'rgba(38, 45, 25, 0.12)';
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  // 40 km / 500 = 80 m tile repeat across the flat airfield basin.
  tex.repeat.set(500, 500);
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.minFilter = LinearMipmapLinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Flat coastal airfield environment + 1500 m ICAO marked runway for Phase 1.
 * Surrounded by flat meadow until procedural 40x40 km terrain replaces the ground mesh in Phase 2,
 * while `createRunwayMesh(MAIN_RUNWAY)` carries forward into the airport system.
 */
export function createPlaceholderScene(scene: Scene, maxAnisotropy = 8): PlaceholderSceneHandles {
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

  const groundTex = createMeadowGroundTexture(maxAnisotropy);
  const ground = new Mesh(
    new PlaneGeometry(40000, 40000),
    new MeshStandardMaterial({ map: groundTex, roughness: 0.96, metalness: 0.0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const runwayGroup = createRunwayMesh(MAIN_RUNWAY, maxAnisotropy);
  scene.add(runwayGroup);

  // Scale reference: ~C172-sized block (8.3 m long, 11 m span) until the aircraft lands in 1.6.
  const aircraftPlaceholder = new Mesh(
    new BoxGeometry(11, 2.7, 8.3),
    new MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4, metalness: 0.1 }),
  );
  aircraftPlaceholder.position.set(0, 1.38, -25);
  scene.add(aircraftPlaceholder);

  return { aircraftPlaceholder, runwayGroup };
}
