import {
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Object3D,
  type MeshLambertMaterial,
} from 'three';
import { createBatch, cube, type Point } from '@/terrain/meshBatch';
import { sample, type Obstacle, type TerrainData } from '@/terrain/terrainData';
import type { Vec3 } from '@/utils/math';

const HUB_M = 74;
const BLADE_M = 35;

// Crests with a clear run of wind: the north island, the hills above the lake and the south coast.
const TURBINES = [
  [-2980, -7440],
  [-2100, -7120],
  [-2020, -6320],
  [-2420, -6000],
  [6900, -1640],
  [6020, -440],
  [7700, -1000],
  [8500, -280],
  [2800, 9820],
  [3200, 10300],
  [2640, 11260],
  [2880, 11820],
  [4960, 11580],
  [4720, 11980],
  [5600, 12700],
  [6000, 12860],
] as const;

/** Elliptical cruising tracks over deep water: centre, radii and seconds per lap. */
export const BOAT_TRACKS = [
  { x: -1900, z: -2500, rx: 750, rz: 900, lap: 900 },
  { x: -1500, z: 600, rx: 420, rz: 1900, lap: 1300 },
  { x: -3600, z: 2200, rx: 900, rz: 700, lap: 1000 },
  { x: 100, z: -3100, rx: 500, rz: 330, lap: 620 },
  { x: -4300, z: -3000, rx: 600, rz: 1000, lap: 1150 },
  { x: -3200, z: 8800, rx: 420, rz: 1500, lap: 1200 },
];

type Batch = ReturnType<typeof createBatch>;

/** A small wooden boat with its bow along +X before turning. */
function boat(b: Batch, x: number, z: number, angle: number, length: number, color: number) {
  const start = b.mark();
  const beam = length * 0.15;
  const outline = (y: number, scale: number): Point[] => [
    [x - length * 0.46, y, z - beam * 0.75 * scale],
    [x - length * 0.46, y, z + beam * 0.75 * scale],
    [x + length * 0.12, y, z + beam * scale],
    [x + length * 0.54 * (0.84 + scale * 0.16), y + 0.05 * length * scale, z],
    [x + length * 0.12, y, z - beam * scale],
  ];
  const deck = outline(length * 0.09, 1);
  const keel = outline(-0.4, 0.55);
  for (let i = 0; i < 5; i++) {
    const j = (i + 1) % 5;
    b.face(color, deck[i], keel[i], keel[j], deck[j]);
  }
  b.face(0xb98d5b, deck[0], deck[1], deck[2], deck[4]);
  b.face(0xb98d5b, deck[4], deck[2], deck[3]);
  b.box(0xf1ece0, x - length * 0.14, length * 0.16, z, length * 0.3, length * 0.14, beam * 1.1);
  b.box(0x476776, x - length * 0.14, length * 0.17, z, length * 0.31, length * 0.05, beam * 1.12);
  if (length > 11) {
    b.cylinder(0x8d6b47, x + length * 0.14, length * 0.52, z, length * 0.9, 0.13, 0.07, 6);
    b.box(0xeee7d8, x - length * 0.08, length * 0.3, z, length * 0.42, 0.35, 0.35);
  }
  b.turn(start, x, z, angle);
}

/** Two working piers and a rubble breakwater on the bay below the town. */
function harbour(b: Batch) {
  const colors = [0xe9e4d8, 0x2f6d93, 0xe9e4d8, 0xa43d2c, 0x3d7a6a];
  for (const [x, shore] of [
    [690, -2262],
    [840, -2328],
  ]) {
    b.box(0x9b958a, x, 0.9, shore - 42, 5, 1.1, 100);
    for (let z = shore; z > shore - 92; z -= 15) {
      for (const side of [-1.9, 1.9]) b.cylinder(0x6f6a60, x + side, -5, z, 12, 0.4, 0.4, 6);
    }
    for (let i = 0; i < 12; i++) {
      const side = i % 2 ? 1 : -1;
      const length = 8 + ((i * 7) % 5) * 1.6;
      const berth = x + side * (3.4 + length * 0.55);
      boat(b, berth, shore - 24 - i * 5.2, side > 0 ? 0 : Math.PI, length, colors[i % 5]);
    }
  }
  // A curved rubble mound shelters the piers from the open bay. Loose boulders
  // along both faces hide the straight core underneath.
  const ring = (t: number, radius: number): [number, number] => [
    790 + (190 + radius) * Math.cos(t * 1.75),
    -2375 - (150 + radius) * Math.sin(t * 1.75),
  ];
  const core = (t: number, side: number, y: number): Point => {
    const [x, z] = ring(t, side);
    return [x, y, z];
  };
  for (let i = 0; i < 40; i++) {
    const t = i / 40;
    const u = (i + 1) / 40;
    b.face(0x928c81, core(t, 3, 2.3), core(u, 3, 2.3), core(u, -3, 2.3), core(t, -3, 2.3));
    b.face(0x77726a, core(t, 11, -7), core(u, 11, -7), core(u, 3, 2.3), core(t, 3, 2.3));
    b.face(0x77726a, core(u, -11, -7), core(t, -11, -7), core(t, -3, 2.3), core(u, -3, 2.3));
  }
  for (let i = 0; i < 260; i++) {
    const [x, z] = ring(i / 259, (i % 2 ? 1 : -1) * (3.2 + ((i * 37) % 11) * 0.26));
    const size = 1.7 + ((i * 53) % 13) * 0.11;
    const start = b.mark();
    b.solid(cube, i % 3 ? 0x8b857b : 0x6d6961, x, 1.2 - ((i * 37) % 11) * 0.1, z, size, size, size);
    b.turn(start, x, z, i * 1.3);
  }
}

