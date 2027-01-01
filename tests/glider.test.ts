import { describe, expect, it } from 'vitest';
import { makeLayout } from '../src/layout';
import { coefficients, glider, maxLift, stallSpeed } from '../src/physics/glider';
import { body, idleInput, Player, type PlayerInput } from '../src/physics/player';
import { axialDistance, earthGravity, makeHabitat, outwardAt, pointAt, spinwardAt } from '../src/physics/rotatingFrame';
import { emptySurroundings } from '../src/physics/surroundings';
import { dot, scale, vec } from '../src/physics/vec3';
import { World } from '../src/physics/world';

const layout = makeLayout({ radius: 224, floorGravity: 1, length: 300 });
const { habitat } = layout;
/** Metres from the player's feet to the floor. */
const heightOf = (player: Player): number => habitat.radius - axialDistance(player.position) - body.centreHeight;
type Plan = (time: number, player: Player) => Partial<PlayerInput>;

/** A glider already flying at 12 m/s, spinward (1) or antispinward (-1), with no furniture in the way. */
const flying = (height: number, way: 1 | -1): Player => {
  const player = new Player(habitat, emptySurroundings);
  player.mode = 'air';
  player.position = pointAt(habitat.radius - body.centreHeight - height, 0, 0);
  player.up = scale(outwardAt(0), -1);
  player.forward = scale(spinwardAt(0), way);
  player.velocity = scale(player.forward, glider.normalSpeed);
  player.step({ ...idleInput, glider: true }, 1 / 240);
  player.gliderOpening = 1;
  return player;
};
const flyFor = (player: Player, seconds: number, plan: Plan = () => ({})): number => {
  let time = 0;
  while ((time < seconds) && (player.mode === 'air')) {
    player.step({ ...idleInput, ...plan(time, player) }, 1 / 240);
    time += 1 / 240;
  }
  return time;
};

describe('glider in even gravity', () => {
  // So large a habitat that gravity is the same everywhere and Coriolis effects are tiny.
  const flat = makeHabitat(1e6, 1e7);

  it('settles at the speed and glide angle that its lift and drag give', () => {
    const player = new Player(flat, emptySurroundings);
    player.mode = 'air';
    player.position = vec(1e6 - 3000, 0, 0);
    player.up = vec(-1, 0, 0);
    player.forward = vec(0, 0, 1);
    player.velocity = vec(0, 0, 9);
    player.step({ ...idleInput, glider: true }, 1 / 240);
    flyFor(player, 60);
    const { lift, drag } = coefficients(glider.restAngle);
    const speed = Math.sqrt((2 * glider.mass * earthGravity) / (1.2 * glider.wingArea * Math.hypot(lift, drag)));
    const { airspeed, sinking, bank } = player.flight!;
    expect(airspeed).toBeCloseTo(speed, 0);
    expect(airspeed / sinking).toBeCloseTo(lift / drag, 0);
    expect(lift / drag).toBeGreaterThan(11.5);
    expect(Math.abs(bank)).toBeLessThan(0.01);
    expect(player.load.vertical / earthGravity).toBeCloseTo(1, 1);
  });

  it('loses lift and gains drag beyond the stall', () => {
    const before = coefficients(glider.stallFrom);
    const after = coefficients(glider.stallTo + 0.1);
    expect(after.lift).toBeLessThan(before.lift);
    expect(after.drag).toBeGreaterThan(3 * before.drag);
    expect(coefficients(-0.1).lift).toBeCloseTo(-coefficients(0.1).lift, 9);
  });
});

