import { describe, expect, it } from 'vitest';
import { speedMarginOf } from '../src/airspeedGauge';

const flight = { airspeed: 12, stallSpeed: 8, sinking: 0.5, bank: 0, stalled: false };

describe('airspeed gauge', () => {
  it('warns as the airspeed nears the stall speed, and below it', () => {
    expect(speedMarginOf(flight)).toBe('safe');
    expect(speedMarginOf({ ...flight, airspeed: 9 })).toBe('thin');
    expect(speedMarginOf({ ...flight, airspeed: 7.9 })).toBe('stall');
    expect(speedMarginOf({ ...flight, stallSpeed: Infinity })).toBe('stall');
  });

  it('warns of a stall at any speed', () => {
    expect(speedMarginOf({ ...flight, airspeed: 20, stalled: true })).toBe('stall');
  });
});
