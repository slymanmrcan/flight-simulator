import {
  Data3DTexture,
  DataTexture,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  PlaneGeometry,
  RedFormat,
  RepeatWrapping,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type Camera,
  type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { QUALITY, type Quality } from '@/core/quality';
import type { SkyUniforms } from './Daylight';
import { WEATHER, type WeatherId } from './Weather';
import { WEATHER_SIZE, VOLUME_SIZE, type cloudNoise } from './cloudNoise';

export const CLOUD_SPAN = 24000;
/** Samples taken at once when there is no history, so that a cut never shows their pattern. */
const WARM_UP = 8;
const BASE = 1570;
const TOP = 3200;

// Accumulate ambient light, direct light and distance, all weighted by opacity.
// The full-resolution draw can then depth-test against the MSAA scene without
// copying its depth buffer or blurring the silhouette of the plane.
const march = `
  varying vec3 ray;
  uniform vec3 eye;
  uniform vec3 sun;
  uniform sampler2D weather;
  uniform float cloudCover;
  uniform highp sampler3D billows;
  uniform vec2 cloudOffset;
  uniform sampler2D history;
  uniform mat4 previousView;
  uniform vec2 drift;
  uniform float frame;
  const float base = ${BASE}.;
  const float top = ${TOP}.;
  const float range = 26000.;
  const int steps = 36;

  float density(vec3 p, float h) {
    if (h >= 1. || h <= 0.) return 0.;
    float cover = textureLod(weather, p.xz / ${CLOUD_SPAN}., 0.).r;
    // A shallow condensation floor and increasingly sparse, rounded turrets.
    float body = cover + cloudCover - .614 - .46*h*h - .58*(1.-smoothstep(0.,.145,h))
      - .5*smoothstep(.86,1.,h);
    if (body < -.25) return 0.;
    float shape = textureLod(billows, p / 3000., 0.).r;
    body += .49*(shape-.48);
    if (body < -.09) return 0.;
    float erosion = textureLod(billows, p.zxy / 600., 0.).r;
    return smoothstep(0.,.14,body + .17*(erosion-.48));
  }

  void main() {
    vec3 d = normalize(ray);
    float y = abs(d.y) < .00001 ? .00001 : d.y;
    vec2 ends = (vec2(base,top)-eye.y) / y;
    float start = max(0.,min(ends.x,ends.y));
    float end = min(range,max(ends.x,ends.y));
    gl_FragColor = vec4(0.);
    if (start >= end) return;

    // Interleaved gradient noise stratifies successive samples along each ray.
    float jitter = fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))) + frame*.618034);
    vec3 origin = eye;
    origin.xz += cloudOffset;
    vec4 cloud = vec4(0.);
    float span = end-start;
    float stepSize = span/float(steps);
    float hit = start + span*.38;
    for (int i=0; i<steps; i++) {
      // Spend more samples near the viewer when inside the layer.
      float u = (float(i)+jitter)/float(steps);
      float t = start + span*u*(.34 + .66*u);
      vec3 p = origin + t*d;
      float h = (p.y-base)/(top-base);
      float rho = density(p,h);
      if (rho > 0.) {
        float ds = stepSize*(.34+1.32*u);
        float a = (1.-cloud.a)*(1.-exp(-.013*ds*rho));
        float shadow = .51*rho
          + 2.15*density(p+sun*130.,h+sun.y*130./(top-base))
          + 2.65*density(p+sun*470.,h+sun.y*470./(top-base));
        float diffuse = exp(-shadow) + .12*exp(-.35*shadow);
        cloud += vec4(h,diffuse,t,1.)*a;
        if (cloud.a>.992) break;
      }
    }
    if (cloud.a>.001) hit = cloud.b/cloud.a;
    cloud *= 1.-smoothstep(11800.,range,hit);

    // Reproject the mean scattering point, including the wind since last frame.
    if (frame>0.) {
      vec3 point = eye + d*hit;
      point.xz += drift;
      vec4 prev = previousView * vec4(point,1.);
      vec2 uv = prev.xy/prev.w*.5+.5;
      if (prev.w>0. && all(greaterThan(uv,vec2(0.))) && all(lessThan(uv,vec2(1.)))) {
        vec4 old = textureLod(history,uv,0.);
        // Average the first samples evenly, then fade older ones out.
        cloud = mix(cloud,old,min(.88,frame/(frame+1.)));
      }
    }
    gl_FragColor = cloud;
  }
`;

export function createClouds(light: SkyUniforms, noise: ReturnType<typeof cloudNoise>) {
  const weather = new DataTexture(noise.weather, WEATHER_SIZE, WEATHER_SIZE, RedFormat);
  const billows = new Data3DTexture(noise.volume, VOLUME_SIZE, VOLUME_SIZE, VOLUME_SIZE);
  billows.format = RedFormat;
  billows.wrapR = RepeatWrapping;
  for (const field of [weather, billows]) {
    field.wrapS = field.wrapT = RepeatWrapping;
    field.magFilter = field.minFilter = LinearFilter;
    field.needsUpdate = true;
  }
  // Start the ridge tour in a gap between two banks.
  const offset = new Vector2(1350, -300);
  const uniforms = {
    weather: { value: weather },
    cloudOffset: { value: offset },
    volumetric: { value: false },
    cloudCover: { value: 0 },
  };
  let divisor = QUALITY.medium.cloudDivisor;
  const target = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  let read = target(),
    write = target();
  const previousView = new Matrix4();
  const view = new Matrix4();
  const previousEye = new Vector3();
  const previousSun = new Vector3();
  const previousOffset = new Vector2();
  const drift = new Vector2();
  const frame = { value: 0 };
  const unproject = new Matrix4();
  const eye = new Vector3();
  const history = { value: read.texture };
  const pass = new FullScreenQuad(
    new ShaderMaterial({
      uniforms: {
        ...uniforms,
        sun: light.sun,
        billows: { value: billows },
        frame,
        history,
        drift: { value: drift },
        eye: { value: eye },
        unproject: { value: unproject },
        previousView: { value: previousView },
      },
      vertexShader: `
      uniform mat4 unproject;
      varying vec3 ray;
      void main() {
        gl_Position = vec4(position.xy,0.,1.);
        ray = (unproject*vec4(position.xy,1.,1.)).xyz;
      }
    `,
      fragmentShader: march,
      depthWrite: false,
      depthTest: false,
    }),
  );
  const result = { value: write.texture };
  const mesh = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: { ...light, ...uniforms, result, unproject: { value: unproject } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform mat4 unproject;
      varying vec3 ray;
      varying vec2 tex;
      varying vec2 depth;
      void main() {
        gl_Position = vec4(position.xy,0.,1.);
        tex = uv;
        ray = (unproject*vec4(position.xy,1.,1.)).xyz;
        depth = vec2(.5-.5*projectionMatrix[2][2],.5*projectionMatrix[3][2]);
      }
    `,
      fragmentShader: `
      varying vec3 ray;
      varying vec2 tex;
      varying vec2 depth;
      uniform sampler2D result;
      uniform vec3 sun;
      uniform vec3 sunTint;
      uniform vec3 horizonTint;
      uniform float daylight;
      uniform float twilight;
      uniform float overcast;
      uniform sampler2D weather;
      uniform vec2 cloudOffset;
      void main() {
        vec4 cloud = texture2D(result,tex);
        if (cloud.a < .002) discard;
        vec3 d = normalize(ray);
        vec3 average = cloud.rgb/cloud.a;
        float dist = average.b;
        // Keep the chase aircraft clear, even inside a dense bank.
        gl_FragDepth = depth.x + depth.y/max(48.,dist/length(ray));
        float glow = exp(-3.2*length(sun-d));
        vec3 shade = mix(vec3(.012,.023,.052),vec3(.098,.155,.255),daylight);
        shade *= .88+average.r*1.04;
        shade = mix(shade,vec3(.27,.114,.127),twilight*.72);
        float lit = (1.43+3.2*glow)*average.g + .12*average.r;
        lit *= .58+.54*smoothstep(.06,.52,average.r);
        vec3 color = shade + sunTint*lit*(daylight+.38*twilight);
        if (overcast > .0) {
          // Retain detail on the unlit underside of a thick deck.
          vec2 uv = (cameraPosition.xz+cloudOffset+d.xz*dist)/${CLOUD_SPAN}.;
          float bank = texture2D(weather,uv*2.).r*.7 + texture2D(weather,uv*7.).r*.3;
          vec3 diffuse = vec3(.016,.024,.04) + daylight * vec3(.19,.225,.255)
            * (1.21 - bank*1.24 + average.r*.72 + min(average.g,1.)*.65);
          color = mix(color,diffuse,overcast);
        }
        float haze = 1.-exp(-dist*(.000046+.000057*overcast));
        color = mix(color,horizonTint*(1.+.1*daylight),haze);
        gl_FragColor = vec4(color,cloud.a);
      }
    `,
    }),
  );
  mesh.name = 'Volumetric clouds';
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;

  return {
    mesh,
    uniforms,
    update(dt: number, preset: WeatherId = 'scattered') {
      const { east, south, cover } = WEATHER[preset];
      if (cover !== uniforms.cloudCover.value) {
        uniforms.cloudCover.value = cover;
        frame.value = 0;
      }
      offset.x = (offset.x - dt * (east ? east * 1.5 : 8)) % CLOUD_SPAN;
      offset.y = (offset.y - dt * (south ? south * 1.5 : -3)) % CLOUD_SPAN;
    },
    setQuality({ cloudDivisor }: Quality) {
      divisor = cloudDivisor;
    },
    get divisor() {
      return divisor;
    },
    render(renderer: WebGLRenderer, camera: Camera) {
      // Only the HDR path has a floating-point render target.
      const hdr = renderer.getRenderTarget();
      mesh.visible = uniforms.volumetric.value = !!hdr && uniforms.cloudCover.value >= 0;
      if (!hdr) {
        if (read.width > 1) billows.dispose();
        read.setSize(1, 1);
        write.setSize(1, 1);
        frame.value = 0;
        return;
      }
      if (!mesh.visible) return;
      const w = Math.ceil(hdr.width / divisor),
        h = Math.ceil(hdr.height / divisor);
      eye.setFromMatrixPosition(camera.matrixWorld);
      view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      drift.subVectors(offset, previousOffset);
      const sun = light.sun.value;
      if (read.width === 1) {
        read.setSize(w, h);
        renderer.initRenderTarget(read);
        frame.value = 0;
      }
      // Drop stale samples after a teleport, time scrub or wind wrap.
      if (
        eye.distanceToSquared(previousEye) > 2500 ||
        previousSun.dot(sun) < 0.9998 ||
        drift.lengthSq() > 100
      )
        frame.value = 0;
      if (frame.value && !drift.lengthSq() && view.equals(previousView) && sun.equals(previousSun))
        return;
      unproject
        .copy(camera.matrixWorld)
        .setPosition(0, 0, 0)
        .multiply(camera.projectionMatrixInverse);
      for (let passes = frame.value ? 1 : WARM_UP; passes; passes--) {
        // The history is sampled by position. It may still have its size from before a
        // change in quality, which keeps the clouds smooth through an automatic step.
        write.setSize(w, h);
        history.value = read.texture;
        renderer.setRenderTarget(write);
        pass.render(renderer);
        result.value = write.texture;
        [read, write] = [write, read];
        previousView.copy(view);
        drift.set(0, 0);
        // Wrap well past the warm-up, where the blend no longer depends on the count.
        frame.value = frame.value < 256 ? frame.value + 1 : WARM_UP;
      }
      renderer.setRenderTarget(hdr);
      previousEye.copy(eye);
      previousSun.copy(sun);
      previousOffset.copy(offset);
    },
  };
}

export type CloudUniforms = ReturnType<typeof createClouds>['uniforms'];
