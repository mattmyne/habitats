/** The forces on a hang glider and its pilot, and how it turns to face its own airflow. */
import { add, addScaled, cross, dot, length, normalise, rotateAbout, scale, zero, type Vec3 } from './vec3';
import { airDensity } from './rotatingFrame';

/** Rounded figures for a typical hang glider. */
export const glider = {
  /** Pilot and glider together, kg. */
  mass: 105,
  wingArea: 14,
  span: 10,
  /** Lift coefficient for each radian of angle between wing and airflow, before the stall. */
  liftSlope: 4.2,
  /** Drag coefficient with no lift, pilot included. */
  baseDrag: 0.0325,
  /** Drag from making lift is lift coefficient squared, divided by this: pi x span^2 / area x 0.85. */
  liftDragDivisor: 19,
  /** The angles, in radians, between which the airflow breaks away from the wing. */
  stallFrom: 0.31,
  stallTo: 0.44,
  /** Area that resists sliding sideways through the air, m^2. */
  sideArea: 1.5,
  /** The pilot can hold the wing at any angle between these. */
  minAngle: -0.05,
  maxAngle: 0.42,
  /** Gives the longest glide. */
  restAngle: 0.185,
  /** Fastest roll, rad/s, reached at normal flying speed. */
  rollRate: 0.9,
  normalSpeed: 12,
  /** Metres of flight in which the glider turns most of the way to face the airflow. */
  turnLength: 2.5,
  /** Seconds to open or fold. */
  openTime: 1,
} as const;

export interface Attitude {
  /** Unit vectors out of the nose and out of the top of the wing. */
  readonly nose: Vec3;
  readonly top: Vec3;
}

export interface Airflow {
  readonly speed: number;
  /** Radians by which the wing meets the air from below. */
  readonly angle: number;
  /** Radians by which the glider is sliding to its right. */
  readonly slide: number;
}

/** The air turns with the habitat, so speed relative to the habitat is airspeed. */
export const airflowOver = ({ nose, top }: Attitude, velocity: Vec3): Airflow => {
  const speed = length(velocity);
  if (speed < 1e-6) return { speed: 0, angle: 0, slide: 0 };
  const forwards = dot(velocity, nose);
  const right = cross(nose, top);
  return {
    speed,
    angle: Math.atan2(-dot(velocity, top), forwards),
    slide: Math.asin(Math.min(1, Math.max(-1, dot(velocity, right) / speed))),
  };
};

/** Lift and drag coefficients at any angle, including far beyond the stall. */
export const coefficients = (angle: number): { lift: number; drag: number; stalled: number } => {
  const { liftSlope, baseDrag, liftDragDivisor, stallFrom, stallTo } = glider;
  const t = Math.min(1, Math.max(0, (Math.abs(angle) - stallFrom) / (stallTo - stallFrom)));
  const stalled = t * t * (3 - 2 * t);
  const smooth = liftSlope * angle;
  // Once stalled, the wing behaves like a flat plate.
  const lift = (1 - stalled) * smooth + stalled * 1.1 * Math.sin(2 * angle);
  const drag = baseDrag + (1 - stalled) * (smooth ** 2 / liftDragDivisor) + stalled * 1.8 * Math.sin(angle) ** 2;
  return { lift, drag, stalled };
};

/** The most lift the wing can give, found by trying angles up to the full stall. */
export const maxLift = Math.max(...Array.from({ length: 200 }, (_, i) => coefficients((glider.stallTo * i) / 199).lift));

/**
 * The slowest airspeed, in m/s, that can hold the glider at its present distance from the axis.
 * `spinwardShare` is how much of its heading is spinward, from -1 to 1. The pilot's weight in level flight
 * is (spinRate * radius + spinwardShare * speed)^2 / radius, and the wing's most lift grows as the speed
 * squared. This is where they are equal. It is infinite where the wing can never keep up.
 */
export const stallSpeed = (spinRate: number, radius: number, spinwardShare: number, bank: number): number => {
  // Only the part of the lift that points up holds the glider there. The limit keeps knife-edge flight finite.
  const upright = Math.max(0.15, Math.abs(Math.cos(bank)));
  const push = (0.5 * airDensity * glider.wingArea * maxLift * upright) / glider.mass;
  const margin = Math.sqrt(push * radius) - spinwardShare;
  const carried = spinRate * radius;
  if (carried === 0) return 0;
  return margin > 0 ? carried / margin : Infinity;
};

/** Acceleration of glider and pilot from the air, with the wing partly or fully open. */
export const gliderAcceleration = (attitude: Attitude, velocity: Vec3, opening: number): Vec3 => {
  const { speed, angle } = airflowOver(attitude, velocity);
  if (speed < 1e-6) return zero;
  const along = scale(velocity, 1 / speed);
  const { lift, drag } = coefficients(angle);
  const push = (0.5 * airDensity * speed * speed) / glider.mass;
  const wing = push * glider.wingArea * opening;
  // Lift is at right angles to the airflow, on the side of the wing's top.
  const liftDirection = normalise(addScaled(attitude.top, along, -dot(attitude.top, along)), zero);
  const right = cross(attitude.nose, attitude.top);
  const sideways = -push * glider.sideArea * opening * (dot(velocity, right) / speed);
  return add(add(scale(liftDirection, wing * lift), scale(along, -wing * drag)), scale(right, sideways));
};

/**
 * Turns the glider for one step. Like a weathercock it swings to face the airflow, except that it
 * settles with the wing at the angle the pilot is holding. It turns faster at speed, and has no
 * control when the air is still. `roll` is -1 (left) to 1 (right).
 */
export const steer = (
  attitude: Attitude, velocity: Vec3, wantedAngle: number, roll: number, dt: number,
): Attitude => {
  const { speed, angle, slide } = airflowOver(attitude, velocity);
  const share = 1 - Math.exp((-speed * dt) / glider.turnLength);
  const right = cross(attitude.nose, attitude.top);
  const rollBy = roll * glider.rollRate * Math.min(1, speed / glider.normalSpeed) * dt;
  // Positive turns about these axes are: nose up, nose left, and right wing down.
  let nose = rotateAbout(attitude.nose, right, (wantedAngle - angle) * share);
  let top = rotateAbout(attitude.top, right, (wantedAngle - angle) * share);
  nose = rotateAbout(nose, top, -slide * share);
  top = rotateAbout(top, nose, rollBy);
  nose = normalise(nose);
  return { nose, top: normalise(addScaled(top, nose, -dot(top, nose))) };
};
