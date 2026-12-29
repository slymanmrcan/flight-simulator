import {
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { FlightState } from '@/physics/FlightDynamics';
import { damp } from '@/utils/math';

type Point = [number, number, number];

// All rubber, metal and paint share a draw per independently moving part.
function tint(geometry: BufferGeometry, paint: string) {
  const color = new Color(paint);
  const rgb = new Float32Array(geometry.getAttribute('position').count * 3);
  for (let i = 0; i < rgb.length; i += 3) color.toArray(rgb, i);
  geometry.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  return geometry;
}

function tube(a: Point, b: Point, radius: number, paint: string, depth = radius) {
  const delta = new Vector3(...b).sub(new Vector3(...a));
  const geometry = new CylinderGeometry(radius, radius, delta.length(), 10).scale(
    1,
    1,
    depth / radius,
  );
  geometry.applyQuaternion(
    new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()),
  );
  return tint(geometry.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), paint);
}

const alloy = '#aab2b5';
const steel = '#48525a';

// Revolve a cross-section from the axle over the rim lip, sidewall and tread.
export function createWheel(
  r: number,
  bush: boolean,
  accent: string,
  material: MeshStandardMaterial,
) {
  const halfWidth = r * (bush ? 0.435 : 0.322);
  const half: [number, number, string][] = [
    [0, 1.08, accent],
    [0.135, 1.08, accent],
    [0.15, 1.03, alloy],
    [0.171, 0.94, steel],
    [0.194, 0.8, steel],
    [0.326, 0.8, '#77838d'],
    [0.355, 0.91, alloy],
    [0.383, 0.96, '#e0e4e5'],
    [0.425, 0.96, alloy],
    [0.443, 0.89, steel],
    [0.45, 0.87, '#151719'],
    [0.52, 0.94, '#242427'],
    [0.61, 1, '#313033'],
    [0.653, 0.999, '#1f2021'],
    [0.669, 1.014, '#3a3b3e'],
    [0.674, 0.998, '#161719'],
    [0.69, 0.998, '#242326'],
    [0.72, 1, '#303033'],
    [0.79, 0.95, '#27282a'],
    [0.9, 0.81, '#252629'],
    [0.97, 0.61, '#373638'],
    [0.996, 0.4, '#39393a'],
    [0.96, 0.33, '#101114'],
    [0.999, 0.27, '#373739'],
    [1, 0.055, '#39393b'],
    [0.961, 0, '#121213'],
  ];
  // The smaller wheels sit behind painted fairings, so omit the fine rim
  // and sidewall ridges hidden by the fairing.
  const section = bush
    ? half
    : half.filter(
        ([radius]) => !(radius > 0.52 && radius < 0.79) && !(radius > 0.135 && radius < 0.326),
      );
  const profile = [...section.slice(0, -1), ...section.slice().reverse()];
  const segments = bush ? 36 : 24;
  const tire = new LatheGeometry(
    profile.map(
      ([radius, width], i) =>
        new Vector2(radius * r, width * halfWidth * (i < section.length - 1 ? -1 : 1)),
    ),
    segments,
  );
  const rgb = new Float32Array(tire.getAttribute('position').count * 3);
  const color = new Color();
  for (let i = 0; i <= segments; i++) {
    for (let j = 0; j < profile.length; j++) {
      const [radius, , paint] = profile[j];
      color.set(paint);
      // Recesses in the hub, molded shoulder blocks and a tire balance mark.
      if (radius >= 0.194 && radius <= 0.326 && Math.floor((i * 12) / segments) % 2)
        color.set('#1c2329');
      if (radius >= 0.9 && i % 2) color.multiplyScalar(0.56);
      if (i === 4 && (bush ? radius >= 0.69 && radius <= 0.72 : radius === 0.79))
        color.set('#e5b365');
      color.toArray(rgb, 3 * (i * profile.length + j));
    }
  }
  tire.setAttribute('color', new Float32BufferAttribute(rgb, 3));
  tire.rotateZ(Math.PI / 2);
  const parts: BufferGeometry[] = [tire];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3;
      const y = 0.24 * r * Math.sin(angle),
        z = 0.24 * r * Math.cos(angle);
      parts.push(
        tint(
          new CylinderGeometry(0.035 * r, 0.035 * r, 0.17 * halfWidth, 6)
            .rotateZ(Math.PI / 2)
            .translate(s * 0.87 * halfWidth, y, z),
          '#d9ddde',
        ),
      );
    }
  }
  const wheel = new Mesh(mergeGeometries(parts), material);
  wheel.castShadow = true;
  return wheel;
}

