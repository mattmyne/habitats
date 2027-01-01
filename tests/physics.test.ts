import { describe, expect, it } from 'vitest';
import { add, addScaled, length, rotateZ, scale, sub, vec, zero, type Vec3 } from '../src/physics/vec3';
import {
  axialDistance, dropDeflection, earthGravity, fictitiousAcceleration, frameVelocity, freeFlight,
  makeHabitat, pointAt, spinwardAt, supportAcceleration, type HabitatSpec,
} from '../src/physics/rotatingFrame';
import { ballTypes, earthFlight, fixedContacts, moveBall, resolveContact, type Ball } from '../src/physics/ball';
import { body, idleInput, Player, type PlayerInput } from '../src/physics/player';
import { emptySurroundings, ladderBars, type Surroundings } from '../src/physics/surroundings';
import { World } from '../src/physics/world';
import { describeCollision, describeTouchdown } from '../src/hud';
import { defaultSettings, makeLayout } from '../src/layout';

const { habitat, surroundings, startPlace } = makeLayout(defaultSettings);
const small = makeHabitat(10, 24);
const tennis = ballTypes[0];
const steel = ballTypes[2];
const dt = 1 / 240;

const makeBall = (position: Vec3, velocity: Vec3, type = tennis): Ball => ({
  id: 0, type, position, velocity, spin: zero, orientation: { x: 0, y: 0, z: 0, w: 1 },
  asleep: false, stillTime: 0, touched: false, earthLanding: null,
});

describe('rotating frame', () => {
  it('spins a 10 m habitat at 9.46 rpm for 1 g', () => {
    expect((small.spinRate * 60) / (2 * Math.PI)).toBeCloseTo(9.46, 2);
    expect(supportAcceleration(small.spinRate, 10, 0)).toBeCloseTo(earthGravity, 9);
  });

  it('free flight agrees with integrating centrifugal + Coriolis acceleration', () => {
    // Independent check: 4th-order Runge-Kutta on the accelerations themselves.
    const start = { p: vec(8, 1, 0), v: vec(-3, 2, 1) };
    let { p, v } = start;
    const h = 1e-3;
    const f = (a: Vec3, b: Vec3): Vec3 => fictitiousAcceleration(small.spinRate, a, b);
    for (let i = 0; i < 2000; i++) {
      const k1 = f(p, v);
      const v2 = addScaled(v, k1, h / 2);
      const k2 = f(addScaled(p, v, h / 2), v2);
      const v3 = addScaled(v, k2, h / 2);
      const k3 = f(addScaled(p, v2, h / 2), v3);
      const v4 = addScaled(v, k3, h);
      const k4 = f(addScaled(p, v3, h), v4);
      p = addScaled(p, add(add(v, scale(v2, 2)), add(scale(v3, 2), v4)), h / 6);
      v = addScaled(v, add(add(k1, scale(k2, 2)), add(scale(k3, 2), k4)), h / 6);
    }
    const exact = freeFlight(small.spinRate, start.p, start.v, 2);
    expect(length(sub(p, exact.position))).toBeLessThan(1e-8);
    expect(length(sub(v, exact.velocity))).toBeLessThan(1e-8);
  });

  it('many small steps still give a straight line seen from outside', () => {
    const p0 = vec(9, 0, 0);
    const v0 = vec(-4, 3, 0.5);
    const ball = makeBall(p0, v0);
    const steps = 480;
    for (let i = 0; i < steps; i++) moveBall(small, ball, dt, false);
    const seenOutside = rotateZ(ball.position, small.spinRate * steps * dt);
    const straight = addScaled(p0, add(v0, frameVelocity(small.spinRate, p0)), steps * dt);
    expect(length(sub(seenOutside, straight))).toBeLessThan(1e-9);
  });
});

