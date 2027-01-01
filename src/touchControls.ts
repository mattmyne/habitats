import type { Input } from './input';
import type { PlayerMode } from './physics/player';

/** What decides which buttons are useful. */
export interface TouchSituation {
  readonly mode: PlayerMode;
  readonly gliding: boolean;
  /** Metres from the feet to the floor. */
  readonly height: number;
  readonly nearLadder: boolean;
  /** The name of the present pace. */
  readonly pace: string;
}

/** A button that does the same as a key. */
export interface TouchButton {
  readonly code: string;
  readonly label: string;
}

const slots = ['extra', 'drop', 'context', 'throw', 'main'] as const;
type Slot = (typeof slots)[number];

/** Not a real key: goes round walk, run and sprint. */
export const nextPace = 'NextPace';

/** An ordinary jump stays below this many metres, so its button does not change during one. */
const jumpHeight = 2;

/** The buttons under the right thumb. Those that cannot be used at the moment are left out. */
export const buttonsFor = (situation: TouchSituation): Record<Slot, TouchButton | null> => {
  const { mode, gliding, height, nearLadder, pace } = situation;
  const common = { throw: { code: 'KeyG', label: 'Throw' }, drop: { code: 'KeyQ', label: 'Drop' } };
  if (mode === 'ladder') {
    return {
      ...common, main: { code: 'Space', label: 'Push off' }, context: { code: 'KeyE', label: 'Let go' }, extra: null,
    };
  }
  const extra = nearLadder ? { code: 'KeyE', label: 'Ladder' } : null;
  if ((mode === 'air') && (gliding || (height > jumpHeight))) {
    return {
      ...common, extra, main: { code: 'KeyF', label: 'Jet' }, context: { code: 'KeyH', label: gliding ? 'Fold' : 'Glider' },
    };
  }
  return { ...common, extra, main: { code: 'Space', label: 'Jump' }, context: { code: nextPace, label: pace } };
};

/** Below this share of its reach the stick does nothing, so that it is easy to push it straight. */
const deadZone = 0.15;

/** What a stick pushed this many pixels right and down asks for, each from -1 to 1. */
export const stickPush = (right: number, down: number, reach: number): { forward: number; strafe: number } => {
  const size = Math.max(reach, Math.hypot(right, down));
  const past = (value: number): number =>
    Math.sign(value) * Math.max(0, Math.abs(value) - deadZone) / (1 - deadZone);
  return { forward: past(-down / size) + 0, strafe: past(right / size) + 0 };
};

/** How far the knob can move from the middle of the stick, in pixels. */
const stickReach = 46;
/** Radians turned for each pixel dragged. */
const lookSpeed = 0.0045;

/** What the list of less common actions shows. */
export interface TouchOptions {
  readonly ball: string;
  readonly outside: boolean;
  readonly slow: boolean;
  readonly markers: boolean;
  readonly path: boolean;
  readonly sound: boolean;
  readonly headBob: boolean;
}

const options: { code: string; label: (shown: TouchOptions) => string; on?: (shown: TouchOptions) => boolean }[] = [
  { code: 'KeyL', label: () => 'Ladder top' },
  { code: 'KeyR', label: () => 'Back to start' },
  { code: 'KeyV', label: ({ outside }) => (outside ? 'Inside view' : 'Outside view') },
  { code: 'KeyB', label: ({ ball }) => ball },
  { code: 'KeyC', label: () => 'Clear balls' },
  { code: 'KeyT', label: () => 'Slow motion', on: ({ slow }) => slow },
  { code: 'KeyM', label: () => 'Ball markers', on: ({ markers }) => markers },
  { code: 'KeyP', label: () => 'Ball path', on: ({ path }) => path },
  { code: 'KeyN', label: () => 'Sound', on: ({ sound }) => sound },
  { code: 'KeyJ', label: () => 'Head bob', on: ({ headBob }) => headBob },
];
/** These leave the list open, because people may want to press them more than once. */
const keepsListOpen = ['KeyB', 'KeyT', 'KeyM', 'KeyP', 'KeyN', 'KeyJ'];

interface Finger {
  readonly does: 'stick' | 'look';
  /** Where the stick is centred. */
  readonly startX: number;
  readonly startY: number;
  x: number;
  y: number;
  /** The key held down by the button it is on. */
  code: string | null;
}

const make = (kind: string, className: string, parent: HTMLElement): HTMLElement => {
  const element = document.createElement(kind);
  element.className = className;
  parent.append(element);
  return element;
};

/**
 * A stick under the left thumb, buttons under the right, and dragging anywhere else to look round. They
 * press the same keys as a keyboard does. A finger on a button can also drag, to aim while throwing.
 */
export class TouchControls {
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly list: HTMLElement;
  private readonly buttons = new Map<Slot, HTMLElement>();
  private readonly optionButtons: HTMLElement[] = [];
  private readonly fingers = new Map<number, Finger>();

