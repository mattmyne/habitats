import { describe, expect, it } from 'vitest';
import { placeMarker, type Rect } from '../src/view/ballMarkers';

const view: Rect = { left: 100, top: 50, width: 800, height: 600 };
const rightAngle = Math.PI / 2;

describe('ball markers', () => {
  it('sit on the ball when it is in view', () => {
    // With a 90 degree view, the top edge is 45 degrees up.
    const place = placeMarker({ x: 5, y: 5, z: -10 }, 0.1, rightAngle, view);
    expect(place).toMatchObject({ kind: 'onScreen' });
    expect(place.x).toBeCloseTo(500 + 150);
    expect(place.y).toBeCloseTo(350 - 150);
    if (place.kind === 'onScreen') expect(place.ballPixels).toBeCloseTo(3);
  });

  it('become an arrow towards a ball that is out of view', () => {
    const place = placeMarker({ x: 30, y: 0, z: -10 }, 0.1, rightAngle, view);
    expect(place).toMatchObject({ kind: 'offScreen', angle: expect.closeTo(0) });
    expect(place.x).toBeGreaterThan(500);
    expect(place.y).toBeCloseTo(350);
  });

  it('point the shorter way round to a ball behind the player', () => {
    const left = placeMarker({ x: -1, y: 0, z: 10 }, 0.1, rightAngle, view);
    expect(left.kind).toBe('offScreen');
    expect(left.x).toBeLessThan(500);
    const above = placeMarker({ x: 0, y: 1, z: 10 }, 0.1, rightAngle, view);
    expect(above.kind).toBe('offScreen');
    expect(above.y).toBeLessThan(350);
  });
});
