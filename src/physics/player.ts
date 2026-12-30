import {
  add, addScaled, cross, dot, length, normalise, rotateAbout, rotateZ, scale, sub, vec, zero, type Vec3,
} from './vec3';
import {
  airDensity, angleOf, axialDistance, freeFlight, outwardAt, pointAt, spinwardAt, supportAcceleration,
  type HabitatSpec,
} from './rotatingFrame';
import { barContact, endWallContact } from './ball';
import { pushOutOfFurniture, supportRadius, type FurnitureKind, type Surroundings } from './surroundings';

export const body = {
  mass: 75,
  height: 1.75,
  /** Height of the centre of mass above the feet. */
  centreHeight: 0.95,
  /** Height of the eyes above the centre of mass. */
  eyeAboveCentre: 0.7,
  halfWidth: 0.28,
  dragArea: 0.5,
  footFriction: 0.9,
  /** Limit from leg strength, m/s^2. */
  legAcceleration: 7,
  jumpSpeed: 3,
  pushOffSpeed: 1.5,
  stepHeight: 0.3,
  airJetAcceleration: 1.5,
  /** Drag area with the wings fully open, m^2: about 16 m^2 of cupped fabric. */
  wingDragArea: 20,
  /** Seconds to open or fold the wings. */
  wingTime: 0.8,
} as const;

export interface PlayerInput {
  /** -1..1 */
  forward: number;
  /** -1..1, positive to the right */
  strafe: number;
  /** Target speed over the floor, m/s. */
  speed: number;
  jump: boolean;
  grab: boolean;
  jet: boolean;
  /** Open the wings, or fold them if they are open. */
  wings: boolean;
}

export const idleInput: PlayerInput = {
  forward: 0, strafe: 0, speed: 1.5, jump: false, grab: false, jet: false, wings: false,
};

export type PlayerMode = 'ground' | 'air' | 'ladder';

/** The push a person feels, in m/s^2, split into directions. */
export interface FeltLoad {
  /** Along the body, feet to head. */
  readonly vertical: number;
  /** Positive when they feel thrown spinward. */
  readonly spinward: number;
}

/** How the player came down. The legs must stop `down` at once; the floor's grip takes off `sideways`. */
export interface Touchdown {
  /** Speeds relative to the floor just before landing, in m/s. */
  readonly down: number;
  readonly sideways: number;
  /** Direction of the sideways speed: radians to the right of the way the player faces. */
  readonly bearing: number;
  readonly onWings: boolean;
  /** The furthest the feet were above the floor during the flight, in metres. */
  readonly fromHeight: number;
}

/** Something solid that the player ran, slid or flew into. */
export interface Collision {
  readonly what: FurnitureKind | 'end wall' | 'light tube';
  /** Speed straight into it, in m/s. */
  readonly speed: number;
}

export class Player {
  mode: PlayerMode = 'ground';
  /** Centre of mass. */
  position: Vec3 = zero;
  velocity: Vec3 = zero;
  up: Vec3 = vec(-1, 0, 0);
  /** Unit vector the body faces, at right angles to `up`. */
  forward: Vec3 = vec(0, 1, 0);
  /** Head tilt in radians, positive upwards. */
  pitch = 0;
  load: FeltLoad = { vertical: 0, spinward: 0 };
  /** The last landing, and the hardest collision, since they were last read and cleared. */
  touchdown: Touchdown | null = null;
  collision: Collision | null = null;
  /** Whether the wings are open or opening. They open only in the air. */
  wingsOpen = false;
  /** 0 when folded, 1 when fully open. */
  wingOpening = 0;
  /** The furthest the feet have been above the floor in this flight. */
  private flightHeight = 0;
  /** Whether the player was against furniture in the last step, so that one collision counts once. */
  private againstFurniture = false;

  constructor(private readonly spec: HabitatSpec, private readonly surroundings: Surroundings) {
    this.placeOnFloor(0, 0);
  }

  placeOnFloor(angle: number, z: number): void {
    this.mode = 'ground';
    this.position = pointAt(this.spec.radius - body.centreHeight, angle, z);
    this.velocity = zero;
    this.up = scale(outwardAt(angle), -1);
    this.forward = spinwardAt(angle);
    this.pitch = 0;
    this.wingsOpen = false;
    this.wingOpening = 0;
    this.flightHeight = 0;
    this.againstFurniture = false;
    this.touchdown = null;
    this.collision = null;
    this.load = { vertical: supportAcceleration(this.spec.spinRate, this.radius, 0), spinward: 0 };
  }

