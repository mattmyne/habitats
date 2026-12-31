import { type FlightReadings } from './physics/player';

/** The speed at the top of the gauge, in m/s. */
const fullScale = 25;
const marked = [5, 10, 15, 20, fullScale];
/** Below this many times the stall speed there is little to spare. */
const thinMargin = 1.15;

export type SpeedMargin = 'safe' | 'thin' | 'stall';

/** What to emphasise. A wing pulled up too sharply stalls at any speed, so that counts as well. */
export const speedMarginOf = ({ airspeed, stallSpeed, stalled }: FlightReadings): SpeedMargin => {
  if (stalled || (airspeed < stallSpeed)) return 'stall';
  return airspeed < stallSpeed * thinMargin ? 'thin' : 'safe';
};

/** Percentage of the way up the gauge. */
const heightOf = (speed: number): number => 100 * Math.min(1, speed / fullScale);

/** Shows a glider's airspeed as a bar, against a red marker that moves with the stall speed. */
export class AirspeedGauge {
  private readonly bar = document.createElement('div');
  private readonly stall = document.createElement('div');
  /** A triangle above the bar, for speeds too high for the gauge. */
  private readonly beyond = document.createElement('div');
  private shownStall = 0;

  constructor(private readonly frame: HTMLElement) {
    const scale = document.createElement('div');
    scale.className = 'scale';
    this.bar.className = 'bar';
    this.stall.className = 'stall';
    this.beyond.className = 'beyond';
    scale.append(this.bar);
    for (const speed of [0, ...marked]) {
      const mark = document.createElement('span');
      mark.textContent = String(speed);
      mark.style.top = `${100 - heightOf(speed)}%`;
      scale.append(mark);
    }
    scale.append(this.stall, this.beyond);
    frame.append(scale);
  }

  /** `flight` is null when not gliding. */
  update(flight: FlightReadings | null, dt: number): void {
    const wasHidden = this.frame.style.display === 'none';
    this.frame.style.display = flight ? '' : 'none';
    if (!flight) return;
    // The marker is smoothed a little, because it jumps when the glider tumbles near the axis.
    const stall = heightOf(flight.stallSpeed);
    this.shownStall = wasHidden ? stall : this.shownStall + (stall - this.shownStall) * Math.min(1, dt * 6);
    this.frame.dataset.margin = speedMarginOf(flight);
    this.bar.style.height = `${heightOf(flight.airspeed)}%`;
    this.beyond.style.display = flight.airspeed > fullScale ? '' : 'none';
    this.stall.style.bottom = `${this.shownStall}%`;
  }
}
