import { angleOf, axialDistance, outwardAt } from './physics/rotatingFrame';
import { addScaled, cross, dot, length, normalise, scale, vec, type Vec3 } from './physics/vec3';

const fore = vec(0, 0, -1);

/** What the compass needs to know about the player. */
export interface Bearer {
  readonly position: Vec3;
  /** The way the head is turned. */
  readonly facing: Vec3;
  readonly up: Vec3;
  readonly gliding: boolean;
}

/**
 * Which way the player is facing. Fore and aft depend only on how they are turned, so they stay
 * put as the player floats past the axis. Spinward is a quarter turn to the right of fore if the floor
 * nearest to them is below, or to the left if it is above, so it changes sides at the axis.
 */
export class Heading {
  /** How far fore is to the right of straight ahead, in radians, from -pi to pi. */
  fore = 0;
  /** 1 if spinward is to the right of fore, -1 if it is to the left. */
  spinSide: 1 | -1 = 1;

  /** How far spinward is to the right of straight ahead, in radians, from -pi to pi. */
  get spinward(): number { return wrap(this.fore + (this.spinSide * Math.PI) / 2); }

  update({ position, facing, up, gliding }: Bearer): void {
    const radius = axialDistance(position);
    // How far the axis is above the player, by their own idea of up. It must be clearly on the other
    // side before spinward changes over, or it would flicker when they float at the very centre.
    const axisAbove = -(position.x * up.x + position.y * up.y);
    if (axisAbove * this.spinSide < -(0.1 + 0.05 * radius)) this.spinSide = this.spinSide === 1 ? -1 : 1;

    // A glider pitches and banks, so its heading is measured along the floor, except near the axis,
    // where the direction of the floor changes too fast to be of use.
    const byFloor = gliding ? Math.min(1, Math.max(0, (radius - 1) / 4)) : 0;
    const floorUp = scale(outwardAt(angleOf(position)), -this.spinSide);
    const level = normalise(addScaled(scale(up, 1 - byFloor), floorUp, byFloor), up);
    const along = addScaled(facing, level, -dot(facing, level));
    // Pointing straight up or down there is no heading, so it keeps the last one. It does the same while
    // a glider is turning over and spinward is about to change sides, or fore would briefly change too.
    const turningOver = (byFloor > 0) && (axisAbove * this.spinSide < 0);
    if (turningOver || (length(along) < 0.05)) return;
    this.fore = Math.atan2(dot(fore, normalise(cross(along, level))), dot(fore, normalise(along)));
  }
}

const wrap = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));

/** Radians from one end of the strip to the other: enough to show two directions at any time. */
const span = (270 * Math.PI) / 180;

/** A strip that slides sideways as the player turns, with the way they are facing in the middle. */
export class Compass {
  private readonly heading = new Heading();
  private readonly marks: { element: HTMLElement; bearing: () => number }[] = [];

  constructor(strip: HTMLElement) {
    const { heading } = this;
    const mark = (kind: string, text: string, bearing: () => number): void => {
      const element = document.createElement('span');
      element.className = kind;
      element.textContent = text;
      strip.append(element);
      this.marks.push({ element, bearing });
    };
    mark('fore', 'FORE', () => heading.fore);
    mark('aft', 'AFT', () => heading.fore + Math.PI);
    mark('spinward', 'SPIN', () => heading.spinward);
    mark('antispinward', 'ASP', () => heading.spinward + Math.PI);
    for (const quarter of [0, 1, 2, 3]) mark('tick', '', () => heading.fore + (quarter + 0.5) * (Math.PI / 2));
  }

  update(bearer: Bearer): void {
    this.heading.update(bearer);
    for (const { element, bearing } of this.marks) {
      element.style.left = `${(50 + (100 * wrap(bearing())) / span).toFixed(2)}%`;
    }
  }
}
