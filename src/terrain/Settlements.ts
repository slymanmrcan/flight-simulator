import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DataTexture,
  Float32BufferAttribute,
  Group,
  LinearMipmapLinearFilter,
  Mesh,
  MeshLambertMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { sample, type Obstacle, type TerrainData } from '@/terrain/terrainData';
import type { Vec3 } from '@/utils/math';

type Point = [x: number, y: number, z: number];
type Site = [x: number, z: number];
type Pad = [left: number, north: number, right: number, south: number];
const ivory = 0xe5dfcc;
const red = 0xc13f24;
const steel = 0x404c53;
const glass = 0x476776;
const cube = new BoxGeometry();

// A single repeating storey avoids thousands of subpixel window quads in the distance.
function facade(daylight: { value: number }) {
  const pixels = new Uint8Array(64 * 32 * 4).fill(255);
  for (let y = 9; y <= 24; y++) {
    for (let x = 0; x < 64; x++) {
      const u = x % 32;
      if (u < 8 || u > 23) continue;
      const frame = u < 11 || u > 20 || u === 15 || y === 9 || y === 20 || y === 24;
      const shade = frame ? 56 : 79 + y;
      // The unused alpha channel masks warm windows after dusk.
      pixels.set([shade, shade + 24, shade + 43, frame || x > 31 ? 255 : 0], 4 * (y * 64 + x));
    }
  }
  const map = new DataTexture(pixels, 64, 32);
  map.wrapT = RepeatWrapping;
  map.colorSpace = SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.needsUpdate = true;
  const material = new MeshLambertMaterial({ map, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.daylight = daylight;
    shader.fragmentShader =
      'uniform float daylight;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
       totalEmissiveRadiance += vec3(1.5,.73,.24)*(1.-diffuseColor.a)*(1.-daylight);
       diffuseColor.a=1.;`,
      );
  };
  return material;
}

// One indexed mesh per locality so the renderer can cull whole neighbourhoods.
function batch() {
  const positions: number[] = [];
  const colors: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  const tint = new Color();

  function face(color: number, a: Point, b: Point, c: Point, d?: Point) {
    const i = positions.length / 3;
    positions.push(...a, ...b, ...c);
    indices.push(i, i + 1, i + 2);
    if (d) {
      positions.push(...d);
      indices.push(i, i + 2, i + 3);
    }
    tint.setHex(color);
    for (let j = 0; j < (d ? 4 : 3); j++) colors.push(tint.r, tint.g, tint.b);
  }

  function solid(
    g: BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
  ) {
    const offset = positions.length / 3;
    const p = g.getAttribute('position');
    tint.setHex(color);
    for (let i = 0; i < p.count; i++) {
      positions.push(x + w * p.getX(i), y + h * p.getY(i), z + d * p.getZ(i));
      colors.push(tint.r, tint.g, tint.b);
    }
    for (const i of g.index!.array) indices.push(offset + i);
  }

  function box(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    floors = 0,
  ) {
    if (floors) {
      // Leave the neutral corner texel for roofs and chimneys. One storey is below ground.
      while (uv.length < (positions.length / 3) * 2) uv.push(0, 0);
      const faceUV = cube.getAttribute('uv');
      for (let i = 0; i < faceUV.count; i++) uv.push(faceUV.getX(i), faceUV.getY(i) * (floors + 1));
    }
    solid(cube, color, x, y, z, w, h, d);
  }

  function cylinder(
    color: number,
    x: number,
    y: number,
    z: number,
    h: number,
    base: number,
    top = base,
    sides = 12,
  ) {
    solid(new CylinderGeometry(top, base, h, sides), color, x, y, z);
  }

  // Pitched roof with the ridge along X.
  function roof(
    color: number,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    rise: number,
  ) {
    const a: Point = [x - w / 2, y, z - d / 2];
    const b: Point = [x - w / 2, y, z + d / 2];
    const c: Point = [x + w / 2, y, z + d / 2];
    const e: Point = [x + w / 2, y, z - d / 2];
    const l: Point = [a[0], y + rise, z];
    const r: Point = [c[0], y + rise, z];
    face(color, a, l, r, e);
    face(color, l, b, c, r);
    face(color, a, b, l);
    face(color, c, e, r);
  }

  function mesh(name: string, material: MeshLambertMaterial, castShadow = true) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    if (uv.length) {
      while (uv.length < (positions.length / 3) * 2) uv.push(0, 0);
      geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const result = new Mesh(geometry, material);
    result.castShadow = castShadow;
    result.receiveShadow = true;
    result.name = name;
    return result;
  }
  return { face, solid, box, cylinder, roof, mesh };
}

// Local apron coordinates relative to the main threshold or the shorter runways' centres.
const aprons = WORLD_RUNWAYS.map((rwy, i) => {
  const main = i === 0;
  const pads: Pad[] = main
    ? [
        [48, -255, 120, -65],
        [15, -88, 48, -74],
        [15, -246, 48, -232],
      ]
    : [
        [34, -38, 69, 38],
        [rwy.widthM / 2, -6, 34, 6],
      ];
  const cos = Math.cos(rwy.headingRad);
  const sin = Math.sin(rwy.headingRad);
  const offset = main ? rwy.lengthM / 2 : 0;
  const x = rwy.center.x - offset * sin;
  const z = rwy.center.z + offset * cos;
  return { main, pads, cos, sin, x, z, rwy };
});

export function isApron(x: number, z: number): boolean {
  for (const a of aprons) {
    const dx = x - a.x;
    const dz = z - a.z;
    const u = dx * a.cos + dz * a.sin;
    const v = dz * a.cos - dx * a.sin;
    for (const [left, north, right, south] of a.pads) {
      if (u >= left && u <= right && v >= north && v <= south) return true;
    }
  }
  return false;
}

function airfield(
  a: (typeof aprons)[number],
  material: MeshLambertMaterial,
  obstacles: Obstacle[],
) {
  const { main, rwy } = a;
  const b = batch();
  const { box, cylinder } = b;
  function obstacle(x: number, z: number, radius: number, height: number) {
    obstacles.push({
      x: a.x + x * a.cos - z * a.sin,
      z: a.z + x * a.sin + z * a.cos,
      top: rwy.center.y + height,
      radius,
    });
  }

  for (const [l, n, r, s] of a.pads) {
    b.face(0x656566, [l, 0.028, n], [l, 0.028, s], [r, 0.028, s], [r, 0.028, n]);
  }
  // Keep only the footprint darkening in the fixed apron mesh as the sun moves.
  function shade(x: number, z: number, w: number, d: number) {
    const u = w / 2 + 1.2;
    const v = d / 2 + 1.2;
    b.face(
      0x3c4149,
      [x - u, 0.038, z - v],
      [x - u, 0.038, z + v],
      [x + u, 0.038, z + v],
      [x + u, 0.038, z - v],
    );
  }
  const taxi = 0xe9b849;
  for (const [l, n, , s] of a.pads.slice(1)) {
    const turn = main ? 60 : 46;
    box(taxi, (l + turn) / 2, 0.046, (n + s) / 2, turn - l, 0.01, 0.24);
  }
  if (main) {
    box(taxi, 60, 0.046, -160, 0.24, 0.01, 158);
    for (const z of [-106, -129, -152, -186, -228]) {
      box(taxi, 72, 0.046, z, 24, 0.01, 0.16);
      box(taxi, 84, 0.046, z, 0.18, 0.01, 3.5);
    }
    for (let x = 49; x < 119; x += 9) box(0x555453, x, 0.032, -160, 0.1, 0.005, 190);
    for (let z = -249; z < -70; z += 9) box(0x555453, 84, 0.032, z, 72, 0.005, 0.1);
  }

  // Corrugated metal hangars, folding doors and a continuous clerestory.
  const hx = main ? 108 : 59;
  for (const z of main ? [-228, -186] : [-19]) {
    if (main) shade(hx, z, 22, 30);
    box(0xbdbeba, hx, 4, z, 22, 8, 30);
    box(steel, hx, 7.9, z, 23, 0.45, 31);
    b.roof(0x7a8283, hx, 8.1, z, 23, 31, 3.1);
    box(steel, hx - 11, 3.45, z, 0.18, 6.9, 26);
    for (let i = -2; i <= 2; i++) {
      const dz = z + i * 5;
      box(i % 2 ? 0x97a3a5 : 0x899799, hx - 11.1, 3.35, dz, 0.1, 6.7, 4.86);
      box(glass, hx - 11.2, 5.4, dz, 0.12, 0.77, 4.3);
    }
    box(steel, hx, 1.2, z, 22.07, 2.4, 30.07);
    for (let i = -10; i <= 10; i += 5) box(steel, hx + i, 4, z, 0.17, 8, 30.2);
    for (const dz of [-7, 7]) obstacle(hx, z + dz, 13, 11.2);
  }

  if (main) {
    // Low glazed terminal and the observation cab directly beside it.
    shade(106, -143, 26, 45);
    box(ivory, 108, 3, -143, 20, 6, 42);
    box(glass, 108, 3.2, -143, 20.2, 4.5, 42.2);
    for (let i = -21; i <= 21; i += 3) box(ivory, 97.8, 3, -143 + i, 0.5, 6, 0.35);
    for (let i = -9; i <= 9; i += 3) box(ivory, 108 + i, 3, -122, 0.35, 6, 0.5);
    box(steel, 108, 3.8, -143, 20.4, 0.2, 42.4);
    box(steel, 106, 6, -143, 26, 0.5, 45);
    box(ivory, 106, 6.4, -143, 26.2, 0.44, 45.2);
    box(red, 106, 5.6, -143, 25.3, 0.4, 44.3);
    for (const z of [-153, -133]) obstacle(106, z, 15, 6.62);
    const x = 105,
      z = -110;
    shade(x, z, 6, 6);
    box(0x3c4149, 55, 0.035, z + 28, 12, 0.009, 12);
    box(ivory, x, 7.5, z, 6, 15, 6);
    box(glass, x - 3, 7.7, z, 0.15, 13, 1.7);
    for (let i = 3; i < 14; i += 2.7) box(steel, x - 3, i, z, 0.17, 0.18, 1.75);
    box(steel, x, 1.45, z + 3.03, 1.7, 2.9, 0.08);
    box(ivory, x, 3, z + 3.4, 2.6, 0.24, 1.1);
    box(steel, x, 0.43, z, 6.25, 0.86, 6.25);
    for (const y of [2, 12.7, 14]) box(red, x, y, z, 6.1, 0.64, 6.1);
    cylinder(ivory, x, 16, z, 3, 4.1, 6.2, 8);
    cylinder(steel, x, 17.6, z, 0.45, 6.4, 6.4, 8);
    cylinder(0x527b92, x, 19.35, z, 3.1, 5, 5.8, 8);
    cylinder(steel, x, 18.4, z, 0.16, 5.25, 5.25, 8);
    for (let j = 0; j < 8; j++) {
      const t = (j * Math.PI) / 4;
      const post = new CylinderGeometry(0.12, 0.12, 3.3, 6).rotateX(0.25).rotateY(t);
      b.solid(post, ivory, x + Math.sin(t) * 5.45, 19.35, z + Math.cos(t) * 5.45);
    }
    cylinder(ivory, x, 21.2, z, 0.74, 6.55, 6.55, 8);
    cylinder(steel, x, 21.8, z, 0.5, 6.1, 4, 8);
    cylinder(steel, x, 24, z, 4, 0.13, 0.06);
    cylinder(red, x, 26, z, 0.46, 0.22);
    obstacle(x, z, 6.5, 22);
    obstacle(x, z, 0.22, 26.23);
    // Two light aeroplanes on marked stands. The long axis points towards the taxiway.
    const cabin = new SphereGeometry(1, 10, 6);
    const tail = new CylinderGeometry(0.54, 0.14, 5.1, 10).rotateZ(Math.PI / 2);
    for (const [px, pz, color] of [
      [79, -106, 0x236594],
      [82, -186, red],
    ]) {
      box(0x353942, px, 0.04, pz, 1.6, 0.01, 10.7);
      box(0x353942, px + 1, 0.04, pz, 8, 0.01, 1.3);
      b.solid(cabin, ivory, px, 1.13, pz, 2.36, 0.62, 0.66);
      b.solid(cabin, glass, px + 0.22, 1.54, pz, 1.28, 0.7, 0.6);
      b.solid(tail, ivory, px + 3.6, 1.17, pz);
      box(ivory, px + 0.1, 2.12, pz, 1.56, 0.16, 10.8);
      box(ivory, px + 5.41, 1.34, pz, 1.15, 0.12, 3.86);
      b.solid(cube.clone().rotateZ(-0.34), color, px + 5.73, 1.95, pz, 1.14, 1.75, 0.14);
      box(steel, px - 2.32, 1.16, pz, 0.08, 1.87, 0.1);
      for (const side of [-1, 1]) {
        box(color, px + 0.1, 2.12, pz + side * 5.18, 1.57, 0.18, 0.45);
        box(color, px + 0.15, 1.12, pz + side * 0.6, 2.43, 0.19, 0.09);
      }
      for (const offset of [-1, 0, 1]) {
        const gear = offset === 0 ? px - 1.63 : px + 0.45;
        box(steel, gear, 0.54, pz + offset, 0.08, 0.83, 0.08);
        b.solid(cabin, 0x232326, gear, 0.25, pz + offset, 0.23, 0.23, 0.1);
      }
      obstacle(px + 1.8, pz, 5.2, 2.8);
    }
    // Airside fence either side of the access road.
    for (const [z, length] of [
      [-218, 84],
      [-110, 98],
    ]) {
      for (let i = -length / 2; i <= length / 2; i += 7)
        box(steel, 124, 1.15, z + i, 0.12, 2.3, 0.12);
      for (const y of [0.6, 1.4, 2.2]) box(steel, 124, y, z, 0.06, 0.06, length);
    }
  }

  // Pivot the fabric independently of the static mast.
  const sockZ = main ? -120 : 84;
  cylinder(steel, 28, 3.8, sockZ, 7.6, 0.1);
  const fabric = batch();
  for (let i = 0; i < 5; i++) {
    const r = 0.54 - i * 0.067;
    const band = new CylinderGeometry(r, r - 0.067, 0.81, 14, 1, true);
    fabric.solid(band, i % 2 ? ivory : 0xf45921, 0, -(i + 0.5) * 0.81, 0);
  }
  obstacle(28, sockZ, 0.75, 8);
  const mesh = b.mesh(rwy.id + '-apron', material);
  mesh.position.set(a.x, rwy.center.y, a.z);
  mesh.rotation.y = -rwy.headingRad;
  const sock = fabric.mesh(rwy.id + '-windsock', material, false);
  sock.position.set(28, 7.45, sockZ);
  mesh.add(sock);
  return { mesh, sock };
}

export function createSettlements(data: TerrainData, daylight = { value: 1 }) {
  const root = new Group();
  root.name = 'Settlements';
  const obstacles: Obstacle[] = [];
  const material = new MeshLambertMaterial({ vertexColors: true });
  const ground = (x: number, z: number) => sample(data.heights, x, z);
  const airfields = aprons.map((apron) => airfield(apron, material, obstacles));
  for (const { mesh } of airfields) root.add(mesh);
  function updateWindsocks(position: Readonly<Vec3>, wind: Readonly<Vec3>) {
    const speed = Math.hypot(wind.x, wind.z);
    for (const { mesh, sock } of airfields) {
      sock.visible = mesh.position.distanceToSquared(position) < 1200 ** 2;
      if (!sock.visible) continue;
      const yaw = speed ? -Math.atan2(wind.z, wind.x) - mesh.rotation.y : 0;
      sock.rotation.set(0, yaw, 0.28 + Math.min(1.24, speed * 0.41), 'YXZ');
    }
  }

  // Sparse 16 m cells keep tree placement independent of the number of roads and houses.
  const occupied = new Set<number>();
  function reserve(x: number, z: number, r: number) {
    for (let j = Math.floor((z - r) / 16); j <= Math.floor((z + r) / 16); j++) {
      for (let i = Math.floor((x - r) / 16); i <= Math.floor((x + r) / 16); i++)
        occupied.add(j * 4096 + i);
    }
  }
  const isBuiltUp = (x: number, z: number) =>
    occupied.has(Math.floor(z / 16) * 4096 + Math.floor(x / 16));

  const roads = batch();
  function road(width: number, ...points: Site[]) {
    const curve = new CatmullRomCurve3(points.map(([x, z]) => new Vector3(x, 0, z)));
    const line = curve.getSpacedPoints(Math.ceil(curve.getLength() / 7));
    let previous: Point[] = [];
    for (let i = 0; i < line.length; i++) {
      const p = line[i];
      const from = line[Math.max(0, i - 1)];
      const to = line[Math.min(i + 1, line.length - 1)];
      const angle = Math.atan2(to.z - from.z, to.x - from.x);
      const edges = [-0.5, 0.5].map((side): Point => {
        const x = p.x - Math.sin(angle) * width * side;
        const z = p.z + Math.cos(angle) * width * side;
        return [x, ground(x, z) + 0.14, z];
      });
      if (i)
        roads.face(width > 6 ? 0x686560 : 0xab9875, previous[0], previous[1], edges[1], edges[0]);
      previous = edges;
      reserve(p.x, p.z, width / 2 + 5);
    }
  }
  road(8, [120, -169], [294, -170], [402, -213], [480, -305]);
  road(8, [480, -535], [502, -880], [684, -1096], [711, -1420], [850, -1660], [850, -1753]);
  road(
    8,
    [1024, -1960],
    [1110, -1960],
    [1300, -1870],
    [1540, -1470],
    [1450, -730],
    [1660, 150],
    [2150, 505],
    [2400, 1470],
    [2820, 2050],
    [3400, 2462],
  );
  road(
    7,
    [3458, 2600],
    [3950, 2590],
    [4510, 2920],
    [5400, 2710],
    [6520, 2990],
    [7100, 2750],
    [7242, 2750],
  );
  road(6, [-10503, 8171], [-10300, 8230], [-9960, 8050], [-9650, 7880], [-9450, 7415]);
  road(6, [10140, -3570], [10098, -3450], [10192, -3330], [10200, -3215]);

  // Stucco, stone, terracotta and weathered tile. Set floors into sloping lots.
  const plaster = facade(daylight);
  const cypress = new SphereGeometry(1, 6, 3);
  function lot(x: number, z: number): Point {
    return [x, ground(x, z) + 0.085, z];
  }
  const walls = [0xd4bd98, ivory, 0xe8d6bf, 0xf1eadc, 0xceae8b];
  const tiles = [0x955541, 0xb56443, 0x8f5845, 0x875548, 0x70645b];
  let seed = 820;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function village(cx: number, cz: number, blocks: number, lots: number) {
    const b = batch();
    const town = blocks > 1;
    const span = (lots + 1) * 23;
    if (town) {
      // Leave the block beside the crossroads open around the bell tower.
      const x = cx + 29,
        z = cz - 21,
        y = ground(x, z);
      b.face(
        0xb6a181,
        lot(x - 24, z - 14),
        lot(x - 24, z + 14),
        lot(x + 24, z + 14),
        lot(x + 24, z - 14),
      );
      b.box(0xe3c699, x, y + 10, z, 8, 23, 8);
      b.box(ivory, x, y + 21.5, z, 9, 0.8, 9);
      b.box(steel, x, y + 24, z, 7.2, 5, 7.2);
      for (const dx of [-3.4, 3.4]) {
        for (const dz of [-3.4, 3.4]) b.box(ivory, x + dx, y + 24, z + dz, 1.3, 5, 1.3);
      }
      b.box(ivory, x, y + 26.5, z, 9, 0.8, 9);
      b.cylinder(0x995740, x, y + 30, z, 7, 5, 0.4, 8);
      obstacles.push({ x, z, radius: 5.6, top: y + 33.5 });
    }
    for (const z of [cz - span, cz, cz + span])
      road(5, [cx - blocks * 58, z], [cx, z], [cx + blocks * 58, z]);
    for (let row = -blocks; row <= blocks; row++) {
      const street = cx + row * 58;
      road(6, [street, cz - span], [street + random() * 4 - 2, cz], [street, cz + span]);
      for (let i = -lots; i <= lots; i++) {
        if (!i) continue;
        for (const side of [-1, 1]) {
          if (town && i === -1 && row * 2 + side === 1) continue;
          if (random() < (town ? 0.08 : 0.19) + (0.2 * Math.abs(i)) / lots) continue;
          const x = street + side * (13 + random() * 4);
          const z = cz + i * 23 + random() * 4 - 2;
          const y = ground(x, z);
          if (y < sample(data.water, x, z) + 2) continue;
          const w = 9 + random() * 7,
            d = 9 + random() * 6;
          const floors = 1 + Math.floor(random() * (town ? 4 : 2));
          const h = floors * 3.2 + 0.7;
          const west = x - w / 2,
            north = z - d / 2,
            south = z + d / 2;
          b.face(
            0x3d422b,
            lot(west - 1, north - 1),
            lot(west - 1, south + 1),
            lot(west + w + 1, south + 1),
            lot(west + w + 1, north - 1),
          );
          b.box(
            walls[Math.floor(random() * walls.length)],
            x,
            y + h / 2 - 1.5,
            z,
            w,
            h + 3,
            d,
            floors,
          );
          b.roof(
            tiles[Math.floor(random() * tiles.length)],
            x,
            y + h,
            z,
            w + 0.9,
            d + 0.9,
            d * 0.22,
          );
          if (random() > 0.55) b.box(0xb99c7e, x + w * 0.31, y + h + 1.6, z + 1, 0.87, 3.8, 0.79);
          if (random() > 0.53) {
            const tx = x + side * 10.2,
              tz = z + random() * 14 - 7;
            const half = 3 + random() * 4;
            const width = half > 4.5 ? 1.7 : 2.7;
            b.solid(
              cypress,
              half > 4.5 ? 0x374d2f : 0x637033,
              tx,
              ground(tx, tz) + half - 0.2,
              tz,
              width,
              half,
              width * 0.9,
            );
          }
          obstacles.push({ x, z, top: y + h + d * 0.22, radius: Math.hypot(w, d) / 2 });
        }
      }
    }
    root.add(b.mesh(town ? 'Coastal town' : 'Village', plaster));
  }
  village(850, -1960, 3, 8);
  village(480, -420, 1, 4);
  village(3400, 2600, 1, 5);
  village(7300, 2750, 1, 4);
  village(-9450, 7300, 1, 4);
  village(10200, -3100, 1, 4);
  root.add(
    roads.mesh(
      'Roads',
      new MeshLambertMaterial({
        vertexColors: true,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
      false,
    ),
  );

  const beacon = batch();
  const x = -268,
    z = -1625,
    y = ground(x, z);
  beacon.cylinder(steel, x, y, z, 4, 7, 6, 24);
  for (let i = 0; i < 5; i++) {
    const radius = 5.5 - i * 0.45;
    beacon.cylinder(i % 2 ? red : ivory, x, y + 5 + i * 6, z, 6, radius, radius - 0.45, 24);
    beacon.box(steel, x, y + 5 + i * 6, z, 1.1, 2, radius * 2);
    const u = x - i * 7,
      v = z + i * 4;
    beacon.face(
      0x626344,
      lot(u, v - radius),
      lot(u - 7, v + 4.45 - radius),
      lot(u - 7, v + 3.55 + radius),
      lot(u, v + radius),
    );
  }
  beacon.cylinder(steel, x, y + 32.3, z, 1.1, 4, 5, 24);
  beacon.cylinder(0xfdd68c, x, y + 35, z, 4.4, 2.9);
  beacon.cylinder(red, x, y + 38, z, 2.4, 4, 0.4, 24);
  beacon.solid(new TorusGeometry(4.9, 0.08, 4, 24).rotateX(Math.PI / 2), steel, x, y + 34, z);
  for (let i = 0; i < 12; i++) {
    const t = (i * Math.PI) / 6;
    const next = t + Math.PI / 6;
    beacon.face(
      0x626344,
      lot(x - 35, z + 20),
      lot(x - 35 + 5 * Math.sin(t), z + 20 + 5 * Math.cos(t)),
      lot(x - 35 + 5 * Math.sin(next), z + 20 + 5 * Math.cos(next)),
    );
    beacon.cylinder(steel, x + 2.91 * Math.cos(t), y + 35, z + 2.91 * Math.sin(t), 4.5, 0.16);
    beacon.box(steel, x + 4.9 * Math.cos(t), y + 33.4, z + 4.9 * Math.sin(t), 0.13, 1.2, 0.13);
  }
  const yard = ground(x + 16, z + 7);
  beacon.box(ivory, x + 16, yard + 1.5, z + 7, 14, 6, 9);
  beacon.box(steel, x + 16, yard + 2.5, z + 7, 14.1, 1.5, 2);
  for (const offset of [12, 20]) beacon.box(glass, x + offset, yard + 2.5, z + 7, 2, 1.5, 9.1);
  beacon.roof(0x994e3b, x + 16, yard + 4.5, z + 7, 15, 10, 2.5);
  obstacles.push({ x: x + 16, z: z + 7, radius: 8.4, top: yard + 7 });
  obstacles.push({ x, z, radius: 5.5, top: y + 39.2 });
  root.add(beacon.mesh('Lighthouse', material));
  for (const o of obstacles) reserve(o.x, o.z, o.radius + 3);
  return { root, obstacles, isBuiltUp, updateWindsocks };
}
