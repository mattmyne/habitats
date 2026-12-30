import {
  floorGravityFor, lengthLimits, maxFloorGravity, radiusLimits, rpmFor, type HabitatSettings,
} from './layout';

const clamp = (value: number, least: number, most: number): number => Math.min(most, Math.max(least, value));

/**
 * How liveable a spin rate is thought to be. The bands follow the review by Globus and Hall,
 * "Space Settlement Population Rotation Tolerance" (2017). Some designers prefer 2 rpm at most.
 */
export const describeComfort = (rpm: number): string => {
  if (rpm < 0.005) return 'Not turning, so nothing holds you to the floor.';
  if (rpm <= 2.005) return 'Comfortable for almost everyone.';
  if (rpm <= 4.005) return 'Comfortable to live in. Visitors may need up to a day to get used to it.';
  if (rpm <= 6.005) return 'Probably liveable, but visitors may need several days and some training.';
  return 'Turning your head would make most people feel sick, unless they had trained for it.';
};

export const withRadius = (settings: HabitatSettings, radius: number): HabitatSettings => ({
  ...settings, radius: clamp(radius, radiusLimits.min, radiusLimits.max),
});
export const withRpm = (settings: HabitatSettings, rpm: number): HabitatSettings => ({
  ...settings, floorGravity: clamp(floorGravityFor(settings.radius, Math.max(0, rpm)), 0, maxFloorGravity),
});

export const withLength = (settings: HabitatSettings, length: number): HabitatSettings => ({
  ...settings, length: clamp(length, lengthLimits.min, lengthLimits.max),
});

const find = <T extends HTMLElement>(id: string): T => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
};

/** The radius, spin and length controls in the menu. */
export class SettingsPanel {
  private readonly radiusSlider = find<HTMLInputElement>('radiusSlider');
  private readonly radiusBox = find<HTMLInputElement>('radiusBox');
  private readonly spinSlider = find<HTMLInputElement>('spinSlider');
  private readonly spinBox = find<HTMLInputElement>('spinBox');
  private readonly lengthSlider = find<HTMLInputElement>('lengthSlider');
  private readonly lengthBox = find<HTMLInputElement>('lengthBox');

  /** `apply` is called when a change is finished, not while a slider is still being dragged. */
  constructor(private settings: HabitatSettings, private readonly apply: (settings: HabitatSettings) => void) {
    // Each step of the radius slider is the same proportion, so small sizes are as easy to set as large.
    const { min, max } = radiusLimits;
    const steps = Number(this.radiusSlider.max);
    const sliderRadius = (): number => Math.round(min * (max / min) ** (Number(this.radiusSlider.value) / steps));
    const sliderRpm = (): number =>
      (Number(this.spinSlider.value) / Number(this.spinSlider.max)) * this.fastest();

    this.radiusSlider.addEventListener('input', () => this.show(withRadius(this.settings, sliderRadius())));
    this.spinSlider.addEventListener('input', () => this.show(withRpm(this.settings, sliderRpm())));
    this.lengthSlider.addEventListener('input', () => this.show(withLength(this.settings, this.lengthSlider.valueAsNumber)));
    for (const slider of [this.radiusSlider, this.spinSlider, this.lengthSlider]) {
      slider.addEventListener('change', () => this.apply(this.settings));
    }
    const typed = (box: HTMLInputElement, change: (value: number) => HabitatSettings): void => {
      box.addEventListener('change', () => {
        const value = box.valueAsNumber;
        this.show(Number.isFinite(value) ? change(value) : this.settings);
        this.apply(this.settings);
      });
    };
    typed(this.radiusBox, (value) => withRadius(this.settings, value));
    typed(this.spinBox, (value) => withRpm(this.settings, value));
    typed(this.lengthBox, (value) => withLength(this.settings, value));

    for (const button of document.querySelectorAll<HTMLButtonElement>('#presets button')) {
      button.addEventListener('click', () => {
        const { radius, gravity, length } = button.dataset;
        this.show({ radius: Number(radius), floorGravity: Number(gravity), length: Number(length) });
        this.apply(this.settings);
      });
    }
    this.show(settings);
  }

  /** The spin rate at the right-hand end of the slider. */
  private fastest(): number {
    return rpmFor({ radius: this.settings.radius, floorGravity: maxFloorGravity });
  }

  private show(settings: HabitatSettings): void {
    this.settings = settings;
    const { radius, floorGravity, length } = settings;
    const { min, max } = radiusLimits;
    const rpm = rpmFor(settings);
    this.radiusSlider.value = String((Math.log(radius / min) / Math.log(max / min)) * Number(this.radiusSlider.max));
    this.radiusSlider.setAttribute('aria-valuetext', `${radius} metres`);
    this.radiusBox.value = String(radius);
    this.spinSlider.value = String((rpm / this.fastest()) * Number(this.spinSlider.max));
    this.spinSlider.setAttribute('aria-valuetext', `${rpm.toFixed(2)} turns a minute`);
    this.spinBox.value = rpm.toFixed(2);
    this.lengthSlider.value = String(length);
    this.lengthBox.value = String(length);
    const floorSpeed = (rpm * 2 * Math.PI * radius) / 60;
    find('floorGravity').textContent = `${floorGravity.toFixed(2)} g`;
    find('floorSpeed').textContent = `${floorSpeed.toFixed(1)} m/s (${(floorSpeed * 3.6).toFixed(0)} km/h)`;
    find('comfort').textContent = describeComfort(rpm);
  }
}
