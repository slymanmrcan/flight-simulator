import { FlatRunwayEnvironment } from '@/airports/FlatRunwayEnvironment';
import { WORLD_RUNWAYS } from '@/airports/WorldRunways';
import type { GroundSample } from '@/physics/FlightDynamics';
import {
  Biome,
  HALF,
  STEP,
  STRIDE,
  sample,
  type BakedTerrain,
  type Obstacle,
} from '@/terrain/terrainData';

const BLOCK = 128;
const blockKey = (x: number, z: number) => x + z * 1024;

export class TerrainEnvironment extends FlatRunwayEnvironment {
  private readonly blocks = new Map<number, Obstacle[]>();

  constructor(
    private readonly data: BakedTerrain,
    obstacles: readonly Obstacle[] = [],
    private readonly isApron: (x: number, z: number) => boolean = () => false,
  ) {
    super(WORLD_RUNWAYS);
    // A ground query needs only the buildings in the current city block.
    for (const o of obstacles) {
      for (
        let i = Math.floor((o.x - o.radius) / BLOCK);
        i <= Math.floor((o.x + o.radius) / BLOCK);
        i++
      ) {
        for (
          let j = Math.floor((o.z - o.radius) / BLOCK);
          j <= Math.floor((o.z + o.radius) / BLOCK);
          j++
        ) {
          const key = blockKey(i, j);
          const bucket = this.blocks.get(key) ?? [];
          bucket.push(o);
          this.blocks.set(key, bucket);
        }
      }
    }
  }

  override groundAt(x: number, z: number): GroundSample {
    const runway = super.groundAt(x, z);
    if (runway.surface === 'asphalt') return runway;
    const { heights, water, biomes } = this.data;
    const normal = { x: 0, y: 1, z: 0 };
    const height = sample(heights, x, z, -90, normal);
    const level = sample(water, x, z);
    const buildings = this.blocks.get(blockKey(Math.floor(x / BLOCK), Math.floor(z / BLOCK)));
    if (buildings) {
      let top = Math.max(level, height);
      for (const o of buildings) {
        if ((o.x - x) ** 2 + (o.z - z) ** 2 <= o.radius * o.radius) top = Math.max(top, o.top);
      }
      if (top > Math.max(level, height))
        return { height: top, normal: runway.normal, surface: 'rock' };
    }
    if (height <= level) return { height: level, normal: runway.normal, surface: 'water' };
    if (this.isApron(x, z)) return { height, normal: runway.normal, surface: 'asphalt' };
    if (runway.surface === 'dirt') return runway;
    const i = Math.round((x + HALF) / STEP) + Math.round((z + HALF) / STEP) * STRIDE;
    const biome = biomes[i];
    const surface =
      biome === Biome.Rock || biome === Biome.Snow
        ? 'rock'
        : biome === Biome.Sand
          ? 'dirt'
          : 'grass';
    return { height, normal, surface };
  }
}
