import { describe, expect, it } from 'vitest';
import { defaultSettings, makeLayout } from '../src/layout';
import {
  knockLoudness, materialOf, scrapeLoudness, stepLoudness, surfaceAt, windLoudness,
} from '../src/sound';

describe('sound', () => {
  it('has no wind at a walk, and more the faster the air goes past', () => {
    expect(windLoudness(0)).toBe(0);
    expect(windLoudness(1.5)).toBe(0);
    const speeds = [1.5, 5, 10, 17, 28].map(windLoudness);
    expect([...speeds].sort((a, b) => a - b)).toEqual(speeds);
    expect(speeds[4]).toBeGreaterThan(0.85);
    expect(windLoudness(200)).toBe(1);
  });

  it('has louder footsteps for a heavier or faster player', () => {
    expect(stepLoudness(1.5, 0.165)).toBeLessThan(0.5 * stepLoudness(1.5, 1));
    expect(stepLoudness(10, 1)).toBeGreaterThan(1.5 * stepLoudness(1.5, 1));
    expect(stepLoudness(10, 0)).toBe(0);
    expect(stepLoudness(10, 5)).toBeLessThanOrEqual(1);
  });

  it('has a louder thump the harder the landing, and none for stepping down', () => {
    expect(knockLoudness(0.3)).toBe(0);
    expect(knockLoudness(3)).toBeGreaterThan(stepLoudness(1.5, 1));
    expect(knockLoudness(12)).toBe(0.8);
    expect(knockLoudness(6)).toBeGreaterThan(knockLoudness(3));
  });

  it('scrapes only while the feet slip, and hardly at all without weight', () => {
    expect(scrapeLoudness(0, 1)).toBe(0);
    expect(scrapeLoudness(13, 1)).toBeGreaterThan(scrapeLoudness(3, 1));
    expect(scrapeLoudness(13, 0.03)).toBeLessThan(0.2 * scrapeLoudness(13, 1));
    expect(scrapeLoudness(100, 3)).toBeLessThanOrEqual(0.5);
  });

  it('tells walls, people and furniture apart', () => {
    expect([materialOf('end wall'), materialOf('person'), materialOf('crate')]).toEqual(['metal', 'grass', 'track']);
  });

  it('knows what each part of the floor is made of', () => {
    const { zones } = makeLayout(defaultSettings);
    expect([-9, 0, 4, 9].map((z) => surfaceAt(zones, z))).toEqual(['grass', 'metal', 'track', 'metal']);
    const long = makeLayout({ ...defaultSettings, length: 300 });
    expect(surfaceAt(long.zones, 60)).toBe('grass');
  });
});
