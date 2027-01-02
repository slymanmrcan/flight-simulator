import {
  BufferAttribute,
  BufferGeometry,
  Group,
  LineSegments,
  Points,
  ShaderMaterial,
  Vector3,
} from 'three';
import type { Quality } from '@/core/quality';
import type { FlightState } from '@/physics/FlightDynamics';
import type { Weather } from './Weather';

// Two endpoints per drop share a seed. Wrap a world-space volume around the
// camera, so turning the head never turns the rainfall and no CPU sorting is needed.
export function createRain(daylight: { value: number }) {
  const root = new Group();
  root.name = 'Rain';
  root.visible = false;
  const drift = new Vector3();
  const trail = new Vector3();
  const amount = { value: 0 };
  const time = { value: 0 };
  const speed = { value: 0 };
  const sport = { value: false };
  const pixelScale = { value: 1 };
  let seed = 172;
  function seeds(count: number, paired: boolean) {
    const geometry = new BufferGeometry();
    const stride = paired ? 6 : 3;
    const data = new Float32Array(count * stride);
    for (let i = 0; i < data.length; i += stride) {
      for (let j = 0; j < 3; j++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        data[i + j] = seed / 4294967296;
        if (paired) data[i + j + 3] = data[i + j];
      }
    }
    geometry.setAttribute('position', new BufferAttribute(data, 3));
    return geometry;
  }
  const streaks = new LineSegments(
    seeds(7800, true),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { drift: { value: drift }, trail: { value: trail }, amount, daylight },
      vertexShader: `
        uniform vec3 drift, trail;
        varying float opacity;
        void main() {
          vec3 p = mod(position*24. + drift - cameraPosition + 12.,24.) - 12.;
          float d = length(p);
          float tail = float(gl_VertexID % 2);
          opacity = smoothstep(1.6,3.5,d) * (1.-smoothstep(6.,12.,d))
                  * (.16+.28*position.y) * (1.-.87*tail);
          p += trail * (tail-.5) * (.7+.65*position.x);
          gl_Position = projectionMatrix * vec4(mat3(viewMatrix)*p,1.);
        }
      `,
      fragmentShader: `
        uniform float amount, daylight;
        varying float opacity;
        void main() {
          gl_FragColor = vec4(vec3(.69,.81,.9)*(.13+daylight),opacity*amount);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  streaks.frustumCulled = false;
  streaks.renderOrder = 4;
  // The windshield follows the two cockpit frame shapes. Beads stick, then
  // slide down at rest or blow up the sloped pane at speed.
  const beads = new Points(
    seeds(460, false),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { amount, daylight, time, speed, sport, pixelScale },
      vertexShader: `
        uniform float time, speed, pixelScale;
        uniform bool sport;
        varying float opacity;
        void main() {
          float age = fract(time*(.18+.28*position.z)+position.x*91.);
          float y = position.y + (speed*1.5-.38)*pow(age,4.)*position.z;
          vec3 p = vec3((position.x-.5)*mix(1.03,.9,y),
                        mix(.342,sport ? .715 : .646,y),mix(-.604,sport ? -.21 : -.335,y));
          vec4 view = modelViewMatrix*vec4(p,1.);
          gl_Position = projectionMatrix*view;
          float size = .27+.73*position.z*position.z;
          gl_PointSize = clamp(pixelScale*size*projectionMatrix[1][1]/max(.24,-view.z),1.6,21.);
          opacity = smoothstep(0.,.06,age)*(1.-smoothstep(.84,1.,age))
                  *smoothstep(0.,.05,y)*(1.-smoothstep(.94,1.,y));
        }
      `,
      fragmentShader: `
        uniform float amount, daylight;
        varying float opacity;
        void main() {
          vec2 p = gl_PointCoord*2.-1.;
          p.x *= 1.12 + .16*p.y;
          float r = length(p);
          if (r>1.) discard;
          float rim = smoothstep(.38,.88,r);
          float glint = 1.-smoothstep(.06,.34,length(p-vec2(-.24,-.42)));
          float light = glint + rim*smoothstep(-.2,.8,p.y);
          vec3 color = (vec3(.021,.039,.055) + vec3(.9,1.,1.12)*light)*(.21+.92*daylight);
          gl_FragColor = vec4(color,amount*opacity*(.094+.45*rim+.7*glint)*(1.-smoothstep(.8,1.,r)));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    }),
  );
  beads.frustumCulled = false;
  beads.renderOrder = 5;
  beads.onBeforeRender = (renderer) => {
    pixelScale.value = (renderer.getRenderTarget()?.height ?? renderer.domElement.height) * 0.0038;
  };
  root.add(streaks, beads);

  return {
    root,
    update(
      s: Readonly<FlightState>,
      weather: Weather,
      dt: number,
      cockpit: boolean,
      canopy: boolean,
      quality: Quality,
    ) {
      root.visible = weather.rain > 0;
      if (!root.visible) return;
      amount.value = weather.rain;
      time.value = (time.value + dt) % 3600;
      const { wind } = weather;
      trail.set(wind.x, wind.y - 8.4, wind.z);
      drift.addScaledVector(trail, dt);
      drift.x %= 24;
      drift.y %= 24;
      drift.z %= 24;
      trail.sub(s.velocity).multiplyScalar(-0.011);
      streaks.geometry.setDrawRange(0, quality.raindrops);
      beads.visible = cockpit;
      if (cockpit) {
        sport.value = canopy;
        speed.value = Math.min(1, s.tas / 52);
        beads.position.copy(s.position);
        beads.quaternion.copy(s.orientation);
      }
    },
  };
}