// Parts are built relative to the fixed attachment. Vertical scaling moves
// the outboard ends of all links with the axle, leaving the roots in place.
export function mainLeg(
  x: number,
  drop: number,
  bush: boolean,
  paint: string,
  material: MeshStandardMaterial,
) {
  const side = Math.sign(x);
  const end: Point = [x * (bush ? 0.84 : 1) - 0.338 * side, -drop, 0];
  const parts = [tube([0, 0, 0], end, bush ? 0.034 : 0.043, paint, bush ? 0.046 : 0.103)];
  if (bush) {
    parts.push(tube([0, 0, 0.62], end, 0.022, paint), tube([0, 0, -0.59], end, 0.021, alloy));
    const cuff: Point = [end[0] * 0.54, -drop * 0.54, -0.59 * 0.46];
    parts.push(
      tube([0, 0, -0.59], cuff, 0.036, paint),
      tube(cuff, [end[0] * 0.59, -drop * 0.59, -0.59 * 0.41], 0.041, steel),
    );
    parts.push(tube(end, [end[0] + side * 0.095, -drop, 0], 0.043, steel));
  }
  const leg = new Mesh(mergeGeometries(parts), material);
  leg.position.set(0.338 * side, -0.36, 0.207);
  leg.castShadow = true;
  return leg;
}

// The piston, collar and fork move and steer with the nose axle. The outer
// sleeve stays on the fuselage and hides the top of the piston as it compresses.
export function noseFork(r: number, bush: boolean, paint: string, material: MeshStandardMaterial) {
  const width = bush ? 0.135 : 0.073;
  const top = r + 0.064;
  const parts = [
    tube([0, top - 0.045, 0], [0, top + 0.37, 0], 0.037, alloy),
    tube([0, top - 0.038, 0], [0, top + 0.014, 0], 0.056, steel),
    tube([-width, top, 0], [width, top, 0], 0.029, paint),
  ];
  for (const s of [-1, 1]) {
    // On faired wheels the fork disappears inside the shell above the axle.
    const foot: Point = [s * width, bush ? 0 : 0.1, 0];
    parts.push(tube(foot, [s * width, top, 0], 0.024, paint, 0.041));
    if (bush) parts.push(tube(foot, [s * (width + 0.018), 0, 0], 0.037, steel));
  }
  const fork = new Mesh(mergeGeometries(parts), material);
  fork.castShadow = true;
  return fork;
}

// Project onto each wheel's rolling direction, including the inside/outside
// speed difference in turns. After liftoff only the mains have brakes.
export function wheelSpeed(
  s: Readonly<FlightState>,
  axle: Vector3,
  i: number,
  previous: number,
  dt: number,
) {
  if (s.gearCompression[i] <= 0) {
    if (!previous) return 0;
    const rate = 0.46 + (i === 0 ? 0 : s.brakes * 12);
    const speed = previous * Math.exp(-dt * rate);
    return Math.abs(speed) < 0.035 ? 0 : speed;
  }
  const steer = i === 0 ? s.noseSteerRad : 0;
  const heading = s.heading + steer;
  const roll =
    s.velocity.x * Math.sin(heading) -
    s.velocity.z * Math.cos(heading) +
    s.angularVelocity.y * (axle.x * Math.cos(steer) + axle.z * Math.sin(steer));
  return damp(previous, Math.abs(roll) < 0.03 ? 0 : roll, 36, dt);
}
