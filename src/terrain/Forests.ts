import {
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  ShaderMaterial,
  Sphere,
  SRGBColorSpace,
  UniformsLib,
  UniformsUtils,
} from 'three';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import type { Quality } from '@/core/quality';
import type { SkyUniforms } from '@/environment/Daylight';
import { Biome, HALF, sample, STEP, STRIDE, type TerrainData } from '@/terrain/terrainData';
import { wingHeightNear } from '@/terrain/TerrainEnvironment';
import type { Vec3 } from '@/utils/math';

const TILE = 20 * STEP;
const GROVES = 380;
const MAX_TREES = 17;
const RADIUS = 4;
const SHADOW_RANGE = 620;
const MARGIN = 60; // Grove radius plus the overhang of a crown.

function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// Two broadleaf crowns and two conifers. Build once in memory. Each branch
// carries overlapping tufts, darkest at the trunk and lit at the outer tips.
function treeAtlas() {
  const random = randomStream(172);
  const width = 4 * 128;
  const pixels = new Uint8Array(width * 256 * 4);
  for (let species = 0; species < 4; species++) {
    const pine = species >= 2;
    const color = [
      [86, 99, 55],
      [74, 94, 59],
      [60, 78, 58],
      [70, 85, 53],
    ][species];
    const center = 128 * species + 64;
    const dab = (x: number, y: number, r: number, light: number, rgb = color) => {
      for (let v = Math.max(0, Math.floor(y - r)); v <= Math.min(255, y + r); v++) {
        for (let u = Math.floor(x - r); u <= x + r; u++) {
          if (Math.abs(u - center) > 61 || (u - x) ** 2 + (v - y) ** 2 > r * r) continue;
          const k = (v * width + u) * 4;
          const shade = light * (0.77 + random() * 0.36 + ((v - y) / r) * 0.15);
          pixels[k] = rgb[0] * shade;
          pixels[k + 1] = rgb[1] * shade;
          pixels[k + 2] = rgb[2] * shade;
          pixels[k + 3] = 255;
        }
      }
    };
    const bark = [85, 68, 49];
    for (let y = 0; y < 200; y++) dab(center, y, 2.4 - y / 100, 0.72, bark);
    for (let branch = 0; branch < 115; branch++) {
      const t = branch / 115;
      const angle = branch * 2.4 + random() * 0.6;
      const span = pine ? 52 * (1 - t * 0.93) : 50 * Math.sqrt(4 * t * (1 - t));
      const reach = span * Math.cos(angle) * (0.65 + random() * 0.45);
      const height = (pine ? 44 : 60) + t * (pine ? 199 : 136);
      const rise = pine ? (-43 + 55 * random()) * (1 - t) : 11 + random() * 25;
      const light = 0.61 + 0.34 * t + random() * 0.33 + 0.21 * Math.cos(angle);
      for (let step = 0; step < 16; step++) {
        const f = step / 16;
        const x = center + f * reach;
        const y = height + f * rise;
        if (!pine && f < 0.55 && t < 0.21) {
          dab(x, y, 1.6, 0.7, bark);
          continue;
        }
        const r = pine ? 4 * (1 - 0.63 * f) : 9;
        dab(x, y, r, light * 0.7);
        for (let i = 0; i < 10; i++) {
          dab(x + (random() - 0.5) * r * 2.75, y + random() * r * 2.2, 0.6 + random() * 2.2, light);
        }
      }
    }
  }
  const atlas = new DataTexture(pixels, width, 256);
  atlas.colorSpace = SRGBColorSpace;
  atlas.generateMipmaps = true;
  atlas.minFilter = LinearMipmapLinearFilter;
  atlas.magFilter = LinearFilter;
  atlas.needsUpdate = true;
  return atlas;
}