export function createLandmarks(data: TerrainData, material: MeshLambertMaterial) {
  const root = new Group();
  root.name = 'Landmarks';
  const obstacles: Obstacle[] = [];

  const coast = createBatch();
  harbour(coast);
  root.add(coast.mesh('Harbour', material));

  const towers = createBatch();
  const hubs = TURBINES.map(([x, z]) => {
    const y = sample(data.heights, x, z);
    towers.cylinder(0xe9ebea, x, y + HUB_M / 2 - 2, z, HUB_M + 4, 2.1, 1.2, 14);
    towers.cylinder(0x9a958b, x, y + 0.2, z, 1.6, 5, 5, 14);
    obstacles.push({ x, z, radius: 2.4, top: y + HUB_M + 2 });
    return { x, y: y + HUB_M, z };
  });
  root.add(towers.mesh('Wind turbines', material));

  const blades = createBatch();
  for (let i = 0; i < 3; i++) {
    // A flattened cone tapers from the root to the tip.
    const blade = new CylinderGeometry(0.28, 1.25, BLADE_M, 6)
      .scale(1, 1, 0.3)
      .translate(0, BLADE_M / 2 + 1, 0)
      .rotateZ((i * Math.PI * 2) / 3);
    blades.solid(blade, 0xf1f3f2, 0, 0, -3.4);
  }
  blades.solid(cube, 0xdfe2e1, 0, 0, 0.4, 2.5, 2.6, 7.6);
  const rotors = new InstancedMesh(blades.mesh('', material).geometry, material, hubs.length);
  rotors.name = 'Rotors';
  rotors.frustumCulled = false;

  const fleet = createBatch();
  boat(fleet, 0, 0, 0, 24, 0xf0ece2);
  // Foam tapers off behind the stern and along both arms of the bow wave.
  fleet.face(0xb9d0d6, [-10, 0.35, 1.3], [-10, 0.35, -1.3], [-38, 0.25, 0]);
  fleet.face(0xa9c4cc, [-6, 0.35, 3], [-9, 0.35, 2.2], [-58, 0.25, 12]);
  fleet.face(0xa9c4cc, [-9, 0.35, -2.2], [-6, 0.35, -3], [-58, 0.25, -12]);
  const boats = new InstancedMesh(fleet.mesh('', material).geometry, material, BOAT_TRACKS.length);
  boats.name = 'Boats';
  boats.frustumCulled = false;
  root.add(rotors, boats);

  const pose = new Object3D();
  const matrix = new Matrix4();
  let seconds = 0;
  function animate(dt: number, wind: Readonly<Vec3>) {
    seconds += dt;
    const speed = Math.hypot(wind.x, wind.z);
    // Rotors face upwind. In calm weather a light north-westerly keeps them turning.
    const yaw = speed > 0.5 ? Math.atan2(wind.x, wind.z) : 0.7;
    hubs.forEach((hub, i) => {
      pose.position.copy(hub);
      pose.rotation.set(0, yaw, seconds * 1.15 + i * 1.9, 'YXZ');
      pose.updateMatrix();
      rotors.setMatrixAt(i, pose.matrix);
    });
    rotors.instanceMatrix.needsUpdate = true;
    BOAT_TRACKS.forEach(({ x, z, rx, rz, lap }, i) => {
      const t = (seconds / lap) * Math.PI * 2 + i * 2.1;
      pose.position.set(
        x + rx * Math.cos(t),
        0.12 * Math.sin(seconds * 1.1 + i),
        z + rz * Math.sin(t),
      );
      const heading = Math.atan2(rz * Math.cos(t), -rx * Math.sin(t));
      pose.rotation.set(0, -heading, 0.015 * Math.sin(seconds * 0.9 + i), 'YXZ');
      pose.updateMatrix();
      boats.setMatrixAt(i, matrix.copy(pose.matrix));
    });
    boats.instanceMatrix.needsUpdate = true;
  }
  animate(0, { x: 0, y: 0, z: 0 });
  return { root, obstacles, animate };
}
