/** Set on the page while the player is using touch. It also selects the layout in the style sheet. */
const className = 'touch';

export const usingTouch = (): boolean => document.body.classList.contains(className);

/** Whether touch is the main way to use this device, as on phones and tablets. */
export const isTouchDevice = (): boolean => window.matchMedia('(pointer: coarse)').matches;

/** Starts from what the device mainly uses, then follows whichever of touch and mouse was used last. */
export const watchForTouch = (): void => {
  document.body.classList.toggle(className, isTouchDevice());
  window.addEventListener('pointerdown', (event) => {
    const touch = event.pointerType === 'touch';
    if (touch === usingTouch()) return;
    document.body.classList.toggle(className, touch);
    // The picture is drawn at a different size for touch.
    window.dispatchEvent(new Event('resize'));
  }, { capture: true });
};