describe('balls', () => {
  it.each([[10, 0.65], [250, 0.11], [895, 0.058], [3200, 0.031]])(
    'a ball dropped 1.5 m at radius %d m lands %d m antispinward', (radius, expected) => {
      const spec = makeHabitat(radius, 24);
      const ball = makeBall(pointAt(radius - 1.5, 0, 0), zero);
      const h = 1e-4;
      while (axialDistance(ball.position) < radius) moveBall(spec, ball, h, false);
      const landed = -Math.atan2(ball.position.y, ball.position.x) * radius;
      expect(landed).toBeCloseTo(dropDeflection(radius - 1.5, radius, radius), 2);
      expect(landed).toBeCloseTo(expected, 2);
    });

  it('a comparison drop on Earth lands directly below', () => {
    const path = earthFlight(small, tennis, pointAt(8.5, 0.7, 0), zero);
    const end = path[path.length - 1];
    expect(Math.atan2(end.y, end.x)).toBeCloseTo(0.7, 9);
  });

  it('a dropped ball bounces lower each time, comes to rest and stays there', () => {
    const world = new World(small, emptySurroundings);
    world.player.placeOnFloor(Math.PI, 8);
    const ball = makeBall(pointAt(8.5, 0, 0), zero);
    world.balls.push(ball);
    const energy = (): number =>
      0.5 * length(ball.velocity) ** 2 - 0.5 * (small.spinRate * axialDistance(ball.position)) ** 2;
    let last = energy();
    for (let i = 0; i < 240 * 40; i++) {
      world.advance(dt);
      expect(energy()).toBeLessThan(last + 2e-3);
      last = Math.min(last, energy());
    }
    expect(ball.asleep).toBe(true);
    expect(axialDistance(ball.position)).toBeCloseTo(10 - tennis.radius, 6);
  });

  it('dropped by the player, lands antispinward, or on their own feet if they face spinward', () => {
    const drop = (turnBy: number) => {
      const world = new World(small, emptySurroundings);
      world.player.turn(turnBy, 0);
      world.release(steel, 0);
      for (let i = 0; i < 300; i++) world.advance(dt);
      return world.takeLandings()[0];
    };
    const facingAxis = drop(Math.PI / 2);
    expect(facingAxis.hitPlayer).toBe(false);
    expect(facingAxis.spinward).toBeCloseTo(-0.64, 1);
    expect(facingAxis.axial).toBeCloseTo(0, 6);
    expect(drop(0).hitPlayer).toBe(true);
  });

  it('at rest on the axis, stays on the axis', () => {
    const ball = makeBall(zero, zero, steel);
    for (let i = 0; i < 2400; i++) moveBall(small, ball, dt);
    expect(length(ball.position)).toBeLessThan(1e-9);
  });

  it('not turning with the habitat, falls only because of the air', () => {
    const start = pointAt(5, 0, 0);
    const still = scale(frameVelocity(small.spinRate, start), -1);
    const inVacuum = makeBall(start, still);
    const inAir = makeBall(start, still);
    for (let i = 0; i < 240 * 5; i++) {
      moveBall(small, inVacuum, dt, false);
      moveBall(small, inAir, dt);
    }
    expect(axialDistance(inVacuum.position)).toBeCloseTo(5, 9);
    expect(axialDistance(inAir.position)).toBeGreaterThan(6);
  });
});

