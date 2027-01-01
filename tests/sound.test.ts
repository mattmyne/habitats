import { describe, expect, it } from 'vitest';
import { defaultSettings, makeLayout } from '../src/layout';
import { stepLoudness, surfaceAt, windLoudness } from '../src/sound';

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

  it('knows what each part of the floor is made of', () => {
    const { zones } = makeLayout(defaultSettings);
    expect([-9, 0, 4, 9].map((z) => surfaceAt(zones, z))).toEqual(['grass', 'metal', 'track', 'metal']);
    const long = makeLayout({ ...defaultSettings, length: 300 });
    expect(surfaceAt(long.zones, 60)).toBe('grass');
  });
});
