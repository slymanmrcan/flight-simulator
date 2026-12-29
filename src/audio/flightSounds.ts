// Short, mono source loops. Generate once, then let Web Audio resample them at
// the shaft speed. At 1,800 RPM the four-stroke four and two-blade prop both
// produce 60 pulses per second, with different pressure profiles.
export const SAMPLE_RATE = 24000;
export const REFERENCE_RPM = 1800;
const TAU = 2 * Math.PI;

export function flightSounds() {
  let seed = 172;
  function noise() {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return seed / 2147483648;
  }
  const period = SAMPLE_RATE / (REFERENCE_RPM / 30);
  const motor = new Float32Array(96 * period);
  const prop = new Float32Array(motor.length);
  let texture = 0;
  let washNoise = 0;
  for (let pulse = 0; pulse < 96; pulse++) {
    const force = [1, 0.82, 0.93, 0.76][pulse % 4] + 0.11 * noise();
    const delay = 0.048 + 0.044 * noise();
    for (let i = 0; i < period; i++) {
      const index = pulse * period + i;
      const phase = TAU * (i / period);
      const t = Math.max(0, i / period - delay);
      const ring = t * TAU;
      texture += 0.24 * (noise() - texture);
      washNoise += 0.085 * (noise() - washNoise);
      // Uneven exhaust beats, block resonance and a short valve clatter.
      motor[index] =
        force *
        (0.24 * Math.sin(phase) +
          0.46 * Math.exp(-3.3 * t) * Math.sin(2.35 * ring) +
          0.27 * Math.exp(-5 * t) * Math.sin(5.6 * ring) +
          0.13 * Math.exp(-8 * t) * Math.sin(13.2 * ring) +
          (0.17 + 0.57 * Math.exp(-6 * t)) * texture);
      const wash = 0.5 + 0.5 * Math.cos(phase);
      prop[index] =
        0.39 * Math.sin(phase - 0.7) +
        0.12 * Math.sin(2 * phase) +
        0.1 * Math.sin((phase + pulse * TAU) / 2) +
        (0.32 + wash * wash * 0.89) * washNoise;
    }
  }

  const air = new Float32Array(3 * SAMPLE_RATE);
  const tires = new Float32Array(SAMPLE_RATE);
  let gust = 0;
  let tread = 0;
  for (let i = 0; i < air.length; i++) {
    gust += 0.026 * (noise() - gust);
    air[i] = (gust * 2.6 + noise() * 0.085) * (0.87 + 0.13 * Math.cos((i * TAU) / air.length));
    if (i < tires.length) {
      tread += 0.045 * (noise() - tread);
      const turn = (i * TAU * 12) / SAMPLE_RATE;
      tires[i] = (2.4 * tread + 0.135 * noise()) * (0.8 + 0.2 * Math.cos(turn));
    }
  }

  const start = new Float32Array(0.52 * SAMPLE_RATE);
  const contact = new Float32Array(0.36 * SAMPLE_RATE);
  for (let i = 0; i < start.length; i++) {
    const t = i / SAMPLE_RATE;
    // Starter motor winding up against compression, followed by ignition.
    const crank = 0.62 + 0.38 * Math.cos(TAU * (6 * t + 4 * t * t));
    start[i] =
      Math.min(1, t * 100, (0.52 - t) * 5) *
      (crank * (0.12 * Math.sin(TAU * (245 * t + 180 * t * t)) + 0.67 * tires[i] + 0.06 * noise()) +
        Math.exp(-52 * t) * (0.33 * noise() + 0.48 * Math.sin(TAU * 130 * t)));
    if (i < contact.length) {
      // Strut impact and the short chirp as the tire spins up.
      contact[i] =
        Math.min(1, 500 * t) *
        (Math.exp(-19 * t) * (0.58 * Math.sin(TAU * (98 * t - 160 * t * t)) + tires[i]) +
          0.11 * Math.exp(-24 * t) * Math.sin(TAU * (1120 * t - 1840 * t * t)));
    }
  }
  // A bed of distant rain and irregular bursts of spray outside, with much
  // closer individual hits exciting the windshield's short resonances.
  const rain = new Float32Array(2.5 * SAMPLE_RATE);
  let wash = 0;
  let spray = 0;
  for (let i = 0; i < rain.length; i++) {
    wash += 0.23 * (noise() - wash);
    if (noise() > 0.97) spray += 0.015 + 0.145 * noise() ** 4;
    spray *= 0.992;
    rain[i] = (wash * 1.55 + 0.28 * noise()) * (0.26 + spray);
  }
  const glass = new Float32Array(3 * SAMPLE_RATE);
  for (let drop = 0; drop < 270; drop++) {
    const hit = Math.floor((noise() + 1) * 0.5 * glass.length);
    const pitch = 420 + 95 * noise();
    const damping = Math.exp(-(210 + 45 * noise()) / SAMPLE_RATE);
    let amplitude = 0.125 + 0.43 * noise() ** 4;
    let tap = 0;
    for (let i = 0; i < 0.02 * SAMPLE_RATE; i++) {
      tap += 0.38 * (noise() - tap);
      const ring = 0.18 * Math.sin((TAU * pitch * i) / SAMPLE_RATE);
      glass[(hit + i) % glass.length] += amplitude * (1.8 * tap + ring);
      amplitude *= damping;
    }
  }
  return { motor, prop, air, tires, start, contact, rain, glass };
}
