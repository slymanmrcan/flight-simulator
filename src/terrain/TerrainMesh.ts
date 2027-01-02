import {
  Box3,
  DataTexture,
  DynamicDrawUsage,
  FloatType,
  Frustum,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  RedFormat,
  Vector3,
  type PerspectiveCamera,
  type Texture,
} from 'three';
import { QUALITY, type Quality } from '@/core/quality';
import { CLOUD_SPAN, type CloudUniforms } from '@/environment/Clouds';
import type { SkyUniforms } from '@/environment/Daylight';
import { FIELDS_M } from '@/environment/FlightGround';
import { GRID, HALF, STEP, STRIDE, type BakedTerrain } from '@/terrain/terrainData';

const CELLS = 16;
// Wet sand below sea level stays visible up to the drawn waterline.
const SEABED = -4;
interface Tile {
  bounds: Box3;
  size: number;
  matrix: Matrix4;
  children: Tile[];
}

// Read each patch once at load time. The bounds of a parent enclose all its
// children, including the finer detail that disappears at long range.
function buildTree(heights: Float32Array, ix: number, iz: number, cells: number): Tile {
  const x = ix * STEP - HALF;
  const z = iz * STEP - HALF;
  const size = cells * STEP;
  const children: Tile[] = [];
  let high = -Infinity;
  if (cells === CELLS) {
    for (let j = iz; j <= iz + cells; j++) {
      const row = j * STRIDE;
      for (let i = ix; i <= ix + cells; i++) high = Math.max(high, heights[row + i]);
    }
  } else {
    const half = cells / 2;
    for (let q = 0; q < 4; q++) {
      const child = buildTree(heights, ix + (q % 2) * half, iz + (q >> 1) * half, half);
      high = Math.max(high, child.bounds.max.y);
      if (child.bounds.max.y >= SEABED) children.push(child);
    }
  }
  return {
    bounds: new Box3(new Vector3(x, SEABED, z), new Vector3(x + size, high, z + size)),
    matrix: new Matrix4().makeScale(size, size, size).setPosition(x, 0, z),
    size,
    children,
  };
}

