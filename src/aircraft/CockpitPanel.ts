import {
  CircleGeometry,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  type Texture,
} from 'three';
import type { SkyUniforms } from '@/environment/Daylight';
import type { FlightState } from '@/physics/FlightDynamics';
import { clamp, DEG2RAD, M_TO_FT, MPS_TO_KT, MPS_TO_FPM, RAD2DEG } from '@/utils/math';
import { paintMap } from './AircraftPaint';
import { fleet, type AircraftId } from './fleet';

type Ink = CanvasRenderingContext2D;
const white = '#f5f2dd';
const amber = '#ffae38';
const tau = Math.PI * 2;
export const columns = [308, 555, 802, 1542, 1782];
export const upper = 151,
  lower = 391;

function text(c: Ink, label: string, x: number, y: number, size: number, color = white) {
  c.fillStyle = color;
  c.font = 'bold ' + size + 'px Arial, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(label, x, y);
}

function disc(c: Ink, x: number, y: number, r: number, color: string | CanvasGradient) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
}

function box(
  c: Ink,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string | CanvasGradient,
) {
  c.fillStyle = color;
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fill();
}

function screw(c: Ink, x: number, y: number) {
  disc(c, x, y + 2, 7, '#080c0f');
  disc(c, x, y, 6, '#74797b');
  disc(c, x, y + 1, 5, '#363a3d');
  c.save();
  c.translate(x, y);
  c.rotate(x + y);
  c.fillStyle = '#080a0c';
  c.fillRect(-4, -1, 8, 2);
  c.fillRect(-1, -4, 2, 8);
  c.restore();
}

function arc(c: Ink, r: number, start: number, end: number, width: number, color: string) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.arc(0, 0, r, (start - 90) * DEG2RAD, (end - 90) * DEG2RAD);
  c.stroke();
}

// Angles on instrument faces are clockwise from twelve o'clock.
function scale(
  c: Ink,
  start: number,
  sweep: number,
  divisions: number,
  major: number,
  step: number,
) {
  for (let i = 0; i <= divisions; i++) {
    const angle = (start + (sweep * i) / divisions) * DEG2RAD;
    c.save();
    c.rotate(angle);
    c.fillStyle = white;
    c.fillRect(-1.4, -88, 2.8, i % major === 0 ? 13 : 6);
    c.restore();
    if (i % major === 0)
      text(c, String((i / major) * step), 62 * Math.sin(angle), -62 * Math.cos(angle), 17);
  }
}

function dial(c: Ink, x: number, y: number, paint: () => void) {
  c.save();
  c.translate(x, y);
  box(c, -116, -114, 232, 232, 24, '#090c0f');
  const caseColor = c.createLinearGradient(0, -115, 0, 115);
  caseColor.addColorStop(0, '#55595a');
  caseColor.addColorStop(0.055, '#2e3031');
  caseColor.addColorStop(0.94, '#191a1c');
  caseColor.addColorStop(1, '#0e1011');
  box(c, -115, -115, 230, 227, 22, caseColor);
  for (const sx of [-95, 95]) for (const sy of [-94, 94]) screw(c, sx, sy);
  disc(c, 0, 0, 109, '#090a0c');
  disc(c, 0, 0, 105, caseColor);
  disc(c, 0, 0, 99, '#030506');
  disc(c, 0, 2, 95, '#515457');
  const face = c.createRadialGradient(-20, -55, 8, 0, 0, 99);
  face.addColorStop(0, '#262d34');
  face.addColorStop(0.87, '#101419');
  face.addColorStop(1, '#030507');
  disc(c, 0, 0, 93, face);
  paint();
  const reflection = c.createLinearGradient(-32, -82, 20, 16);
  reflection.addColorStop(0, '#cbe6ff28');
  reflection.addColorStop(0.72, '#cbe6ff06');
  reflection.addColorStop(0.74, '#cbe6ff00');
  c.globalCompositeOperation = 'source-atop';
  disc(c, 0, 0, 92, reflection);
  c.restore();
}

