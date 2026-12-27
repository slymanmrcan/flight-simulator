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
  const material = new MeshBasicMaterial();
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, light, {
      bathymetry: { value: depth },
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
      uniform float twilight;
      varying vec3 waterPosition;
    ` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 p=waterPosition.xz;
      vec3 eye=normalize(cameraPosition-waterPosition);
      vec2 shoreUV=(p+${HALF + STEP / 2}.0)/${STRIDE * STEP}.0;
      float depthM=texture2D(bathymetry,shoreUV).r;
      float ripples=texture2D(detail,p*vec2(.011,.058)).r-.5;
      float swell=texture2D(detail,p*vec2(.0008,.0026)).r-.5;
      vec3 water=mix(vec3(.048,.29,.25),vec3(.012,.091,.159),smoothstep(.01,.92,depthM));
      float horizon=pow(1.-clamp(eye.y,0.,1.),5.);
      diffuseColor.rgb=mix(water,vec3(.31,.45,.52),horizon*.72)
        *(1.+ripples*.42+swell*.27);
      diffuseColor.rgb*=skylight;
      float reflection=clamp(dot(eye,sun*vec3(-1.,1.,-1.)),0.,1.);
      float sparkle=.24+max(0.,ripples+swell)*2.4;
      diffuseColor.rgb+=sunTint*smoothstep(-.034,.02,sun.y)*
        (pow(reflection,90.)*sparkle+twilight*.34*pow(reflection,8.));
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
  return { root, ocean };
}
