import { AirspeedGauge } from './airspeedGauge';
import { ClimbGauge, hardLanding } from './climbGauge';
import { Compass } from './compass';
import { axialDistance, earthGravity } from './physics/rotatingFrame';
import { body, caughtUp, type Collision, type Touchdown } from './physics/player';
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

/** An ordinary jump stays below this many metres, and is not worth a message. */
const longFlight = 2;
/** Collisions slower than this, in m/s, are ignored: it is faster than a walk but slower than a run. */
export const hardCollision = 3;

/** The nearest of the four directions to a bearing in radians to the right of straight ahead. */
const bodyDirection = (bearing: number): string => {
  const quarterTurns = Math.round(bearing / (Math.PI / 2));
  if (quarterTurns === 0) return 'forwards';
  if (quarterTurns === 1) return 'to your right';
  if (quarterTurns === -1) return 'to your left';
  return 'backwards';
};

/**
 * What to say about the player landing: what they would feel. Only the downward speed makes a landing hard,
 * because the legs must stop it at once. Speed over the floor is felt only as far as the legs do not match it.
 * `gait` is what the legs are doing if they are moving, such as "running".
 */
export const describeTouchdown = (touchdown: Touchdown, gait: string): string | null => {
  const { down, sideways, slide, running, bearing, onGlider, fromHeight } = touchdown;
  const hard = down > hardLanding;
  if (!hard && !onGlider && (fromHeight < longFlight)) return null;
  let across = '';
  if (running) {
    if (slide > caughtUp) across = ` ${hard ? 'and' : 'but'} ${slide.toFixed(1)} m/s faster than your ${gait}`;
  } else if (sideways >= 0.05) {
    across = ` and ${sideways.toFixed(1)} m/s ${bodyDirection(bearing)}`;
  }
  return `${hard ? 'Hard' : 'Soft'} landing: ${down.toFixed(1)} m/s down${across}.`;
};

export const describeCollision = ({ what, speed }: Collision): string | null => {
  if (speed < hardCollision) return null;
  const named = what === 'person' ? 'someone' : `${what === 'end wall' ? 'an' : 'a'} ${what}`;
  return `Collision: you hit ${named} at ${speed.toFixed(1)} m/s.`;
};

export class Hud {
  private readonly weight = element('weight');
  private readonly gradient = element('gradient');
  private readonly speed = element('speed');
  private readonly height = element('height');
  private readonly habitat = element('habitat');
  private readonly flightRows = element('flight');
  private readonly airspeed = element('airspeed');
  private readonly sinkingLabel = element('sinkingLabel');
  private readonly sinking = element('sinking');
  private readonly airspeedGauge = new AirspeedGauge(element('airspeedGauge'));
  private readonly climbGauge = new ClimbGauge(element('climbGauge'));
  private readonly bank = element('bank');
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
  private readonly compassFrame = element('compass');
  private readonly compass = new Compass(element('compassStrip'));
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

  /** `rect` is null when there is no inset. */
  placeInset(rect: { left: number; top: number; width: number; height: number } | null, outsideIsMain: boolean): void {
    const { style } = this.insetFrame;
    style.display = rect ? '' : 'none';
    if (rect) {
      style.left = `${rect.left}px`;
      style.top = `${rect.top}px`;
      style.width = `${rect.width}px`;
      style.height = `${rect.height}px`;
    }
    this.insetLabel.textContent = outsideIsMain ? 'Inside, turning with you' : 'Outside, not turning';
    this.crosshair.style.display = outsideIsMain ? 'none' : '';
    this.compassFrame.style.display = outsideIsMain ? 'none' : '';
  }

  update(world: World, dt: number, extra: {
    status: string; aim: 'none' | 'throw' | 'drop'; throwSpeed: number; touch: boolean;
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
      this.gradient.textContent = player.gliding ? 'carried by the glider' : 'in free fall';
    }

    const spinward = player.spinwardFloorSpeed;
    const total = Math.hypot(spinward, player.velocity.z, player.mode === 'ground' ? 0
      : (player.velocity.x * player.position.x + player.velocity.y * player.position.y) / Math.max(r, 0.01));
    this.speed.textContent = total < 0.05 ? 'still'
      : Math.abs(spinward) > 0.5 * total ? `${total.toFixed(1)} m/s ${direction(spinward)}`
        : `${total.toFixed(1)} m/s`;
    this.height.textContent = `${Math.max(0, spec.radius - r - body.centreHeight).toFixed(1)} m`;

    this.habitat.textContent = `${Number(spec.radius.toFixed(1))} m, ${((spec.spinRate * 30) / Math.PI).toFixed(1)} rpm`;

    this.compass.update(player);

    const { flight } = player;
    this.flightRows.style.display = flight ? '' : 'none';
    this.airspeedGauge.update(flight, dt);
    this.climbGauge.update(flight ? -flight.sinking : null, dt);
    if (flight) {
      this.airspeed.textContent = `${flight.airspeed.toFixed(1)} m/s`;
      this.sinkingLabel.textContent = flight.sinking >= 0 ? 'Sinking' : 'Climbing';
      this.sinking.textContent = `${Math.abs(flight.sinking).toFixed(1)} m/s`;
      const degrees = Math.round((flight.bank * 180) / Math.PI);
      this.bank.textContent = degrees === 0 ? 'level' : `${Math.abs(degrees)}° ${degrees > 0 ? 'right' : 'left'}`;
    }

    const push = player.load.spinward;
    this.sidewaysRow.style.visibility = Math.abs(push) > 0.05 ? 'visible' : 'hidden';
    this.sideways.textContent = `${Math.abs(push / earthGravity).toFixed(2)} g ${direction(push)}`;

    // The touch buttons say what they do, so only flying needs explaining there.
    const { touch } = extra;
    const prompts: string[] = [];
    if (!touch && (player.mode === 'ladder')) prompts.push('W / S to climb, E to let go, Space to push off');
    else if (!touch && player.nearLadder()) prompts.push('E to hold the ladder');
    // An ordinary jump does not reach 2 m, so this shows only when there is time to use it.
    const height = spec.radius - r - body.centreHeight;
    if (!touch && (player.mode === 'air') && !player.gliding && (height > 2)) prompts.push('H to open the glider');
    if (flight?.stalled) prompts.push(touch ? 'Stalling: push the stick forwards' : 'Stalling: W to lower the nose');
    else if (flight && (r < spec.radius * 0.4)) {
      prompts.push(`${touch ? 'Push the stick forwards' : 'Hold W'} to dive: there is little weight here to bring you down`);
    }
    else if (flight && (height < 8)) prompts.push(`${touch ? 'Pull the stick back' : 'Hold S'} just above the floor to slow down and land`);
    this.prompt.textContent = prompts.join('  ·  ');
    this.status.textContent = extra.status;
    this.aiming.classList.toggle('shown', extra.aim !== 'none');
    this.throwSpeed.textContent = extra.aim === 'drop' ? 'Drop' : `Throw at ${extra.throwSpeed.toFixed(0)} m/s`;

    this.messageTime -= dt;
    if (this.messageTime <= 0) this.message.classList.remove('shown');
  }
}