function knob(c: Ink, x: number, y: number, r: number) {
  disc(c, x, y + 5, r + 4, '#07090a');
  disc(c, x, y, r, '#61656a');
  for (let a = 0; a < 360; a += 12)
    disc(c, x + Math.cos(a * DEG2RAD) * (r - 1), y + Math.sin(a * DEG2RAD) * (r - 1), 2, '#101214');
  disc(c, x, y + 2, r * 0.8, '#101314');
  disc(c, x, y, r * 0.74, '#26282b');
  box(c, x - 2, y - r * 0.78, 4, r * 0.42, 1, white);
}

function panelPaint(id: AircraftId) {
  return paintMap(2400, 900, (c) => {
    c.scale(1.25, 1.25);
    const metal = c.createLinearGradient(0, 0, 0, 720);
    metal.addColorStop(0, '#171c1e');
    metal.addColorStop(0.16, '#55595b');
    metal.addColorStop(0.55, '#474b4d');
    metal.addColorStop(1, '#202429');
    c.fillStyle = metal;
    c.fillRect(0, 0, 1920, 720);
    // A light powder coat, batched by color and baked with the dial faces.
    let seed = 777;
    for (const speck of ['#ffffff16', '#00000026']) {
      c.fillStyle = speck;
      for (let i = 0; i < 2400; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        c.fillRect(seed % 1920, (seed >>> 15) % 720, 1.5, 1.5);
      }
    }
    for (let x = 25; x < 1920; x += 170) screw(c, x, 18);
    for (const x of columns.slice(0, 3)) screw(c, x, 515);
    box(c, 78, 42, 110, 60, 5, '#121719');
    text(c, fleet[id].registration, 133, 73, 23);
    for (const y of [189, 361]) {
      disc(c, 115, y, 61, '#16191c');
      disc(c, 115, y, 57, '#858887');
      disc(c, 115, y, 53, '#13171b');
      for (let n = -4; n <= 4; n++) {
        const w = Math.sqrt(47 ** 2 - (n * 10) ** 2);
        box(c, 115 - w, y + n * 10, w * 2, 5, 2, '#50565a');
      }
    }
    text(c, 'CABIN AIR', 115, 458, 16);
    knob(c, 115, 502, 24);

    dial(c, columns[0], upper, () => {
      arc(c, 86, -74, 68, 7, '#58c88d');
      arc(c, 86, 68, 122, 7, '#f5c53c');
      arc(c, 87, 120, 124, 14, '#ff4e34');
      arc(c, 78, -88, -18, 5, white);
      scale(c, -150, 300, 40, 4, 20);
      // Below the hub, clear of the needle at cruise speed.
      text(c, 'AIRSPEED', 0, 25, 12);
      text(c, 'KNOTS', 0, 40, 12);
    });
    // The gyro cards sit just behind these openings. Fixed reference marks
    // stay on the front pane as the aircraft banks and changes heading.
    dial(c, columns[1], upper, () => {
      c.globalCompositeOperation = 'destination-out';
      disc(c, 0, 0, 90, '#fff');
      c.globalCompositeOperation = 'source-over';
      for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
        c.save();
        c.rotate(a * DEG2RAD);
        c.fillStyle = white;
        c.fillRect(-1.7, -89, 3.4, a % 30 ? 7 : 13);
        c.restore();
      }
      box(c, -64, -3, 43, 7, 2, amber);
      box(c, 21, -3, 43, 7, 2, amber);
      box(c, -27, 0, 6, 13, 2, amber);
      box(c, 21, 0, 6, 13, 2, amber);
      disc(c, 0, 0, 4, amber);
    });
    dial(c, columns[2], upper, () => {
      scale(c, 0, (360 * 49) / 50, 49, 5, 1);
      text(c, 'ALT', 0, -32, 16);
      text(c, 'FEET', 0, 36, 13);
      box(c, 20, -9, 44, 18, 2, '#090909');
      text(c, '1013', 42, 0, 13);
    });
    dial(c, columns[0], lower, () => {
      text(c, 'TURN', 0, -49, 14);
      text(c, 'COORDINATOR', 0, -33, 11);
      text(c, 'L', -65, 47, 18);
      text(c, 'R', 65, 47, 18);
      text(c, '2 MIN', 0, 70, 13);
      for (const angle of [-110, -90, 90, 110]) arc(c, 81, angle - 2, angle + 2, 14, white);
      box(c, -52, 33, 104, 22, 10, '#dedfc8');
      for (const x of [-13, 11]) box(c, x, 33, 2, 22, 0, '#222');
    });
    dial(c, columns[1], lower, () => {
      c.globalCompositeOperation = 'destination-out';
      disc(c, 0, 0, 90, '#fff');
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = amber;
      c.fill(
        new Path2D(
          'M0 -88 L-8 -71 H8Z M-3 -39 Q0 -47 3 -39 L5 -8 L42 3 V8 L5 4 L3 30 L15 36 V40 H-15 V36 L-3 30 L-5 4 L-42 8 V3 L-5 -8Z',
        ),
      );
    });
    dial(c, columns[2], lower, () => {
      scale(c, -90, 150, 20, 5, 5);
      scale(c, -90, -150, 20, 5, 5);
      text(c, 'VERTICAL', 4, -26, 12);
      text(c, 'SPEED', 4, -13, 12);
      text(c, '100 FT/MIN', 3, 23, 12);
      text(c, 'UP', -46, -15, 10);
      text(c, 'DN', -46, 15, 10);
    });
    dial(c, columns[3], upper, () => {
      arc(c, 86, 38, 95, 7, '#65be80');
      arc(c, 86, 118, 122, 13, '#ff5435');
      scale(c, -150, 300, 30, 5, 5);
      text(c, 'RPM', 0, -25, 16);
      text(c, '× 100', 0, 32, 14);
    });
    dial(c, columns[4], upper, () => {
      arc(c, 86, -120, -90, 8, '#ec6334');
      arc(c, 86, -84, 120, 6, '#56ab78');
      scale(c, -120, 240, 20, 5, 25);
      text(c, 'FUEL', 0, -29, 16);
      text(c, 'PERCENT', 0, 32, 13);
    });

    // Recessed avionics tray and textured lower console.
    box(c, 940, 16, 464, 682, 16, '#08090a');
    box(c, 947, 23, 450, 666, 12, '#25282a');
    for (const x of [967, 1377]) for (const y of [43, 664]) screw(c, x, y);
    text(c, 'ALTITUDE     /     FLIGHT DATA', 1172, 56, 19);
    box(c, 969, 82, 406, 310, 9, '#090b0c');
    for (let i = 0; i < 3; i++) {
      knob(c, 1006 + i * 166, 451, 33);
      text(c, ['VOL', 'DIM', 'SEL'][i], 1006 + i * 166, 508, 14);
    }
    box(c, 1432, 289, 460, 222, 12, '#25292b');
    text(c, fleet[id].name.toUpperCase(), 1662, 352, 39);
    text(c, fleet[id].registration, 1662, 402, 25, white);
    box(c, 1505, 439, 314, 5, 2, fleet[id].accent);
    for (const x of [1454, 1870]) for (const y of [311, 490]) screw(c, x, y);
    box(c, 0, 541, 1920, 179, 4, '#242628');
    box(c, 0, 541, 1920, 5, 1, '#0a0c0d');
    const switches = ['BAT', 'ALT', 'AVIONICS', 'BEACON', 'NAV', 'TAXI', 'LAND', 'STROBE', 'PITOT'];
    switches.forEach((label, i) => {
      const x = 77 + i * 89;
      text(c, label, x, 581, 14);
      box(c, x - 25, 600, 50, 79, 6, '#0e1011');
      if (label === 'LAND') return;
      box(c, x - 20, 604, 40, 60, 4, i < 2 ? '#b73722' : '#484d50');
      box(c, x - 15, 615, 30, 4, 2, white);
    });
    ['THROTTLE', 'MIXTURE', 'FLAPS'].forEach((s, i) => text(c, s, 1020 + i * 200, 578, 18));
    for (let i = 0; i < 4; i++) knob(c, 1590 + 80 * i, 630, 23);
  });
}