describe('player', () => {
  const walkFor = (seconds: number, speed: number, forward: number): Player => {
    const player = new Player(small, emptySurroundings);
    for (let i = 0; i < seconds * 240; i++) player.step({ ...idleInput, speed, forward }, dt);
    return player;
  };

  it('standing still weighs 0.905 g at the centre of mass', () => {
    const player = walkFor(2, 0, 0);
    expect(player.load.vertical / earthGravity).toBeCloseTo((10 - body.centreHeight) / 10, 6);
    expect(player.angle).toBeCloseTo(0, 9);
  });

  it('is 32% heavier walking spinward at 1.5 m/s and 28% lighter walking antispinward', () => {
    const standing = walkFor(1, 0, 0).load.vertical;
    expect(walkFor(3, 1.5, 1).load.vertical / standing).toBeCloseTo(1.32, 1);
    expect(walkFor(3, 1.5, -1).load.vertical / standing).toBeCloseTo(0.72, 1);
  });

  it('nearly loses all weight in an antispinward sprint, but grip and wind stop it short', () => {
    const player = walkFor(25, 10, -1);
    const load = player.load.vertical / earthGravity;
    expect(load).toBeLessThan(0.1);
    expect(load).toBeGreaterThan(0);
    expect(player.mode).toBe('ground');
  });

  it('keeps facing spinward for a whole lap', () => {
    const player = walkFor(45, 1.5, 1);
    expect(player.spinwardFloorSpeed).toBeCloseTo(1.5, 1);
    expect(Math.abs(player.position.z)).toBeLessThan(1e-6);
  });

  it('jumps and lands again', () => {
    const player = new Player(small, emptySurroundings);
    player.step({ ...idleInput, jump: true }, dt);
    expect(player.mode).toBe('air');
    let highest = 0;
    let steps = 0;
    while ((player.mode === 'air') && (steps++ < 2400)) {
      player.step(idleInput, dt);
      highest = Math.max(highest, 10 - axialDistance(player.position) - body.centreHeight);
    }
    expect(player.mode).toBe('ground');
    expect(highest).toBeGreaterThan(0.4);
    expect(highest).toBeLessThan(0.7);
    expect(Math.abs(player.angle)).toBeGreaterThan(0.001);
  });

  it('climbs to the axis, is pushed spinward on the way, and floats when it lets go', () => {
    const ladder = { angle: 0, z: 0, width: 0.45, rungSpacing: 0.3, standOff: 0.45 };
    const surroundings: Surroundings = { softFloor: [], furniture: [], bars: ladderBars(small, ladder), ladder };
    const player = new Player(small, surroundings);
    player.step({ ...idleInput, grab: true }, dt);
    expect(player.mode).toBe('ladder');
    player.step({ ...idleInput, forward: 1 }, dt);
    expect(player.load.spinward).toBeCloseTo(2 * small.spinRate * 1.05, 6);
    for (let i = 0; i < 240 * 12; i++) player.step({ ...idleInput, forward: 1 }, dt);
    expect(axialDistance(player.position)).toBeCloseTo(0, 9);
    player.step({ ...idleInput, grab: true }, dt);
    expect(player.mode).toBe('air');
    for (let i = 0; i < 240 * 10; i++) player.step(idleInput, dt);
    expect(axialDistance(player.position)).toBeLessThan(1e-6);
  });

  it('cannot walk through a crate, but can jump onto a bench', () => {
    const surroundings: Surroundings = {
      softFloor: [],
      furniture: [
        { kind: 'crate', angle: 0.2, z: 0, width: 1, height: 1, depth: 1 },
        { kind: 'bench', angle: -0.2, z: 0, width: 1.6, height: 0.45, depth: 1 },
      ],
      bars: [],
      ladder: null,
    };
    const blocked = new Player(small, surroundings);
    for (let i = 0; i < 240 * 4; i++) blocked.step({ ...idleInput, forward: 1 }, dt);
    expect(blocked.angle * 10).toBeLessThan(2 - 0.5 - body.halfWidth + 0.01);

    const jumper = new Player(small, surroundings);
    for (let i = 0; i < 240 * 3; i++) {
      const onBench = (jumper.mode === 'ground') && (axialDistance(jumper.feet) < 9.7);
      if (onBench) break;
      jumper.step({ ...idleInput, forward: -1, jump: i % 60 === 0 }, dt);
    }
    expect(axialDistance(jumper.feet)).toBeLessThan(9.7);
  });
});