describe('glider in the habitat', () => {
  it.each([1, -1] as const)('makes the pilot the right weight, heavier flying spinward (%d)', (way) => {
    const player = flying(40, way);
    flyFor(player, 12);
    // Nearly level flight round the axis: (speed round it as seen from outside)^2 / distance from it.
    const round = habitat.spinRate * player.radius + dot(player.velocity, spinwardAt(player.angle));
    const expected = round ** 2 / player.radius;
    expect(Math.abs(player.load.vertical / expected - 1)).toBeLessThan(0.05);
    if (way === 1) expect(player.load.vertical / earthGravity).toBeGreaterThan(1.5);
    else expect(player.load.vertical / earthGravity).toBeLessThan(0.6);
  });

  it('banks and turns towards the key pressed, and keeps the bank until it is taken off', () => {
    for (const side of [1, -1]) {
      const player = flying(100, -1);
      const right = player.right;
      flyFor(player, 4, (time) => ({ strafe: time < 0.8 ? side : 0 }));
      expect(player.flight!.bank * side).toBeGreaterThan(0.4);
      expect(dot(player.velocity, right) * side).toBeGreaterThan(2);
      flyFor(player, 10);
      expect(player.flight!.bank * side).toBeGreaterThan(0.4);
    }
  });

  it('shows the slowest speed at which the wing can still hold it up', () => {
    const { spinRate } = habitat;
    for (const share of [-1, 0, 1]) {
      const speed = stallSpeed(spinRate, 180, share, 0.4);
      const lift = (0.6 * glider.wingArea * maxLift * speed ** 2) / glider.mass;
      expect(lift * Math.cos(0.4)).toBeCloseTo((spinRate * 180 + share * speed) ** 2 / 180, 9);
    }
    expect(maxLift).toBeGreaterThan(coefficients(glider.stallFrom).lift - 1e-3);
  });

  it('has a higher stall speed flying spinward, near the floor and in a bank', () => {
    const usual = flying(100, -1).flight!.stallSpeed;
    expect(flying(100, 1).flight!.stallSpeed).toBeGreaterThan(usual * 1.3);
    expect(flying(20, -1).flight!.stallSpeed).toBeGreaterThan(usual * 1.1);
    expect(stallSpeed(habitat.spinRate, 124, -1, 0.8)).toBeGreaterThan(stallSpeed(habitat.spinRate, 124, -1, 0));
    expect(stallSpeed(0, 124, 1, 0)).toBe(0);
    expect(stallSpeed(habitat.spinRate, 1, 1, 0)).toBe(Infinity);
  });

  it.each([1, -1] as const)('settles above the stall speed when left alone (%d)', (way) => {
    const player = flying(60, way);
    flyFor(player, 10);
    const { airspeed, stallSpeed: slowest, stalled } = player.flight!;
    expect(stalled).toBe(false);
    expect(airspeed / slowest).toBeGreaterThan(1.15);
    expect(airspeed / slowest).toBeLessThan(1.7);
  });

  it('stalls if the nose is held up, and recovers by itself afterwards', () => {
    const player = flying(100, -1);
    let stalled = false;
    flyFor(player, 6, (_time, { flight }) => {
      stalled ||= flight!.stalled;
      return { forward: -1 };
    });
    expect(stalled).toBe(true);
    flyFor(player, 15);
    expect(player.flight!.stalled).toBe(false);
    expect(player.flight!.airspeed).toBeGreaterThan(5);
  });

  it('lands softly, and more slowly if the nose is raised just above the floor', () => {
    const plain = flying(12, -1);
    flyFor(plain, 120);
    const flared = flying(12, -1);
    flyFor(flared, 120, (_time, player) => ({ forward: heightOf(player) < 2 ? -1 : 0 }));
    for (const { mode, touchdown, gliding } of [plain, flared]) {
      expect(mode).toBe('ground');
      expect(touchdown!.down).toBeLessThan(3);
      expect(gliding).toBe(false);
    }
    expect(flared.touchdown!.sideways).toBeLessThan(plain.touchdown!.sideways - 2);
  });

  it('can be launched from the top of the ladder and dived to the middle heights', () => {
    const world = new World(layout.habitat, layout.surroundings);
    const { player } = world;
    player.goToLadderTop();
    expect(player.mode).toBe('ladder');
    expect(player.radius).toBeCloseTo(0, 9);
    world.advance(1 / 60, { ...idleInput, jump: true });
    world.advance(1 / 60, { ...idleInput, glider: true });
    expect(player.gliding).toBe(true);
    for (let i = 0; i < 60 * 25; i++) world.advance(1 / 60, { ...idleInput, forward: 1 });
    expect(player.mode).toBe('air');
    expect(heightOf(player)).toBeLessThan(150);
    // The right way up.
    expect(Math.abs(player.flight!.bank)).toBeLessThan(0.3);
  });

  it('opens once for each key press, however many steps it is split into', () => {
    const world = new World(habitat, emptySurroundings);
    world.player.mode = 'air';
    world.player.position = pointAt(100, 0, 0);
    world.advance(1 / 60, { ...idleInput, glider: true });
    expect(world.player.gliding).toBe(true);
    world.advance(1 / 60, { ...idleInput, glider: true });
    expect(world.player.gliding).toBe(false);
  });

  it('folds on landing, and when the player takes hold of the ladder', () => {
    const player = flying(3, -1);
    flyFor(player, 60);
    expect([player.mode, player.gliding, player.touchdown!.onGlider]).toEqual(['ground', false, true]);

    const climber = new Player(habitat, layout.surroundings);
    climber.goToLadderTop();
    climber.step({ ...idleInput, jump: true }, 1 / 240);
    climber.step({ ...idleInput, glider: true }, 1 / 240);
    climber.step({ ...idleInput, grab: true }, 1 / 240);
    expect([climber.mode, climber.gliding]).toEqual(['ladder', false]);
  });

  it('opens at any radius and spin, but not on the floor', () => {
    const standing = new Player(habitat, emptySurroundings);
    standing.step({ ...idleInput, glider: true }, 1 / 240);
    expect(standing.gliding).toBe(false);
    for (const gravity of [0, 1.62, earthGravity]) {
      const small = makeLayout({ radius: 10, floorGravity: gravity / earthGravity, length: 300 });
      const { player } = new World(small.habitat, small.surroundings);
      player.goToLadderTop();
      player.step({ ...idleInput, jump: true }, 1 / 240);
      player.step({ ...idleInput, glider: true }, 1 / 240);
      expect([player.mode, player.gliding]).toEqual(['air', true]);
      flyFor(player, 60, () => ({ forward: 1 }));
      expect(Number.isFinite(player.radius)).toBe(true);
      expect(player.radius).toBeLessThanOrEqual(10);
    }
  });
});
