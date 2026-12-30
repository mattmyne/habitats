import { describe, expect, it } from 'vitest';
import { floorGravityFor, lengthLimits, makeLayout, maxFloorGravity, radiusLimits, rpmFor } from '../src/layout';
import { describeComfort, withLength, withRadius, withRpm } from '../src/settingsPanel';
import { ballTypes, fixedContacts } from '../src/physics/ball';
import { body, idleInput } from '../src/physics/player';
import { axialDistance, dropDeflection, earthGravity } from '../src/physics/rotatingFrame';
import { angleDifference, vec } from '../src/physics/vec3';
import { World } from '../src/physics/world';

const [tennis, , steel] = ballTypes;
const sizes = [10, 13, 19, 20, 25, 56, 224, 250];

const stand = (radius: number, floorGravity = 1, length = 24): World => {
  const layout = makeLayout({ radius, floorGravity, length });
  const world = new World(layout.habitat, layout.surroundings);
  world.player.placeOnFloor(layout.startPlace.angle, layout.startPlace.z);
  return world;
};

describe('radius and spin settings', () => {
  it('give the published spin rates for 1 g', () => {
    // g = w^2 r: 9.46 rpm at 10 m, 4 rpm at 56 m, 2 rpm at 224 m.
    for (const [radius, rpm] of [[10, 9.46], [56, 4], [224, 2]]) {
      expect(rpmFor({ radius, floorGravity: 1 })).toBeCloseTo(rpm, 1);
      expect(floorGravityFor(radius, rpmFor({ radius, floorGravity: 0.7 }))).toBeCloseTo(0.7, 9);
    }
  });

  it('keep the weight when the radius changes, and stay within their limits', () => {
    const start = { radius: 10, floorGravity: 0.38, length: 24 };
    expect(withRadius(start, 100)).toEqual({ radius: 100, floorGravity: 0.38, length: 24 });
    expect(withRadius(start, 1).radius).toBe(radiusLimits.min);
    expect(withRadius(start, 9999).radius).toBe(radiusLimits.max);
    expect(rpmFor(withRpm(start, 4))).toBeCloseTo(4, 9);
    expect(withRpm(start, 500).floorGravity).toBe(maxFloorGravity);
    expect(withRpm(start, -3).floorGravity).toBe(0);
    expect(withLength(start, 100)).toEqual({ ...start, length: 100 });
    expect(withLength(start, 1).length).toBe(lengthLimits.min);
    expect(withLength(start, 9999).length).toBe(lengthLimits.max);
  });

  it('describe 1 g at 224 m as comfortable and at 10 m as sickening', () => {
    expect(describeComfort(rpmFor({ radius: 224, floorGravity: 1 }))).toMatch(/almost everyone/);
    expect(describeComfort(rpmFor({ radius: 56, floorGravity: 1 }))).toMatch(/a day/);
    expect(describeComfort(rpmFor({ radius: 25, floorGravity: 1 }))).toMatch(/several days/);
    expect(describeComfort(rpmFor({ radius: 10, floorGravity: 1 }))).toMatch(/sick/);
    expect(describeComfort(0)).toMatch(/Not turning/);
  });
});

