import { expect, it } from 'vitest';
import { FlightAudio } from '@/audio/FlightAudio';
import { flightSounds, REFERENCE_RPM, SAMPLE_RATE } from '@/audio/flightSounds';

it('keeps two combustion beats and two blade passes per revolution', () => {
  const { motor, prop } = flightSounds();
  const period = SAMPLE_RATE / (REFERENCE_RPM / 30);
  for (const signal of [motor, prop]) {
    expect(signal.length % (period * 4)).toBe(0);
    // Compare a shift by one beat and half a beat, including the loop join.
    function correlation(shift: number) {
      let product = 0;
      let power = 0;
      for (let i = 0; i < signal.length; i++) {
        product += signal[i] * signal[(i + shift) % signal.length];
        power += signal[i] ** 2;
      }
      return product / power;
    }
    expect(correlation(period)).toBeGreaterThan(0.45);
    expect(correlation(period / 2)).toBeLessThan(0.1);
  }
});

it('preserves the selected level across mute and reset even without Web Audio', () => {
  const sound = new FlightAudio();
  sound.unlock();
  expect(sound.context).toBeUndefined();
  sound.setVolume(37);
  sound.toggle();
  sound.reset();
  expect(sound.level).toBe(0);
  sound.toggle();
  expect(sound.level).toBe(37);
  sound.setVolume(120);
  expect(sound.level).toBe(100);
});
