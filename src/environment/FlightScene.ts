import {
  BackSide,
  Mesh,
  ShaderMaterial,
  SphereGeometry,
  UniformsLib,
  UniformsUtils,
  type Scene,
  type PerspectiveCamera,
} from 'three';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import { createRunwayMesh } from '@/airports/RunwayMesh';
import { createDaylight, type SkyUniforms } from '@/environment/Daylight';
import { createGroundTextures } from '@/environment/FlightGround';
import { createTerrainMesh } from '@/terrain/TerrainMesh';
import { createWater } from '@/terrain/Water';
import { createSettlements, isApron } from '@/terrain/Settlements';
import { createForests } from '@/terrain/Forests';
import { TerrainEnvironment } from '@/terrain/TerrainEnvironment';
import type { BakedTerrain } from '@/terrain/terrainData';
import type { Vec3 } from '@/utils/math';

function createSky(light: SkyUniforms) {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ...light },
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: `
      varying vec3 ray;
      uniform vec3 sun;
      uniform vec3 sunTint;
      uniform float daylight;
      uniform float twilight;
      uniform vec3 fogColor;
      float hash(vec2 p) {
        vec3 n = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973));
        n += dot(n, n.yzx + 33.33);
        return fract((n.x + n.y) * n.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f*f*(3.-2.*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x),
                   mix(hash(i+vec2(0,1)), hash(i+1.), f.x), f.y);
      }
      float detail(vec2 p) {
        float v = 0., a = .51;
        for (int i=0; i<6; i++) {
          v += noise(p)*a;
          p = mat2(1.7,1.2,-1.2,1.7)*p+13.1;
          a *= .5;
        }
        return v;
      }
      void main() {
        vec3 d = normalize(ray);
        float h = max(0.,d.y);
        // Single scattering through a curved air column. Rayleigh and aerosol
        // extinction fall off at different rates as the plane climbs.
        float altitude = max(cameraPosition.y,0.);
        vec3 betaR = vec3(.049,.115,.249)*exp(-altitude/8000.);
        float betaM = .026*exp(-altitude/1350.);
        float airMass = inversesqrt(h*h+.0025);
        float mu = clamp(dot(sun,d),-1.,1.);
        float phaseR = .75*(1.+mu*mu);
        const float g = .79;
        float phaseM = (1.-g*g)*pow(1.+g*g-2.*g*mu,-1.5);
        vec3 extinction = betaR+betaM;
        vec3 scattered = (1.-exp(-extinction*airMass))/extinction;
        vec3 sky = scattered*(betaR*phaseR*vec3(.62,1.07,1.56)+betaM*phaseM*sunTint*.65);
        sky *= daylight * (1.-.75*twilight)*(.55+.45*smoothstep(.015,.4,h));
        float r = length(d-sun);
        float glow = exp(-4.6*r);
        // Warm haze is strongest towards the sun. Keep the opposite horizon blue.
        sky += mix(vec3(.12,.21,.3),vec3(1.38,.63,.135),glow) * daylight*exp(-12.*h);
        sky += twilight*(vec3(.58,.117,.055)+vec3(3.4,.61,.049)*glow)*exp(-6.*h);
        sky += vec3(.007,.016,.048)*(1.-daylight)*exp(-2.*h);
        if(sun.y < -.04 && h > .025) {
          vec2 stars = d.xz/(1.+d.y)*430.;
          float seed = hash(floor(stars));
          float point = 1.-smoothstep(.03,.28,length(fract(stars)-.5));
          sky += step(.993,seed)*point*smoothstep(.04,.19,-sun.y)*smoothstep(.02,.17,h)*.68;
          float moon = length(d+sun);
          sky += vec3(.62,.8,1.)*(1.-daylight)*(.17*exp(-19.*moon)+2.*(1.-smoothstep(.012,.014,moon)));
        }
        float visible = smoothstep(-.019,.008,sun.y);
        sky += visible*sunTint*(.022/(r+.003)+22.*(1.-smoothstep(.006,.008,r)));
        if (h>.02) {
          vec2 uv=d.xz*vec2(1.25,2.8)/(h+.06);
          float cloud=detail(uv);
          float cover=smoothstep(.49,.74,cloud)*smoothstep(.02,.13,h);
          vec3 billow = vec3(.012,.021,.048)+daylight*mix(vec3(.68,.77,.91),vec3(.27,.35,.48),cover);
          billow += sunTint*(daylight+twilight)*(.38+glow*2.7)*(1.6-cover);
          sky=mix(sky,billow,cover*.88);
        }
        gl_FragColor=vec4(sky,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // Match Three's fog in the active target's color space, including direct rendering.
        gl_FragColor.rgb=mix(fogColor,gl_FragColor.rgb,smoothstep(0.,.064,h));
        float dither = hash(gl_FragCoord.xy)-.5;
        #ifdef TONE_MAPPING
          gl_FragColor.rgb += dither/255.;
        #else
          gl_FragColor.rgb *= 1.+dither*vec3(.012,.012,.024);
        #endif
      }
    `,
  });
  const sky = new Mesh(new SphereGeometry(1, 32, 16), material);
  sky.frustumCulled = false;
  // Render after opaque geometry so the sky shader only runs on uncovered pixels.
  sky.renderOrder = 10;
  return sky;
}

export function createFlightScene(scene: Scene, maxAnisotropy: number, data: BakedTerrain) {
  const time = createDaylight();
  const { sun, ambient, uniforms } = time;
  scene.fog = time.fog;
  scene.add(sun, ambient);
  const timings = data.timings;
  let start = performance.now();
  const { fields, detail } = createGroundTextures(maxAnisotropy);
  const ground = createTerrainMesh(data, fields, detail, uniforms.sun);
  timings.terrainMesh = performance.now() - start;
  start = performance.now();
  const water = createWater(data, detail, uniforms);
  timings.waterMesh = performance.now() - start;
  start = performance.now();
  const settlements = createSettlements(data, uniforms.daylight);
  const environment = new TerrainEnvironment(data, settlements.obstacles, isApron);
  timings.settlements = performance.now() - start;
  start = performance.now();
  const forests = createForests(data, data.biomes, settlements.isBuiltUp, uniforms);
  forests.update(WORLD_RUNWAYS[0].center, false);
  timings.forests = performance.now() - start;
  start = performance.now();
  for (const runway of WORLD_RUNWAYS)
    scene.add(createRunwayMesh(runway, maxAnisotropy, uniforms.daylight));
  timings.markings = performance.now() - start;
  scene.add(createSky(uniforms), ground.mesh, water.root, settlements.root, forests.root);

  return {
    time,
    timings,
    environment,
    terrain: ground.mesh,
    water: water.root,
    settlements: settlements.root,
    forests: forests.root,
    follow(position: Readonly<Vec3>, camera: PerspectiveCamera, eco: boolean, dt: number) {
      ground.update(camera, eco);
      if (forests.root.visible) forests.update(position, eco);
      water.update(position, dt);
      time.update(dt);
    },
  };
}