  get radius(): number { return axialDistance(this.position); }
  get angle(): number { return angleOf(this.position); }
  get right(): Vec3 { return cross(this.forward, this.up); }
  get eye(): Vec3 { return addScaled(this.position, this.up, body.eyeAboveCentre); }
  get feet(): Vec3 { return addScaled(this.position, this.up, -body.centreHeight); }
  get look(): Vec3 {
    return add(scale(this.forward, Math.cos(this.pitch)), scale(this.up, Math.sin(this.pitch)));
  }

  /** Speed over the floor in the spin direction, measured at the feet. */
  get spinwardFloorSpeed(): number {
    const r = this.radius;
    if (r < 0.01) return 0;
    const speed = dot(this.velocity, spinwardAt(this.angle));
    return this.mode === 'ground' ? (speed * axialDistance(this.feet)) / r : speed;
  }

  turn(yaw: number, pitch: number): void {
    this.forward = this.tidyForward(rotateAbout(this.forward, this.up, yaw));
    this.pitch = Math.min(1.5, Math.max(-1.5, this.pitch + pitch));
  }

  /** Velocity of a point held by the player, including the turning of their body as they walk. */
  velocityAt(point: Vec3): Vec3 {
    if ((this.mode !== 'ground') || (this.radius < 0.01)) return this.velocity;
    const turning = dot(this.velocity, spinwardAt(this.angle)) / this.radius;
    const offset = sub(point, this.position);
    return add(this.velocity, vec(-turning * offset.y, turning * offset.x, 0));
  }

  nearLadder(): boolean {
    const ladder = this.surroundings.ladder;
    if (!ladder) return false;
    const { along, sideways, axial } = this.ladderOffset();
    return (along > -1) && (along < this.spec.radius) && (Math.hypot(sideways, axial) < 1.3);
  }

  step(input: PlayerInput, dt: number): void {
    if (input.grab) {
      if (this.mode === 'ladder') {
        this.letGo(zero);
      } else if (this.nearLadder()) {
        this.grabLadder();
      }
    }
    if (input.wings && (this.mode === 'air')) this.wingsOpen = !this.wingsOpen;
    const opening = this.wingOpening + ((this.wingsOpen ? 1 : -1) * dt) / body.wingTime;
    this.wingOpening = Math.min(1, Math.max(0, opening));
    if (this.mode === 'ground') this.walk(input, dt);
    else if (this.mode === 'ladder') this.climb(input, dt);
    else this.fly(input, dt);
  }

  private walk(input: PlayerInput, dt: number): void {
    const { spec } = this;
    const r = this.radius;
    const angle = this.angle;
    const spinward = spinwardAt(angle);
    let along = dot(this.velocity, spinward);
    let axial = this.velocity.z;
    const load = supportAcceleration(spec.spinRate, r, along);
    this.load = { vertical: load, spinward: 0 };

    const wish = add(scale(this.forward, input.forward), scale(this.right, input.strafe));
    const wishLength = length(wish);
    const target = wishLength > 1e-6 ? scale(wish, input.speed / Math.max(1, wishLength)) : zero;
    const feetRadius = r + body.centreHeight;
    const changeAlong = (dot(target, spinward) * r) / feetRadius - along;
    const changeAxial = target.z - axial;
    const change = Math.hypot(changeAlong, changeAxial);
    // The feet can push sideways only as hard as grip allows, and grip falls with weight.
    const limit = Math.min(body.legAcceleration, body.footFriction * load) * dt;
    const share = change > limit ? limit / change : 1;
    along += changeAlong * share;
    axial += changeAxial * share;
    const drag = (0.5 * airDensity * body.dragArea * Math.hypot(along, axial) * dt) / body.mass;
    along -= along * drag;
    axial -= axial * drag;

    let next = pointAt(r, angle + (along * dt) / r, this.position.z + axial * dt);
    const pushed = pushOutOfFurniture(
      spec, this.surroundings.furniture, next, feetRadius, body.stepHeight, body.halfWidth,
    );
    this.noteFurniture(pushed, along, axial);
    if (pushed.hitSpin) along = 0;
    if (pushed.hitAxial) axial = 0;
    next = this.keepBetweenEndWalls(pushed.position);
    if (next.z !== pushed.position.z) {
      this.noteCollision('end wall', Math.abs(axial));
      axial = 0;
    }

    const nextAngle = angleOf(next);
    const support = supportRadius(
      spec, this.surroundings.furniture, nextAngle, next.z, feetRadius, body.stepHeight,
    );
    const drop = support - feetRadius;
    this.position = pointAt(drop > 0.1 ? r : support - body.centreHeight, nextAngle, next.z);
    this.velocity = add(scale(spinwardAt(nextAngle), along), vec(0, 0, axial));
    this.setUp(scale(outwardAt(nextAngle), -1));
    if (drop > 0.1) this.mode = 'air';
    if (input.jump) {
      // A standing jump can still go forwards, which is how you get onto something you stand against.
      const heading = normalise(target);
      const shortfall = Math.min(length(target), body.pushOffSpeed) - dot(this.velocity, heading);
      if (shortfall > 0) this.velocity = addScaled(this.velocity, heading, shortfall);
      this.velocity = addScaled(this.velocity, this.up, body.jumpSpeed);
      this.mode = 'air';
    }
  }

