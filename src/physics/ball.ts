import {
  add, addScaled, cross, dot, length, normalise, rotateZ, scale, sub, zero, type Vec3,
} from './vec3';
import {
  airDensity, axialDistance, freeFlight, outwardAt, angleOf, pointAt, type HabitatSpec,
} from './rotatingFrame';
import { type Bar, type FloorBand, type Furniture, type Surroundings } from './surroundings';

export interface BallType {
  readonly name: string;
  readonly mass: number;
  readonly radius: number;
  readonly dragCoefficient: number;
  /** On a hard floor: bounce speed divided by impact speed. */
  readonly restitution: number;
  readonly friction: number;
  /** Moment of inertia divided by mass * radius^2: 2/5 for solid, 2/3 for a thin shell. */
  readonly inertiaFactor: number;
  /** On a hard floor: the slowing force divided by the ball's weight. */
  readonly rollingResistance: number;
  readonly colour: number;
}

export const ballTypes: readonly BallType[] = [
  { name: 'Tennis ball', mass: 0.058, radius: 0.0335, dragCoefficient: 0.55, restitution: 0.73, friction: 0.6, inertiaFactor: 0.6, rollingResistance: 0.02, colour: 0xd4ec3a },
  { name: 'Basketball', mass: 0.62, radius: 0.12, dragCoefficient: 0.5, restitution: 0.8, friction: 0.7, inertiaFactor: 0.66, rollingResistance: 0.012, colour: 0xe0692a },
  { name: 'Steel ball', mass: 0.51, radius: 0.025, dragCoefficient: 0.47, restitution: 0.45, friction: 0.3, inertiaFactor: 0.4, rollingResistance: 0.006, colour: 0xc9d2da },
  { name: 'Ping-pong ball', mass: 0.0027, radius: 0.02, dragCoefficient: 0.47, restitution: 0.86, friction: 0.35, inertiaFactor: 0.66, rollingResistance: 0.02, colour: 0xffffff },
];

export interface Quaternion { x: number; y: number; z: number; w: number }

export interface Ball {
  readonly id: number;
  readonly type: BallType;
  position: Vec3;
  /** Relative to the habitat, as are all velocities here unless they say otherwise. */
  velocity: Vec3;
  /** Angular velocity relative to the habitat. */
  spin: Vec3;
  orientation: Quaternion;
  asleep: boolean;
  stillTime: number;
  /** True once it has touched anything since it was released. */
  touched: boolean;
  /** Where it would first land on Earth; cleared once it has landed here. */
  earthLanding: Vec3 | null;
}

/**
 * Acceleration from the air, which turns with the habitat. Drag opposes motion relative to the
 * habitat; the air's own pressure gradient gives a small push towards the axis (buoyancy).
 */
export const airAcceleration = (spec: HabitatSpec, type: BallType, p: Vec3, v: Vec3): Vec3 => {
  const area = Math.PI * type.radius * type.radius;
  const drag = (-0.5 * airDensity * type.dragCoefficient * area * length(v)) / type.mass;
  const displacedAir = (airDensity * (4 / 3) * area * type.radius) / type.mass;
  const lift = -displacedAir * spec.spinRate * spec.spinRate;
  return { x: v.x * drag + p.x * lift, y: v.y * drag + p.y * lift, z: v.z * drag };
};

/** One step of unobstructed flight: half the air's push, exact free flight, the other half. */
export const flyBall = (
  spec: HabitatSpec, type: BallType, p: Vec3, v: Vec3, dt: number, air = true,
): { position: Vec3; velocity: Vec3 } => {
  if (!air) return freeFlight(spec.spinRate, p, v, dt);
  const kicked = addScaled(v, airAcceleration(spec, type, p, v), dt / 2);
  const flown = freeFlight(spec.spinRate, p, kicked, dt);
  return {
    position: flown.position,
    velocity: addScaled(flown.velocity, airAcceleration(spec, type, flown.position, flown.velocity), dt / 2),
  };
};

const turnOrientation = (q: Quaternion, spin: Vec3, dt: number): Quaternion => {
  const rate = length(spin);
  if (rate < 1e-9) return q;
  const half = (rate * dt) / 2;
  const s = Math.sin(half) / rate;
  const x = spin.x * s;
  const y = spin.y * s;
  const z = spin.z * s;
  const w = Math.cos(half);
  const out = {
    x: w * q.x + x * q.w + y * q.z - z * q.y,
    y: w * q.y - x * q.z + y * q.w + z * q.x,
    z: w * q.z + x * q.y - y * q.x + z * q.w,
    w: w * q.w - x * q.x - y * q.y - z * q.z,
  };
  const n = Math.hypot(out.x, out.y, out.z, out.w);
  return { x: out.x / n, y: out.y / n, z: out.z / n, w: out.w / n };
};

