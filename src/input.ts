/** Keyboard and mouse. Falls back to dragging if the browser refuses to capture the mouse. */
export type Aim = 'none' | 'throw' | 'drop';

export class Input {
  readonly held = new Set<string>();
  menuOpen = true;
  /** False when the browser refused to capture the mouse, so dragging turns the view instead. */
  captured = true;
  private entering = false;
  private hasCaptured = false;
  private pressed = new Set<string>();
  private yaw = 0;
  private pitch = 0;
  private wheel = 0;
  private dragging = false;
  private mouseThrow = false;
  private mouseDrop = false;

  constructor(private readonly surface: HTMLElement, private readonly onMenu: (open: boolean) => void) {
    window.addEventListener('keydown', (event) => {
      if (this.menuOpen) return;
      if (event.code === 'Escape') this.setMenu(true);
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
      if (!event.repeat) this.pressed.add(event.code);
      this.held.add(event.code);
    });
    window.addEventListener('keyup', (event) => this.held.delete(event.code));
    window.addEventListener('blur', () => this.releaseAll());
    surface.addEventListener('contextmenu', (event) => event.preventDefault());
    surface.addEventListener('mousedown', (event) => {
      if (this.menuOpen) return;
      if (!this.captured && (event.button === 0)) this.dragging = true;
      else if (event.button === 0) this.mouseThrow = true;
      if (event.button === 2) this.mouseDrop = true;
    });
    window.addEventListener('mouseup', (event) => {
      if (event.button === 0) {
        this.mouseThrow = false;
        this.dragging = false;
      }
      if (event.button === 2) this.mouseDrop = false;
    });
    window.addEventListener('mousemove', (event) => {
      if (this.menuOpen || (this.captured ? !document.pointerLockElement : !this.dragging)) return;
      this.yaw -= event.movementX * 0.0022;
      this.pitch -= event.movementY * 0.0022;
    });
    surface.addEventListener('wheel', (event) => { this.wheel += Math.sign(event.deltaY); }, { passive: true });
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.captured && !this.menuOpen) this.setMenu(true);
    });
  }

  async enter(): Promise<void> {
    if (this.entering) return;
    this.entering = true;
    try {
      await this.capture();
      this.captured = true;
      this.hasCaptured = true;
    } catch {
      this.captured = false;
    }
    this.entering = false;
    this.setMenu(false);
  }

  private async capture(): Promise<void> {
    try {
      await this.surface.requestPointerLock();
    } catch (error) {
      // Chrome refuses for about a second after Esc, so if it has worked before, try once more.
      if (!this.hasCaptured) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1300));
      await this.surface.requestPointerLock();
    }
  }

  get aim(): Aim {
    if (this.mouseThrow || this.held.has('KeyG')) return 'throw';
    if (this.mouseDrop || this.held.has('KeyQ')) return 'drop';
    return 'none';
  }

  axis(positive: string[], negative: string[]): number {
    const any = (codes: string[]): number => (codes.some((code) => this.held.has(code)) ? 1 : 0);
    return any(positive) - any(negative);
  }

  /** True once for each press. */
  take(code: string): boolean {
    return this.pressed.delete(code);
  }

  takeLook(): { yaw: number; pitch: number; wheel: number } {
    const look = { yaw: this.yaw, pitch: this.pitch, wheel: this.wheel };
    this.yaw = 0;
    this.pitch = 0;
    this.wheel = 0;
    return look;
  }

  endFrame(): void {
    this.pressed.clear();
  }

  private releaseAll(): void {
    this.held.clear();
    this.pressed.clear();
    this.mouseThrow = false;
    this.mouseDrop = false;
    this.dragging = false;
  }

  private setMenu(open: boolean): void {
    this.menuOpen = open;
    this.releaseAll();
    if (open && document.pointerLockElement) document.exitPointerLock();
    this.onMenu(open);
  }
}
