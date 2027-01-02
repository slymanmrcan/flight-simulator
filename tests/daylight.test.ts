import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY } from '@/core/quality';
import { createDaylight, sunDirection } from '@/environment/Daylight';

describe('local summer daylight', () => {
  it('rises in the east, peaks in the south and sets in the west', () => {
    const at = (hour: number) => sunDirection(hour * 60, new Vector3());
    expect(at(6).x).toBeGreaterThan(0);
    expect(at(18).x).toBeLessThan(0);
    expect(at(12).z).toBeGreaterThan(0);
    expect(at(12).y).toBeGreaterThan(at(6).y);
    expect(at(0).y).toBeLessThan(0);
    for (let hour = 0; hour < 24; hour++) expect(at(hour).length()).toBeCloseTo(1);
  });

  it('updates light, twilight and haze together without replacing the uniforms', () => {
    const time = createDaylight();
    const { daylight, twilight, sun, horizonTint } = time.uniforms;
    time.setTime(720);
    const intensity = time.ambient.intensity;
    const fog = time.fog.color.clone();
    expect(daylight.value).toBe(1);
    time.setTime(19 * 60);
    expect(twilight.value).toBeGreaterThan(0.9);
    expect(horizonTint.value).toBe(time.fog.color);
    expect(horizonTint.value.r).toBeGreaterThan(fog.r);
    time.setTime(0);
    expect(daylight.value).toBe(0);
    expect(twilight.value).toBe(0);
    expect(time.fog.color.equals(fog)).toBe(false);
    expect(time.ambient.intensity).toBeLessThan(intensity);
    expect(sun.value.y).toBeLessThan(0);
    expect(time.sun.position.y).toBeGreaterThan(0);
  });

  it('wraps at midnight and keeps the moon direction fixed when time is frozen', () => {
    const time = createDaylight();
    time.setTime(1439);
    time.rate = 600;
    time.update(0);
    expect(time.minutes).toBe(1439);
    time.update(0.2);
    expect(time.minutes).toBeCloseTo(1);
    time.rate = 0;
    const moon = time.sun.position.clone();
    time.update(3);
    expect(time.minutes).toBeCloseTo(1);
    expect(time.sun.position).toEqual(moon);
    expect(moon.dot(time.uniforms.sun.value)).toBeCloseTo(-1);
  });

  it('keeps two local cascades on the camera as the aircraft and sun move', () => {
    const time = createDaylight();
    const { sun } = time;
    const camera = new PerspectiveCamera(46, 2.16, 0.8, 60000);
    const { shadow } = sun;
    expect(shadow.getViewportCount()).toBe(2);
    for (const quality of Object.values(QUALITY)) {
      time.setShadowQuality(quality);
      expect(shadow.camera.far).toBeLessThan(300);
      // Every level resolves the ground about as finely, or the filter starts to show.
      expect(shadow.mapSize.x / shadow.camera.far).toBeGreaterThan(7);
      for (const x of [0, 10200, -10500]) {
        time.setTime(x === 0 ? 720 : x > 0 ? 1050 : 0);
        sun.updateMatrixWorld();
        camera.position.set(x, 630, 8100);
        camera.updateMatrixWorld();
        shadow.updateMatrices(sun, camera);
        const plane = new Vector3(x, 630, 8084);
        const apron = new Vector3(x, 630, 8020);
        expect(shadow.getFrustum(0).containsPoint(plane)).toBe(true);
        expect(shadow.getFrustum(1).containsPoint(apron)).toBe(true);
        expect(plane.applyMatrix4(shadow.getMatrix(0)).x).toBeLessThan(0.5);
        expect(apron.applyMatrix4(shadow.getMatrix(1)).x).toBeGreaterThan(0.5);
        expect(shadow.getCamera(0).right).toBeLessThan(shadow.getCamera(1).right);
      }
    }
  });
});
