import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SkyUniforms } from '@/environment/Daylight';
import type { FlightState } from '@/physics/FlightDynamics';
import { columns, createCockpitPanel, lower, upper } from './CockpitPanel';
import { fleet, type AircraftId } from './fleet';

type Point = [number, number, number];

// Bake the cabin in aircraft coordinates. Only the yoke and moving controls
// need separate transforms. All aircraft share the same panel hardpoints.
export function createCockpit(id: AircraftId, sky: SkyUniforms, landingLights: { value: boolean }) {
  const root = new Group();
  root.name = 'Cockpit';
  root.visible = false;
  const panel = createCockpitPanel(id, sky, landingLights);
  root.add(panel.root);
  const sport = id === 'simsek' || id === 'poyraz';
  const { paint, accent, trim } = fleet[id];
  const rubber = '#15181a',
    leather = '#292b2c',
    seal = '#0d1013',
    alloy = '#858b8b';
  const lining = sport ? '#333841' : '#887e6e';
  const material = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.12,
  });
  const batch: BufferGeometry[] = [];
  function add(g: BufferGeometry, hex: string) {
    const geo = g.index ? g.toNonIndexed() : g;
    const { r, g: green, b } = new Color(hex);
    const rgb = new Float32Array(geo.getAttribute('position').count * 3);
    for (let i = 0; i < rgb.length; i += 3) {
      rgb[i] = r;
      rgb[i + 1] = green;
      rgb[i + 2] = b;
    }
    geo.setAttribute('color', new Float32BufferAttribute(rgb, 3));
    batch.push(geo);
  }
  function finish(name: string) {
    const mesh = new Mesh(mergeGeometries(batch), material);
    mesh.name = name;
    batch.length = 0;
    root.add(mesh);
    return mesh;
  }
  function pad(p: Point, size: Point, color: string, r = 0.008, angle = 0) {
    const geo = r ? new RoundedBoxGeometry(...size, 1, r) : new BoxGeometry(...size);
    add(geo.rotateX(angle).translate(...p), color);
  }
  function rod(a: Point, b: Point, r: number, color: string, end = r) {
    const delta = new Vector3(...b).sub(new Vector3(...a));
    const geo = new CylinderGeometry(end, r, delta.length(), 12);
    geo.applyQuaternion(
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), delta.normalize()),
    );
    add(geo.translate((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5), color);
  }
  function oval(p: Point, size: Point, color: string) {
    add(new SphereGeometry(1, 16, 10).scale(...size).translate(...p), color);
  }

  // Dashboard shelf and the padded lip above the instrument panel.
  pad([0, 0.282, -0.75], [1.11, 0.082, 0.34], leather, 0.027, 0.14);
  pad([0, 0.304, -0.552], [1.16, 0.028, 0.078], rubber, 0.013);
  pad([0, 0.294, -0.515], [1.14, 0.008, 0.009], '#484848', 0.003);
  pad([0, 0.04, -0.544], [1.15, 0.508, 0.14], rubber, 0.02, -0.36);
  pad([0, -0.324, -0.42], [1.16, 0.46, 0.26], seal, 0.028);
  // The continuous low wing passes under the raised floor on the sport models.
  const floor = id === 'simsek' ? -0.067 : sport ? -0.2 : -0.47;
  pad([0, floor, 0.12], [1.18, 0.04, 1.36], rubber, 0);
  pad([0, 0.057, 0.66], [1.18, 1.1, 0.1], leather, 0);
  for (const s of [-1, 1]) {
    const x = s * 0.537;
    const roof = sport ? 0.734 : 0.661;
    const topZ = sport ? -0.168 : -0.314;
    // Windshield post, the inner trim and the narrow window seals.
    rod([x, 0.259, -0.59], [s * 0.461, roof, topZ], 0.031, seal, 0.024);
    rod([x, 0.263, -0.568], [s * 0.461, roof, topZ + 0.013], 0.029, lining, 0.023);
    rod([x + s * 0.022, 0.25, -0.546], [s * 0.489, roof, topZ + 0.031], 0.012, rubber);
    for (const t of [0.16, 0.78]) {
      oval(
        [x - s * 0.076 * t, 0.263 + t * (roof - 0.263), -0.536 + t * (topZ + 0.575)],
        [0.006, 0.006, 0.005],
        alloy,
      );
    }
    rod([s * 0.47, roof, topZ], [s * 0.505, roof, 0.39], sport ? 0.025 : 0.048, lining);
    pad([s * 0.56, 0.25, -0.598], [0.066, 0.111, 0.133], rubber, 0.011);
    pad([s * 0.582, -0.144, 0], [0.081, 0.666, 1.3], leather, 0.02);
    pad([s * 0.564, 0.192, 0], [0.088, 0.062, 1.3], rubber, 0.018);
    pad([s * 0.562, 0.22, 0], [0.065, 0.018, 1.3], lining);
    pad([s * 0.543, 0.082, -0.094], [0.017, 0.133, 0.791], lining, 0.008);
    pad([s * 0.529, 0.084, -0.262], [0.024, 0.071, 0.191], rubber, 0.011);
    pad([s * 0.505, 0.091, -0.275], [0.035, 0.022, 0.141], alloy);
    pad([s * 0.524, (roof + 0.15) / 2, 0.36], [0.076, roof - 0.15, 0.094], lining);
    // Seat cushions, backrests and headrests.
    const seat = s * 0.263;
    pad([seat, -0.025, 0.057], [0.413, 0.104, 0.396], leather, 0.049);
    pad([seat, 0.206, 0.232], [0.415, 0.501, 0.105], leather, 0.047, 0.16);
    pad([seat, 0.208, 0.187], [0.285, 0.434, 0.045], lining, 0.021, 0.16);
    pad([seat, 0.491, 0.27], [0.25, 0.161, 0.115], leather, 0.047);
    if (!sport)
      rod(
        [s * 0.44, -0.374, -0.362],
        [s * fleet[id].spanFt * 0.1524 * 0.565, 0.666, -0.131],
        0.031,
        paint,
      );
    rod([s * 0.51, 0.315, -0.577], [s * 0.51, 0.321, -0.577], 0.014, seal);
    pad([s * 0.265, 0.311, -0.662], [0.131, 0.004, 0.07], '#3a3b3b', 0.002, 0.14);
    for (let i = 0; i < 7; i++)
      pad([s * (0.22 + i * 0.015), 0.313, -0.662], [0.008, 0.005, 0.057], seal, 0, 0.14);
  }
  if (sport) {
    rod([-0.47, 0.734, -0.168], [0.47, 0.734, -0.168], 0.022, lining);
    rod([-0.505, 0.734, 0.39], [0.505, 0.734, 0.39], 0.028, lining);
  } else {
    // Keep the headliner and folded visors above the pilot's forward view.
    pad([0, 0.716, -0.051], [1.024, 0.063, 0.634], lining, 0.025);
    pad([0, 0.691, -0.324], [0.977, 0.052, 0.092], rubber, 0.021);
    for (const side of [-1, 1]) {
      pad([side * 0.237, 0.669, -0.319], [0.383, 0.021, 0.117], lining, 0.009, 0.065);
      rod([side * 0.081, 0.654, -0.325], [side * 0.375, 0.654, -0.325], 0.005, alloy);
    }
  }
  // Raised recessed bezels and pointer hubs share the fixed cabin draw.
  const instrument = (x: number, y: number, z: number): Point => {
    const p = new Vector3(x - 960, -y, z)
      .multiplyScalar(panel.root.scale.x)
      .applyQuaternion(panel.root.quaternion)
      .add(panel.root.position);
    return [p.x, p.y, p.z];
  };
  for (const x of columns) {
    for (const y of x >= columns[3] ? [upper] : [upper, lower]) {
      add(
        new TorusGeometry(0.0618, 0.0025, 6, 48)
          .rotateX(panel.root.rotation.x)
          .translate(...instrument(x, y, 4)),
        rubber,
      );
      if (x !== columns[1]) {
        rod(instrument(x, y, 5), instrument(x, y, 12), 0.0058, rubber, 0.0054);
        rod(instrument(x, y, 12), instrument(x, y, 13), 0.0029, alloy);
      }
    }
  }
  for (const x of [1006, 1172, 1338]) {
    rod(instrument(x, 451, 1), instrument(x, 451, 27), 0.019, seal, 0.016);
    rod(instrument(x, 451, 27), instrument(x, 451, 30), 0.015, leather);
    rod(instrument(x, 433, 27), instrument(x, 441, 31), 0.0013, '#ebdfcc');
  }
  rod(instrument(1220, 630, 0), instrument(1220, 630, 79), 0.008, alloy);
  oval(instrument(1220, 630, 80), [0.026, 0.026, 0.023], '#ab3024');
  rod([-0.243, -0.023, -0.45], [-0.243, -0.023, -0.412], 0.033, rubber, 0.027);
  finish('Cabin');

  rod([0, 0, -0.096], [0, 0, 0], 0.009, alloy);
  rod([0, 0, -0.015], [0, 0, 0.012], 0.023, rubber);
  const throttle = finish('Throttle');
  throttle.position.set(...instrument(1020, 652, 120));
  const idleZ = throttle.position.z;
  pad([0, 0, 0], [0.058, 0.014, 0.044], '#eae7db');
  const flap = finish('Flap lever');
  flap.position.set(...instrument(1420, 612, 24));

  const flapUp = flap.position.clone();

  // The yoke rotates around its column and travels fore/aft with elevator input.
  rod([0, 0, -0.167], [0, 0, 0], 0.015, '#474953');
  for (const side of [-1, 1]) {
    rod([side * 0.012, 0, 0], [side * 0.114, 0.01, 0.024], 0.022, leather, 0.017);
    pad([side * 0.116, 0.046, 0.029], [0.041, 0.112, 0.044], rubber, 0.019, -0.16);
    pad([side * 0.114, 0.104, 0.021], [0.023, 0.008, 0.019], side < 0 ? '#bc2822' : leather, 0.003);
  }
  pad([0, 0, 0.014], [0.118, 0.078, 0.064], rubber, 0.022);
  for (const side of [-1, 1]) {
    rod([side * 0.116, 0.075, 0.048], [side * 0.116, 0.075, 0.054], 0.009, leather);
    rod([side * 0.116, 0.075, 0.054], [side * 0.116, 0.075, 0.055], 0.004, alloy);
  }
  pad([0, 0, 0.046], [0.087, 0.048, 0.003], trim, 0.001);
  pad([0, 0.007, 0.048], [0.047, 0.006, 0.002], accent, 0);
  const yoke = finish('Yoke');
  yoke.position.set(-0.243, -0.023, -0.349);

  return {
    root,
    update(s: Readonly<FlightState>, dt: number) {
      panel.update(s, dt);
      yoke.rotation.z = -s.aileron * 1.12;
      yoke.position.z = -0.349 + s.elevator * 0.035;
      throttle.position.z = idleZ - 0.048 * s.throttle;
      flap.position.y = flapUp.y - 0.042 * s.flaps;
      flap.position.z = flapUp.z + 0.016 * s.flaps;
    },
  };
}