describe('falling from the axis', () => {
  it('lands mostly sideways, because the floor is moving and the player is not', () => {
    // Compared with a separate integration of the same descent.
    const player = new Player(small, emptySurroundings);
    player.mode = 'air';
    player.position = zero;
    player.velocity = vec(0.5, 0, 0);
    for (let i = 0; (i < 240 * 60) && (player.mode === 'air'); i++) player.step(idleInput, dt);
    expect(player.mode).toBe('ground');
    expect(player.touchdown!.down).toBeCloseTo(0.8, 1);
    expect(player.touchdown!.sideways).toBeCloseTo(7.9, 1);
    expect(player.touchdown!.onGlider).toBe(false);
  });
});

describe('running on landing', () => {
  /** Lands from near the axis, facing the way they are going, with the legs doing this. */
  const land = (habitat: HabitatSpec, legs: Partial<PlayerInput>): Player => {
    const player = new Player(habitat, emptySurroundings);
    player.mode = 'air';
    player.position = zero;
    player.velocity = vec(1.5, 0, 0);
    const input = { ...idleInput, ...legs };
    while (player.mode === 'air') {
      player.forward = scale(spinwardAt(player.angle), -1);
      player.step(input, dt);
    }
    return player;
  };
  const medium = makeHabitat(56, 24);
  const sprint = { forward: 1, speed: 10 };

  it('carries on without a slide if the legs can match the floor', () => {
    const player = land(small, sprint);
    const { sideways, slide, running } = player.touchdown!;
    expect([slide, running, player.sliding]).toEqual([expect.closeTo(0, 6), true, false]);
    expect(length(player.velocity)).toBeCloseTo(sideways, 6);
    expect(land(small, {}).sliding).toBe(true);
    expect(length(land(small, {}).velocity)).toBeLessThan(sideways - 1);
  });

  it('leaves only the speed beyond a sprint, and stops sliding when the legs catch up', () => {
    const player = land(medium, sprint);
    const { sideways, slide } = player.touchdown!;
    expect(sideways).toBeGreaterThan(14);
    expect(sideways - slide).toBeCloseTo((10 * 55.05) / 56, 1);
    expect(player.sliding).toBe(true);
    let time = 0;
    for (; player.sliding && (time < 10); time += dt) player.step({ ...idleInput, ...sprint }, dt);
    expect(time).toBeLessThan(1.5);
    expect(length(player.velocity)).toBeGreaterThan(9);
  });

  it('does not help to run the wrong way, or on a glider', () => {
    const backwards = land(medium, { forward: -1, speed: 10 }).touchdown!;
    expect([backwards.running, backwards.slide]).toEqual([false, backwards.sideways]);
    const pilot = new Player(medium, emptySurroundings);
    pilot.mode = 'air';
    pilot.position = pointAt(50, 0, 0);
    pilot.velocity = vec(1, -10, 0);
    pilot.forward = vec(0, -1, 0);
    pilot.step({ ...idleInput, glider: true }, dt);
    for (let i = 0; (i < 240 * 60) && (pilot.mode === 'air'); i++) pilot.step({ ...idleInput, ...sprint }, dt);
    expect([pilot.mode, pilot.touchdown!.onGlider, pilot.touchdown!.running]).toEqual(['ground', true, false]);
  });
});

