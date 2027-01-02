import { fleet, type AircraftId } from '@/aircraft/fleet';
import { FOV } from '@/camera/ChaseCamera';
import { QUALITY, type QualityChoice } from '@/core/quality';

/** Choices kept between visits. Weather, time and the route start fresh every time. */
export interface Preferences {
  aircraft: AircraftId;
  assisted: boolean;
  volume: number;
  /** Null until the pilot chooses, so phones and computers keep their own default. */
  powerSaving: boolean | null;
  quality: QualityChoice;
  fov: number;
  minimap: boolean;
  hints: boolean;
  invertPad: boolean;
}

const STORAGE_KEY = 'altitude-settings';

const defaults: Preferences = {
  aircraft: 'c172',
  assisted: true,
  volume: 65,
  powerSaving: null,
  quality: 'auto',
  fov: FOV.initial,
  minimap: true,
  hints: true,
  invertPad: false,
};

/** Accept only known, well-formed values. Anything else falls back to its default. */
export function parsePreferences(text: string | null): Preferences {
  const result = { ...defaults };
  let saved: Partial<Record<keyof Preferences, unknown>> | null;
  try {
    saved = JSON.parse(text ?? 'null');
  } catch {
    return result;
  }
  if (!saved || typeof saved !== 'object') return result;
  for (const key of ['assisted', 'minimap', 'hints', 'invertPad', 'powerSaving'] as const) {
    const value = saved[key];
    if (typeof value === 'boolean') result[key] = value;
  }
  const inRange = (value: unknown, min: number, max: number): value is number =>
    typeof value === 'number' && value >= min && value <= max;
  if (inRange(saved.volume, 0, 100)) result.volume = Math.round(saved.volume);
  if (inRange(saved.fov, FOV.min, FOV.max)) result.fov = Math.round(saved.fov);
  if (typeof saved.aircraft === 'string' && Object.hasOwn(fleet, saved.aircraft))
    result.aircraft = saved.aircraft as AircraftId;
  if (typeof saved.quality === 'string' && Object.hasOwn(QUALITY, saved.quality))
    result.quality = saved.quality as QualityChoice;
  return result;
}

export function loadPreferences(): Preferences {
  try {
    return parsePreferences(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...defaults };
  }
}

export function savePreferences(preferences: Preferences) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Private browsing or a full disk. The choice still applies to this visit.
  }
}
