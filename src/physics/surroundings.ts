/** Fixed objects that the player and the balls can touch. */
import { angleDifference, type Vec3 } from './vec3';
import { pointAt, type HabitatSpec } from './rotatingFrame';

export type FurnitureKind = 'crate' | 'bench' | 'table' | 'planter' | 'person' | 'tree';

/** A box standing on the floor. Its sides line up with the spinward, up and axial directions. */
export interface Furniture {
  readonly kind: FurnitureKind;
  readonly angle: number;
  readonly z: number;
  /** Full size: along the spin direction, upwards, and along the axis. */
  readonly width: number;
  readonly height: number;
  readonly depth: number;
}

/** A round bar between two points. */
export interface Bar {
  readonly a: Vec3;
  readonly b: Vec3;
  readonly radius: number;
}

export interface Ladder {
  readonly angle: number;
  readonly z: number;
  readonly width: number;
  readonly rungSpacing: number;
  /** How far a climber's centre of mass is from the ladder, along +z. */
  readonly standOff: number;
}

/** A band of floor, between two positions along the axis, that slows rolling balls and deadens bounces. */
export interface FloorBand {
  readonly from: number;
  readonly to: number;
  /** Added to the ball's own rolling resistance, which is for a hard floor. */
  readonly rollingResistance: number;
  /** Bounce speed compared with the same ball on a hard floor, from 0 to 1. */
  readonly bounce: number;
}

export interface Surroundings {
  readonly furniture: readonly Furniture[];
  readonly bars: readonly Bar[];
  readonly ladder: Ladder | null;
  /** Floor outside these bands is hard. */
  readonly softFloor: readonly FloorBand[];
}

export const emptySurroundings: Surroundings = { furniture: [], bars: [], ladder: null, softFloor: [] };

export const ladderBars = (spec: HabitatSpec, ladder: Ladder): Bar[] => {
  // Built from the ladder's own axes: outward (towards the floor) and spinward.
  const c = Math.cos(ladder.angle);
  const s = Math.sin(ladder.angle);
  const at = (outward: number, spinward: number): Vec3 => ({
    x: outward * c - spinward * s,
    y: outward * s + spinward * c,
    z: ladder.z,
  });
  const half = ladder.width / 2;
  const top = -0.5;
  const bars: Bar[] = [
    { a: at(spec.radius, -half), b: at(top, -half), radius: 0.03 },
    { a: at(spec.radius, half), b: at(top, half), radius: 0.03 },
  ];
  for (let d = spec.radius - ladder.rungSpacing; d > top; d -= ladder.rungSpacing) {
    bars.push({ a: at(d, -half), b: at(d, half), radius: 0.018 });
  }
  return bars;
};

/**
 * Distance from the axis to whatever a foot at this point stands on: the floor, or the flat top
 * of a piece of furniture if the foot is already near or above that top.
 */
export const supportRadius = (
  spec: HabitatSpec,
  furniture: readonly Furniture[],
  angle: number,
  z: number,
  footRadius: number,
  stepHeight: number,
): number => {
  let support = spec.radius;
  for (const item of furniture) {
    const turn = angleDifference(angle, item.angle);
    if ((Math.abs(turn) > 0.5) || (Math.abs(z - item.z) > item.depth / 2)) continue;
    const topRadius = (spec.radius - item.height) / Math.cos(turn);
    if (Math.abs(topRadius * Math.sin(turn)) > item.width / 2) continue;
    if ((footRadius <= topRadius + stepHeight) && (topRadius < support)) support = topRadius;
  }
  return support;
};

/** Slide a standing person out of the sides of any furniture they have walked into. */
export const pushOutOfFurniture = (
  spec: HabitatSpec,
  furniture: readonly Furniture[],
  position: Vec3,
  footRadius: number,
  stepHeight: number,
  bodyRadius: number,
): { position: Vec3; hitSpin: boolean; hitAxial: boolean; struck: FurnitureKind | null } => {
  let angle = Math.atan2(position.y, position.x);
  let z = position.z;
  const r = Math.hypot(position.x, position.y);
  let hitSpin = false;
  let hitAxial = false;
  let struck: FurnitureKind | null = null;
  const footHeight = spec.radius - footRadius;
  for (const item of furniture) {
    if (footHeight >= item.height - stepHeight) continue;
    const alongSpin = angleDifference(angle, item.angle) * spec.radius;
    const alongAxis = z - item.z;
    const overlapSpin = item.width / 2 + bodyRadius - Math.abs(alongSpin);
    const overlapAxis = item.depth / 2 + bodyRadius - Math.abs(alongAxis);
    if ((overlapSpin <= 0) || (overlapAxis <= 0)) continue;
    struck = item.kind;
    if (overlapSpin < overlapAxis) {
      angle += (Math.sign(alongSpin) || 1) * (overlapSpin / spec.radius);
      hitSpin = true;
    } else {
      z += (Math.sign(alongAxis) || 1) * overlapAxis;
      hitAxial = true;
    }
  }
  return (hitSpin || hitAxial)
    ? { position: pointAt(r, angle, z), hitSpin, hitAxial, struck }
    : { position, hitSpin, hitAxial, struck };
};
