import { describe, expect, it } from 'vitest';
import { PathLine } from '../src/view/pathLine';
import { vec } from '../src/physics/vec3';

describe('a line extended point by point', () => {
  it('merges points that are close together but still ends at the newest one', () => {
    const line = new PathLine(100, { colour: 0, width: 1 });
    for (let i = 0; i <= 10; i++) line.extend(vec(i * 0.04, 0, 0), 0.1);
    // Corners at 0, 0.12, 0.24 and 0.36, then a part segment to 0.40.
    expect(line.object.geometry.instanceCount).toBe(4);
    const { array } = (line.object.geometry.attributes.instanceStart as unknown as { data: { array: Float32Array } }).data;
    expect(array[3 * 6]).toBeCloseTo(0.36);
    expect(array[3 * 6 + 3]).toBeCloseTo(0.4);
  });

  it('drops its oldest part when full', () => {
    const line = new PathLine(5, { colour: 0, width: 1 });
    for (let i = 0; i <= 12; i++) line.extend(vec(i, 0, 0), 0.5);
    expect(line.object.geometry.instanceCount).toBe(5);
    const { array } = (line.object.geometry.attributes.instanceStart as unknown as { data: { array: Float32Array } }).data;
    const starts = [0, 1, 2, 3, 4].map((segment) => array[segment * 6]);
    expect(Math.min(...starts)).toBe(7);
  });

  it('uses the ground colour only between two points on the ground', () => {
    const line = new PathLine(10, { colour: 0xffffff, groundColour: 0x000000, width: 1 });
    [false, true, true, false].forEach((onGround, i) => line.extend(vec(i, 0, 0), 0.5, onGround));
    const { array } = (line.object.geometry.attributes.instanceColorStart as unknown as { data: { array: Float32Array } }).data;
    // Four points make three segments, and only the middle one is on the ground at both ends.
    expect([0, 1, 2].map((segment) => array[segment * 6])).toEqual([1, 0, 1]);
  });
});