describe('landing and collision messages', () => {
  const landing = { down: 1.4, sideways: 1, slide: 1, running: false, bearing: 0, onGlider: false, fromHeight: 8 };

  it('judge a landing by its downward speed, and give the whole speed if the legs are still', () => {
    expect(describeTouchdown({ ...landing, sideways: 8.5, slide: 8.5 }, 'running'))
      .toBe('Soft landing: 1.4 m/s down and 8.5 m/s forwards.');
    expect(describeTouchdown({ ...landing, down: 2.5, sideways: 4.1, slide: 4.1, onGlider: true }, 'running'))
      .toBe('Soft landing: 2.5 m/s down and 4.1 m/s forwards.');
    expect(describeTouchdown({ ...landing, down: 6 }, 'running'))
      .toBe('Hard landing: 6.0 m/s down and 1.0 m/s forwards.');
  });

  it('give only the speed that moving legs do not match', () => {
    const running = { ...landing, running: true };
    expect(describeTouchdown({ ...running, sideways: 8.5, slide: 0 }, 'sprinting')).toBe('Soft landing: 1.4 m/s down.');
    expect(describeTouchdown({ ...running, sideways: 8.5, slide: 3.9 }, 'running'))
      .toBe('Soft landing: 1.4 m/s down but 3.9 m/s faster than your running.');
    expect(describeTouchdown({ ...running, down: 12.1, sideways: 25, slide: 15 }, 'sprinting'))
      .toBe('Hard landing: 12.1 m/s down and 15.0 m/s faster than your sprinting.');
  });

  it('give the direction relative to the way the player faces', () => {
    // Leaving the axis, the player always lands moving antispinward.
    const land = (facing: Vec3): string => {
      const player = new Player(small, emptySurroundings);
      player.mode = 'air';
      player.position = pointAt(8.9, 0, 0);
      player.velocity = vec(1, -8, 0);
      player.forward = facing;
      while (player.mode === 'air') player.step(idleInput, dt);
      return describeTouchdown({ ...player.touchdown!, fromHeight: 8 }, 'running')!;
    };
    // At angle 0, spinward is +y and up is -x, so facing along +z puts spinward on the left.
    expect(land(vec(0, -1, 0))).toMatch(/ forwards\.$/);
    expect(land(vec(0, 1, 0))).toMatch(/ backwards\.$/);
    expect(land(vec(0, 0, 1))).toMatch(/ to your right\.$/);
    expect(land(vec(0, 0, -1))).toMatch(/ to your left\.$/);
    expect(describeTouchdown({ ...landing, sideways: 0, slide: 0 }, 'running')).toBe('Soft landing: 1.4 m/s down.');
  });

  it('say nothing about a jump while sprinting', () => {
    const player = new Player(small, emptySurroundings);
    const sprint = { ...idleInput, speed: 10, forward: 1 };
    for (let i = 0; i < 240 * 4; i++) player.step(sprint, dt);
    player.step({ ...sprint, jump: true }, dt);
    for (let i = 0; (i < 2400) && (player.mode === 'air'); i++) player.step(sprint, dt);
    expect(player.touchdown!.sideways).toBeGreaterThan(5.5);
    expect(describeTouchdown(player.touchdown!, 'sprinting')).toBeNull();
  });

  it('warn when a slide ends in a crate, but not when walking into one', () => {
    const withCrate: Surroundings = {
      ...emptySurroundings,
      furniture: [{ kind: 'crate', angle: -0.5, z: 0, width: 1, height: 1, depth: 1 }],
    };
    const slider = new Player(small, withCrate);
    slider.velocity = vec(0, -7, 0);
    for (let i = 0; i < 240 * 3; i++) slider.step(idleInput, dt);
    expect(slider.collision!.what).toBe('crate');
    expect(slider.collision!.speed).toBeGreaterThan(5);
    expect(describeCollision(slider.collision!)).toMatch(/^Collision: you hit a crate at \d\.\d m\/s\.$/);

    const walker = new Player(small, withCrate);
    for (let i = 0; i < 240 * 5; i++) walker.step({ ...idleInput, forward: -1 }, dt);
    expect(walker.collision!.what).toBe('crate');
    expect(describeCollision(walker.collision!)).toBeNull();
  });

  it('count one collision in flight only once', () => {
    const player = new Player(small, {
      ...emptySurroundings,
      furniture: [{ kind: 'crate', angle: 0, z: 0, width: 2, height: 1.5, depth: 1 }],
    });
    player.mode = 'air';
    player.position = pointAt(8.9, 0, 0.9);
    player.velocity = vec(0, 0, -6);
    let reports = 0;
    for (let i = 0; (i < 240) && (player.mode === 'air'); i++) {
      player.step(idleInput, dt);
      if (player.collision) reports++;
      player.collision = null;
    }
    expect(reports).toBe(1);
  });
});

