/** Checks that the browser can run the simulator, then loads it. */
const enter = document.getElementById('enter') as HTMLButtonElement;
const notice = document.getElementById('notice')!;

const giveUp = (reason: string): void => {
  notice.textContent = reason;
  enter.hidden = true;
};

const start = async (): Promise<void> => {
  if (!document.createElement('canvas').getContext('webgl2')) {
    giveUp('This browser cannot show 3D graphics (WebGL 2). Try another browser, or turn on hardware acceleration in its settings.');
    return;
  }
  if (!window.matchMedia('(any-pointer: fine)').matches) {
    notice.textContent = 'You need a keyboard and mouse to move about, so this does not work on a phone or tablet.';
  }
  try {
    await import('./main');
  } catch (error) {
    console.error(error);
    giveUp('The simulator could not start. Reload the page to try again.');
    return;
  }
  enter.textContent = 'Enter';
  enter.disabled = false;
};
void start();
