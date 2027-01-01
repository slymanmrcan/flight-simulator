import { RAD2DEG } from '@/utils/math';

/** Invented names in the style of the Aegean coast. Coordinates are world metres. */
export const PLACES = {
  akcaliman: { name: 'Akçalıman', x: 850, z: -1960 },
  yenikoy: { name: 'Yeniköy', x: 480, z: -420 },
  ovacik: { name: 'Ovacık', x: 3400, z: 2600 },
  golbasi: { name: 'Gölbaşı', x: 7300, z: 2750 },
  adakoy: { name: 'Adaköy', x: -9450, z: 7300 },
  yayla: { name: 'Yaylaköy', x: 10200, z: -3100 },
  koprubasi: { name: 'Köprübaşı', x: 540, z: 3760 },
  camlik: { name: 'Çamlık', x: -1200, z: 7080 },
  baglica: { name: 'Bağlıca', x: 1300, z: 7700 },
  degirmendere: { name: 'Değirmendere', x: 3780, z: 6520 },
  guneykoy: { name: 'Güneyköy', x: 5280, z: 16420 },
  taslica: { name: 'Taşlıca', x: 8240, z: 15300 },
  doganbey: { name: 'Doğanbey', x: 16960, z: 1960 },
  mersindere: { name: 'Mersindere', x: 11140, z: -640 },
  kuzeyburnu: { name: 'Kuzeyburnu', x: 9560, z: -16020 },
  kuzeyada: { name: 'Kuzeyada', x: -1200, z: -12200 },
  ortaada: { name: 'Ortaada', x: -8060, z: -1420 },
  kumburnu: { name: 'Kumburnu', x: -14040, z: 1640 },
} as const;

export type PlaceId = keyof typeof PLACES;

const places = Object.values(PLACES);
const compass = ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'];
const OVERHEAD_M = 700;
const IN_SIGHT_M = 7000;

/** Distance and compass point of an offset, such as "2,3 km KD". */
export function distanceAndBearing(dx: number, dz: number): string {
  const point = compass[(Math.round((Math.atan2(dx, -dz) * RAD2DEG) / 45) + 8) % 8];
  return `${(Math.hypot(dx, dz) / 1000).toFixed(1).replace('.', ',')} km ${point}`;
}

/** Names the nearest settlement and where it lies, or an empty string over open country. */
export function describePlace(x: number, z: number): string {
  let nearest: (typeof places)[number] | undefined;
  let distance = IN_SIGHT_M;
  for (const place of places) {
    const d = Math.hypot(place.x - x, place.z - z);
    if (d < distance) {
      distance = d;
      nearest = place;
    }
  }
  if (!nearest) return '';
  if (distance < OVERHEAD_M) return nearest.name + ' üzerinde';
  return `${nearest.name} · ${distanceAndBearing(nearest.x - x, nearest.z - z)}`;
}
