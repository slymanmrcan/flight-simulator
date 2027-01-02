import {
  BufferGeometry,
  DataTexture,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  RedFormat,
  type Texture,
} from 'three';
import { CLOUD_SPAN, type CloudUniforms } from '@/environment/Clouds';
import type { Quality } from '@/core/quality';
import type { SkyUniforms } from '@/environment/Daylight';
import { GRID, HALF, STEP, STRIDE, type BakedTerrain } from '@/terrain/terrainData';
import type { Vec3 } from '@/utils/math';

function inlandWater(water: Float32Array) {
  const points: number[] = [];
  const indices: number[] = [];
  const vertices = new Map<number, number>();
  function vertex(i: number) {
    let index = vertices.get(i);
    if (index === undefined) {
      index = points.length / 3;
      points.push((i % STRIDE) * STEP - HALF, water[i], Math.floor(i / STRIDE) * STEP - HALF);
      vertices.set(i, index);
    }
    return index;
  }
  // Clip to the wet corridor, with the same diagonal and water levels as groundAt().
  for (let x = 0; x < GRID; x++) {
    for (let z = 0; z < GRID; z++) {
      const i = z * STRIDE + x;
      if (!water[i] && !water[i + 1] && !water[i + STRIDE] && !water[i + STRIDE + 1]) continue;
      // One quad suffices across the river or lake where the section is flat.
      let last = i + STRIDE;
      if (water[i] === water[last] && water[i + 1] === water[last + 1]) {
        while (
          z + 1 < GRID &&
          water[last + STRIDE] === water[i] &&
          water[last + STRIDE + 1] === water[i + 1]
        ) {
          z++;
          last += STRIDE;
        }
      }
      const a = vertex(i),
        b = vertex(i + 1),
        c = vertex(last),
        d = vertex(last + 1);
      indices.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3));
  geometry.setIndex(indices);
  return geometry;
}

// One world-aligned grid. Stretch only the outermost, flat ring to the horizon.
// Recentering by whole cells keeps the displaced triangles fixed in world space.
const CELL = 3;
const RINGS = 46;
const FLAT_ALTITUDE = 420;

function oceanGrid() {
  const segments = 2 * (RINGS + 1);
  const grid = new PlaneGeometry(segments * CELL, segments * CELL, segments, segments).rotateX(
    -Math.PI / 2,
  );
  const points = grid.getAttribute('position');
  const extend = (v: number) => (Math.abs(v) > RINGS * CELL ? Math.sign(v) * 40000 : v);
  for (let i = 0; i < points.count; i++) {
    points.setXYZ(i, extend(points.getX(i)), 0, extend(points.getZ(i)));
  }
  return grid;
}

// Whole cycles per 256 seconds let both the displacement and shading wrap.
// Deep-water dispersion gives each wavelength its own propagation speed.
const waves = `
  uniform float phase;
  uniform sampler2D bathymetry;
  uniform bool balanced;
  varying vec3 waterPosition;
  // The terrain worker packs eight levels per metre, including 2 m of beach.
  float depthAt(vec2 p) {
    vec2 uv = (p+${HALF + STEP / 2}.0)/${STRIDE * STEP}.0;
    return textureLod(bathymetry,uv,0.).r*(255./8.)-2.;
  }
  // Cubic B-spline of the same survey, so the contours curve across grid cells.
  float smoothDepthAt(vec2 p) {
    vec2 q = (p+${HALF}.0)/${STEP}.0;
    vec2 i = floor(q), f = q-i;
    vec2 w0 = (1.-f)*(1.-f)*(1.-f)/6.;
    vec2 w1 = 2./3.-.5*f*f*(2.-f);
    vec2 w3 = f*f*f/6.;
    vec2 w2 = 1.-w0-w1-w3;
    vec2 low = (i-1.+w1/(w0+w1))*${STEP}.0-${HALF}.0;
    vec2 high = (i+1.+w3/(w2+w3))*${STEP}.0-${HALF}.0;
    vec2 g = w0+w1;
    return mix(mix(depthAt(high),depthAt(vec2(low.x,high.y)),g.x),
               mix(depthAt(vec2(high.x,low.y)),depthAt(low),g.x),g.y);
  }
  uniform sampler2D weather;
  #ifdef OCEAN
    const vec4 cycles = vec4(37.,49.,67.,85.);
    const vec4 omega = cycles*(6.2831853/256.);
    const vec4 k = omega*omega/9.81;
    const vec4 amp = vec4(.42,.25,.16,.09);
    const vec4 east = vec4(.96,.8,.28,-.6);
    const vec4 south = vec4(.28,-.6,.96,.8);
    vec4 angles(vec2 p) {
      // Bend the fronts with broad, stationary variations in the wind field.
      float bend = textureLod(weather,p/1150.,0.).r-.5;
      return (east*p.x+south*p.y)*k - 6.2831853*cycles*phase
           + vec4(3.4,-5.1,7.8,-10.2)*bend;
    }
    vec2 horizontal(vec4 v) {
      return vec2(dot(east,v),dot(south,v));
    }
  #endif
`;

