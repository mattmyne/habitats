/** Downward speed, in m/s, above which a landing would hurt: a fall of about 1.5 m on Earth. */
export const hardLanding = 5.5;

/** Slower than this, in m/s, counts as level. */
const levelSpeed = 0.1;
/** The speed at either end of the gauge, in m/s. */
const fullScale = 15;
const marked = [1, 3, 10];

export type Climb = 'climbing' | 'level' | 'sinking' | 'fast';

/** What to emphasise. `fast` is sinking fast enough to make a landing hard. */
export const climbOf = (upward: number): Climb => {
  if (upward > levelSpeed) return 'climbing';
  if (upward >= -levelSpeed) return 'level';
  return upward < -hardLanding ? 'fast' : 'sinking';
};

/**
 * Where a speed comes on the gauge, from -1 at the bottom to 1 at the top. The scale is stretched near
 * the middle, so that a gentle glide of 0.5 m/s shows as well as a steep dive.
 */
export const gaugePosition = (upward: number): number =>
  Math.min(1, Math.max(-1, Math.asinh(upward) / Math.asinh(fullScale)));

/** Shows how fast a glider is climbing or sinking, as a bar growing up or down from the middle. */
export class ClimbGauge {
  private readonly bar = document.createElement('div');
  private shown = 0;

  constructor(private readonly frame: HTMLElement) {
    const scale = document.createElement('div');
    scale.className = 'scale';
    this.bar.className = 'bar';
    scale.append(this.bar);
    for (const speed of [...marked, 0, ...marked.map((value) => -value)]) {
      const mark = document.createElement('span');
      mark.textContent = String(Math.abs(speed));
      mark.style.top = `${50 - 50 * gaugePosition(speed)}%`;
      if (speed === 0) mark.className = 'zero';
      scale.append(mark);
    }
    frame.append(scale);
  }

  /** `upward` is the speed towards the axis in m/s, or null when not gliding. */
  update(upward: number | null, dt: number): void {
    const wasHidden = this.frame.style.display === 'none';
    this.frame.style.display = upward === null ? 'none' : '';
    if (upward === null) return;
    // Smoothed a little, so that it can be read in rough flight.
    this.shown = wasHidden ? upward : this.shown + (upward - this.shown) * Math.min(1, dt * 6);
    const size = 50 * gaugePosition(this.shown);
    this.frame.dataset.climb = climbOf(this.shown);
    this.bar.style.top = `${50 - Math.max(0, size)}%`;
    this.bar.style.height = `${Math.abs(size)}%`;
  }
}
