export type QualityId = 'low' | 'medium' | 'high' | 'ultra';

/** Everything a picture quality level decides. Systems read it every frame. */
export interface Quality {
  label: string;
  /** Upper bound for the WebGL drawing buffer. The overlay keeps native resolution. */
  pixels: number;
  /** HDR, bloom, volumetric clouds, ocean waves, tree shadows and cliff detail. */
  rich: boolean;
  /** Size of one of the two shadow cascades in texels, and their reach in metres. */
  shadowSize: number;
  shadowRange: number;
  /** Terrain patches split within this many of their own widths. */
  terrainSplit: number;
  terrainRange: number;
  treeRange: number;
  treeDensity: number;
  /** Share of the tree range over which the forest thins out. */
  treeFade: number;
  /** Trees nearer than this get two extra crown cards. */
  crownRange: number;
  /** The cloud buffer is this many times smaller than the picture along each side. */
  cloudDivisor: number;
  raindrops: number;
}

const medium: Quality = {
  label: 'Orta',
  pixels: 1920 * 1200,
  rich: true,
  shadowSize: 2048,
  shadowRange: 172,
  terrainSplit: 2.7,
  terrainRange: 16000,
  treeRange: 3050,
  treeDensity: 1,
  treeFade: 0.48,
  crownRange: 350,
  cloudDivisor: 3,
  raindrops: 15600,
};

export const QUALITY: Record<QualityId, Quality> = {
  low: {
    ...medium,
    label: 'Düşük',
    pixels: 1280 * 800,
    rich: false,
    shadowSize: 768,
    shadowRange: 100,
    terrainSplit: 2.05,
    treeRange: 1950,
    treeDensity: 0.65,
    raindrops: 8200,
  },
  medium,
  // The shadow atlas grows with its reach, so that the texels stay equally fine.
  high: {
    ...medium,
    label: 'Yüksek',
    pixels: 2560 * 1600,
    shadowSize: 2560,
    shadowRange: 215,
    terrainSplit: 3.2,
    terrainRange: 20000,
    treeFade: 0.34,
    crownRange: 600,
  },
  ultra: {
    ...medium,
    label: 'Ultra',
    pixels: 3840 * 2400,
    shadowSize: 3072,
    shadowRange: 258,
    terrainSplit: 3.7,
    terrainRange: 24000,
    treeFade: 0.22,
    crownRange: 900,
    cloudDivisor: 2,
  },
};

export type QualityChoice = QualityId | 'auto';

/** A level and the share of its resolution along each side. */
export type QualityStep = readonly [id: QualityId, scale: number];

// The profile shows the picture size dominating GPU time, so it goes first.
// Dropping a level also removes triangles and passes, but is much easier to see.
export const AUTO_STEPS: readonly QualityStep[] = [
  ['medium', 1],
  ['medium', 0.85],
  ['medium', 0.7],
  ['low', 1],
  ['low', 0.75],
];
export const SAVING_STEPS: readonly QualityStep[] = [
  ['low', 1],
  ['low', 0.85],
  ['low', 0.7],
];
