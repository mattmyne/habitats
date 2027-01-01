/** A short shake of the view after a hard landing or collision. It moves the view but never tilts it. */

const seconds = 0.35;
/** The furthest the view moves, in metres. */
const most = 0.05;

/** How far to shake the view, in metres, for a knock at this speed. Gentler ones than `threshold` do not. */
export const shakeSize = (speed: number, threshold: number): number =>
  speed > threshold ? Math.min(most, 0.012 + 0.006 * (speed - threshold)) : 0;

export class Shake {
  /** Metres from the usual place. */
  right = 0;
  up = 0;
  private size = 0;
  private time = seconds;

  /** Starts a shake, unless a bigger one is still going on. */
  start(size: number): void {
    if (size <= this.size * this.remaining) return;
    this.size = size;
    this.time = 0;
  }

  advance(dt: number): void {
    this.time = Math.min(seconds, this.time + dt);
    const reach = this.size * this.remaining;
    // Two rates that do not keep time with each other, so that it does not look like a steady swing.
    this.up = -reach * Math.sin(2 * Math.PI * 11 * this.time);
    this.right = 0.6 * reach * Math.sin(2 * Math.PI * 8 * this.time);
  }

  private get remaining(): number { return (1 - this.time / seconds) ** 2; }
}
