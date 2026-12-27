import { Quaternion, Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { createContactShadow } from '@/aircraft/c172/ContactShadow';
import { FlatRunwayEnvironment } from '@/airports/FlatRunwayEnvironment';
import { createEmptyFlightState } from '@/physics/FlightDynamics';

it('tracks individual tire clearances on a slope and skips ground queries in flight and over water', () => {
  const wheels = [0, -1, 1].map((x) => ({
    gear: { position: new Vector3(x, -1.2, x ? 0 : -1.4) },
    r: 0.2,
  }));
  const contact = createContactShadow(wheels);
  const ground = new FlatRunwayEnvironment();
  const query = vi.spyOn(ground, 'groundAt').mockReturnValue({
    surface: 'grass',
    height: 20,
    normal: new Vector3(0, 1, 0.1).normalize(),
  });
  const state = createEmptyFlightState();
  state.heading = Math.PI / 2;
  state.groundSurface = 'grass';
  state.position.y = 21.4;
  state.altitudeAGL = 1.4;
  const orientation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -state.heading);
  contact.update(state, orientation, ground);
  expect(contact.mesh.visible).toBe(true);
  const [nose, left, right] = contact.mesh.material.uniforms.tires.value as Vector3[];
  expect(nose.z).toBeCloseTo(-1.4);
  expect(nose.y).toBeCloseTo(0);
  expect(left.y).toBeCloseTo(-0.1);
  expect(right.y).toBeCloseTo(0.1);
  wheels[0].gear.position.y += 0.12;
  contact.update(state, orientation, ground);
  expect(nose.y).toBeCloseTo(0.12);
  state.groundSurface = 'water';
  contact.update(state, orientation, ground);
  expect(contact.mesh.visible).toBe(false);
  state.groundSurface = 'grass';
  state.altitudeAGL = 5;
  contact.update(state, orientation, ground);
  expect(contact.mesh.visible).toBe(false);
  expect(query).toHaveBeenCalledTimes(2);
});
