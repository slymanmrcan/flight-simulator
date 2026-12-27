import { expect, it } from 'vitest';
import { gates, Slalom, SLALOM_START, turnHint } from '@/environment/Slalom';

it('scores the crossing point once, skips a missed gate and resets the same hoops', () => {
  const course = new Slalom();
  const [first, second, third] = gates;
  course.start();
  course.update({ ...first, z: first.z + 10 }, 1);
  course.update({ ...first, x: first.x + 80, z: first.z - 10 }, 2);
  expect(course.results).toEqual([true]);
  course.update(SLALOM_START, 3);
  course.update(first, 4);
  expect(course.results).toEqual([true]);
  course.update({ ...second, x: second.x + 40, y: second.y + 40 }, 5);
  expect(course.results).toEqual([true, false]);
  expect(course.target).toEqual(third);
  expect(course.root.children[0].position).toMatchObject(third);
  course.start();
  expect(course.results).toEqual([]);
  expect(course.root.children).toHaveLength(3);
  expect(course.target).toEqual(first);
});

it('allows a straight pass to finish with misses and clears the result after eight seconds', () => {
  const course = new Slalom();
  course.start();
  const end = { ...SLALOM_START, z: gates[gates.length - 1].z - 10 };
  course.update(end, 75);
  expect(course.results).toEqual([true, false, false, false, true, false, false, false]);
  expect(course.target).toBeUndefined();
  expect(course.root.children.every((mesh) => !mesh.visible)).toBe(true);
  course.update(end, 82);
  expect(course.root.visible).toBe(true);
  course.update(end, 84);
  expect(course.root.visible).toBe(false);
});

it('guides relative to the nose without a last-second reversal near the centre', () => {
  expect(turnHint(90, 495, 0)).toBe(1);
  expect(turnHint(90, 495, Math.PI / 6)).toBe(-1);
  expect(turnHint(-90, 495, Math.PI * 2)).toBe(-1);
  expect(turnHint(12, 2, 0)).toBe(0);
});