  constructor(private readonly frame: HTMLElement, private readonly input: Input) {
    this.stick = make('div', 'stick', frame);
    this.knob = make('div', 'knob', this.stick);
    const actions = make('div', 'actions', frame);
    for (const slot of slots) {
      const button = make('button', slot, actions);
      (button as HTMLButtonElement).type = 'button';
      this.buttons.set(slot, button);
    }
    const corner = make('div', 'corner', frame);
    this.list = make('div', 'list', frame);
    const tapped = (parent: HTMLElement, label: string, text: string, act: () => void): HTMLElement => {
      const button = make('button', '', parent);
      (button as HTMLButtonElement).type = 'button';
      button.textContent = text;
      if (label) button.setAttribute('aria-label', label);
      button.addEventListener('click', act);
      return button;
    };
    tapped(corner, 'More actions', '•••', () => this.list.classList.toggle('shown'));
    tapped(corner, 'Pause and show the menu', '☰', () => input.openMenu());
    for (const { code } of options) {
      this.optionButtons.push(tapped(this.list, '', '', () => {
        input.press(code);
        if (!keepsListOpen.includes(code)) this.list.classList.remove('shown');
      }));
    }

    frame.addEventListener('contextmenu', (event) => event.preventDefault());
    frame.addEventListener('pointerdown', (event) => this.touched(event));
    window.addEventListener('pointermove', (event) => this.moved(event));
    for (const kind of ['pointerup', 'pointercancel'] as const) {
      window.addEventListener(kind, (event) => this.lifted(event.pointerId));
    }
    // Phones do not pause a page when the player changes to something else.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && !input.menuOpen && this.shown) input.openMenu();
    });
  }

  private get shown(): boolean { return getComputedStyle(this.frame).display !== 'none'; }

  update(situation: TouchSituation, shown: TouchOptions): void {
    const wanted = buttonsFor(situation);
    for (const [slot, button] of this.buttons) {
      const { code = '', label = '' } = wanted[slot] ?? {};
      if (button.dataset.code !== code) {
        // It now does something else, so a finger still on it must press again.
        for (const finger of this.fingers.values()) if (finger.code === button.dataset.code) this.letGo(finger);
        button.dataset.code = code;
        button.classList.toggle('unused', code === '');
      }
      if (button.textContent !== label) button.textContent = label;
    }
    options.forEach(({ label, on }, i) => {
      const button = this.optionButtons[i];
      if (button.textContent !== label(shown)) button.textContent = label(shown);
      if (on) button.setAttribute('aria-pressed', String(on(shown)));
    });
  }

  private touched(event: PointerEvent): void {
    const target = event.target as HTMLElement;
    if (target.closest('.corner, .list') || this.input.menuOpen) return;
    event.preventDefault();
    this.list.classList.remove('shown');
    const { clientX: x, clientY: y } = event;
    const code = target.closest<HTMLElement>('.actions button')?.dataset.code ?? null;
    const stickInUse = [...this.fingers.values()].some((finger) => finger.does === 'stick');
    const onStick = !code && !stickInUse && (x < window.innerWidth * 0.42) && (y > window.innerHeight * 0.4);
    this.fingers.set(event.pointerId, { does: onStick ? 'stick' : 'look', startX: x, startY: y, x, y, code });
    if (code) {
      this.input.press(code);
      this.input.hold(code, true);
      target.classList.add('held');
    }
    if (onStick) {
      // The stick moves to wherever the thumb comes down.
      const box = this.stick.getBoundingClientRect();
      this.stick.style.translate = `${x - box.left - box.width / 2}px ${y - box.top - box.height / 2}px`;
      this.stick.classList.add('held');
    }
  }

  private moved(event: PointerEvent): void {
    const finger = this.fingers.get(event.pointerId);
    if (!finger) return;
    const { clientX: x, clientY: y } = event;
    if (finger.does === 'stick') {
      const right = x - finger.startX;
      const down = y - finger.startY;
      this.input.stick = stickPush(right, down, stickReach);
      const share = Math.min(1, stickReach / Math.max(1, Math.hypot(right, down)));
      this.knob.style.translate = `${right * share}px ${down * share}px`;
    } else {
      const others = [...this.fingers.values()].filter((other) => (other !== finger) && (other.does === 'look') && !other.code);
      if ((others.length > 0) && !finger.code) {
        // Two fingers pinch, which moves the outside view nearer or further.
        const gap = (fromX: number, fromY: number): number => Math.hypot(fromX - others[0].x, fromY - others[0].y) + 1;
        this.input.zoom(gap(finger.x, finger.y) / gap(x, y));
      } else {
        this.input.look((finger.x - x) * lookSpeed, (finger.y - y) * lookSpeed);
      }
    }
    finger.x = x;
    finger.y = y;
  }

  private lifted(id: number): void {
    const finger = this.fingers.get(id);
    if (!finger) return;
    this.fingers.delete(id);
    this.letGo(finger);
    if (finger.does !== 'stick') return;
    this.input.stick = { forward: 0, strafe: 0 };
    this.stick.classList.remove('held');
    this.stick.style.translate = '';
    this.knob.style.translate = '';
  }

  private letGo(finger: Finger): void {
    if (finger.code === null) return;
    this.input.hold(finger.code, false);
    for (const button of this.buttons.values()) if (button.dataset.code === finger.code) button.classList.remove('held');
    finger.code = null;
  }
}
