import type { FlightState } from '@/physics/FlightDynamics';
import type { FlightControls } from '@/controls/FlightControls';
import { MPS_TO_KT } from '@/utils/math';

export type InputDevice = 'keys' | 'touch' | 'pad';

/** Warnings always show. Hints teach the controls and can be switched off. */
export interface Cue {
  level: 'danger' | 'caution' | 'info' | 'hint';
  html: string;
}

export interface CueContext {
  device: InputDevice;
  invertPad: boolean;
  rotateKt: number;
  vneKt: number;
  /** The aircraft has left the ground since this flight began. */
  flew: boolean;
  /** The flight path meets the ground ahead. */
  terrain: boolean;
  racing: boolean;
  maneuver: ReturnType<FlightControls['maneuverStatus']>;
}

const maneuverHints = {
  height: 'Akrobasi · Yerden 330 ft yüksel',
  flaps: 'Akrobasi · Flapları kapat',
  power: 'Akrobasi · Gazı %70’e çıkar',
  speed: 'Akrobasi · 115 kt’ye hızlan',
  level: 'Akrobasi · Düz uçuşa geç',
  release: 'Akrobasi · Bırakıp tekrar dene',
  loop: 'Takla · Toparlamak için bırak',
  rollLeft: 'Sol tono · Toparlamak için bırak',
  rollRight: 'Sağ tono · Toparlamak için bırak',
};

const key = (label: string) => `<kbd>${label}</kbd>`;
const LOW_FUEL = 0.1;

/** The single most important message for this moment, or null. */
export function flightCue(s: Readonly<FlightState>, c: CueContext): Cue | null {
  const cue = (level: Cue['level'], html: string): Cue => ({ level, html });
  const choose = (keys: string, touch: string, pad: string) =>
    c.device === 'touch' ? touch : c.device === 'pad' ? pad : keys;
  const kt = s.ias * MPS_TO_KT;
  const pull = c.invertPad ? 'Sol kolu yukarı it' : 'Sol kolu aşağı çek';
  const airborne = !s.onGround;

  if (s.stalling) return cue('danger', 'STALL · Burnu indir');
  if (c.terrain) return cue('danger', 'DÜŞÜK İRTİFA · Burnu kaldır');
  if (kt > c.vneKt) return cue('danger', 'AŞIRI HIZ · Gazı kes, burnu yavaşça kaldır');
  if (s.fuel <= 0) return cue('caution', 'YAKIT BİTTİ · Süzülerek in');
  if (!s.engineRunning) {
    const restart = choose(
      `&nbsp; ${key('I')} Çalıştır`,
      '· Menüden çalıştır',
      `&nbsp; ${key('Yön ↓')} Çalıştır`,
    );
    return cue('caution', (airborne ? 'MOTOR DURDU ' : 'Motor durdu ') + restart);
  }
  if (s.brakes > 0.2) return cue('info', 'Fren aktif');
  if (s.onGround && c.flew && s.throttle < 0.25) {
    const rolling = Math.hypot(s.velocity.x, s.velocity.z) > 0.5;
    const next = rolling
      ? choose(` &nbsp; ${key('B')} Fren`, ' · Frenle', ` &nbsp; ${key('A')} Fren`)
      : ' tamamlandı';
    return cue(s.hardLanding ? 'caution' : 'info', (s.hardLanding ? 'SERT İNİŞ' : 'İniş') + next);
  }
  if (airborne && s.fuel < LOW_FUEL) return cue('caution', 'YAKIT AZ · En yakın piste dön');

  const rotate = `${c.rotateKt} kt’de`;
  if (s.onGround && kt >= c.rotateKt - 0.5)
    return cue('hint', choose(`${key('↓')} Burnu kaldır`, 'Sağ kolu aşağı çek', pull));
  if (s.onGround && s.throttle < 0.98)
    return cue(
      'hint',
      choose(
        `${key('W')} Tam gaz &nbsp;·&nbsp; ${rotate} ${key('↓')} Kalkış`,
        `Tam gaz · ${rotate} kalkış`,
        `${key('RT')} Tam gaz &nbsp;·&nbsp; ${rotate} kalkış`,
      ),
    );
  if (s.onGround)
    return cue(
      'hint',
      choose(
        `${rotate} ${key('↓')} Burnu kaldır`,
        `${rotate} sağ kolu aşağı çek`,
        `${rotate} ${pull.toLocaleLowerCase('tr')}`,
      ),
    );
  if (c.racing || !c.maneuver) return null;
  if (c.maneuver === 'ready')
    return cue(
      'hint',
      choose(
        `Basılı tut &nbsp; ${key('↓')} Takla &nbsp; ${key('←')}${key('→')} Tono`,
        'Kolu tut · ↓ Takla · ← → Tono',
        `Sol kolu tut · ${c.invertPad ? '↑' : '↓'} Takla · ← → Tono`,
      ),
    );
  return cue('hint', maneuverHints[c.maneuver]);
}