describe('layout at every size', () => {
  it.each(sizes.flatMap((radius) => [[radius, 24], [radius, 300]]))('has no overlapping furniture at %d m radius, %d m long', (radius, length) => {
    const { furniture } = makeLayout({ radius, floorGravity: 1, length }).surroundings;
    for (let i = 0; i < furniture.length; i++) {
      for (let j = i + 1; j < furniture.length; j++) {
        const [a, b] = [furniture[i], furniture[j]];
        const apartSpin = Math.abs(angleDifference(a.angle, b.angle)) * radius - (a.width + b.width) / 2;
        const apartAxis = Math.abs(a.z - b.z) - (a.depth + b.depth) / 2;
        expect(Math.max(apartSpin, apartAxis), `${a.kind} ${i} and ${b.kind} ${j}`).toBeGreaterThan(0);
      }
    }
  });

  it('fills any length with floor, and plants trees only on the grass', () => {
    for (const length of [24, 40, 100, 300]) {
      const { zones, surroundings, habitat } = makeLayout({ radius: 56, floorGravity: 1, length });
      const { garden, deck, track, store, meadow } = zones;
      const bands = meadow ? [garden, deck, track, store, meadow] : [garden, deck, track, store];
      expect(bands[0].from).toBe(-length / 2);
      expect(bands[bands.length - 1].to).toBe(length / 2);
      for (let i = 1; i < bands.length; i++) expect(bands[i].from).toBe(bands[i - 1].to);
      const trees = surroundings.furniture.filter(({ kind }) => kind === 'tree');
      expect(trees.length > 0).toBe(length > 31);
      for (const { z } of trees) {
        expect(Math.abs(z)).toBeGreaterThan(12);
        expect(Math.abs(z)).toBeLessThan(habitat.length / 2);
      }
    }
  });

  it('keeps windows clear of each other', () => {
    for (const radius of sizes) {
      const { angles, angularWidth } = makeLayout({ radius, floorGravity: 1, length: 24 }).floorWindows;
      expect((2 * Math.PI) / angles.length).toBeGreaterThan(2 * angularWidth);
    }
  });
});

describe('physics at every size', () => {
  it.each(sizes)('gives the right weight and drop at %d m', (radius) => {
    const world = stand(radius);
    const { player } = world;
    world.advance(0.5);
    expect(player.load.vertical / earthGravity).toBeCloseTo((radius - body.centreHeight) / radius, 6);

    // Facing along the axis, so that the ball falls clear of the player.
    player.forward = vec(0, 0, 1);
    const ball = world.release(steel, 0);
    const from = axialDistance(ball.position);
    for (let i = 0; (i < 240) && !ball.touched; i++) world.advance(1 / 240);
    const [landing] = world.takeLandings();
    // The exact answer leaves out the air, which hardly slows a steel ball in so short a drop.
    const expected = dropDeflection(from, radius - steel.radius, radius);
    expect(-landing.spinward).toBeCloseTo(expected, 1);
    expect(-landing.spinward).toBeLessThan(0.66);
  });

  it('lets a walking pace change weight much less in a large habitat', () => {
    const change = (radius: number): number => {
      const world = stand(radius);
      const standing = world.player.load.vertical;
      for (let i = 0; i < 60; i++) world.advance(1 / 60, { ...idleInput, forward: 1 });
      return world.player.load.vertical / standing - 1;
    };
    expect(change(10)).toBeGreaterThan(0.25);
    expect(change(224)).toBeLessThan(0.07);
  });

  it('brings balls to rest, and still finds the ladder and furniture', () => {
    const world = stand(224);
    const { furniture, bars } = world.surroundings;
    const ball = world.release(tennis, 5);
    for (let i = 0; i < 60 * 60; i++) world.advance(1 / 60);
    expect(ball.asleep).toBe(true);
    const rung = bars[bars.length - 1];
    const onRung = { x: rung.a.x, y: (rung.a.y + rung.b.y) / 2, z: rung.a.z + 0.03 };
    expect(fixedContacts(world.spec, world.surroundings, onRung, tennis.radius)).toHaveLength(1);
    const crate = furniture.find(({ kind }) => kind === 'crate')!;
    const r = 224 - crate.height - 0.01;
    const onCrate = vec(r * Math.cos(crate.angle), r * Math.sin(crate.angle), crate.z);
    expect(fixedContacts(world.spec, world.surroundings, onCrate, tennis.radius)).toHaveLength(1);
  });

  it('works when it is not turning: no weight, and a jump carries on to the far side', () => {
    const world = stand(10, 0);
    const { player } = world;
    world.advance(1, { ...idleInput, forward: 1 });
    expect(player.load.vertical).toBe(0);
    const start = player.position;
    world.advance(1 / 60, { ...idleInput, jump: true });
    for (let i = 0; (i < 1200) && (player.mode === 'air'); i++) world.advance(1 / 60);
    expect(player.mode).toBe('ground');
    expect(player.position.x * start.x + player.position.y * start.y).toBeLessThan(0);
    for (const value of [player.position.x, player.velocity.x, player.up.x, player.load.vertical]) {
      expect(Number.isFinite(value)).toBe(true);
    }
  });
});
