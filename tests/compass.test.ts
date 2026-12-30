import { describe, expect, it } from 'vitest';
import { Heading, type Bearer } from '../src/compass';
import { makeLayout } from '../src/layout';
import { Player } from '../src/physics/player';
import { outwardAt, pointAt, spinwardAt } from '../src/physics/rotatingFrame';
import { add, normalise, rotateAbout, scale, vec } from '../src/physics/vec3';

const angle = 2.1;
const inward = scale(outwardAt(angle), -1);
const spinward = spinwardAt(angle);
const fore = vec(0, 0, -1);
const quarter = Math.PI / 2;
const standing: Bearer = { position: pointAt(9, angle, 0), facing: fore, up: inward, gliding: false };
const headingOf = (changes: Partial<Bearer>): Heading => {
  const heading = new Heading();
  heading.update({ ...standing, ...changes });
  return heading;
};

describe('compass', () => {
  it('shows spinward ahead or behind when facing along the spin', () => {
    expect(headingOf({ facing: spinward }).spinward).toBeCloseTo(0, 9);
    expect(Math.abs(headingOf({ facing: scale(spinward, -1) }).spinward)).toBeCloseTo(Math.PI, 9);
  });

  it('shows spinward on the right facing fore, and on the left facing aft', () => {
    expect(headingOf({}).fore).toBeCloseTo(0, 9);
    expect(headingOf({}).spinward).toBeCloseTo(quarter, 9);
    expect(headingOf({ facing: scale(fore, -1) }).spinward).toBeCloseTo(-quarter, 9);
  });

  it('agrees with the right-hand side of the player', () => {
    const { habitat, surroundings } = makeLayout({ radius: 56, floorGravity: 1, length: 100 });
    const player = new Player(habitat, surroundings);
    player.placeOnFloor(angle, 0);
    const heading = new Heading();
    heading.update(player);
    expect(heading.spinward).toBeCloseTo(0, 9);
    // Face what was on the right: spinward is then a quarter turn to the left.
    player.forward = player.right;
    heading.update(player);
    expect(heading.spinward).toBeCloseTo(-quarter, 9);
  });

  it('swaps spinward and antispinward once past the axis, and leaves fore and aft alone', () => {
    const facing = normalise(add(fore, scale(spinward, 0.7)));
    const heading = new Heading();
    /** Floats up through the axis, or back down, missing it by a few centimetres. */
    const floatTo = (above: number): void => heading.update({
      ...standing, facing, position: add(scale(inward, above), scale(spinward, 0.03)),
    });
    floatTo(-5);
    const start = heading.fore;
    const swaps: number[] = [];
    const path = [...Array(101).keys()].map((i) => -5 + i / 10);
    for (const above of [...path, ...path.reverse()]) {
      const before = heading.spinward;
      floatTo(above);
      expect(heading.fore).toBeCloseTo(start, 9);
      if (heading.spinward !== before) swaps.push(above);
    }
    expect(swaps).toHaveLength(2);
    expect(swaps[0]).toBeCloseTo(0.2, 9);
    expect(swaps[1]).toBeCloseTo(-0.2, 9);
  });

  it('does not flicker while drifting about at the very centre', () => {
    for (const above of [-1, 1]) {
      const heading = new Heading();
      heading.update({ ...standing, position: scale(inward, above) });
      const { spinSide } = heading;
      for (let i = 0; i < 100; i++) {
        heading.update({ ...standing, position: pointAt(0.09, i * 2.4, 0) });
        expect(heading.spinSide).toBe(spinSide);
      }
    }
  });

  it('measures a glider\'s heading along the floor, however it pitches and banks', () => {
    const level = rotateAbout(fore, inward, 0.7);
    const expected = headingOf({ facing: level }).fore;
    const right = rotateAbout(level, inward, -quarter);
    const nose = rotateAbout(level, right, -1);
    const up = rotateAbout(rotateAbout(inward, right, -1), nose, 0.6);
    expect(headingOf({ facing: nose, up, gliding: true }).fore).toBeCloseTo(expected, 9);
  });

  it('leaves fore and aft alone when a glider loops, facing along the spin', () => {
    for (const radius of [3, 5.5, 200]) {
      const heading = new Heading();
      for (let turn = 0; turn < 4 * Math.PI; turn += 0.01) {
        heading.update({
          position: pointAt(radius, angle, 0), facing: rotateAbout(spinward, fore, turn),
          up: rotateAbout(inward, fore, turn), gliding: true,
        });
        expect(heading.fore).toBeCloseTo(-quarter, 9);
      }
    }
  });

  it('keeps the last heading when a glider points straight down', () => {
    const heading = headingOf({ facing: spinward, gliding: true });
    const before = heading.fore;
    heading.update({ ...standing, facing: scale(inward, -1), up: spinward, gliding: true });
    expect(heading.fore).toBe(before);
  });
});
