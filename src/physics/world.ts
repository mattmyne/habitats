import { add, addScaled, dot, length, scale, sub, zero, type Vec3 } from './vec3';
import { angleOf, frameVelocity, type HabitatSpec } from './rotatingFrame';
import { angleDifference } from './vec3';
import {
  collideBalls, earthFlight, fixedContacts, floorContact, moveBall, resolveContact,
  type Ball, type BallType,
} from './ball';
import { body, idleInput, Player, type PlayerInput } from './player';
import { type Surroundings } from './surroundings';

export const stepRate = 240;
const maxBalls = 40;

/** Reported when a ball first touches the floor, or the player. Distances are measured along the floor. */
export interface BallLanding {
  readonly ball: Ball;
  /** Metres spinward (or, if negative, antispinward) of where it would have landed on Earth. */
  readonly spinward: number;
  /** Metres along the axis from where it would have landed on Earth. */
  readonly axial: number;
  readonly dropped: boolean;
  /** It hit the player first, so the distances mean nothing. */
  readonly hitPlayer: boolean;
}

export class World {
  readonly player: Player;
  readonly balls: Ball[] = [];
  time = 0;
  /** How far the habitat has turned, as seen from outside, in radians. */
  turned = 0;
  private landings: BallLanding[] = [];
  private readonly droppedIds = new Set<number>();
  private nextId = 1;

  constructor(readonly spec: HabitatSpec, readonly surroundings: Surroundings) {
    this.player = new Player(spec, surroundings);
  }

  /** Advance by any time step, split into equal steps no longer than 1/stepRate. */
  advance(dt: number, input: PlayerInput = idleInput): void {
    const steps = Math.max(1, Math.ceil(dt * stepRate - 1e-6));
    for (let i = 0; i < steps; i++) {
      // A key press acts once, not once per step.
      this.step(dt / steps, i === 0 ? input : { ...input, jump: false, grab: false, wings: false, glider: false });
    }
  }

  /** Where a ball leaves the player's hand, and its velocity before any throw is added. */
  hand(dropping: boolean): { position: Vec3; velocity: Vec3 } {
    const { player } = this;
    const position = dropping
      ? addScaled(addScaled(player.eye, player.up, -0.15), player.forward, 0.5)
      : addScaled(addScaled(player.eye, player.up, -0.1), player.look, 0.5);
    return { position, velocity: player.velocityAt(position) };
  }

  release(type: BallType, throwSpeed: number): Ball {
    const dropped = throwSpeed === 0;
    const { player } = this;
    const hand = this.hand(dropped);
    const throwVelocity = scale(player.look, throwSpeed);
    const ball: Ball = {
      id: this.nextId++,
      type,
      position: hand.position,
      velocity: add(hand.velocity, throwVelocity),
      spin: zero,
      orientation: { x: 0, y: 0, z: 0, w: 1 },
      asleep: false,
      stillTime: 0,
      touched: false,
      earthLanding: null,
    };
    const earthPath = earthFlight(this.spec, type, ball.position, ball.velocity);
    const last = earthPath[earthPath.length - 1];
    if (floorContact(this.spec, last, type.radius)) ball.earthLanding = last;
    if (dropped) this.droppedIds.add(ball.id);
    // Throwing pushes the player back, which matters when nothing is holding them.
    if (player.mode === 'air') {
      player.velocity = addScaled(player.velocity, throwVelocity, -type.mass / body.mass);
    }
    this.balls.push(ball);
    if (this.balls.length > maxBalls) this.balls.shift();
    return ball;
  }

  takeLandings(): BallLanding[] {
    const taken = this.landings;
    this.landings = [];
    return taken;
  }

  /** A habitat position as seen by an observer outside who is not rotating. */
  toOutside(p: Vec3): Vec3 {
    const c = Math.cos(this.turned);
    const s = Math.sin(this.turned);
    return { x: c * p.x - s * p.y, y: s * p.x + c * p.y, z: p.z };
  }

  /** Speed of something as measured by that outside observer. */
  outsideSpeed(p: Vec3, v: Vec3): number {
    return length(add(v, frameVelocity(this.spec.spinRate, p)));
  }

  private step(dt: number, input: PlayerInput): void {
    this.time += dt;
    this.turned = (this.turned + this.spec.spinRate * dt) % (2 * Math.PI);
    this.player.step(input, dt);
    for (const ball of this.balls) {
      if (!ball.asleep) this.stepBall(ball, dt);
      this.touchPlayer(ball, dt);
    }
    for (let i = 0; i < this.balls.length; i++) {
      for (let j = i + 1; j < this.balls.length; j++) {
        const a = this.balls[i];
        const b = this.balls[j];
        if (a.asleep && b.asleep) continue;
        if (collideBalls(a, b)) {
          a.asleep = false;
          b.asleep = false;
        }
      }
    }
  }

  private stepBall(ball: Ball, dt: number): void {
    const { spec, surroundings } = this;
    moveBall(spec, ball, dt);
    const contacts = fixedContacts(spec, surroundings, ball.position, ball.type.radius);
    for (const contact of contacts) resolveContact(spec, ball, contact, zero, dt);
    if (contacts.length > 0) {
      ball.touched = true;
      this.noteLanding(ball);
    }

    const still = (contacts.length > 0) && (length(ball.velocity) < 0.02);
    ball.stillTime = still ? ball.stillTime + dt : 0;
    if (ball.stillTime > 0.5) {
      ball.asleep = true;
      ball.velocity = zero;
      ball.spin = zero;
      ball.stillTime = 0;
    }
  }

  private noteLanding(ball: Ball): void {
    const expected = ball.earthLanding;
    ball.earthLanding = null;
    const dropped = this.droppedIds.delete(ball.id);
    // Compare only landings on the floor itself, not on furniture or walls.
    const onFloor = Math.hypot(ball.position.x, ball.position.y) + ball.type.radius > this.spec.radius - 1e-6;
    if (!expected || !onFloor) return;
    this.landings.push({
      ball,
      spinward: angleDifference(angleOf(ball.position), angleOf(expected)) * this.spec.radius,
      axial: ball.position.z - expected.z,
      dropped,
      hitPlayer: false,
    });
  }

  /** The player's body pushes balls aside; balls are too light to push back noticeably. */
  private touchPlayer(ball: Ball, dt: number): void {
    const { player } = this;
    const bottom = -body.centreHeight + body.halfWidth;
    const top = body.height - body.centreHeight - body.halfWidth;
    const along = Math.min(top, Math.max(bottom, dot(sub(ball.position, player.position), player.up)));
    const offset = sub(ball.position, addScaled(player.position, player.up, along));
    const distance = length(offset);
    const depth = body.halfWidth + ball.type.radius - distance;
    if ((depth <= 0) || (distance < 1e-9)) return;
    // A ball at rest against someone standing still stays at rest.
    if (ball.asleep && (length(player.velocity) < 0.05)) return;
    ball.asleep = false;
    ball.touched = true;
    if (ball.earthLanding) {
      ball.earthLanding = null;
      this.landings.push({
        ball, spinward: 0, axial: 0, dropped: this.droppedIds.delete(ball.id), hitPlayer: true,
      });
    }
    resolveContact(this.spec, ball, { normal: scale(offset, 1 / distance), depth }, player.velocity, dt);
  }
}
