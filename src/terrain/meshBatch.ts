import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Mesh,
  type MeshLambertMaterial,
} from 'three';

export type Point = [x: number, y: number, z: number];
export const cube = new BoxGeometry();

// One indexed mesh per locality so the renderer can cull whole neighbourhoods.
export function createBatch() {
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
  /** Turn everything added since `start` about a vertical axis through `(x, z)`. */
  function turn(start: number, x: number, z: number, angle: number) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let i = start; i < positions.length; i += 3) {
      const dx = positions[i] - x;
      const dz = positions[i + 2] - z;
      positions[i] = x + dx * cos - dz * sin;
      positions[i + 2] = z + dx * sin + dz * cos;
    }
  }

  return { face, solid, box, cylinder, roof, mesh, turn, mark: () => positions.length };
}
