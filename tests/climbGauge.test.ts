import { describe, expect, it } from 'vitest';
import { climbOf, gaugePosition } from '../src/climbGauge';

describe('climb gauge', () => {
  it('tells climbing, level, sinking and sinking fast apart', () => {
    expect([2, 0.05, -0.05, -0.5, -5, -6].map(climbOf))
      .toEqual(['climbing', 'level', 'level', 'sinking', 'sinking', 'fast']);
  });

  it('puts climbing above the middle and sinking the same distance below it', () => {
    expect(gaugePosition(0)).toBe(0);
    for (const speed of [0.5, 3, 10]) {
      expect(gaugePosition(speed)).toBeGreaterThan(0);
      expect(gaugePosition(-speed)).toBeCloseTo(-gaugePosition(speed), 12);
    }
  });

  it('shows a gentle glide clearly, and stops at the ends', () => {
    expect(gaugePosition(-0.5)).toBeLessThan(-0.1);
    expect(gaugePosition(-10)).toBeGreaterThan(-1);
    expect(gaugePosition(-40)).toBe(-1);
    expect(gaugePosition(40)).toBe(1);
  });
});