  private fly(input: PlayerInput, dt: number): void {
    const { spec } = this;
    const dragArea = body.dragArea + (body.wingDragArea - body.dragArea) * this.wingOpening;
    const push = (v: Vec3): Vec3 => {
      // The air turns with the habitat, so this also brings the player up to the floor's speed.
      const drag = scale(v, (-0.5 * airDensity * dragArea * length(v)) / body.mass);
      return input.jet ? addScaled(drag, this.look, body.airJetAcceleration) : drag;
    };
    // Falling freely, a person feels only the air (and the jet), not the rotation.
    const felt = push(this.velocity);
    this.load = { vertical: dot(felt, this.up), spinward: -dot(felt, spinwardAt(this.angle)) };
    const kicked = addScaled(this.velocity, push(this.velocity), dt / 2);
    const flown = freeFlight(spec.spinRate, this.position, kicked, dt);
    this.velocity = addScaled(flown.velocity, push(flown.velocity), dt / 2);

    const walled = this.keepBetweenEndWalls(flown.position);
    if (walled.z !== flown.position.z) {
      this.noteCollision('end wall', Math.abs(this.velocity.z));
      this.velocity = vec(this.velocity.x, this.velocity.y, 0);
    }
    const pushed = pushOutOfFurniture(
      spec, this.surroundings.furniture, walled, axialDistance(walled) + body.centreHeight,
      body.stepHeight, body.halfWidth,
    );
    this.noteFurniture(pushed, dot(this.velocity, spinwardAt(angleOf(walled))), this.velocity.z);
    // Speed is kept while sliding up the side of furniture, so a jump carries on over its edge.
    this.position = pushed.position;
    for (const bar of this.surroundings.bars) {
      if (bar.radius < 0.1) continue; // The ladder's thin bars are for climbing, not for bumping into.
      const contact = barContact(bar, this.position, body.halfWidth);
      if (!contact) continue;
      this.position = addScaled(this.position, contact.normal, contact.depth);
      const approach = dot(this.velocity, contact.normal);
      if (approach < 0) {
        this.noteCollision('light tube', -approach);
        this.velocity = addScaled(this.velocity, contact.normal, -approach);
      }
    }

    this.turnFeetToFloor(dt);

    const r = this.radius;
    const angle = this.angle;
    this.flightHeight = Math.max(this.flightHeight, spec.radius - r - body.centreHeight);
    const outward = outwardAt(angle);
    const falling = dot(this.velocity, outward);
    const support = supportRadius(
      spec, this.surroundings.furniture, angle, this.position.z, r + body.centreHeight, body.stepHeight,
    );
    if ((r + body.centreHeight >= support) && (falling > 0)) {
      let sliding = addScaled(this.velocity, outward, -falling);
      const slip = length(sliding);
      const bearing = Math.atan2(dot(sliding, this.right), dot(sliding, this.forward));
      // Grip during the impact takes off some of the sideways speed.
      if (slip > 1e-9) sliding = scale(sliding, Math.max(0, 1 - (body.footFriction * falling) / slip));
      this.touchdown = {
        down: falling, sideways: slip, bearing, onWings: this.wingsOpen, fromHeight: this.flightHeight,
      };
      this.flightHeight = 0;
      this.wingsOpen = false;
      this.position = pointAt(support - body.centreHeight, angle, this.position.z);
      this.velocity = sliding;
      this.setUp(scale(outward, -1));
      this.mode = 'ground';
    }
  }