function forestMaterial(light: SkyUniforms) {
  return new ShaderMaterial({
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.fog),
      ...light,
      trees: { value: treeAtlas() },
      range: { value: 0 },
      fade: { value: 0 },
      crownRange: { value: 0 },
    },
    side: DoubleSide,
    alphaToCoverage: true,
    fog: true,
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec4 tree;
      attribute vec3 slopeRank;
      uniform float range, fade, crownRange;
      uniform vec3 sun;
      varying vec2 atlasUV;
      varying float tint;
      varying float coverage;
      void main() {
        vec3 eye = cameraPosition - tree.xyz;
        float d = length(eye);
        float h = abs(tree.w);
        vec3 variation = fract(h * vec3(3.21, 13.33, 71.47));
        float pine = step(tree.w, 0.);
        atlasUV = vec2((position.x + .5 + floor(variation.x * 2.) + 2. * pine) * .25, position.y);
        tint = (.7 + variation.z * .62) * (1. + dot(slopeRank.xy, sun.xz*.6));
        // The first card is a cylindrical impostor with a gentle tilt overhead.
        // Two crossing cards give depth to nearby crowns.
        vec2 forward = normalize(eye.xz + vec2(.0001));
        vec2 right = vec2(forward.y, -forward.x);
        vec2 axis = position.z == 0. ? right : .5 * right + .866 * position.z * forward;
        tint *= .72 + .56 * position.y + .58 * position.x * dot(axis, sun.xz);
        // Neighbours in a grove share almost the same rank. Stagger their fades
        // within the CPU draw range, keeping each trunk at its planted height.
        float limit = range * (1. - fade * slopeRank.z - .12 * variation.z);
        coverage = 1. - smoothstep(.68 * limit, limit, d);
        if (position.z != 0.) coverage *= 1. - smoothstep(.514 * crownRange, crownRange, d);
        if (coverage <= 0.) {
          gl_Position = vec4(2., 2., 2., 1.);
          return;
        }
        float w = h * (.8 + .32 * variation.y - .32 * pine);
        vec3 p = tree.xyz;
        p.xz += axis * position.x * w -
          forward * position.y * w * smoothstep(.4, 1., eye.y / max(d, .01));
        p.y += h * position.y - .35;
        vec4 mvPosition = viewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      #include <fog_pars_fragment>
      uniform sampler2D trees;
      uniform vec3 skylight;
      varying vec2 atlasUV;
      varying float tint;
      varying float coverage;
      void main() {
        vec4 leaf = texture2D(trees, atlasUV);
        // Multisample coverage softens the leaves and fades whole trees in at their full
        // height. It keeps depth writes, needs no sorting and, unlike a dither, leaves no
        // dots on distant crowns. Averaged mips lose alpha, so raise it with the distance.
        vec2 texel = atlasUV * vec2(512., 256.);
        float lod = max(0., log2(max(length(dFdx(texel)), length(dFdy(texel)))));
        float a = leaf.a * (1. + .17 * lod);
        a = clamp((a - .4) / max(fwidth(a), .0001) + .5, 0., 1.) * coverage;
        if (a < .1) discard;
        gl_FragColor = vec4(leaf.rgb * skylight * (tint / max(.67, leaf.a)), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

// Reuse the canopy alpha on the existing contact quad. Keep the thousands of
// forest instances out of both shadow cascades and omit the quad at low quality.
function contactMaterial(light: SkyUniforms, trees: DataTexture) {
  return new ShaderMaterial({
    uniforms: { sun: light.sun, trees: { value: trees } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 tree;
      attribute vec3 slopeRank;
      varying vec2 disk;
      varying vec3 canopy;
      uniform vec3 sun;
      void main() {
        float h = abs(tree.w);
        float fade = 1. - smoothstep(280.,${SHADOW_RANGE}.0,distance(cameraPosition, tree.xyz));
        vec3 source = sun.y < 0. ? -sun : sun;
        vec2 axis = normalize(-source.xz);
        float pine = step(tree.w, 0.);
        float cell = floor(fract(h * 3.21) * 2.) + 2. * pine;
        float width = .8 + .32 * fract(h * 13.33) - .32 * pine;
        float reach = clamp(length(source.xz) / max(.1,source.y), .55, 1.45);
        float along = mix(-.27, reach, position.y);
        disk = vec2(position.x * 2., along * 2.4);
        canopy = vec3((position.x + .5 + cell) * .25, along / reach,
                      fade * smoothstep(.03,.23,source.y) * (sun.y < 0. ? .12 : .32));
        vec2 offset = fade * h * (axis * along + vec2(axis.y,-axis.x) * width * position.x);
        float ny = sqrt(max(.05, 1. - dot(slopeRank.xy,slopeRank.xy)));
        vec3 p = tree.xyz;
        p.xz += offset;
        p.y += .15 - dot(slopeRank.xy,offset)/ny;
        gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
      }
    `,
    fragmentShader: `
      varying vec2 disk;
      varying vec3 canopy;
      uniform sampler2D trees;
      void main() {
        float crown = texture2D(trees,canopy.xy,1.3).a * smoothstep(0.,.12,canopy.y);
        float contact = max(0.,1.-dot(disk,disk));
        gl_FragColor = vec4(.003,.006,.007,.32 * contact * contact + canopy.z * crown);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

const strips = WORLD_RUNWAYS.map(({ center, headingRad, lengthM }) => ({
  center,
  sin: Math.sin(headingRad),
  cos: Math.cos(headingRad),
  half: lengthM / 2,
}));

function inApproach(x: number, z: number) {
  for (const { center, sin, cos, half } of strips) {
    const dx = x - center.x;
    const dz = z - center.z;
    const end = Math.abs(dx * sin - dz * cos) - half;
    const side = dx * cos + dz * sin;
    if (end < 90 && side > -107 && side < 145) return true;
    if (end < 1100 && Math.abs(side) < 85 + 0.09 * end) return true;
  }
  return false;
}

// Recycle a fixed grid of tiles. Only new rows/columns need placement or a GPU
// upload during flight. A stem is four floats, with the height sign denoting pine.
export function createForests(
  data: TerrainData,
  biomes: Uint8Array,
  isBuiltUp: (x: number, z: number) => boolean,
  light: SkyUniforms,
) {
  const root = new Group();
  root.name = 'Forests';
  const material = forestMaterial(light);
  const materials = [material, contactMaterial(light, material.uniforms.trees.value)];
  const side = 2 * RADIUS + 1;
  const wrap = (v: number) => ((v % side) + side) % side;
  const tileIndex = (x: number, z: number) => wrap(x) + wrap(z) * side;
  const tiles = Array.from({ length: side * side }, () => {
    const geometry = new InstancedBufferGeometry();
    const positions = [];
    const indices = [];
    for (const face of [0, -1, 1]) {
      const i = positions.length / 3;
      positions.push(-0.5, 0, face, 0.5, 0, face, 0.5, 1, face, -0.5, 1, face);
      indices.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    geometry.setIndex([...indices, 0, 2, 1, 0, 3, 2]);
    geometry.addGroup(0, 18, 0);
    geometry.addGroup(18, 6, 1);
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geometry.boundingSphere = new Sphere();
    const trees = new InstancedBufferAttribute(new Float32Array(GROVES * MAX_TREES * 4), 4);
    trees.setUsage(DynamicDrawUsage);
    geometry.setAttribute('tree', trees);
    const slopeRank = new InstancedBufferAttribute(new Int8Array(GROVES * MAX_TREES * 3), 3, true);
    slopeRank.setUsage(DynamicDrawUsage);
    geometry.setAttribute('slopeRank', slopeRank);
    const mesh = new Mesh(geometry, materials);
    mesh.visible = false;
    mesh.renderOrder = 5;
    root.add(mesh);
    return { mesh, trees, slopeRank, x: NaN, z: NaN, count: 0, low: 0, high: 0 };
  });

  function plant(tile: (typeof tiles)[number], x: number, z: number) {
    const random = randomStream(Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ 172);
    const { trees, mesh, slopeRank } = tile;
    const normal = { x: 0, y: 1, z: 0 };
    let count = 0;
    let low = Infinity;
    let high = -Infinity;
    for (let grove = 0; grove < GROVES; grove++) {
      const cx = (x + random()) * TILE;
      const cz = (z + random()) * TILE;
      if (Math.abs(cx) > HALF || Math.abs(cz) > HALF) continue;
      const index = Math.round((cx + HALF) / STEP) + STRIDE * Math.round((cz + HALF) / STEP);
      const forest = biomes[index] === Biome.Forest;
      if (!forest && (biomes[index] !== Biome.Field || random() > 0.075)) continue;
      const pine = random() < (forest ? 0.45 + data.heights[index] / 1700 : 0.17);
      const height = (forest ? 13 : 8) + random() * 7;
      const n = 2 + Math.floor(random() * (forest ? MAX_TREES - 1 : 5));
      for (let j = 0; j < n; j++) {
        const tx = cx + (random() + random() - 1) * 38;
        const tz = cz + (random() + random() - 1) * 38;
        if (Math.abs(tx) > HALF || Math.abs(tz) > HALF) continue;
        const biome =
          biomes[Math.round((tx + HALF) / STEP) + STRIDE * Math.round((tz + HALF) / STEP)];
        if (biome !== Biome.Forest && biome !== Biome.Field) continue;
        const y = sample(data.heights, tx, tz, 0, normal);
        if (y < 1 + sample(data.water, tx, tz) || inApproach(tx, tz) || isBuiltUp(tx, tz)) continue;
        const h = height * (0.72 + random() * 0.56);
        slopeRank.setXY(count, normal.x, normal.z);
        trees.setXYZW(count++, tx, y, tz, pine ? -h : h);
        low = Math.min(low, y);
        high = Math.max(high, y + h);
      }
    }
    tile.x = x;
    tile.z = z;
    tile.count = count;
    tile.low = low;
    tile.high = high;
    if (!count) return;
    const bounds = mesh.geometry.boundingSphere!;
    bounds.center.set((x + 0.5) * TILE, (high + low) / 2, (z + 0.5) * TILE);
    bounds.radius = Math.hypot(0.5 * TILE + MARGIN, (high - low) / 2 + 1, 0.5 * TILE + MARGIN);
    // Groves are already in random order. The rank lets their crowns recede
    // gradually before the corresponding tail of the buffer stops drawing.
    for (let i = 0; i < count; i++) slopeRank.setZ(i, i / count);
    for (const buffer of [trees, slopeRank]) {
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, count * buffer.itemSize);
      buffer.needsUpdate = true;
    }
  }

  // Only trees in the current draw range count, so a thinned forest never
  // hides an obstacle. A wing touches solid crown well inside the leafy outline.
  function strike(left: Readonly<Vec3>, right: Readonly<Vec3>): boolean {
    const low = Math.min(left.y, right.y);
    const x = (left.x + right.x) / 2;
    const z = (left.z + right.z) / 2;
    // Crowns overhang the tile that planted them.
    const [x0, x1, z0, z1] = [x - MARGIN, x + MARGIN, z - MARGIN, z + MARGIN].map((v) =>
      Math.floor(v / TILE),
    );
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const tile = tiles[tileIndex(i, j)];
        if (tile.x !== i || tile.z !== j || !tile.mesh.visible || low > tile.high) continue;
        const stems = tile.trees.array;
        for (let k = 0; k < tile.mesh.geometry.instanceCount * 4; k += 4) {
          const h = Math.abs(stems[k + 3]);
          const y = wingHeightNear(left, right, stems[k], stems[k + 2], 0.27 * h);
          if (y === null) continue;
          const level = (y - stems[k + 1]) / h;
          if (level > 0.88) continue;
          // Conifers taper to the tip. Broadleaf trees are bare at the trunk.
          const pine = stems[k + 3] < 0;
          const radius = pine ? 0.22 * h * (1 - level) : level < 0.25 ? 0.5 : 0.27 * h;
          if (wingHeightNear(left, right, stems[k], stems[k + 2], radius) !== null) return true;
        }
      }
    }
    return false;
  }

  return {
    root,
    strike,
    update(position: Readonly<Vec3>, quality: Quality) {
      const { treeRange: range, treeFade, treeDensity, crownRange, rich } = quality;
      material.uniforms.range.value = range;
      material.uniforms.fade.value = treeFade;
      material.uniforms.crownRange.value = crownRange;
      const cx = Math.floor(position.x / TILE);
      const cz = Math.floor(position.z / TILE);
      for (let z = cz - RADIUS; z <= cz + RADIUS; z++) {
        for (let x = cx - RADIUS; x <= cx + RADIUS; x++) {
          const tile = tiles[tileIndex(x, z)];
          const { mesh } = tile;
          mesh.visible = false;
          if (
            Math.abs((x + 0.5) * TILE) > HALF + TILE / 2 ||
            Math.abs((z + 0.5) * TILE) > HALF + TILE / 2
          )
            continue;
          const dx = Math.max(0, Math.abs((x + 0.5) * TILE - position.x) - TILE / 2 - MARGIN);
          const dz = Math.max(0, Math.abs((z + 0.5) * TILE - position.z) - TILE / 2 - MARGIN);
          const d2 = dx * dx + dz * dz;
          if (d2 >= range * range) continue;
          if (tile.x !== x || tile.z !== z) plant(tile, x, z);
          if (!tile.count) continue;
          const dy = Math.max(0, position.y - tile.high, tile.low - position.y);
          const near = Math.sqrt(d2 + dy * dy);
          if (near >= range) continue;
          mesh.visible = true;
          // Keep the cheap ground shadow a little longer than the two extra crown cards.
          const crown = near < crownRange ? 18 : 6;
          mesh.geometry.groups[0].count = crown;
          mesh.geometry.setDrawRange(0, rich && near < SHADOW_RANGE ? 24 : crown);
          const density = Math.min(treeDensity, (1 - near / range) / treeFade + 0.01);
          mesh.geometry.instanceCount = Math.ceil(tile.count * density);
        }
      }
    },
  };
}
