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

export function createWater(data: BakedTerrain, detail: Texture, light: SkyUniforms) {
  const depth = new DataTexture(data.depth, STRIDE, STRIDE, RedFormat);
  depth.minFilter = depth.magFilter = LinearFilter;
  depth.needsUpdate = true;
  const phase = { value: 0 };
  const material = new MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light, {
      bathymetry: { value: depth },
      phase,
      detail: { value: detail },
    });
    shader.vertexShader =
      'varying vec3 waterPosition;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nwaterPosition=(modelMatrix*vec4(position,1.)).xyz;',
      );
    shader.fragmentShader =
      `
      uniform sampler2D bathymetry;
      uniform sampler2D detail;
      uniform vec3 sun;
      uniform vec3 sunTint;
      uniform vec3 skylight;
      uniform vec3 horizonTint;
      uniform float phase;
      uniform float twilight;
      varying vec3 waterPosition;
    ` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 p=waterPosition.xz;
      vec3 eye=normalize(cameraPosition-waterPosition);
      vec2 shoreUV=(p+${HALF + STEP / 2}.0)/${STRIDE * STEP}.0;
      // paintTerrain packs eight levels per metre and reserves two metres for the beach.
      float depth=texture2D(bathymetry,shoreUV).r*(255./8.)-2.;
      // Two wave trains travel at different speeds. Use the packed slopes and
      // mip levels of the ground detail map to filter distant glints.
      vec4 swell=texture2D(detail,p*vec2(.0019,.0057)+phase*vec2(-2.,3.))-.5;
      mat2 wind=mat2(.8,.6,-.6,.8);
      vec4 ripple=texture2D(detail,(wind*p)*vec2(.006,.019)+phase*vec2(1.,-5.))-.5;
      vec2 slope=swell.ba*vec2(.12,.24)+(ripple.ba*vec2(.15,.29))*wind;
      float sea=1.-smoothstep(0.,1.,waterPosition.y);
      vec3 wave=normalize(vec3(slope.x,0.,slope.y)*mix(.42,1.,sea)+vec3(0.,1.,0.));
      vec3 reflected=reflect(-eye,wave);
      float fresnel=pow(1.-clamp(dot(eye,wave),0.,1.),4.);
      float shallows=1.-smoothstep(.2,22.,depth+4.*swell.g+1.4*ripple.g);
      vec3 water=mix(vec3(.006,.058,.111),vec3(.024,.27,.24),shallows);
      water=mix(water,vec3(.19,.37,.26),1.-smoothstep(0.,4.,depth));
      water *= skylight*(1.+.32*swell.g+.2*ripple.g+.25*wave.z);
      vec3 sky=mix(horizonTint*1.28,vec3(.095,.27,.54)*skylight,smoothstep(.0,.65,reflected.y));
      diffuseColor.rgb=mix(water,sky,.035+.82*fresnel);

      // A broad reflection at grazing angles with smaller highlights on the wave faces.
      float spec=clamp(dot(reflected,sun),0.,1.);
      float glint=pow(spec,620.)*(1.35+4.*max(0.,ripple.r+swell.r));
      diffuseColor.rgb+=sunTint*smoothstep(-.025,.055,sun.y)*
        (glint+pow(spec,55.)*.2+twilight*.39*pow(spec,8.));

      // Thin, broken surf near the sea's edge. Fade it before it becomes subpixel.
      float shore=sea*(1.-smoothstep(.5,3.,depth))
        *(1.-smoothstep(850.,2300.,distance(cameraPosition,waterPosition)));
      float wash=depth+1.8*swell.g+1.3*ripple.g+.5*ripple.r;
      float foam=1.-smoothstep(.0,.53,abs(wash-.55));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.92,.94)*skylight,shore*(.065+.8*foam));
    `,
      );
  };
  const root = new Group();
  root.name = 'Water';
  const ocean = new Mesh(new PlaneGeometry(80000, 80000, 16, 16).rotateX(-Math.PI / 2), material);
  const inland = new Mesh(inlandWater(data.water), material);
  inland.renderOrder = 4;
  ocean.renderOrder = 5;
  root.add(ocean, inland);
  return {
    root,
    update(position: Readonly<Vec3>, dt: number) {
      ocean.position.set(position.x, 0, position.z);
      // Integer UV offsets above make this wrap seamless. Keep waves independent of solar speed.
      phase.value = (phase.value + dt / 256) % 1;
    },
  };
}
