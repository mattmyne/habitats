import { axialDistance, earthGravity } from './physics/rotatingFrame';
import { body } from './physics/player';
import { type BallLanding, type World } from './physics/world';

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found;
};

const direction = (value: number): string => (value >= 0 ? 'spinward' : 'antispinward');

/** What to say about a landing. A throw is only worth a message if the ball hits the player. */
export const describeLanding = (landing: BallLanding): string | null => {
  const { spinward, axial, dropped, hitPlayer } = landing;
  if (hitPlayer) {
    return dropped
      ? 'The ball drifted antispinward into you. Look along the axis to drop one clear.'
      : 'The ball came back and hit you.';
  }
  if (!dropped) return null;
  const parts: string[] = [];
  if (Math.abs(spinward) >= 0.05) parts.push(`${Math.abs(spinward).toFixed(2)} m ${direction(spinward)}`);
  if (Math.abs(axial) >= 0.05) parts.push(`${Math.abs(axial).toFixed(2)} m along the axis`);
  const reference = 'the point directly below';
  return parts.length > 0
    ? `Landed ${parts.join(' and ')} ${Math.abs(axial) < 0.05 ? 'of' : 'from'} ${reference}.`
    : `Landed within 5 cm of ${reference}.`;
};

export class Hud {
  private readonly weight = element('weight');
  private readonly gradient = element('gradient');
  private readonly speed = element('speed');
  private readonly height = element('height');
  private readonly sidewaysRow = element('sidewaysRow');
  private readonly sideways = element('sideways');
  private readonly message = element('message');
  private readonly prompt = element('prompt');
  private readonly status = element('status');
  private readonly aiming = element('aiming');
  private readonly throwSpeed = element('throwSpeed');
  private readonly insetFrame = element('insetFrame');
  private readonly insetLabel = element('insetLabel');
  private readonly crosshair = element('crosshair');
  private shownLoad = earthGravity;
  private messageTime = 0;

  say(text: string): void {
    this.message.textContent = text;
    this.message.classList.add('shown');
    this.messageTime = 6;
  }

  setMenu(open: boolean, started: boolean): void {
    element('menu').classList.toggle('hidden', !open);
    element('enter').textContent = started ? 'Continue' : 'Enter';
  }

  placeInset(rect: { left: number; top: number; width: number; height: number }, outsideIsMain: boolean): void {
    const { style } = this.insetFrame;
    style.left = `${rect.left}px`;
    style.top = `${rect.top}px`;
    style.width = `${rect.width}px`;
    style.height = `${rect.height}px`;
    this.insetLabel.textContent = outsideIsMain ? 'Inside, turning with you' : 'Outside, not turning';
    this.crosshair.style.display = outsideIsMain ? 'none' : '';
  }

  update(world: World, dt: number, extra: {
    status: string; aim: 'none' | 'throw' | 'drop'; throwSpeed: number;
  }): void {
    const { player, spec } = world;
    const load = player.load.vertical;
    this.shownLoad += (load - this.shownLoad) * Math.min(1, dt * 12);
    const shown = Math.abs(this.shownLoad / earthGravity);
    this.weight.textContent = shown.toFixed(2);

    const r = player.radius;
    const feet = axialDistance(player.feet);
    const head = Math.max(0, feet - body.height);
    if (player.mode === 'ground') {
      // Walking spinward adds to the turning rate; every part of the body shares that rate.
      const rate = spec.spinRate + player.spinwardFloorSpeed / feet;
      const inG = (radius: number): string => ((rate * rate * radius) / earthGravity).toFixed(2);
      this.gradient.textContent = `${inG(feet)} / ${inG(head)} g`;
    } else if (player.mode === 'ladder') {
      const inG = (radius: number): string => ((spec.spinRate ** 2 * radius) / earthGravity).toFixed(2);
      this.gradient.textContent = `${inG(feet)} / ${inG(Math.abs(r - (body.height - body.centreHeight)))} g`;
    } else {
      this.gradient.textContent = 'in free fall';
    }

    const spinward = player.spinwardFloorSpeed;
    const total = Math.hypot(spinward, player.velocity.z, player.mode === 'ground' ? 0
      : (player.velocity.x * player.position.x + player.velocity.y * player.position.y) / Math.max(r, 0.01));
    this.speed.textContent = total < 0.05 ? 'still'
      : Math.abs(spinward) > 0.5 * total ? `${total.toFixed(1)} m/s ${direction(spinward)}`
        : `${total.toFixed(1)} m/s`;
    this.height.textContent = `${Math.max(0, spec.radius - r - body.centreHeight).toFixed(1)} m`;

    const push = player.load.spinward;
    this.sidewaysRow.style.visibility = Math.abs(push) > 0.05 ? 'visible' : 'hidden';
    this.sideways.textContent = `${Math.abs(push / earthGravity).toFixed(2)} g ${direction(push)}`;

    this.prompt.textContent = player.mode === 'ladder'
      ? 'W / S to climb, E to let go, Space to push off'
      : player.nearLadder() ? 'E to hold the ladder' : '';
    this.status.textContent = extra.status;
    this.aiming.classList.toggle('shown', extra.aim !== 'none');
    this.throwSpeed.textContent = extra.aim === 'drop' ? 'Drop' : `Throw at ${extra.throwSpeed.toFixed(0)} m/s`;

    this.messageTime -= dt;
    if (this.messageTime <= 0) this.message.classList.remove('shown');
  }
}