export const moveBall = (spec: HabitatSpec, ball: Ball, dt: number, air = true): void => {
  const flown = flyBall(spec, ball.type, ball.position, ball.velocity, dt, air);
  ball.position = flown.position;
  ball.velocity = flown.velocity;
  // A free ball keeps a constant spin as seen from outside, so seen from the habitat the
  // direction of its spin turns backwards about the axis.
  ball.orientation = turnOrientation(ball.orientation, ball.spin, dt);
  ball.spin = rotateZ(ball.spin, -spec.spinRate * dt);
};

export interface Contact {
  /** Unit vector from the surface towards the ball's centre. */
  readonly normal: Vec3;
  readonly depth: number;
  /** The band of soft floor touched, if any. */
  readonly band?: FloorBand;
}

const restingSpeed = 0.2;

/** Bounce and friction against a surface too heavy to be moved by the ball. */
export const resolveContact = (
  spec: HabitatSpec, ball: Ball, contact: Contact, surfaceVelocity: Vec3, dt: number,
): void => {
  const { normal, depth, band } = contact;
  const { radius, restitution, friction, inertiaFactor, rollingResistance } = ball.type;
  ball.position = addScaled(ball.position, normal, depth);
  // Sinking into the surface during the step gave the ball a small Coriolis change in velocity,
  // -2 * spin rate x distance moved. Moving it back out has to undo that. Otherwise every ball on
  // the floor is pushed steadily antispinward.
  const coriolis = 2 * spec.spinRate * depth;
  ball.velocity = add(ball.velocity, { x: coriolis * normal.y, y: -coriolis * normal.x, z: 0 });
  const relative = sub(ball.velocity, surfaceVelocity);
  const approach = dot(relative, normal);
  if (approach >= 0) return;
  const bounce = -approach > restingSpeed ? restitution * (band?.bounce ?? 1) : 0;
  const push = -approach * (1 + bounce);
  ball.velocity = addScaled(ball.velocity, normal, push);

  const arm = scale(normal, -radius);
  const slipAll = add(relative, cross(ball.spin, arm));
  const slip = addScaled(slipAll, normal, -dot(slipAll, normal));
  const slipSpeed = length(slip);
  if (slipSpeed > 1e-9) {
    const grip = Math.min(friction * push, slipSpeed / (1 + 1 / inertiaFactor));
    const impulse = scale(slip, -grip / slipSpeed);
    ball.velocity = add(ball.velocity, impulse);
    ball.spin = addScaled(ball.spin, cross(arm, impulse), 1 / (inertiaFactor * radius * radius));
  }
  // Rolling resistance: only while resting on the surface, not in a bounce.
  if (bounce === 0) {
    const spinSpeed = length(ball.spin);
    const slowing = Math.min(((rollingResistance + (band?.rollingResistance ?? 0)) * push) / (inertiaFactor * radius), spinSpeed);
    if (spinSpeed > 1e-9) ball.spin = scale(ball.spin, 1 - slowing / spinSpeed);
    // Very slow rolling: bring it to rest rather than let it creep for ever.
    if (length(ball.velocity) < 0.03) ball.velocity = scale(ball.velocity, Math.max(0, 1 - 4 * dt));
  }
};

export const floorContact = (spec: HabitatSpec, p: Vec3, radius: number): Contact | null => {
  const r = axialDistance(p);
  const depth = r + radius - spec.radius;
  return depth > 0 ? { normal: scale(outwardAt(angleOf(p)), -1), depth } : null;
};

export const endWallContact = (spec: HabitatSpec, p: Vec3, radius: number): Contact | null => {
  const depth = Math.abs(p.z) + radius - spec.length / 2;
  return depth > 0 ? { normal: { x: 0, y: 0, z: p.z > 0 ? -1 : 1 }, depth } : null;
};

export const barContact = (bar: Bar, p: Vec3, radius: number): Contact | null => {
  const along = sub(bar.b, bar.a);
  const t = Math.min(1, Math.max(0, dot(sub(p, bar.a), along) / dot(along, along)));
  const offset = sub(p, addScaled(bar.a, along, t));
  const distance = length(offset);
  const depth = radius + bar.radius - distance;
  return (depth > 0) && (distance > 1e-9) ? { normal: scale(offset, 1 / distance), depth } : null;
};

export const furnitureContact = (
  spec: HabitatSpec, item: Furniture, p: Vec3, radius: number,
): Contact | null => {
  const outward = outwardAt(item.angle);
  const spinward = { x: -outward.y, y: outward.x, z: 0 };
  const fromCentre = sub(p, pointAt(spec.radius - item.height / 2, item.angle, item.z));
  const local = [dot(fromCentre, spinward), -dot(fromCentre, outward), fromCentre.z];
  const half = [item.width / 2, item.height / 2, item.depth / 2];
  if (local.some((value, i) => Math.abs(value) >= half[i] + radius)) return null;
  const toWorld = (a: number, b: number, c: number): Vec3 => ({
    x: spinward.x * a - outward.x * b,
    y: spinward.y * a - outward.y * b,
    z: c,
  });
  const nearest = local.map((value, i) => Math.min(half[i], Math.max(-half[i], value)));
  const gap = local.map((value, i) => value - nearest[i]);
  const distance = Math.hypot(gap[0], gap[1], gap[2]);
  if (distance > 1e-9) {
    if (distance >= radius) return null;
    return {
      normal: toWorld(gap[0] / distance, gap[1] / distance, gap[2] / distance),
      depth: radius - distance,
    };
  }
  // The centre is inside the box: leave by the nearest face.
  const toFace = local.map((value, i) => half[i] - Math.abs(value));
  const axis = toFace.indexOf(Math.min(...toFace));
  const normal = [0, 0, 0];
  normal[axis] = Math.sign(local[axis]) || 1;
  return { normal: toWorld(normal[0], normal[1], normal[2]), depth: toFace[axis] + radius };
};

