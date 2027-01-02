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
import { CLOUD_SPAN, createClouds, type CloudUniforms } from '@/environment/Clouds';
import { createDaylight, type SkyUniforms } from '@/environment/Daylight';
import { createLandingLight } from './LandingLight';
import { Weather, type WeatherId } from './Weather';
import { createRain } from './Rain';
import { createGroundTextures } from '@/environment/FlightGround';
import { createTerrainMesh } from '@/terrain/TerrainMesh';
import { createWater } from '@/terrain/Water';
import { createSettlements, isApron } from '@/terrain/Settlements';
import { createForests } from '@/terrain/Forests';
import { TerrainEnvironment } from '@/terrain/TerrainEnvironment';
import type { WorldData } from '@/terrain/bakeTerrain';
import { QUALITY, type Quality } from '@/core/quality';
import type { Vec3 } from '@/utils/math';

function createSky(light: SkyUniforms, clouds: CloudUniforms) {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    fog: true,
    uniforms: { ...UniformsUtils.clone(UniformsLib.fog), ...light, ...clouds },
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
      uniform bool volumetric;
      uniform float cloudCover, overcast;
      uniform sampler2D weather;
      uniform vec2 cloudOffset;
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
        // Diffuse skylight obscures the sun and stars underneath a cloud deck.
        sky = mix(sky,vec3(.013,.022,.04)+daylight*vec3(.28,.34,.4),overcast);
        if (h>.015 && cloudCover>=0.) {
          // High wisps stay cheap in both modes. Below them the direct path
          // shades a moving cloud sheet instead of ray marching a volume.
          // Bend the fibres and gather them in banks so that the map never shows its period.
          vec2 high = mat2(.91,.41,-.41,.91)*d.xz/(h+.14) + (cameraPosition.xz+cloudOffset)/52000.;
          vec2 bend = vec2(texture2D(weather,high*.05).r,texture2D(weather,high.yx*.043+.37).r)-.5;
          vec2 wisps = high*vec2(.045,.17)+bend*vec2(.16,.3);
          float bank = texture2D(weather,high*.031+.61).r;
          float cirrus = texture2D(weather,wisps).r*.64
            + texture2D(weather,wisps*vec2(1.9,2.7)+bend*.2).r*.36
            + .5*(bank-.5);
          vec3 white = vec3(.018,.031,.06)+daylight*vec3(.56,.7,.88)
            + sunTint*(daylight+twilight)*(.55+glow*2.7);
          sky = mix(sky,white,.3*smoothstep(.5,.86,cirrus)*smoothstep(.04,.26,h));
          if (!volumetric) {
            vec2 uv = (cameraPosition.xz+cloudOffset+d.xz*max(500.,2100.-altitude)/(h+.018))/${CLOUD_SPAN}.;
            float cloud = texture2D(weather,uv).r+.24*(texture2D(weather,uv*5.).r-.5);
            float cover = smoothstep(.5,.72,cloud+cloudCover)*smoothstep(.035,.13,h);
            float shadow = smoothstep(.52,.75,texture2D(weather,uv+sun.xz*.014).r);
            white = mix(white,vec3(.014,.023,.043)+daylight*vec3(.21,.25,.3)*(.56+cloud),overcast);
            sky = mix(sky,white*(1.3-.74*shadow),cover*.93);
          }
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

export function createFlightScene(scene: Scene, maxAnisotropy: number, data: WorldData) {
  const time = createDaylight();
  const { sun, ambient, uniforms } = time;
  scene.fog = time.fog;
  scene.add(sun, ambient);
  const timings = data.timings;
  let start = performance.now();
  const { fields, detail } = createGroundTextures(maxAnisotropy);
  const clouds = createClouds(uniforms, data);
  scene.onBeforeRender = (renderer, _, camera) => clouds.render(renderer, camera);
  const ground = createTerrainMesh(data, fields, detail, uniforms.sun, clouds.uniforms);
  timings.terrainMesh = performance.now() - start;
  start = performance.now();
  const water = createWater(data, detail, uniforms, clouds.uniforms);
  timings.waterMesh = performance.now() - start;
  start = performance.now();
  const settlements = createSettlements(data, uniforms.daylight);
  const environment = new TerrainEnvironment(data, settlements.obstacles, isApron);
  const weather = new Weather();
  const rain = createRain(uniforms.daylight);
  let lastAltitude = 0;
  timings.settlements = performance.now() - start;
  start = performance.now();
  const forests = createForests(data, data.biomes, settlements.isBuiltUp, uniforms);
  forests.update(WORLD_RUNWAYS[0].center, QUALITY.medium);
  environment.treeStrike = forests.strike;
  timings.forests = performance.now() - start;
  start = performance.now();
  const wet = { value: false };
  const runways = WORLD_RUNWAYS.map((runway) =>
    createRunwayMesh(runway, maxAnisotropy, uniforms.daylight, wet),
  );
  scene.add(...runways);
  const landing = createLandingLight(
    [...runways, ground.mesh, settlements.root],
    uniforms.daylight,
  );
  timings.markings = performance.now() - start;
  scene.add(
    createSky(uniforms, clouds.uniforms),
    clouds.mesh,
    rain.root,
    ground.mesh,
    water.root,
    settlements.root,
    forests.root,
  );

  return {
    time,
    landing,
    clouds,
    weather,
    rain,
    setWeather(id: WeatherId, grounded = false) {
      weather.select(id, grounded);
      wet.value = id === 'rain';
      environment.setWind(weather.wind);
      time.update(0, id, lastAltitude);
      clouds.update(0, id);
    },
    timings,
    environment,
    terrain: ground.mesh,
    water: water.root,
    settlements: settlements.root,
    roads: settlements.roads,
    forests: forests.root,
    /** Shadow and cloud buffers. The other systems read the level as they follow the camera. */
    setQuality(quality: Quality) {
      time.setShadowQuality(quality);
      clouds.setQuality(quality);
    },
    follow(position: Readonly<Vec3>, camera: PerspectiveCamera, quality: Quality, dt: number) {
      ground.update(camera, quality);
      if (forests.root.visible) forests.update(camera.position, quality);
      water.update(camera.position, dt, quality);
      lastAltitude = position.y;
      settlements.updateWindsocks(position, weather.wind);
      settlements.animate(dt, weather.wind);
      time.update(dt, weather.preset, position.y);
      clouds.update(dt, weather.preset);
    },
  };
}