  /**
   * In flight the body keeps its orientation as seen from the habitat (it left the floor already
   * turning at the spin rate). Near the floor the person is assumed to get their feet under them.
   */
  private turnFeetToFloor(dt: number): void {
    const r = this.radius;
    const nearness = Math.min(1, Math.max(0, (r / this.spec.radius - 0.35) / 0.35));
    if (nearness === 0) return;
    const target = scale(outwardAt(this.angle), -1);
    const cosine = Math.min(1, Math.max(-1, dot(this.up, target)));
    const error = Math.acos(cosine);
    if (error < 1e-6) return;
    const axis = normalise(cross(this.up, target), this.right);
    const angle = Math.min(error, 3 * nearness * dt);
    this.up = normalise(rotateAbout(this.up, axis, angle));
    this.forward = this.tidyForward(rotateAbout(this.forward, axis, angle));
  }

  private climb(input: PlayerInput, dt: number): void {
    const { spec } = this;
    const lowest = spec.radius - body.centreHeight;
    const speed = Math.min(input.speed, 2.5) * 0.7 * input.forward;
    const { along } = this.ladderOffset();
    const next = Math.min(lowest, Math.max(0, along - speed * dt));
    const climbing = (along - next) / dt;
    const outward = scale(this.up, -1);
    this.position = addScaled(this.position, outward, next - along);
    this.velocity = scale(this.up, climbing);
    this.load = {
      vertical: spec.spinRate * spec.spinRate * next,
      spinward: 2 * spec.spinRate * climbing,
    };
    if (input.jump) this.letGo(scale(this.look, body.pushOffSpeed));
    else if ((next >= lowest) && (input.forward < 0)) {
      this.mode = 'ground';
      this.velocity = zero;
    }
  }

  private grabLadder(): void {
    const ladder = this.surroundings.ladder!;
    const outward = outwardAt(ladder.angle);
    const along = Math.min(this.spec.radius - body.centreHeight, Math.max(0, this.ladderOffset().along));
    this.position = addScaled(vec(0, 0, ladder.z + ladder.standOff), outward, along);
    this.velocity = zero;
    this.up = scale(outward, -1);
    this.forward = vec(0, 0, -1);
    this.pitch = 0;
    this.wingsOpen = false;
    this.flightHeight = 0;
    this.mode = 'ladder';
  }

  private letGo(push: Vec3): void {
    this.velocity = add(this.velocity, push);
    this.mode = 'air';
  }

  private ladderOffset(): { along: number; sideways: number; axial: number } {
    const ladder = this.surroundings.ladder!;
    return {
      along: dot(this.position, outwardAt(ladder.angle)),
      sideways: dot(this.position, spinwardAt(ladder.angle)),
      axial: this.position.z - ladder.z,
    };
  }

  private noteCollision(what: Collision['what'], speed: number): void {
    if (!this.collision || (speed > this.collision.speed)) this.collision = { what, speed };
  }

  private noteFurniture(
    pushed: ReturnType<typeof pushOutOfFurniture>, alongSpin: number, alongAxis: number,
  ): void {
    if (pushed.struck && !this.againstFurniture) {
      this.noteCollision(pushed.struck, Math.hypot(pushed.hitSpin ? alongSpin : 0, pushed.hitAxial ? alongAxis : 0));
    }
    this.againstFurniture = pushed.struck !== null;
  }

  private keepBetweenEndWalls(p: Vec3): Vec3 {
    const contact = endWallContact(this.spec, p, body.halfWidth);
    return contact ? addScaled(p, contact.normal, contact.depth) : p;
  }

  /** Change `up`, carrying `forward` round with it by the smallest possible turn about the axis. */
  private setUp(up: Vec3): void {
    const angle = Math.atan2(this.up.x * up.y - this.up.y * up.x, dot(this.up, up));
    this.up = up;
    this.forward = this.tidyForward(rotateZ(this.forward, angle));
  }

  private tidyForward(forward: Vec3): Vec3 {
    return normalise(addScaled(forward, this.up, -dot(forward, this.up)), this.forward);
  }
}