/** Whether a ball is too far from a bar to touch it. Quick, because a long ladder has hundreds of rungs. */
const clearOfBar = ({ a, b, radius }: Bar, p: Vec3, ballRadius: number): boolean => {
  const reach = radius + ballRadius;
  return (p.z < Math.min(a.z, b.z) - reach) || (p.z > Math.max(a.z, b.z) + reach)
    || (p.x < Math.min(a.x, b.x) - reach) || (p.x > Math.max(a.x, b.x) + reach)
    || (p.y < Math.min(a.y, b.y) - reach) || (p.y > Math.max(a.y, b.y) + reach);
};

export const fixedContacts = (
  spec: HabitatSpec, surroundings: Surroundings, p: Vec3, radius: number,
): Contact[] => {
  const found: Contact[] = [];
  const keep = (contact: Contact | null): void => { if (contact) found.push(contact); };
  const height = spec.radius - axialDistance(p) - radius;
  for (const item of surroundings.furniture) {
    // No part of its flat top is further from the floor than its height.
    if ((height > item.height) || (Math.abs(p.z - item.z) > item.depth / 2 + radius)) continue;
    keep(furnitureContact(spec, item, p, radius));
  }
  for (const bar of surroundings.bars) {
    if (!clearOfBar(bar, p, radius)) keep(barContact(bar, p, radius));
  }
  keep(endWallContact(spec, p, radius));
  const floor = floorContact(spec, p, radius);
  if (floor) {
    const band = surroundings.softFloor.find(({ from, to }) => (p.z >= from) && (p.z <= to));
    keep({ ...floor, band });
  }
  return found;
};

/** Two balls hitting each other. */
export const collideBalls = (a: Ball, b: Ball): boolean => {
  const offset = sub(b.position, a.position);
  const distance = length(offset);
  const depth = a.type.radius + b.type.radius - distance;
  if (depth <= 0) return false;
  const normal = normalise(offset, { x: 0, y: 0, z: 1 });
  const total = a.type.mass + b.type.mass;
  a.position = addScaled(a.position, normal, (-depth * b.type.mass) / total);
  b.position = addScaled(b.position, normal, (depth * a.type.mass) / total);
  const approach = -dot(sub(b.velocity, a.velocity), normal);
  if (approach > 0) {
    const bounce = approach > restingSpeed ? Math.min(a.type.restitution, b.type.restitution) : 0;
    const change = approach * (1 + bounce);
    a.velocity = addScaled(a.velocity, normal, (-change * b.type.mass) / total);
    b.velocity = addScaled(b.velocity, normal, (change * a.type.mass) / total);
  }
  return (depth > 1e-4) || (approach > 0.02);
};

/** The path a ball would take from here until it first touches something fixed. */
export const predictFlight = (
  spec: HabitatSpec, surroundings: Surroundings, type: BallType,
  start: Vec3, velocity: Vec3, dt = 1 / 60, maxTime = 12,
): Vec3[] => {
  const path = [start];
  let state = { position: start, velocity };
  for (let t = 0; t < maxTime; t += dt) {
    state = flyBall(spec, type, state.position, state.velocity, dt);
    path.push(state.position);
    if (fixedContacts(spec, surroundings, state.position, type.radius).length > 0) break;
  }
  return path;
};

/**
 * The path the same throw would take on Earth: uniform gravity pointing straight down from the
 * release point, with the same air. It ends where it meets the habitat's floor or an end wall.
 */
export const earthFlight = (
  spec: HabitatSpec, type: BallType, start: Vec3, velocity: Vec3, dt = 1 / 120, maxTime = 60,
): Vec3[] => {
  const down = scale(outwardAt(angleOf(start)), spec.spinRate * spec.spinRate * spec.radius);
  const still = { ...spec, spinRate: 0 };
  const accelerate = (v: Vec3): Vec3 => add(down, airAcceleration(still, type, zero, v));
  const path = [start];
  let p = start;
  let v = velocity;
  for (let t = 0; t < maxTime; t += dt) {
    const mid = addScaled(v, accelerate(v), dt / 2);
    p = addScaled(p, mid, dt);
    v = addScaled(v, accelerate(mid), dt);
    path.push(p);
    if (floorContact(spec, p, type.radius) || endWallContact(spec, p, type.radius)) break;
  }
  return path;
};