function horizonMap() {
  const map = paintMap(640, 640, (c) => {
    c.translate(320, 320);
    const grad = c.createLinearGradient(0, -200, 0, 200);
    grad.addColorStop(0, '#1067b6');
    grad.addColorStop(0.5, '#5aaff0');
    grad.addColorStop(0.501, '#b3662d');
    grad.addColorStop(1, '#5d2e19');
    c.fillStyle = grad;
    c.fillRect(-320, -320, 640, 640);
    box(c, -220, -2, 440, 4, 0, '#fff');
    for (let n = -50; n <= 50; n += 5) {
      if (!n) continue;
      const w = n % 10 ? 22 : 48;
      box(c, -w, -n * 4 - 1.5, w * 2, 3, 1, white);
      if (n % 10 === 0) for (const x of [-69, 69]) text(c, String(Math.abs(n)), x, -n * 4, 20);
    }
  });
  map.repeat.set(0.5, 0.5);
  map.offset.set(0.25, 0.25);
  return map;
}

function compassMap() {
  return paintMap(512, 512, (c) => {
    c.translate(256, 256);
    c.fillStyle = '#131b22';
    c.fillRect(-256, -256, 512, 512);
    for (let i = 0; i < 72; i++) {
      box(c, -3, -245, 6, i % 2 ? 16 : 29, 1, white);
      if (i % 6 === 0)
        text(
          c,
          i % 18 === 0 ? 'NESW'[i / 18] : String(i / 2),
          0,
          -180,
          42,
          i % 18 === 0 ? amber : white,
        );
      c.rotate(5 * DEG2RAD);
    }
    arc(c, 121, 0, 360, 2, '#929598');
  });
}