export function createWater(
  data: BakedTerrain,
  detail: Texture,
  light: SkyUniforms,
  clouds: CloudUniforms,
) {
  const depth = new DataTexture(data.depth, STRIDE, STRIDE, RedFormat);
  depth.minFilter = depth.magFilter = LinearFilter;
  depth.needsUpdate = true;
  const phase = { value: 0 };
  const balanced = { value: true };
  const material = new MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light, clouds, {
      bathymetry: { value: depth },
      phase,
      balanced,
      detail: { value: detail },
    });
    shader.vertexShader =
      waves +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      waterPosition = (modelMatrix*vec4(position,1.)).xyz;
      #ifdef OCEAN
        vec2 p = waterPosition.xz;
        float fade = (1.-smoothstep(86.,${CELL * (RINGS - 1)}.0,distance(p,cameraPosition.xz)))
                   * (1.-smoothstep(200.,${FLAT_ALTITUDE}.0,cameraPosition.y));
        if (balanced && fade>0.) {
          // Keep the shoreline pinned. The horizontal orbit steepens the crests.
          vec4 a = amp*fade*smoothstep(1.,10.,depthAt(p))*min(1.,cameraPosition.y*.65);
          vec4 theta = angles(p);
          transformed.xz += 1.3*horizontal(a*cos(theta));
          transformed.y += dot(a,sin(theta));
          waterPosition.y = transformed.y;
        }
      #endif
      `,
      );
    shader.fragmentShader =
      waves +
      `
      uniform sampler2D detail;
      uniform vec2 cloudOffset;
      uniform float cloudCover, overcast;
      uniform bool volumetric;
      uniform vec3 sun;
      uniform vec3 sunTint;
      uniform vec3 skylight;
      uniform vec3 horizonTint;
      uniform float twilight;
      uniform float daylight;
    ` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 p=waterPosition.xz;
      vec3 eye=normalize(cameraPosition-waterPosition);
      float dist=distance(cameraPosition,waterPosition);
      float depth=depthAt(p);
      #ifdef OCEAN
        // The ground is made of 40 m triangles. Draw the waterline along the smooth
        // contour instead and let the wet sand below show up to it.
        if (depth<9.) depth=smoothDepthAt(p);
        float shoreline=depth-.95
          +(texture2D(detail,p/610.).g-.5)*1.1+(texture2D(detail,p.yx/97.).g-.5)*.5
          +.16*sin(6.2831853*(phase*32.+p.x*.0021+p.y*.0017));
        float cut=clamp(shoreline/max(fwidth(shoreline),.0001)+.5,0.,1.);
        if (cut<.02) discard;
        diffuseColor.a=cut;
        depth=max(0.,shoreline);
      #endif
      vec4 swell=texture2D(detail,p*vec2(.0019,.0057)+phase*vec2(-2.,3.))-.5;
      mat2 wind=mat2(.8,.6,-.6,.8);
      vec4 ripple=texture2D(detail,(wind*p)*vec2(.006,.019)+phase*vec2(1.,-5.))-.5;
      vec2 slope=swell.ba*vec2(.12,.24)+(ripple.ba*vec2(.15,.29))*wind;
      float crest=0.;
      float foam=0.;
      float shade=1.;
      #ifdef OCEAN
        slope *= 1.14;
        // Fine capillary ripples break up glassy patches and erode whitecaps.
        vec4 chop = vec4(0.);
        if (balanced) {
          chop = texture2D(detail,p*vec2(.049,.098)+phase*vec2(-9.,13.))-.5;
          slope += chop.ba*vec2(.055,.084);
        }
        // Continue the analytic normals past the last displaced ring. Short
        // waves disappear first to avoid flickering at grazing angles.
        if (balanced && dist<2700.) {
          vec4 theta = angles(p) + vec4(.5,-.8,1.3,-1.7)*swell.g;
          vec4 weight = (1.-smoothstep(vec4(520.,395.,290.,165.),vec4(2700.,1760.,1020.,630.),vec4(dist)))
                         * smoothstep(.2,9.,depth);
          vec4 steepness = amp*k*weight*(.32+.68*smoothstep(.035,.24,eye.y));
          float compression = dot(steepness,sin(theta));
          slope -= horizontal(steepness*cos(theta))/(1.-1.3*compression);
          crest = compression*5.4;
          float spray = .55*swell.g+.7*ripple.g+chop.g+.8*chop.r;
          foam = smoothstep(.52,.93,crest+.16*swell.g)
                 *smoothstep(.16,.62,spray)*.57;
        }
        if (volumetric && sun.y>.06) {
          vec2 shadow = p+cloudOffset+sun.xz*(2050./sun.y);
          shade -= .36*smoothstep(.52,.75,textureLod(weather,shadow/${CLOUD_SPAN}.,0.).r+cloudCover)*smoothstep(.06,.24,sun.y);
        }
        // Breakers follow the contours of the shallows, rolling towards land.
        if (depth<5. && dist<2600.) {
          float wash = depth+1.25*swell.g+.86*ripple.g;
          float breaker = fract(wash*.59+phase*49.+.13*ripple.r+.09*chop.g);
          float lip = 1.-smoothstep(.0,.21,abs(breaker-.5));
          float edge = 1.-smoothstep(.0,.64,abs(wash-.39+.28*ripple.r));
          float surf = .065+edge*(.63+.36*chop.g) + lip*smoothstep(-.14,.36,swell.g+ripple.g+.32*ripple.r+.65*chop.g);
          foam = max(foam,min(1.,surf)*(1.-smoothstep(.9,5.,depth))*(1.-smoothstep(900.,2600.,dist)));
        }
      #else
        // Gusts roughen a lake in drifting patches and leave calm lanes between them.
        float gust=smoothstep(.2,.8,texture2D(detail,(wind*p)*vec2(.00031,.00074)+phase*vec2(1.,-2.)).g
          +.16*swell.g);
        slope *= .2+.62*gust;
        if (volumetric && sun.y>.06) {
          vec2 shadow = p+cloudOffset+sun.xz*(2050./sun.y);
          shade -= .36*smoothstep(.52,.75,textureLod(weather,shadow/${CLOUD_SPAN}.,0.).r+cloudCover)*smoothstep(.06,.24,sun.y);
        }
      #endif
      vec3 wave=normalize(vec3(slope.x,1.,slope.y));
      vec3 reflected=reflect(-eye,wave);
      float grazing=1.-clamp(dot(eye,wave),0.,1.);
      float shallows=1.-smoothstep(.2,22.,depth+4.*swell.g+1.4*ripple.g);
      #ifdef OCEAN
        vec3 water=mix(vec3(.003,.044,.089),vec3(.014,.245,.234),shallows);
        water+=vec3(.002,.028,.030)*max(0.,crest+.35*swell.g);
      #else
        // Silt keeps the shallow river olive. Only the deep lake turns blue.
        vec3 water=mix(vec3(.006,.058,.098),vec3(.031,.088,.058),shallows);
      #endif
      #ifdef OCEAN
        const vec3 bed=vec3(.19,.37,.26);
      #else
        const vec3 bed=vec3(.095,.125,.066);
      #endif
      water=mix(water,bed,1.-smoothstep(0.,4.,depth));
      water *= skylight*(1.+.32*swell.g+.2*ripple.g+.25*wave.z)*shade;
      vec3 sky=mix(horizonTint*1.28,vec3(.095,.27,.54)*skylight,smoothstep(.0,.65,reflected.y));
      if (balanced) {
        // Approximate the cloud reflection from the same moving weather map.
        vec2 uv=(p+cloudOffset+reflected.xz*(2050./max(.08,reflected.y)))/${CLOUD_SPAN}.;
        float bank = smoothstep(.54,.8,textureLod(weather,uv,0.).r+cloudCover)*smoothstep(.08,.36,reflected.y);
        sky=mix(sky,vec3(.78,.81,.86)*skylight,bank*.6*daylight);
      }
      #ifdef OCEAN
        float fresnel=.022+.9*pow(grazing,5.);
      #else
        float fresnel=(.035+.82*pow(grazing,4.))*mix(1.,.56,gust);
      #endif
      diffuseColor.rgb=mix(water,sky,fresnel);
      float spec=clamp(dot(reflected,sun),0.,1.);
      float glint=pow(spec,620.)*(1.35+4.*max(0.,ripple.r+swell.r));
      #ifdef OCEAN
        glint += pow(spec,2000.)*(2.4+5.*ripple.r);
      #endif
      diffuseColor.rgb+=sunTint*smoothstep(-.025,.055,sun.y)*shade*(1.-overcast)*
        (glint+pow(spec,55.)*.2+twilight*.39*pow(spec,8.));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.92,.94)*skylight*shade,foam);
    `,
      );
  };
  const root = new Group();
  root.name = 'Water';
  // Coverage instead of blending keeps the ocean in the opaque pass.
  const oceanMaterial = new MeshBasicMaterial({ alphaToCoverage: true });
  oceanMaterial.defines = { OCEAN: 1 };
  oceanMaterial.onBeforeCompile = material.onBeforeCompile;
  const flat = new PlaneGeometry(80000, 80000, 16, 16).rotateX(-Math.PI / 2);
  const grid = oceanGrid();
  const ocean = new Mesh(grid, oceanMaterial);
  ocean.name = 'Ocean';
  const inland = new Mesh(inlandWater(data.water), material);
  inland.renderOrder = 4;
  ocean.renderOrder = 5;
  root.add(ocean, inland);
  return {
    root,
    update(position: Readonly<Vec3>, dt: number, { rich }: Quality) {
      balanced.value = rich;
      ocean.geometry = !rich || position.y >= FLAT_ALTITUDE ? flat : grid;
      ocean.position.set(
        Math.round(position.x / CELL) * CELL,
        0,
        Math.round(position.z / CELL) * CELL,
      );
      phase.value = (phase.value + dt / 256) % 1;
    },
  };
}
