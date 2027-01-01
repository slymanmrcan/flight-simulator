// Flies a left-hand circuit of the main runway with the keys a player would hold.
export function createCircuitPilot() {
  const KT = 1.94384;
  const DEG = 180 / Math.PI;
  const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
  // Runway 36 runs from z = 0 to z = -1500 along x = 0. West is open water.
  const legs = [
    { name: 'takeoff', heading: 0, done: (s) => !s.onGround && s.altitudeAGL > 90 },
    { name: 'crosswind', heading: -Math.PI / 2, done: (s) => s.position.x < -700 },
    { name: 'downwind', heading: Math.PI, x: -1000, done: (s) => s.position.z > 1500 },
    { name: 'base', heading: Math.PI / 2, done: (s) => s.position.x > -330 },
    { name: 'final', heading: 0, x: 0, done: (s) => s.onGround },
    { name: 'landed', heading: 0, done: () => false },
  ];
  let leg = 0;

  /** Returns the current leg and the key codes to hold for this state. */
  return (s, time) => {
    if (legs[leg].done(s)) leg++;
    const { name, heading, x } = legs[leg];
    const held = [];
    if (name === 'landed') return { name, held: ['KeyS', 'KeyB'] };
    const height = s.altitudeAGL;
    const kt = s.ias * KT;

    // Power sets the climb and descent in assisted flight.
    let power = 1;
    if (name !== 'takeoff') power = clamp(0.72 + (190 - s.altitudeMSL) * 0.012, 0.35, 1);
    if (name === 'base') power = clamp(0.5 + (150 - s.altitudeMSL) * 0.012, 0.3, 0.8);
    if (name === 'final') {
      // Aim for the first part of the runway on a 3.5 degree slope.
      const slope = 9 + Math.max(0, s.position.z + 120) * 0.061;
      const sink = -Math.hypot(s.velocity.x, s.velocity.z) * 0.061;
      power = clamp(0.7 + (sink + (slope - s.altitudeMSL) * 0.12) / 5, 0, 0.9);
      if (height < 9) power = 0;
    }
    if (s.throttle < power - 0.03) held.push('KeyW');
    if (s.throttle > power + 0.03) held.push('KeyS');
    if (name === 'takeoff' && kt >= 55 && height < 3.5) held.push('ArrowDown');

    // Tap the arrows. The smaller the error, the shorter the tap.
    if (!s.onGround && height > 12) {
      const offset = x === undefined ? 0 : (s.position.x - x) * (name === 'final' ? 0.005 : 0.0016);
      const aim = heading - Math.cos(heading) * clamp(offset, -0.5, 0.5);
      const error = wrap(aim - s.heading) * DEG - s.roll * DEG * 0.35;
      if (Math.abs(error) > 0.5 && time % 0.4 < 0.4 * clamp(Math.abs(error) / 14, 0, 1))
        held.push(error > 0 ? 'ArrowRight' : 'ArrowLeft');
    }
    return { name, held };
  };
}