// Panel coordinates are measured on the 1920 x 720 face drawing. The pitch
// ladder and heading card rotate behind fixed glass, not with the pilot's gaze.
export function createCockpitPanel(
  id: AircraftId,
  sky: SkyUniforms,
  landingLights: { value: boolean },
) {
  const root = new Group();
  root.name = 'Instruments';
  root.scale.setScalar(0.0006);
  root.rotation.x = -0.36;
  root.position.set(0, 0.294, -0.552);
  const faceMap = panelPaint(id);
  const face = new MeshBasicMaterial({ map: faceMap, alphaTest: 0.5 });
  face.onBeforeCompile = (shader) => {
    shader.uniforms.daylight = sky.daylight;
    shader.uniforms.landingLights = landingLights;
    shader.fragmentShader =
      'uniform float daylight; uniform bool landingLights;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      // The LAND rocker sits in the same panel atlas as the other switches.
      vec2 rocker=vMapUv*vec2(1920.,720.)-vec2(611.,81.);
      if (abs(rocker.x)<20. && abs(rocker.y)<34.) {
        float pos=landingLights?rocker.y:-rocker.y;
        outgoingLight = vec3(.036+.064*smoothstep(-19.,23.,pos));
        if (abs(rocker.x)<14. && abs(pos-19.)<5.) outgoingLight=landingLights?vec3(.24,2.,.72):vec3(.29);
      }
      // Leave the markings backlit while the powder coat falls into shadow.
      float paint=max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b);
      vec3 lamp=mix(vec3(.09,.10,.14),vec3(.67,.41,.21),smoothstep(.12,.6,paint));
      outgoingLight *= mix(lamp,vec3(.88,.91,.95),daylight);
      #include <opaque_fragment>
    `,
      );
  };
  const panel = new Mesh(new PlaneGeometry(1920, 720), face);
  panel.position.y = -360;
  root.add(panel);

  function card(name: string, map: Texture, y: number) {
    const mesh = new Mesh(new CircleGeometry(98, 64), new MeshBasicMaterial({ map }));
    mesh.position.set(columns[1] - 960, -y, -2);
    mesh.name = name;
    root.add(mesh);
    return mesh;
  }
  const horizon = card('Attitude', horizonMap(), upper);
  const compass = card('Heading', compassMap(), lower);

  const ink = new MeshBasicMaterial({ color: white });
  // Bank index on the moving gyro and the long-range altimeter pointer.
  const indexShape = new Shape();
  indexShape.moveTo(-8, 61);
  indexShape.lineTo(0, 76);
  indexShape.lineTo(8, 61);
  const index = new ShapeGeometry(indexShape);
  const bank = new Mesh(index, ink);
  bank.position.z = 1;
  horizon.add(bank);
  const needleShape = new Shape();
  needleShape.moveTo(-4, -16);
  needleShape.lineTo(-4, 65);
  needleShape.lineTo(0, 85);
  needleShape.lineTo(4, 65);
  needleShape.lineTo(4, -16);
  const hand = new ShapeGeometry(needleShape);
  function needle(name: string, x: number, y: number, geometry = hand) {
    const mesh = new Mesh(geometry, ink);
    mesh.name = name;
    mesh.position.set(x - 960, -y, 4);
    root.add(mesh);
    return mesh;
  }
  const speed = needle('Airspeed', columns[0], upper);
  const altitude = needle('Hundreds', columns[2], upper);
  const thousands = needle('Thousands', columns[2], upper);
  thousands.scale.set(1.8, 0.57, 1);
  thousands.position.z = 3;
  const tenThousands = needle('Ten thousands', columns[2], upper, index);
  tenThousands.scale.set(1, 1.2, 1);
  tenThousands.position.z = 2;
  const climb = needle('Vertical speed', columns[2], lower);
  const rpm = needle('RPM', columns[3], upper);
  const fuel = needle('Fuel', columns[4], upper);
  const airplane = new Shape();
  airplane.moveTo(-67, 3);
  airplane.lineTo(-4, 3);
  airplane.lineTo(-3, 24);
  airplane.lineTo(3, 24);
  airplane.lineTo(4, 3);
  airplane.lineTo(67, 3);
  airplane.lineTo(67, -3);
  airplane.lineTo(-67, -3);
  const turn = needle('Turn', columns[0], lower, new ShapeGeometry(airplane));
  const ball = new Mesh(
    new SphereGeometry(10, 14, 10),
    new MeshBasicMaterial({ color: '#080a0b' }),
  );
  ball.position.set(columns[0] - 960, -lower - 44, 4);
  ball.name = 'Slip';
  root.add(ball);

  // Only this small LCD ever needs a texture upload during flight.
  const display = paintMap(384, 288, () => {});
  display.generateMipmaps = false;
  display.minFilter = LinearFilter;
  display.anisotropy = 1;
  const screen = new Mesh(new PlaneGeometry(384, 288), new MeshBasicMaterial({ map: display }));
  screen.position.set(212, -237, 2);
  screen.name = 'Flight data';
  root.add(screen);
  const c = (display.image as HTMLCanvasElement).getContext('2d')!;
  // The time picker also renders still frames while physics is paused.
  panel.onBeforeRender = () => {
    const day = sky.daylight.value;
    ink.color.setRGB(0.85, 0.55 + 0.34 * day, 0.31 + 0.56 * day);
    horizon.material.color.setScalar(0.33 + 0.67 * day);
    compass.material.color.setScalar(0.55 + 0.45 * day);
    screen.material.color.setScalar(0.59 + 0.41 * day);
  };
  let refresh = 0;
  let previous = '';
  function updateScreen(s: Readonly<FlightState>, kt: number, ft: number, fpm: number) {
    const speed = Math.round(kt);
    const altitude = Math.round(ft);
    const heading = Math.round(s.heading * RAD2DEG + 360) % 360;
    const vs = Math.round(fpm / 10) * 10;
    const rpm = Math.round(s.rpm);
    const throttle = Math.round(s.throttle * 100);
    const flap = Math.round(s.flaps * 30);
    const fuel = Math.round(s.fuel * 100);
    const values = [speed, altitude, heading, vs, rpm, throttle, flap, fuel, s.engineRunning].join(
      '/',
    );
    if (values === previous) return;
    previous = values;
    c.fillStyle = '#07131c';
    c.fillRect(0, 0, 384, 288);
    const field = (x: number, y: number, label: string, value: string, color: string) => {
      text(c, label, x, y, 17, '#86b0c4');
      text(c, value, x, y + 37, 41, color);
    };
    field(96, 23, 'IAS   KT', String(speed), '#88f7bc');
    field(288, 23, 'ALT   FT', String(altitude), '#e7f8ff');
    field(96, 118, 'HDG   °', String(heading).padStart(3, '0'), '#70dafb');
    field(288, 118, 'V/S   FPM', (vs > 0 ? '+' : '') + vs, '#e7f8ff');
    box(c, 10, 92, 364, 2, 0, '#294250');
    box(c, 10, 188, 364, 2, 0, '#294250');
    box(c, 191, 10, 2, 168, 0, '#294250');
    text(c, 'RPM  ' + rpm, 96, 216, 23, s.engineRunning ? '#88f7bc' : amber);
    text(c, 'THR  ' + throttle + '%', 288, 216, 23, white);
    text(c, 'FLAP  ' + flap + '°', 96, 262, 23, flap > 0 ? amber : white);
    text(c, 'FUEL  ' + fuel + '%', 288, 262, 23, fuel < 15 ? amber : '#88f7bc');
    display.needsUpdate = true;
  }
  return {
    root,
    update(s: Readonly<FlightState>, dt: number) {
      const kt = s.ias * MPS_TO_KT;
      const ft = Math.max(0, s.altitudeMSL * M_TO_FT);
      const fpm = s.verticalSpeed * MPS_TO_FPM;
      speed.rotation.z = (150 - 300 * clamp(kt / 200, 0, 1)) * DEG2RAD;
      altitude.rotation.z = (-tau * (ft % 1000)) / 1000;
      thousands.rotation.z = (-tau * (ft % 10000)) / 10000;
      tenThousands.rotation.z = (-tau * ft) / 100000;
      climb.rotation.z = (90 - 150 * clamp(fpm / 2000, -1, 1)) * DEG2RAD;
      rpm.rotation.z = (150 - 300 * clamp(s.rpm / 3000, 0, 1)) * DEG2RAD;
      fuel.rotation.z = (120 - 240 * s.fuel) * DEG2RAD;
      compass.rotation.z = s.heading;
      horizon.rotation.z = s.roll;
      horizon.material.map!.offset.y = 0.25 + clamp((s.pitch * RAD2DEG) / 160, -0.25, 0.25);
      // The turn coordinator senses yaw plus a smaller roll-rate component.
      const rate = -s.angularVelocity.y - 0.18 * s.angularVelocity.z;
      turn.rotation.z = -clamp(rate / (3 * DEG2RAD), -1.6, 1.6) * 20 * DEG2RAD;
      ball.position.x = columns[0] - 960 + clamp(s.sideslip * 225, -39, 39);
      refresh -= dt;
      if (refresh <= 0 || dt === 0) {
        updateScreen(s, kt, ft, fpm);
        refresh = dt === 0 ? 0.1 : refresh + 0.1;
      }
    },
  };
}
