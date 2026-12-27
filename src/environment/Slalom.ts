import {
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  TorusGeometry,
} from 'three';
import { copyVec3, lerp, type Vec3 } from '@/utils/math';

export const SLALOM_START = { x: -570, y: 110, z: 1840 };
const radius = 56;
const tube = 2.8;

// A northbound course just offshore. Leave room for the trainer to reverse its bank.
export const gates = [0, 90, -56, -149, -6, 138, 69, -113].map((offset, i) => ({
  x: SLALOM_START.x + offset,
  y: SLALOM_START.y,
  z: SLALOM_START.z - 360 - i * 495,
}));

// Don't ask for a last-second turn when already on track through the opening.
export function turnHint(dx: number, dzNorth: number, heading: number) {
  const sin = Math.sin(heading);
  const cos = Math.cos(heading);
  const forward = dx * sin + dzNorth * cos;
  const right = dx * cos - dzNorth * sin;
  if (forward >= 0 && Math.abs(right) <= Math.max(21, forward * 0.07)) return 0;
  return right < 0 ? -1 : 1;
}

function hoop(active: boolean) {
  const geometry = new TorusGeometry(radius, tube, 10, 160);
  const uv = geometry.getAttribute('uv');
  const colors = [];
  const color = new Color();
  // White racing bands, dark seams and baked shading. No textures or shadow passes.
  for (let i = 0; i < uv.count; i++) {
    const stripe = Math.round(uv.getX(i) * 160) % 20;
    const white = stripe === 1 || stripe === 2 || stripe === 18 || stripe === 19;
    const shade = 0.72 + 0.4 * Math.sin(uv.getY(i) * Math.PI * 2);
    color.setHex(white ? 0xffffff : stripe === 0 ? 0x203249 : active ? 0xff630a : 0x38eaff);
    color.multiplyScalar(shade * (active ? 1.65 : 1));
    colors.push(color.r, color.g, color.b);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, fog: !active }));
}

export class Slalom {
  readonly root = new Group();
  readonly results: boolean[] = [];
  private readonly previous = { ...SLALOM_START };
  lastGateAt = 0;

  constructor() {
    const preview = hoop(false);
    this.root.add(hoop(true), preview, preview.clone());
    this.root.visible = false;
  }

  get target(): Vec3 | undefined {
    return gates[this.results.length];
  }

  start() {
    this.results.length = 0;
    this.lastGateAt = 0;
    copyVec3(SLALOM_START, this.previous);
    this.root.visible = true;
    this.placeHoops();
  }

  private placeHoops() {
    this.root.children.forEach((mesh, i) => {
      const gate = gates[this.results.length + i];
      mesh.visible = !!gate;
      if (gate) mesh.position.copy(gate);
    });
  }

  update(p: Readonly<Vec3>, time: number) {
    const from = this.previous;
    let gate = this.target;
    // Intersect the flight segment with each plane, including at low frame rates.
    while (gate && from.z > gate.z && p.z <= gate.z) {
      const t = (from.z - gate.z) / (from.z - p.z);
      const dx = lerp(from.x, p.x, t) - gate.x;
      const dy = lerp(from.y, p.y, t) - gate.y;
      this.results.push(dx * dx + dy * dy <= (radius - tube) ** 2);
      this.lastGateAt = time;
      this.placeHoops();
      gate = this.target;
    }
    copyVec3(p, from);
    if (!gate && time - this.lastGateAt > 8) this.root.visible = false;
  }
}
