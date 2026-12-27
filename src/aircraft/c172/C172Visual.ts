import {
  AdditiveBlending,
  BufferGeometry,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SHADOW_ONLY_LAYER, type SkyUniforms } from '@/environment/Daylight';
import type { EnvironmentQuery, FlightState } from '@/physics/FlightDynamics';
import { clamp, DEG2RAD, FT_TO_M, lerp } from '@/utils/math';
import { aircraftModel } from './c172Model';
import { createContactShadow } from './ContactShadow';
import { createCockpit } from '../Cockpit';
import { fleet, type AircraftId } from '../fleet';
import { finPaint, fuselagePaint, paintMap, tailPaint, wingPaint } from '../AircraftPaint';

const TAU = Math.PI * 2;
type Point = [number, number, number];

// Approximate the horizon reflected in polished paint and glazing in the
// existing lighting pass. No cube camera, texture fetch or extra render pass.
function reflectSky(material: MeshStandardMaterial, light: SkyUniforms, amount: number) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.airDay = light.daylight;
    shader.uniforms.airDusk = light.twilight;
    shader.uniforms.airSun = light.sun;
    shader.uniforms.airTint = light.sunTint;
    shader.uniforms.gloss = { value: amount };
    shader.fragmentShader =
      `
      uniform float airDay, airDusk, gloss;
      uniform vec3 airSun, airTint;
    ` +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 v = normalize(vViewPosition);
      vec3 r = transformDirectionByInverseViewMatrix(reflect(-v, normal), viewMatrix);
      float fresnel = pow(1. - saturate(dot(normal, v)), 4.);
      float horizon = smoothstep(-.06, .08, r.y);
      vec3 band = mix(vec3(1.1,1.28,1.51), vec3(1.75,.69,.29), airDusk);
      vec3 sky = mix(band, vec3(.12,.32,.69), smoothstep(0.,.65,r.y));
      vec3 env = mix(vec3(.075,.076,.06), sky, horizon) * (.022 + airDay);
      env += airTint * airDay * pow(saturate(dot(r,airSun)),32.) * 1.3;
      outgoingLight += env * gloss * (.14 + .86 * fresnel);
      #include <opaque_fragment>
    `,
      );
  };
  return material;
}

/** Connect successive cross sections. The final column duplicates the seam for UVs. */
function skin(
  rows: number,
  columns: number,
  sample: (i: number, j: number) => [number, number, number, number, number],
) {
  const positions: number[] = [];
  const uv: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j <= columns; j++) {
      const [x, y, z, u, v] = sample(i, j);
      positions.push(x, y, z);
      uv.push(u, v);
      if (i && j) {
        const b = i * (columns + 1) + j;
        const a = b - columns - 2;
        indices.push(a, b - 1, b, a, b, a + 1);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// [aft station, half-width, keel, crown, superellipse power]. Lower powers square off the cabin.
type Station = [number, number, number, number, number?];
function loft(stations: Station[], segments = 32) {
  const first = stations[0][0];
  const length = stations[stations.length - 1][0] - first;
  return skin(stations.length, segments, (i, j) => {
    const [z, w, low, high, p = 1] = stations[i];
    const angle = (j / segments - 0.5) * TAU;
    const round = (t: number) => Math.sign(t) * Math.pow(Math.abs(t), p);
    return [
      w * round(Math.sin(angle)),
      (high + low) / 2 + ((high - low) / 2) * round(Math.cos(angle)),
      z,
      (z - first) / length,
      j / segments,
    ];
  });
}

const cowling: Station[] = [
  [-1.95, 0.01, 0.052, 0.073],
  [-1.944, 0.2, -0.11, 0.227],
  [-1.9, 0.37, -0.21, 0.26, 0.79],
  [-1.81, 0.434, -0.33, 0.302, 0.77],
  [-1.56, 0.482, -0.397, 0.326, 0.74],
  [-1.09, 0.502, -0.477, 0.325, 0.74],
  [-0.904, 0.51, -0.503, 0.326, 0.72],
];
const bodyStations: Station[] = [
  ...cowling,
  [-0.78, 0.517, -0.518, 0.434, 0.72],
  [-0.5, 0.535, -0.548, 0.672, 0.66],
  [-0.36, 0.545, -0.557, 0.711, 0.64],
  [0.17, 0.555, -0.567, 0.725, 0.63],
  [0.75, 0.549, -0.557, 0.706, 0.66],
  [1.025, 0.53, -0.54, 0.684, 0.67],
  [1.17, 0.508, -0.522, 0.636, 0.71],
  [1.49, 0.467, -0.473, 0.445, 0.78],
  [1.87, 0.419, -0.407, 0.288, 0.86],
  [2.15, 0.38, -0.36, 0.262, 0.91],
  [3.1, 0.283, -0.236, 0.222],
  [4.25, 0.179, -0.119, 0.179],
  [4.94, 0.114, -0.07, 0.146],
  [5.156, 0.095, -0.025, 0.114],
  [5.25, 0.009, 0.04, 0.061],
];

// Rounded two-place canopy, lower aft deck and a finer tail cone.
const sportStations: Station[] = [
  ...cowling,
  [-0.79, 0.522, -0.494, 0.35, 0.79],
  [-0.57, 0.55, -0.502, 0.53, 0.86],
  [-0.3, 0.584, -0.516, 0.724, 0.93],
  [-0.08, 0.59, -0.52, 0.798, 0.96],
  [0.16, 0.59, -0.514, 0.814],
  [0.38, 0.577, -0.494, 0.776],
  [0.65, 0.547, -0.466, 0.659],
  [0.94, 0.51, -0.423, 0.493],
  [1.3, 0.463, -0.394, 0.345],
  [1.63, 0.412, -0.36, 0.295],
  [2.1, 0.36, -0.309, 0.255],
  [3, 0.26, -0.216, 0.205],
  [4.22, 0.159, -0.102, 0.138],
  [4.94, 0.092, -0.043, 0.109],
  [5.25, 0.003, 0.04, 0.059],
];

// Span, leading edge, trailing edge, height, section thickness as chord fraction.
type Section = [number, number, number, number, number];
function airfoil(stations: Section[], from: number, to: number, camber: number, span = 1) {
  const n = 24;
  return skin(stations.length, n * 2 + 2, (i, j) => {
    const [x, front, back, y, t] = stations[i];
    const chord = back - front;
    const bottom = j <= n || j === 2 * n + 2;
    const step = bottom ? j % (2 * n + 2) : 2 * n + 1 - j;
    const u = lerp(from, to, (1 - Math.cos((Math.PI * step) / n)) * 0.5);
    // NACA four-digit thickness distribution, sampled densely at the leading edge.
    const half =
      5 *
      t *
      (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
    const mean = camber * 4 * u * (1 - u);
    return [x, y + chord * (mean + (bottom ? -half : half)), front + chord * u, x / span, 1 - u];
  });
}

// The hinge axis follows the actual sweep and dihedral, so adjacent sections meet in neutral.
function hinge(
  parent: Group,
  geometry: BufferGeometry,
  material: Material,
  start: Point,
  end: Point,
) {
  const pivot = new Vector3(...start);
  const axis = new Vector3(...end).sub(pivot).normalize();
  const part = new Mesh(geometry.translate(-pivot.x, -pivot.y, -pivot.z), material);
  part.castShadow = true;
  part.position.copy(pivot);
  parent.add(part);
  return (angle: number) => part.quaternion.setFromAxisAngle(axis, angle);
}

export function createAircraftVisual(id: AircraftId, sky: SkyUniforms) {
  const { paint, trim, accent, registration, spanFt } = fleet[id];
  const acro = id === 'simsek';
  const poyraz = id === 'poyraz';
  const sport = poyraz || acro;
  const bush = id === 'toros';
  const span = (spanFt * FT_TO_M) / 2;
  const root = new Group();
  root.name = registration;
  const enamel = (color: string, roughness = 0.39) =>
    new MeshStandardMaterial({ color, roughness });
  const enamelPaint = enamel(paint);
  const accentPaint = enamel(accent);
  const trimPaint = enamel(trim);
  const black = enamel('#141c22', 0.84);
  const chrome = new MeshStandardMaterial({ color: '#bcc9d2', metalness: 0.36, roughness: 0.22 });
  const wing = reflectSky(
    new MeshStandardMaterial({ map: wingPaint(id), roughness: 0.36, side: DoubleSide }),
    sky,
    0.38,
  );
  const tail = reflectSky(
    new MeshStandardMaterial({ map: tailPaint(id), roughness: 0.36, side: DoubleSide }),
    sky,
    0.36,
  );
  const body = loft(sport ? sportStations : bodyStations, 64);
  const fuselage = new Mesh(
    body,
    reflectSky(
      new MeshStandardMaterial({
        map: fuselagePaint(id),
        alphaTest: 0.5,
        side: DoubleSide,
        roughness: sport ? 0.23 : 0.32,
      }),
      sky,
      sport ? 0.57 : 0.43,
    ),
  );
  // A second, translucent layer under the masked paint lets the seats show through the glass.
  const glass = new Mesh(
    body,
    reflectSky(
      new MeshStandardMaterial({
        color: '#133046',
        roughness: 0.1,
        transparent: true,
        opacity: 0.71,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      }),
      sky,
      1.1,
    ),
  );
  root.add(fuselage, glass);
  const exterior: Mesh[] = [fuselage, glass];

  // Batch the fixed struts, cabin fittings and cowling details by paint.
  const parts = new Map<Material, BufferGeometry[]>();
  function fixed(geo: BufferGeometry, mat: Material) {
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat)!.push(geo);
  }
  function oval(center: Point, radii: Point, mat: Material) {
    fixed(new SphereGeometry(1, 12, 8).scale(...radii).translate(...center), mat);
  }
  function stay(a: Point, b: Point, r: number, depth: number, mat: Material) {
    const start = new Vector3(...a);
    const end = new Vector3(...b);
    const axis = end.clone().sub(start);
    const mid = start.lerp(end, 0.5);
    const tube = new CylinderGeometry(r, r, axis.length(), 10).scale(1, 1, depth / r);
    tube.applyQuaternion(
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis.normalize()),
    );
    fixed(tube.translate(mid.x, mid.y, mid.z), mat);
  }
  const flaps: Array<(angle: number) => void> = [];
  const ailerons: Array<(angle: number) => void> = [];
  const elevators: Array<(angle: number) => void> = [];
  const seat = enamel(sport ? '#a45631' : '#53382c');
  oval([0, -0.049, -0.524], [0.52, 0.215, 0.225], black);
  oval([0, -0.31, -1.76], [0.165, 0.068, 0.126], black);
  stay([-0.245, -0.36, -1.35], [-0.25, -0.59, -1.26], 0.042, 0.045, black);
  // Pilot, headset and shoulder harness share the existing batches.
  const pilotZ = sport ? 0.06 : -0.046;
  oval([-0.25, 0.08, pilotZ], [0.184, 0.267, 0.108], trimPaint);
  oval([-0.25, 0.382, pilotZ - 0.018], [0.096, 0.128, 0.104], seat);
  oval([-0.25, 0.462, pilotZ - 0.013], [0.106, 0.069, 0.113], black);
  oval([-0.25, 0.448, pilotZ - 0.098], [0.106, 0.014, 0.091], black);
  for (const side of [-1, 1]) {
    oval([-0.25 + side * 0.097, 0.386, pilotZ], [0.029, 0.053, 0.041], chrome);
    stay(
      [-0.25 + side * 0.125, 0.218, pilotZ],
      [-0.25 + side * 0.064, -0.025, pilotZ - 0.095],
      0.024,
      0.012,
      black,
    );
    stay(
      [-0.25 + side * 0.161, 0.186, pilotZ],
      [-0.25 + side * 0.144, 0.016, pilotZ - 0.23],
      0.052,
      0.055,
      trimPaint,
    );
  }

  const lamps: number[] = [];
  const finSweep = acro ? 0.14 : sport ? 0.46 : bush ? 0.06 : 0.25;
  const finTop = 4.94 + 1.5 * finSweep;
  oval([0, 1.503, finTop - 0.1], [0.04, 0.025, 0.058], chrome);
  lamps.push(0, 1.546, finTop - 0.1);
  for (const side of [-1, 1]) {
    const half = new Group();
    half.scale.x = side;
    root.add(half);
    const y = acro ? -0.22 : sport ? -0.35 : 0.637;
    const chord = acro ? 1.78 : sport ? 1.69 : bush ? 1.66 : 1.61;
    const leading = acro ? -0.66 : sport ? -0.61 : -0.505;
    const tipY = acro ? -0.19 : sport ? -0.02 : bush ? 0.77 : 0.739;
    const rootSection: Section = [0, leading, leading + chord, y, 0.124];
    const inboard: Section = [0.56, leading, leading + chord, y, 0.124];
    const joint: Section = [
      span * 0.514,
      leading + (sport ? 0.16 : 0),
      leading + chord - (sport ? 0.05 : 0),
      (y + tipY) / 2,
      0.121,
    ];
    const end: Section = [
      span - 0.196,
      acro ? -0.34 : sport ? -0.17 : bush ? -0.51 : -0.39,
      acro ? 0.83 : sport ? 0.79 : bush ? 0.96 : 0.765,
      tipY,
      0.111,
    ];
    const tip: Section[] = poyraz
      ? [
          end,
          [span - 0.1, -0.095, 0.781, tipY + 0.032, 0.095],
          [span - 0.057, 0.08, 0.815, tipY + 0.134, 0.066],
          [span, 0.48, 0.87, tipY + 0.475, 0.045],
          [span, 0.51, 0.865, tipY + 0.493, 0.002],
        ]
      : [
          end,
          [span - 0.086, end[1] + 0.02, end[2] - 0.021, tipY, 0.1],
          [span - 0.016, end[1] + 0.09, end[2] - 0.086, tipY, 0.058],
          [span, end[1] + 0.13, end[2] - 0.157, tipY, 0.001],
        ];
    const foil = (rows: Section[], from: number, to: number) =>
      airfoil(rows, from, to, 0.019, span);
    const panels = [foil([rootSection, inboard, joint, end], 0, 0.748), foil(tip, 0, 1)];
    half.add(new Mesh(mergeGeometries(panels), wing));
    function hingeAt([x, front, back, height]: Section): Point {
      return [x, height + 0.01425 * (back - front), lerp(front, back, 0.75)];
    }
    flaps.push(
      hinge(half, foil([inboard, joint], 0.753, 1), wing, hingeAt(inboard), hingeAt(joint)),
    );
    ailerons.push(hinge(half, foil([joint, end], 0.753, 1), wing, hingeAt(joint), hingeAt(end)));
    if (!sport) {
      const strut: Point = [side * span * 0.565, 0.666, -0.131];
      stay([side * 0.44, -0.374, -0.362], strut, 0.031, 0.069, enamelPaint);
      oval([strut[0], 0.625, -0.131], [0.101, 0.063, 0.149], enamelPaint);
      if (bush) {
        stay([side * 0.44, -0.374, -0.362], [strut[0], 0.65, 0.586], 0.023, 0.045, trimPaint);
        stay([side * 2.19, 0.257, -0.22], [side * 2.19, 0.64, -0.22], 0.016, 0.019, chrome);
        stay([side * 0.44, -0.49, 0.1], [side * 0.83, -0.67, 0.1], 0.028, 0.03, trimPaint);
        stay([side * 0.83, -0.67, -0.14], [side * 0.83, -0.67, 0.32], 0.023, 0.042, trimPaint);
      }
    }
    const lensX = side * (span - (poyraz ? 0.127 : 0.023));
    const lensZ = end[1] + 0.21;
    oval([lensX, tipY + 0.018, lensZ], [0.05, 0.045, 0.1], chrome);
    lamps.push(
      lensX + side * 0.055,
      tipY + 0.035,
      lensZ,
      side * (span + 0.012),
      tipY + (poyraz ? 0.16 : 0.02),
      end[2] - 0.12,
    );
    for (const [a, b] of [
      [inboard, joint],
      [joint, end],
    ]) {
      const [x1, y1, z1] = hingeAt(a);
      const [x2, y2, z2] = hingeAt(b);
      for (const f of [0.09, 0.5, 0.91]) {
        oval(
          [side * lerp(x1, x2, f), lerp(y1, y2, f) - 0.055, lerp(z1, z2, f)],
          [0.021, 0.034, 0.092],
          chrome,
        );
      }
    }
    // Small cabin details visible through the wrap-around rear pane.
    for (const z of sport ? [0.245] : [0.139, 0.764]) {
      oval([side * 0.25, -0.216, z - 0.14], [0.211, 0.085, 0.215], seat);
      oval([side * 0.25, 0.017, z], [0.198, 0.293, 0.074], seat);
      oval([side * 0.25, 0.29, z], [0.13, 0.107, 0.061], seat);
    }
    oval([side * 0.285, 0.104, -1.91], [0.118, 0.067, 0.041], black);
    if (!sport) oval([side * 0.55, 0.071, 0.296], [0.021, 0.017, 0.088], chrome);

    const stabilizer: Section[] = [
      [0, 4.042, 5.547, 0.013, 0.091],
      [1.59, poyraz ? 4.76 : 4.514, poyraz ? 5.68 : 5.466, poyraz ? 0.19 : 0.035, 0.1],
    ];

    const cap: Section[] = [
      stabilizer[1],
      [1.67, stabilizer[1][1] + 0.035, stabilizer[1][2] - 0.012, stabilizer[1][3], 0.087],
      [1.724, stabilizer[1][1] + 0.099, stabilizer[1][2] - 0.049, stabilizer[1][3], 0.002],
    ];
    const tailPanels = [airfoil(stabilizer, 0, 0.615, 0, 1.724), airfoil(cap, 0, 1, 0, 1.724)];
    half.add(new Mesh(mergeGeometries(tailPanels), tail));
    stabilizer[0][0] = 0.143;
    elevators.push(
      hinge(
        half,
        airfoil(stabilizer, 0.625, 1, 0, 1.724),
        tail,
        [0, 0.013, 4.975],
        [1.59, stabilizer[1][3], lerp(stabilizer[1][1], stabilizer[1][2], 0.62)],
      ),
    );
  }
  // Dorsal fillet, swept vertical stabilizer and independent rudder.
  const fin: Section[] = [
    [0.035, 3.012, 5.539, 0, 0.087],
    [0.234, 3.79, 5.566, 0, 0.103],
    [0.336, 4.011, 5.585, 0, 0.108],
    [1.435, 4.827, 5.742, 0, 0.129],
    [1.49, 4.88, 5.741, 0, 0.085],
    [1.502, 4.91, 5.723, 0, 0.001],
  ];
  for (const row of fin) {
    const sweep = (finSweep - 0.25) * row[0];
    row[1] += sweep;
    row[2] += sweep;
  }
  const finFixed: Section[] = fin.map(([y, z, , , t]) => [y, z, 4.937 + finSweep * y, 0, t * 1.34]);
  function verticalFoil(sections: Section[]) {
    const foil = airfoil(sections, 0, 1, 0).rotateZ(Math.PI / 2);
    const uv = foil.getAttribute('uv');
    const pos = foil.getAttribute('position');
    for (let i = 0; i < pos.count; i++) uv.setXY(i, 1 - uv.getY(i), pos.getY(i) / 1.5);
    return foil;
  }
  root.add(
    new Mesh(
      verticalFoil(finFixed),
      new MeshStandardMaterial({ map: finPaint(id), roughness: 0.36 }),
    ),
  );
  const rudderSections: Section[] = fin.map(([y, , z], i) => [
    y,
    4.946 + finSweep * y,
    z,
    0,
    i === fin.length - 1 ? 0.002 : 0.121,
  ]);
  const rudderPaint = paintMap(256, 512, (c) => {
    c.fillStyle = id === 'c172' ? accent : trim;
    c.fillRect(0, 0, 256, 512);
    if (bush) {
      c.fillStyle = paint;
      for (let row = 0; row < 3; row++)
        for (let x = row % 2; x < 5; x += 2) c.fillRect(x * 52, row * 42, 52, 42);
    }
    if (sport) {
      c.fillStyle = accent;
      c.fillRect(0, 0, 256, 52);
      c.fill(new Path2D('M0 104 L125 52 H219 L0 163Z'));
    }
    c.fillStyle = 'rgba(112,36,33,0.27)';
    for (let y = 77; y < 512; y += 20) c.fillRect(45, y, 196, 3);
    if (id !== 'c172') return;
    c.fillStyle = paint;
    c.fill(new Path2D('M0 397 L256 483 V512 H0Z'));
    c.fillStyle = trim;
    c.fill(new Path2D('M0 412 L256 499 V512 H96 L0 482Z'));
  });
  const rudder = hinge(
    root,
    verticalFoil(rudderSections),
    new MeshStandardMaterial({ map: rudderPaint, roughness: 0.41 }),
    [0, 0, 4.941],
    [0, 1.5, finTop],
  );
  stay([0, 0.236, 2.151], [0, 0.596, 2.271], 0.012, 0.026, enamelPaint);
  stay([0, 0.234, 2.112], [0, 0.596, 2.271], 0.011, 0.022, enamelPaint);
  stay([0, -0.033, 4.421], [0, -0.269, 4.52], 0.022, 0.027, chrome);
  oval([0, -0.262, 4.52], [0.034, 0.033, 0.078], black);

  const wheelPaint = bush
    ? null
    : new MeshStandardMaterial({
        map: paintMap(256, 128, (c) => {
          c.fillStyle = paint;
          c.fillRect(0, 0, 256, 128);
          c.fillStyle = accent;
          c.fillRect(0, 27, 256, 7);
          c.fillRect(0, 94, 256, 7);
          c.fillStyle = trim;
          c.fillRect(0, 35, 256, 3);
          c.fillRect(0, 90, 256, 3);
        }),
      });
  const model = aircraftModel(id);
  const gearDrop = model.staticGroundCgHeightM + 0.047;
  // JSBSim XML ground-contact order: nose, left, right. Distances are relative to the CG.
  const wheels = [0, -1, 1].map((side) => {
    const gear = new Group();
    root.add(gear);
    const x = side * 1.118;
    const z = side ? 0.207 : -1.407;
    const r = bush ? (side ? 0.353 : 0.268) : side ? 0.208 : 0.17;
    gear.position.set(x, -gearDrop + r, z);
    if (side) {
      const axle: Point = [bush ? x * 0.86 : x, -gearDrop + r + 0.035, z];
      stay([0.338 * side, -0.36, 0.224], axle, 0.043, 0.102, bush ? trimPaint : enamelPaint);
      if (bush) {
        stay([side * 0.36, -0.37, 0.83], axle, 0.021, 0.026, trimPaint);
        stay([side * 0.36, -0.37, -0.38], axle, 0.021, 0.026, chrome);
      }
      oval([0.44 * side, -0.486, 0.215], [0.102, 0.096, 0.162], enamelPaint);
    } else {
      stay([0, -0.312, -1.297], [0, -1.018, -1.397], 0.049, 0.054, chrome);
      stay([0, -0.339, -1.297], [0, -0.843, -1.364], 0.068, 0.075, enamelPaint);
      gear.add(
        new Mesh(new CylinderGeometry(0.043, 0.042, 0.341, 12).translate(0, 0.188, 0), chrome),
      );
    }
    const tire = new Mesh(
      new TorusGeometry(r * 0.69, r * 0.31, 12, 28)
        .rotateY(Math.PI / 2)
        .scale(bush ? 1.42 : 1, 1, 1),
      black,
    );
    const hub = new Mesh(
      new CylinderGeometry(r * 0.53, r * 0.53, bush ? r * 0.94 : 0.124, 20).rotateZ(Math.PI / 2),
      chrome,
    );
    tire.add(hub);
    gear.add(tire);
    tire.castShadow = true;
    if (!wheelPaint) {
      const rim = new Mesh(
        new CylinderGeometry(r * 0.32, r * 0.32, r * 0.96, 20).rotateZ(Math.PI / 2),
        trimPaint,
      );
      const cap = new Mesh(
        new CylinderGeometry(r * 0.17, r * 0.17, r * 1.02, 14).rotateZ(Math.PI / 2),
        accentPaint,
      );
      tire.add(rim, cap);
      return { gear, tire, r };
    }
    // Streamlined wheel spats, with the wheel tread exposed beneath.
    const shell = loft(
      [
        [-0.263, 0.006, 0.034, 0.045],
        [-0.225, 0.097, -0.024, 0.156],
        [-0.144, 0.132, -0.068, 0.221],
        [0, 0.137, -0.079, 0.25],
        [0.167, 0.119, -0.059, 0.213],
        [0.376, 0.057, 0.024, 0.12],
        [0.455, 0.002, 0.06, 0.069],
      ],
      18,
    );
    const fairing = new Mesh(shell, wheelPaint);
    fairing.castShadow = true;
    fairing.scale.setScalar(r / 0.208);
    gear.add(fairing);
    return { gear, tire, r };
  });

  const prop = new Group();
  prop.position.set(0, 0.063, -1.995);
  root.add(prop);
  fixed(
    loft([
      [-0.27, 0.002, -0.002, 0.002],
      [-0.22, 0.077, -0.077, 0.077],
      [-0.125, 0.129, -0.129, 0.129],
      [-0.048, 0.147, -0.147, 0.147],
      [0.041, 0.144, -0.144, 0.144],
    ]).translate(0, 0.063, -1.995),
    trimPaint,
  );
  const bladePaint = new MeshStandardMaterial({
    color: '#13202d',
    transparent: true,
    forceSinglePass: true,
    side: DoubleSide,
  });
  const propTip = new MeshStandardMaterial({
    color: accent,
    transparent: true,
    forceSinglePass: true,
    side: DoubleSide,
  });
  for (const side of [-1, 1]) {
    const sections: Section[] = [
      [0.082, -0.043, 0.05, 0, 0.38],
      [0.36, -0.083, 0.061, 0, 0.204],
      [0.87, -0.04, 0.051, 0, 0.141],
    ];
    const tips: Section[] = [
      sections[2],
      [0.946, -0.025, 0.046, 0, 0.091],
      [0.952, -0.009, 0.023, 0, 0.01],
    ];
    for (const [outline, material] of [
      [sections, bladePaint],
      [tips, propTip],
    ] as const) {
      const geo = airfoil(outline, 0, 1, 0)
        .rotateX(1.287)
        .rotateZ((side * Math.PI) / 2);
      prop.add(new Mesh(geo, material));
    }
  }
  const blur = new MeshBasicMaterial({
    map: paintMap(256, 256, (c) => {
      const gradient = c.createRadialGradient(128, 128, 0, 128, 128, 128);
      gradient.addColorStop(0, '#19242e');
      gradient.addColorStop(0.28, '#243a46');
      gradient.addColorStop(0.89, 'rgba(62,72,81,.28)');
      gradient.addColorStop(0.91, 'rgba(226,92,30,.4)');
      gradient.addColorStop(1, 'rgba(226,92,30,.1)');
      c.fillStyle = gradient;
      c.fillRect(0, 0, 256, 256);
    }),
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
  });
  const disk = new Mesh(new CircleGeometry(0.952, 64), blur);
  disk.position.copy(prop.position);
  root.add(disk);

  for (const [material, geos] of parts) {
    const batch = new Mesh(mergeGeometries(geos), material);
    root.add(batch);
    exterior.push(batch);
    for (const g of geos) g.dispose();
  }
  // Bake the fixed surfaces once in aircraft space. Both cascades draw them
  // as one silhouette. Hinges, wheels and the window mask stay independent.
  const fixedShadows: BufferGeometry[] = [];
  root.updateMatrixWorld();
  root.traverse((child) => {
    if (!(child instanceof Mesh) || child === glass || child === disk) return;
    child.receiveShadow = true;
    if (child.geometry === body) child.castShadow = true;
    if (child.castShadow || child.parent === prop || child.parent instanceof Mesh) return;
    const mat = child.material;
    if (mat === chrome || mat === black || mat === seat || mat instanceof MeshBasicMaterial) return;
    fixedShadows.push(child.geometry.clone().applyMatrix4(child.matrixWorld));
  });
  // The two wing halves have opposite winding after mirroring.
  const silhouette = new Mesh(
    mergeGeometries(fixedShadows),
    new MeshBasicMaterial({ side: DoubleSide }),
  );
  silhouette.layers.set(SHADOW_ONLY_LAYER);
  silhouette.castShadow = true;
  root.add(silhouette);
  // Five navigation lights in one depth-tested draw. Additive falloff keeps
  // the halo local to the lamps without a full-screen bloom buffer.
  const lights = new Points(
    new BufferGeometry().setAttribute('position', new Float32BufferAttribute(lamps, 3)),
    new ShaderMaterial({
      uniforms: { phase: { value: 0 }, daylight: sky.daylight },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: `
        uniform float phase, daylight;
        varying vec3 tint;
        varying float glow;
        void main() {
          bool beacon = gl_VertexID == 0;
          bool strobe = gl_VertexID == 2 || gl_VertexID == 4;
          bool flash = beacon ? phase < .105 : strobe && (abs(phase-.55)<.04 || abs(phase-.71)<.04);
          tint = strobe ? vec3(.85,.94,1.) : gl_VertexID == 3 ? vec3(.02,1.,.26) : vec3(1.,.02,.006);
          glow = flash ? 1. : strobe ? 0. : .32;
          vec4 p = modelViewMatrix * vec4(position,1.);
          gl_Position = projectionMatrix * p;
          gl_PointSize = clamp(540./-p.z,16.,80.) * (flash ? 1.25 : .75) * (1.15-.38*daylight);
        }`,
      fragmentShader: `
        varying vec3 tint;
        varying float glow;
        void main(){
          float r = length(gl_PointCoord-.5)*2.;
          float intensity = 4. * (1.-smoothstep(.08,.27,r)) + .7*pow(max(0.,1.-r),3.);
          gl_FragColor = vec4(tint * intensity * glow,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }),
  );
  root.add(lights);
  const contact = createContactShadow(wheels);
  const travel = model.maxStrutTravelFt * FT_TO_M;
  let cockpit: ReturnType<typeof createCockpit> | undefined;
  contact.mesh.name = fleet[id].name + ' contact';
  return {
    root,
    dispose() {
      const materials = new Set<Material>();
      const geometry = new Set<BufferGeometry>();
      root.traverse((child) => {
        if (child instanceof Mesh || child instanceof Points) {
          materials.add(child.material);
          geometry.add(child.geometry);
        }
      });
      for (const g of geometry) g.dispose();
      for (const m of materials) {
        if (m instanceof MeshStandardMaterial || m instanceof MeshBasicMaterial) m.map?.dispose();
        m.dispose();
      }
      contact.mesh.geometry.dispose();
      contact.mesh.material.dispose();
    },
    contact: contact.mesh,
    setCockpit(inside: boolean) {
      if (inside && !cockpit) {
        cockpit = createCockpit(id, sky);
        cockpit.root.add(
          new Mesh(loft([...cowling, [-0.72, 0.52, -0.49, 0.251, 0.72]]), enamelPaint),
        );
        root.add(cockpit.root);
      }
      if (!cockpit) return;
      cockpit.root.visible = inside;
      // Preserve the exterior silhouette in the shadow pass.
      for (const mesh of exterior) mesh.layers.set(inside ? SHADOW_ONLY_LAYER : 0);
    },
    update(state: Readonly<FlightState>, dt: number, environment: EnvironmentQuery) {
      const inside = cockpit?.root.visible;
      if (inside && cockpit) cockpit.update(state, dt);
      for (let i = 0; i < 2; i++) {
        flaps[i](state.flaps * 30 * DEG2RAD);
        const angle = state.aileron * (i === 0 ? 1 : -1);
        ailerons[i](angle * (angle > 0 ? 20 : 15) * DEG2RAD);
        elevators[i](-state.elevator * (state.elevator > 0 ? 28 : 23) * DEG2RAD);
      }
      rudder(state.rudder * 16 * DEG2RAD);
      wheels[0].gear.rotation.y = -state.noseSteerRad;
      const speed = Math.hypot(state.velocity.x, state.velocity.z);
      for (let i = 0; i < wheels.length; i++) {
        const { gear, tire, r } = wheels[i];
        gear.position.y = -gearDrop + r + travel * state.gearCompression[i];
        if (state.gearCompression[i] > 0) tire.rotation.x -= (dt * speed) / r;
      }
      contact.update(state, root.quaternion, environment);
      const phase = lights.material.uniforms.phase;
      phase.value = (phase.value + dt) % 1.3;
      const spin = clamp((state.rpm - 150) / 750, 0, 1);
      for (const blade of prop.children) blade.castShadow = spin < 0.5;
      prop.rotation.z = (prop.rotation.z - (dt * state.rpm * TAU) / 60) % TAU;
      bladePaint.opacity = 1 - (inside ? 0.99 : 0.924) * spin;
      propTip.opacity = 1 - (inside ? 0.97 : 0.864) * spin;
      blur.opacity = spin * (inside ? 0.065 : 0.185);
      disk.visible = spin > 0;
    },
  };
}
