/**
 * Motion in a frame that rotates with the habitat.
 *
 * Coordinates: z is the spin axis, the floor is the cylinder x^2 + y^2 = radius^2, and the
 * habitat spins at +spinRate about z. "Spinward" is therefore the direction of increasing angle.
 */
import { add, addScaled, rotateZ, sub, vec, type Vec3 } from './vec3';

export const earthGravity = 9.80665;
export const airDensity = 1.2;

export interface HabitatSpec {
  /** Axis to floor, in metres. */
  readonly radius: number;
  /** End wall to end wall, in metres; the middle is z = 0. */
  readonly length: number;
  /** Radians per second. */
  readonly spinRate: number;
}

export const spinRateForGravity = (radius: number, gravity = earthGravity): number =>
  Math.sqrt(gravity / radius);

export const makeHabitat = (radius: number, length: number, floorGravity = earthGravity): HabitatSpec => ({
  radius,
  length,
  spinRate: spinRateForGravity(radius, floorGravity),
});

export const axialDistance = (p: Vec3): number => Math.hypot(p.x, p.y);
export const angleOf = (p: Vec3): number => Math.atan2(p.y, p.x);
export const outwardAt = (angle: number): Vec3 => vec(Math.cos(angle), Math.sin(angle), 0);
export const spinwardAt = (angle: number): Vec3 => vec(-Math.sin(angle), Math.cos(angle), 0);
export const pointAt = (radius: number, angle: number, z: number): Vec3 =>
  vec(radius * Math.cos(angle), radius * Math.sin(angle), z);

/** Velocity, relative to a non-rotating observer, of something fixed to the habitat at p. */
export const frameVelocity = (spinRate: number, p: Vec3): Vec3 => vec(-spinRate * p.y, spinRate * p.x, 0);

/** Centrifugal plus Coriolis acceleration: w^2 r (outward) - 2 w x v. */
export const fictitiousAcceleration = (spinRate: number, p: Vec3, v: Vec3): Vec3 =>
  vec(
    spinRate * spinRate * p.x + 2 * spinRate * v.y,
    spinRate * spinRate * p.y - 2 * spinRate * v.x,
    0,
  );

/**
 * Move a force-free body for any length of time, with no integration error.
 *
 * With no forces on it, a body travels in a straight line as seen from outside. So: convert to
 * the non-rotating frame, move in a straight line, and convert back. This is the exact solution
 * of motion under `fictitiousAcceleration`.
 */
export const freeFlight = (
  spinRate: number,
  p: Vec3,
  v: Vec3,
  dt: number,
): { position: Vec3; velocity: Vec3 } => {
  const inertialVelocity = add(v, frameVelocity(spinRate, p));
  const position = rotateZ(addScaled(p, inertialVelocity, dt), -spinRate * dt);
  const velocity = sub(rotateZ(inertialVelocity, -spinRate * dt), frameVelocity(spinRate, position));
  return { position, velocity };
};

/**
 * Support acceleration needed to stay at a fixed distance from the axis while moving spinward at
 * `spinwardSpeed` relative to the habitat. This is what a set of scales measures.
 */
export const supportAcceleration = (spinRate: number, radius: number, spinwardSpeed: number): number => {
  if (radius < 1e-9) return 0;
  const total = spinRate * radius + spinwardSpeed;
  return (total * total) / radius;
};

/**
 * How far antispinward of "directly below" a dropped object lands, as a distance along the floor.
 * Exact, without air. Radii are measured from the axis to the object's centre.
 */
export const dropDeflection = (releaseRadius: number, landingRadius: number, floorRadius: number): number => {
  const angle = Math.acos(releaseRadius / landingRadius);
  return floorRadius * (Math.tan(angle) - angle);
};
