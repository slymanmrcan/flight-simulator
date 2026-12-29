import { MeshStandardMaterial, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { createWheel, wheelSpeed } from '@/aircraft/c172/LandingGear';
import { createEmptyFlightState } from '@/physics/FlightDynamics';

it('rolls along the wheel axis, including reverse, steering and turning about the CG', () => {
  const s = createEmptyFlightState();
  s.gearCompression = [0.3, 0.2, 0.2];
  s.velocity.z = -20;
  s.velocity.x = 2;
  s.angularVelocity.y = -0.4;
  const axle = new Vector3(1, -1, 0.2);
  expect(wheelSpeed(s, axle, 2, 0, 0.5)).toBeCloseTo(19.6);
  axle.x = -1;
  expect(wheelSpeed(s, axle, 1, 0, 0.5)).toBeCloseTo(20.4);
  axle.set(0, -1, -1.4);
  s.noseSteerRad = Math.PI / 6;
  expect(wheelSpeed(s, axle, 0, 0, 0.5)).toBeCloseTo(20 * Math.cos(Math.PI / 6) + 2.56 * 0.5);
  s.heading = Math.PI;
  expect(wheelSpeed(s, axle, 1, 0, 0.5)).toBeCloseTo(-20);
});

it('coasts after liftoff and brakes the main wheels independently of frame rate', () => {
  const s = createEmptyFlightState();
  const axle = new Vector3();
  const afterSecond = (fps: number, i: number) => {
    let v = 28;
    for (let n = 0; n < fps; n++) v = wheelSpeed(s, axle, i, v, 1 / fps);
    return v;
  };
  const free = afterSecond(30, 1);
  expect(free).toBeGreaterThan(0);
  expect(free).toBeLessThan(28);
  expect(afterSecond(144, 2)).toBeCloseTo(free, 6);
  s.brakes = 1;
  expect(afterSecond(60, 2)).toBe(0);
  expect(afterSecond(60, 0)).toBeCloseTo(free, 6);
});

it('keeps the tread on the specified rolling radius and merges the hub and bolts', () => {
  const material = new MeshStandardMaterial({ vertexColors: true });
  for (const bush of [false, true]) {
    const r = bush ? 0.353 : 0.208;
    const tire = createWheel(r, bush, '#ffa321', material);
    const p = tire.geometry.getAttribute('position');
    let radius = 0;
    for (let i = 0; i < p.count; i++) radius = Math.max(radius, Math.hypot(p.getY(i), p.getZ(i)));
    expect(radius).toBeCloseTo(r, 6);
    expect(tire.children).toHaveLength(0);
    expect(tire.geometry.getAttribute('color').count).toBe(p.count);
    tire.geometry.dispose();
  }
  material.dispose();
});
