/**
 * The steps of someone walking or running, which time both the movement of the view and the footsteps.
 * A runner is in the air between steps, and their weight at the time decides when they come down.
 * The player's own position does not depend on this.
 */
import { earthGravity } from './physics/rotatingFrame';

export interface Walking {
  /** Over the floor in the direction the player is trying to go, in m/s. */
  readonly speed: number;
  /** Compared with standing on Earth. */
  readonly weight: number;
}

/** Slower than this, in m/s, counts as standing still. */
const slowest = 0.2;
const legLength = 0.9;
/** With almost no weight a step would last for ever. */
const leastWeight = 0.01;

/**
 * People change from walking to running when speed^2 / (gravity x leg length) is about 0.5, and at about
 * the same value in reduced gravity (Kram, Domingo and Ferris, 1997). The gap between these two values
 * stops them changing back and forth.
 */
const runAbove = 0.5;
const walkBelow = 0.4;
const nextGait = ({ speed, weight }: Walking, running: boolean): boolean =>
  speed * speed > (running ? walkBelow : runAbove) * Math.max(leastWeight, weight) * earthGravity * legLength;

/** Steps a second at a walk: about 1.9 at 1.5 m/s. */
export const walkingRate = (speed: number): number => 1.7 * Math.max(speed, slowest) ** 0.305;
/** How far the view moves from bottom to top at a walk, in metres. */
const walkingTravel = (speed: number): number => 0.03 * (Math.max(speed, slowest) / 1.5) ** 0.45;

/**
 * Upward speed as a runner leaves the floor, in m/s. In reduced gravity people push off less hard, in
 * proportion to the square root of gravity (Polet, Schroeder and Bertram, 2018). The values on Earth are
 * estimates that give about 4 steps a second at a sprint.
 */
export const pushOffSpeed = ({ speed, weight }: Walking): number =>
  (0.45 + 0.03 * speed) * Math.sqrt(Math.min(1, Math.max(leastWeight, weight)));

/**
 * Seconds that each foot is on the floor: the time to pass about a metre over it. Someone heavier than on
 * Earth cannot push off any harder, so must push for longer. How much longer is an estimate.
 */
export const contactTime = ({ speed, weight }: Walking): number =>
  Math.min(0.4, 1 / Math.max(speed, slowest)) * Math.sqrt(Math.max(1, weight));

type Phase =
  | { readonly kind: 'still' }
  /** `through` goes from 0 to 1, and a foot comes down at 0. */
  | { readonly kind: 'walk'; through: number }
  /** On one foot, with the knee bending and then pushing off. */
  | { readonly kind: 'stance'; time: number; readonly length: number; readonly downward: number; readonly pushOff: number }
  | { readonly kind: 'flight'; height: number; upward: number };

/** Short enough to time a landing closely, whatever the frame rate. */
const longestStep = 1 / 240;

export class Stride {
  /** Height of the view above its usual place, in metres. */
  lift = 0;
  private phase: Phase = { kind: 'still' };
  /** Left over from a change of gait, or from stopping. It dies away, so that the view never jumps. */
  private settling = 0;

  /** Moves on by `dt` seconds. Returns whether a foot came down. Pass null if the player is not walking. */
  advance(walking: Walking | null, dt: number): boolean {
    const moving = (walking && (walking.speed > slowest)) ? walking : null;
    const count = Math.max(1, Math.ceil(dt / longestStep - 1e-6));
    let footDown = false;
    for (let i = 0; i < count; i++) if (this.step(moving, dt / count)) footDown = true;
    return footDown;
  }

  /** The player has landed from a jump or fall. That is a step too, so the next comes a whole step later. */
  land(walking: Walking): void {
    if (walking.speed <= slowest) return;
    const next: Phase = nextGait(walking, false)
      ? this.stance(walking, pushOffSpeed(walking)) : { kind: 'walk', through: 0 };
    this.change(next, walking.speed);
  }

  private step(moving: Walking | null, dt: number): boolean {
    this.settling *= Math.exp(-dt * 9);
    let footDown = false;
    if (!moving) this.change({ kind: 'still' }, 0);
    // The first foot comes down half a step after setting off.
    else if (this.phase.kind === 'still') this.change({ kind: 'walk', through: 0.5 }, moving.speed);
    else footDown = this.move(this.phase, moving, dt);
    this.lift = this.heightIn(this.phase, moving?.speed ?? 0) + this.settling;
    return footDown;
  }

  private move(phase: Exclude<Phase, { kind: 'still' }>, moving: Walking, dt: number): boolean {
    if (phase.kind === 'walk') {
      phase.through += walkingRate(moving.speed) * dt;
      if (phase.through < 1) return false;
      if (nextGait(moving, false)) this.change(this.stance(moving, pushOffSpeed(moving)), moving.speed);
      else phase.through -= 1;
      return true;
    }
    if (phase.kind === 'stance') {
      phase.time += dt;
      if (phase.time >= phase.length) this.phase = { kind: 'flight', height: 0, upward: phase.pushOff };
      return false;
    }
    const fall = Math.max(leastWeight, moving.weight) * earthGravity * dt;
    phase.height += (phase.upward - fall / 2) * dt;
    phase.upward -= fall;
    if ((phase.height > 0) || (phase.upward > 0)) return false;
    if (nextGait(moving, true)) this.phase = this.stance(moving, -phase.upward);
    else this.change({ kind: 'walk', through: 0 }, moving.speed);
    return true;
  }

  private stance(moving: Walking, downward: number): Phase {
    return { kind: 'stance', time: 0, length: contactTime(moving), downward, pushOff: pushOffSpeed(moving) };
  }

  /** Changes to a movement that would put the view at another height, and makes up the difference. */
  private change(next: Phase, speed: number): void {
    if ((next.kind === 'still') && (this.phase.kind === 'still')) return;
    this.settling = this.lift - this.heightIn(next, speed);
    this.phase = next;
  }

  /** Height of the view above where it is as a runner lands. */
  private heightIn(phase: Phase, speed: number): number {
    if (phase.kind === 'still') return 0;
    if (phase.kind === 'flight') return phase.height;
    // A walker's head is lowest just as a foot takes the weight.
    if (phase.kind === 'walk') return (-walkingTravel(speed) / 2) * Math.cos(2 * Math.PI * phase.through);
    // The curve that starts at the landing speed and ends at the push-off speed.
    const s = Math.min(1, phase.time / phase.length);
    return phase.length * s * (1 - s) * (-phase.downward * (1 - s) - phase.pushOff * s);
  }
}