export function createTerrainMesh(
  data: BakedTerrain,
  fields: Texture,
  detail: Texture,
  sun: SkyUniforms['sun'],
  clouds: CloudUniforms,
) {
  const heights = new DataTexture(data.heights, STRIDE, STRIDE, RedFormat, FloatType);
  heights.needsUpdate = true;
  const paint = new DataTexture(data.colors, STRIDE, STRIDE);
  paint.generateMipmaps = true;
  paint.minFilter = LinearMipmapLinearFilter;
  paint.magFilter = LinearFilter;
  paint.needsUpdate = true;
  const split = { value: QUALITY.medium.terrainSplit };
  let range = QUALITY.medium.terrainRange;
  const balanced = { value: true };
  const material = new MeshStandardMaterial({ polygonOffset: true, polygonOffsetUnits: 4 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, {
      heights: { value: heights },
      paint: { value: paint },
      fields: { value: fields },
      detail: { value: detail },
      sun,
      ...clouds,
      balanced,
      split,
    });
    // A single unit grid covers all LODs. At the split radius, collapse odd
    // vertices onto the matching edge or diagonal of their parent triangle.
    // The sqrt(2) margin keeps the coarser neighbour unmorphed along that edge.
    shader.vertexShader =
      `
      uniform highp sampler2D heights;
      uniform float split;
      uniform vec3 sun;
      uniform bool volumetric;
      uniform sampler2D weather;
      uniform vec2 cloudOffset;
      uniform float cloudCover;
      uniform bool balanced;
      varying float sunlight;
      varying vec2 groundXZ;
      varying float elevation;
      float altitude(ivec2 p) {
        return texelFetch(heights,clamp(p,ivec2(0),ivec2(${GRID})),0).r;
      }
      // Sample the same diagonal as the ground mesh so shadows move smoothly
      // when the solar direction crosses a grid cell.
      float terrainHeight(vec2 p) {
        ivec2 base = ivec2(floor(p));
        vec2 f = fract(p);
        int stepDir = 1;
        if (f.x+f.y>1.) {
          base += ivec2(1);
          f = 1.-f;
          stepDir = -1;
        }
        return (1.-f.x-f.y)*altitude(base) + f.x*altitude(base+ivec2(stepDir,0))
          + f.y*altitude(base+ivec2(0,stepDir));
      }
    ` +
      shader.vertexShader
        .replace(
          '#include <beginnormal_vertex>',
          `
      groundXZ = (instanceMatrix * vec4(position,1.)).xz;
      float size = instanceMatrix[0][0];
      ivec2 p = ivec2(round((groundXZ+${HALF}.0)/${STEP}.0));
      float y = altitude(p);
      // Approximate the mountain horizon once per vertex, outside the local shadow atlas.
      sunlight = 1.;
      if (balanced && sun.y>0. && sun.y<.85) {
        float horizontal = length(sun.xz);
        vec2 ray = sun.xz/horizontal;
        float horizon = 0.;
        for (float cells=4.; cells<=64.; cells*=2.) {
          float rise = terrainHeight(vec2(p)+ray*cells)-y;
          horizon = max(horizon,rise/(cells*${STEP}.0));
        }
        sunlight -= .86*smoothstep(-.04,.14,horizon-sun.y/horizontal)*(1.-smoothstep(.65,.85,sun.y));
      }
      float d = distance(groundXZ,cameraPosition.xz) / size;
      float morph = smoothstep(split + 1.42, split*2., d);
      if(morph>0.) {
        ivec2 odd = ivec2(round(position.xz*${CELLS}.0)) & ivec2(1);
        ivec2 delta = ivec2(odd.x,-odd.y)*int(round(size/${STEP * CELLS}.0));
        y = mix(y,0.5*(altitude(p+delta)+altitude(p-delta)),morph);
      }
      // Project the same moving weather field along the sun, once per vertex.
      if (volumetric && sun.y>.06 && y<2050.) {
        vec2 projected = groundXZ + cloudOffset + sun.xz*((2050.-y)/sun.y);
        float cover = textureLod(weather,projected/${CLOUD_SPAN}.,0.).r + cloudCover;
        sunlight *= 1.-.51*smoothstep(.52,.75,cover)*smoothstep(.06,.24,sun.y)
                     *(1.-smoothstep(1550.,2050.,y));
      }
      elevation = y;
      vec3 objectNormal = normalize(vec3(
        altitude(p-ivec2(1,0))-altitude(p+ivec2(1,0)), ${2 * STEP}.0,
        altitude(p-ivec2(0,1))-altitude(p+ivec2(0,1))));
    `,
        )
        .replace(
          '#include <begin_vertex>',
          'vec3 transformed = vec3(position.x,y/size,position.z);',
        );
    shader.fragmentShader =
      `
      uniform sampler2D paint;
      uniform sampler2D fields;
      uniform sampler2D detail;
      uniform bool balanced;
      varying float sunlight;
      varying vec2 groundXZ;
      varying float elevation;
    ` +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
      vec2 uvTerrain = (groundXZ + ${HALF + STEP / 2}.0) / ${STRIDE * STEP}.0;
      vec4 biome = texture2D(paint,uvTerrain);
      vec3 n = transformDirectionByInverseViewMatrix(vNormal, viewMatrix);
      // Different scales and bearings break up repetition across neighbouring tiles.
      mat2 rotateUV = mat2(.8,.6,-.6,.8);
      vec4 broad = texture2D(detail,rotateUV*groundXZ/2137.);
      vec4 fine = texture2D(detail,(groundXZ+elevation*vec2(.31,-.68))/73.);
      // Compress the vertical scale of the side projections into tilted rock strata.
      vec3 p = vec3(groundXZ.x,elevation*2.7+dot(groundXZ,vec2(.22,-.15)),groundXZ.y)/530.;
      p += (broad.g-.5)*vec3(.075,.042,-.06);
      vec4 top = texture2D(detail,p.xz);
      float relief = top.g;
      vec3 gradient = vec3(top.b-.5,0.,top.a-.5);
      // Project onto the sides of nearby cliffs. Explicit gradients preserve mip
      // selection across the branch. Fade to the top projection before skipping it.
      vec3 dx = dFdx(p), dy = dFdy(p);
      float side = (1.-smoothstep(.84,.98,n.y))*(1.-smoothstep(3200.,6000.,vViewPosition.z));
      if (balanced && side > 0.) {
        vec4 east = textureGrad(detail,p.zy,dx.zy,dy.zy);
        vec4 north = textureGrad(detail,p.xy,dx.xy,dy.xy);
        vec3 w = mix(vec3(0.,1.,0.),n*n,side);
        relief = dot(w,vec3(east.g,top.g,north.g));
        gradient = gradient*w.y + vec3(0.,east.a-.5,east.b-.5)*w.x
          + vec3(north.b-.5,north.a-.5,0.)*w.z;
      }

      float variation = (broad.g-.5)*.55 + (relief-.5)*.9 + (fine.g-.5)*.36;
      float rock = smoothstep(.14,.78,biome.r+variation*.75);
      float cover = biome.b*2.-1.;
      float sand = smoothstep(.08,.83,-cover*(1.+variation*.85));
      float snow = smoothstep(.12,.8,cover*(1.-variation*1.7)-(1.-n.y)*.55);
      float dry = smoothstep(.24,.8,broad.g+.36*(top.g-.5)+.22*n.z);
      vec3 soil = mix(vec3(.033,.073,.033),vec3(.17,.143,.062),dry);
      vec3 stone = mix(vec3(.118,.12,.115),vec3(.272,.252,.214),smoothstep(.06,.94,relief*.72+fine.g*.28));
      vec3 land = mix(soil,stone,rock)*biome.g*2.;
      float wet = sand*(1.-smoothstep(.08,.82,elevation+.75*variation));
      land = mix(land,vec3(.51,.412,.26)*(1.-.45*wet),sand);
      land = mix(land,vec3(.79,.85,.93),snow);

      vec2 strip = groundXZ-vec2(0.,-750.);
      vec2 fieldUV = (strip+vec2(broad.g-.5,top.g-.5)*7.)*vec2(1.,-1.)/${FIELDS_M}.0+.5;
      vec2 fx = dFdx(fieldUV), fy = dFdy(fieldUV);
      if (biome.a > 0.) {
        vec3 crop = textureGrad(fields,fieldUV,fx,fy).rgb;
        float border = max(abs(strip.x)-96.,abs(strip.y)-822.)+(broad.g+top.g-1.)*64.;
        crop = mix(vec3(.13,.177,.052),crop,smoothstep(-6.,34.,border));
        land = mix(land,crop,biome.a*(1.-sand));
      }
      float exposed = rock*(1.-snow);
      diffuseColor.rgb = land*(1.+variation*mix(.48,.56,exposed)+(fine.r-.5)*.35);
    `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor = .95 - exposed*.24 - wet*.4 - snow*.32;',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
      gradient *= .39 + 1.25*exposed;
      gradient.xz += (fine.ba-.5)*.4 + (broad.ba-.5)*rotateUV*.46;
      gradient *= 1.-.64*sand;
      gradient -= n*dot(n,gradient);
      normal = normalize(normal + mat3(viewMatrix)*gradient);
    `,
        )
        .replace(
          '#include <lights_fragment_end>',
          `
      #include <lights_fragment_end>
      reflectedLight.directDiffuse *= sunlight;
      reflectedLight.directSpecular *= sunlight;
    `,
        );
  };
  const grid = new PlaneGeometry(1, 1, CELLS, CELLS).rotateX(-Math.PI / 2).translate(0.5, 0, 0.5);
  const mesh = new InstancedMesh(grid, material, (GRID / CELLS) ** 2);
  mesh.name = 'Terrain';
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = 3;
  const root = buildTree(data.heights, 0, 0, GRID);
  const frustum = new Frustum();
  const projection = new Matrix4();
  const eye = new Vector3();
  const previous: Tile[] = [];
  let changed = false;
  function visit(tile: Tile) {
    const box = tile.bounds;
    if (!frustum.intersectsBox(box)) return;
    const dx = Math.max(0, box.min.x - eye.x, eye.x - box.max.x);
    const dz = Math.max(0, box.min.z - eye.z, eye.z - box.max.z);
    const dist2 = dx * dx + dz * dz;
    if (dist2 > range * range) return;
    if (tile.children.length && dist2 < (tile.size * split.value) ** 2) {
      for (const child of tile.children) visit(child);
    } else {
      const i = mesh.count++;
      if (previous[i] !== tile) {
        previous[i] = tile;
        mesh.setMatrixAt(i, tile.matrix);
        changed = true;
      }
    }
  }
  return {
    mesh,
    update(camera: PerspectiveCamera, quality: Quality) {
      camera.updateMatrixWorld();
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(projection);
      eye.copy(camera.position);
      split.value = quality.terrainSplit;
      range = quality.terrainRange;
      balanced.value = quality.rich;
      mesh.count = 0;
      changed = false;
      visit(root);
      if (changed) {
        mesh.instanceMatrix.clearUpdateRanges();
        mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