describe('coming to rest', () => {
  it('a ball that settles against the player stops, and moves again if they walk into it', () => {
    const world = new World(habitat, surroundings);
    world.player.placeOnFloor(startPlace.angle, startPlace.z);
    // Facing spinward, a dropped ball drifts back to the player's feet.
    const ball = world.release(steel, 0);
    for (let i = 0; i < 20 * 60; i++) world.advance(1 / 60);
    expect(ball.asleep).toBe(true);
    for (let i = 0; i < 30; i++) world.advance(1 / 60, { ...idleInput, forward: 1, speed: 1.5 });
    expect(ball.asleep).toBe(false);
  });
});

describe('rolling', () => {
  /** Rolls a ball round the floor without air until it has slowed to 0.05 m/s; returns seconds. */
  const secondsToSlow = (type: Ball['type'], speed: number, where: Surroundings, z = 0): number => {
    const ball = {
      ...makeBall(vec(10 - type.radius, 0, z), vec(0, speed, 0), type),
      spin: vec(0, 0, -speed / type.radius),
    };
    let t = 0;
    while ((length(ball.velocity) > 0.05) && (t < 300)) {
      moveBall(small, ball, dt, false);
      for (const contact of fixedContacts(small, where, ball.position, type.radius)) {
        resolveContact(small, ball, contact, zero, dt);
      }
      t += dt;
    }
    return t;
  };

  it('slows at the right rate in both directions round the floor', () => {
    // Weight is (rim speed + rolling speed)^2 / R, and the slowing is proportional to it.
    const rim = small.spinRate * 10;
    for (const type of [steel, tennis]) {
      const slowing = (type.rollingResistance * earthGravity) / (1 + type.inertiaFactor);
      for (const way of [1, -1]) {
        const expected = (rim / slowing) * Math.abs(1 / (1 + (0.05 * way) / rim) - 1 / (1 + (2 * way) / rim));
        const measured = secondsToSlow(type, 2 * way, emptySurroundings);
        // Crossing a curved floor in straight steps costs up to 4% at this step size.
        expect(Math.abs(measured / expected - 1)).toBeLessThan(0.05);
      }
    }
  });

  it('stops sooner on the running track, and much sooner on grass', () => {
    const bareFloor = { ...surroundings, furniture: [], bars: [] };
    const onDeck = secondsToSlow(steel, 2, bareFloor, 0);
    const onTrack = secondsToSlow(steel, 2, bareFloor, 4);
    const onGrass = secondsToSlow(steel, 2, bareFloor, -9);
    expect(onTrack).toBeLessThan(onDeck / 3);
    expect(onGrass).toBeLessThan(onDeck / 10);
  });
});

describe('bouncing', () => {
  it('is lower on the running track than on hard floor, and lowest on grass', () => {
    const bareFloor = { ...surroundings, furniture: [], bars: [] };
    /** Height of the first bounce of a tennis ball that starts 1 m above the floor. */
    const bounceHeight = (z: number): number => {
      const ball = makeBall(vec(9 - tennis.radius, 0, z), zero);
      let bounced = false;
      let highest = 0;
      for (let i = 0; i < 3 * 240; i++) {
        moveBall(small, ball, dt, false);
        const height = 10 - tennis.radius - axialDistance(ball.position);
        const contacts = fixedContacts(small, bareFloor, ball.position, tennis.radius);
        if (bounced && (contacts.length > 0)) break;
        for (const contact of contacts) {
          resolveContact(small, ball, contact, zero, dt);
          bounced = true;
        }
        if (bounced) highest = Math.max(highest, height);
      }
      return highest;
    };
    // Bounce height goes with the square of bounce speed.
    const onDeck = bounceHeight(0);
    expect(onDeck).toBeGreaterThan(0.4);
    expect(bounceHeight(4) / onDeck).toBeCloseTo(0.85 ** 2, 1);
    expect(bounceHeight(-9) / onDeck).toBeCloseTo(0.55 ** 2, 1);
  });
});
