import {
  LinearSRGBColorSpace,
  RGBFormat,
  ShaderMaterial,
  UnsignedInt101111Type,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import type { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';

const vertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

// Each bilinear tap covers a 2x2 footprint. Extract highlights before averaging
// the four taps so that small runway lamps survive the 4x downsample.
const highlights = `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 pixel;
  vec3 bright(vec2 offset) {
    vec3 c = texture2D(source, vUv + offset * pixel).rgb;
    float peak = max(max(c.r,c.g),c.b);
    return c * smoothstep(.68, 1.8, peak) * min(1., 12./max(peak,.001));
  }
  void main() {
    vec3 light = bright(vec2(-1.,-1.)) + bright(vec2(1.,-1.))
               + bright(vec2(-1., 1.)) + bright(vec2(1., 1.));
    gl_FragColor = vec4(light*.25,1.);
  }
`;

// Separable nine-tap Gaussian with neighbouring samples paired by the sampler.
const blur = `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 axis;
  void main() {
    vec3 color = texture2D(source,vUv).rgb*.227027;
    vec2 a = axis*1.384615;
    vec2 b = axis*3.230769;
    color += (texture2D(source,vUv+a).rgb + texture2D(source,vUv-a).rgb)*.316216;
    color += (texture2D(source,vUv+b).rgb + texture2D(source,vUv-b).rgb)*.070270;
    gl_FragColor = vec4(color,1.);
  }
`;

// Composite light in linear HDR. Grade after ACES, before the sRGB transfer.
const composite = `
  varying vec2 vUv;
  uniform sampler2D source;
  uniform sampler2D bloom;
  void main() {
    vec3 color = texture2D(source,vUv).rgb;
    vec2 uv = vUv - .5;
    color *= 1. - .32*dot(uv,uv);
    gl_FragColor = vec4(color + texture2D(bloom,vUv).rgb*.115, 1.);
    #include <tonemapping_fragment>
    vec3 c = gl_FragColor.rgb;
    float luma = dot(c, vec3(.2126,.7152,.0722));
    // Cool shadows and warm sunlit surfaces. Ease off the contrast at night
    // so unlit parts of the aircraft stay visible against the runway.
    float shade = 1. - smoothstep(0.,.085,luma);
    vec3 tint = mix(vec3(-.085,.015,.105),vec3(.13,.03,-.09),smoothstep(.1,.82,luma));
    c = mix(vec3(luma), c, 1. + .085*(1.-shade));
    c += c*(1.-c)*(.45*(luma-.44) + tint);
    c += (vec3(.002,.003,.004) + .48*c)*shade;
    gl_FragColor.rgb = clamp(c,0.,1.);
    #include <colorspace_fragment>
  }
`;

export function createFlightOutput(hdr: WebGLRenderTarget) {
  const options = {
    format: RGBFormat,
    type: UnsignedInt101111Type,
    colorSpace: LinearSRGBColorSpace,
    depthBuffer: false,
  } as const;
  const glow = new WebGLRenderTarget(1, 1, options);
  const scratch = new WebGLRenderTarget(1, 1, options);
  // Use a spatial resolve only where hardware MSAA is unavailable for packed HDR.
  const resolved = hdr.samples ? undefined : new WebGLRenderTarget(1, 1, options);
  let smaa: SMAAPass | undefined;
  /** Most graphics cards have MSAA. Only the others download the SMAA lookup tables. */
  async function loadSmaa() {
    const { SMAAPass } = await import('three/addons/postprocessing/SMAAPass.js');
    smaa = new SMAAPass();
    smaa.setSize(hdr.width, hdr.height);
  }
  const pixel = new Vector2();
  const axis = new Vector2();
  const settings = { vertexShader, depthWrite: false, depthTest: false };
  const extract = new ShaderMaterial({
    ...settings,
    fragmentShader: highlights,
    uniforms: { source: { value: hdr.texture }, pixel: { value: pixel } },
  });
  const filter = new ShaderMaterial({
    ...settings,
    fragmentShader: blur,
    uniforms: { source: { value: glow.texture }, axis: { value: axis } },
  });
  const output = new ShaderMaterial({
    ...settings,
    fragmentShader: composite,
    uniforms: {
      source: { value: resolved?.texture ?? hdr.texture },
      bloom: { value: glow.texture },
    },
  });
  const quad = new FullScreenQuad(extract);
  return {
    /** Wait for this before the first frame. */
    ready: resolved ? loadSmaa() : Promise.resolve(),
    resize() {
      const { width, height } = hdr;
      pixel.set(1 / width, 1 / height);
      glow.setSize(Math.ceil(width / 4), Math.ceil(height / 4));
      scratch.setSize(glow.width, glow.height);
      // Shrinking to 1x1 releases the render targets in eco mode. Keep SMAA's
      // two static lookup tables ready for the first frame back, even on pause.
      resolved?.setSize(width, height);
      smaa?.setSize(width, height);
    },
    render(renderer: WebGLRenderer) {
      if (smaa && resolved) smaa.render(renderer, resolved, hdr, 0, false);
      quad.material = extract;
      renderer.setRenderTarget(glow);
      quad.render(renderer);

      quad.material = filter;
      axis.set(1 / glow.width, 0);
      filter.uniforms.source.value = glow.texture;
      renderer.setRenderTarget(scratch);
      quad.render(renderer);

      axis.set(0, 1 / glow.height);
      filter.uniforms.source.value = scratch.texture;
      renderer.setRenderTarget(glow);
      quad.render(renderer);

      quad.material = output;
      renderer.setRenderTarget(null);
      quad.render(renderer);
    },
    dispose() {
      smaa?.dispose();
      resolved?.dispose();
      glow.dispose();
      scratch.dispose();
      extract.dispose();
      filter.dispose();
      output.dispose();
      quad.dispose();
    },
  };
}
