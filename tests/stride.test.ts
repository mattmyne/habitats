import { describe, expect, it } from 'vitest';
import { earthGravity } from '../src/physics/rotatingFrame';
import { contactTime, pushOffSpeed, Stride, walkingRate, type Walking } from '../src/stride';

const walk: Walking = { speed: 1.5, weight: 1 };
const run: Walking = { speed: 5, weight: 1 };
const sprint: Walking = { speed: 10, weight: 1 };
const dt = 1 / 60;

/** Steps a second, and how far the view moves from bottom to top, once the player is going steadily. */
const going = (walking: Walking): { rate: number; travel: number } => {
  const stride = new Stride();
  for (let i = 0; i < 240; i++) stride.advance(walking, dt);
  let steps = 0;
  let high = -Infinity;
  let low = Infinity;
  for (let i = 0; i < 1800; i++) {
    if (stride.advance(walking, dt)) steps++;
    high = Math.max(high, stride.lift);
    low = Math.min(low, stride.lift);
  }
  return { rate: steps / 30, travel: high - low };
};

describe('stride', () => {
  it('has the pace of a person walking, running and sprinting on Earth', () => {
    expect(going(walk).rate).toBeCloseTo(walkingRate(1.5), 1);
    expect(going(walk).rate).toBeCloseTo(1.9, 1);
    expect(going(run).rate).toBeGreaterThan(2.7);
    expect(going(run).rate).toBeLessThan(3.4);
    expect(going(sprint).rate).toBeGreaterThan(3.6);
    expect(going(sprint).rate).toBeLessThan(4.6);
  });

  it('lands a runner when their weight brings them down', () => {
    for (const weight of [0.05, 0.165, 0.5, 1, 2.5]) {
      const walking = { speed: 10, weight };
      const inAir = (2 * pushOffSpeed(walking)) / (weight * earthGravity);
      expect(going(walking).rate * (inAir + contactTime(walking))).toBeCloseTo(1, 1);
    }
  });

  it('uses the weight at the time, so someone who becomes lighter in the air comes down later', () => {
    /** Seconds in the air if the weight changes on leaving the floor. */
    const timeInAir = (weight: number): number => {
      const stride = new Stride();
      for (let i = 0; i < 240; i++) stride.advance(sprint, dt);
      while (!stride.advance(sprint, 0.001));
      for (let t = 0; t < contactTime(sprint); t += 0.001) stride.advance(sprint, 0.001);
      let time = 0;
      while (!stride.advance({ speed: 10, weight }, 0.001)) time += 0.001;
      return time;
    };
    expect(timeInAir(0.5)).toBeCloseTo(2 * timeInAir(1), 1);
  });

  it('turns a walk into a run at low weight, as on the Moon', () => {
    expect(going({ speed: 1.5, weight: 0.8 }).rate).toBeCloseTo(walkingRate(1.5), 1);
    const moon = { speed: 1.5, weight: 0.165 };
    const inAir = (2 * pushOffSpeed(moon)) / (moon.weight * earthGravity);
    expect(going(moon).rate).toBeCloseTo(1 / (inAir + contactTime(moon)), 1);
    expect(going(moon).rate).toBeLessThan(going(walk).rate);
  });

  it('counts a landing as a step, so that the next one is not heard straight after it', () => {
    for (const walking of [walk, run, sprint, { speed: 1.5, weight: 0.165 }]) {
      const stride = new Stride();
      for (let i = 0; i < 200; i++) stride.advance(walking, dt);
      for (let i = 0; i < 40; i++) stride.advance(null, dt);
      stride.land(walking);
      let time = 0;
      while (!stride.advance(walking, 0.001)) time += 0.001;
      expect(time * going(walking).rate).toBeCloseTo(1, 1);
    }
  });

  it('moves the view a few centimetres at any speed and weight', () => {
    expect(going(walk).travel).toBeCloseTo(0.03, 3);
    for (const speed of [0.5, 1.5, 3, 5, 10]) for (const weight of [0, 0.03, 0.165, 1, 2, 3.7]) {
      const { travel } = going({ speed, weight });
      expect(travel).toBeGreaterThan(0.01);
      expect(travel).toBeLessThan(0.08);
    }
  });

  it('never jerks the view, whatever the player does', () => {
    const stride = new Stride();
    let last = 0;
    const light = { speed: 7, weight: 0.05 };
    for (const walking of [sprint, null, walk, light, sprint, walk, light, null, run, null]) {
      for (let i = 0; i < 77; i++) {
        stride.advance(walking, dt);
        expect(Math.abs(stride.lift - last)).toBeLessThan(0.02);
        last = stride.lift;
      }
    }
  });

  it('does not depend on the frame rate', () => {
    const stepsAt = (rate: number): number => {
      const stride = new Stride();
      let steps = 0;
      for (let i = 0; i < 20 * rate; i++) if (stride.advance(sprint, 1 / rate)) steps++;
      return steps;
    };
    expect(Math.abs(stepsAt(30) - stepsAt(144))).toBeLessThanOrEqual(1);
  });

  it('settles level, with no steps, when the player stands still or is blocked', () => {
    for (const walking of [null, { speed: 0, weight: 1 }, { speed: -4, weight: 1 }]) {
      const stride = new Stride();
      for (let i = 0; i < 200; i++) stride.advance(sprint, dt);
      for (let i = 0; i < 60; i++) stride.advance(walking, dt);
      for (let i = 0; i < 60; i++) expect(stride.advance(walking, dt)).toBe(false);
      expect(Math.abs(stride.lift)).toBeLessThan(0.0001);
    }
  });
});
