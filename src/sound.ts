/** Wind, footsteps, landings and collisions. All of it is made from noise and plain tones as it plays, so there are no sound files. */
import type { Zones } from './layout';
import type { Collision } from './physics/player';

export type Surface = 'grass' | 'track' | 'metal';

/** What the floor is made of at this position along the axis. */
export const surfaceAt = (zones: Zones, z: number): Surface => {
  const within = (zone: { from: number; to: number } | null): boolean =>
    (zone !== null) && (z >= zone.from) && (z < zone.to);
  if (within(zones.garden) || within(zones.meadow)) return 'grass';
  return within(zones.track) ? 'track' : 'metal';
};

/** Airspeeds in m/s: below the first there is no sound, and above the second it gets no louder. */
const quietAir = 1.5;
const loudestAir = 30;

/** Loudness of the wind, from 0 to 1. */
export const windLoudness = (airspeed: number): number =>
  Math.min(1, Math.max(0, (airspeed - quietAir) / (loudestAir - quietAir)));

/** Loudness of a footstep, from 0 to 1. It follows weight, and running lands harder than walking. */
export const stepLoudness = (speed: number, weight: number): number =>
  Math.min(1, 0.21 * Math.sqrt(Math.max(0, weight)) * (0.8 + Math.min(speed, 10) * 0.12));

/** Slower knocks than this, in m/s, make no sound. */
const leastKnock = 0.5;

/**
 * Loudness of a landing or collision. A jump on the spot lands at 3 m/s. It stops short of 1, to leave room
 * for the wind, which is at its loudest just before a hard landing.
 */
export const knockLoudness = (speed: number): number =>
  speed < leastKnock ? 0 : 0.8 * Math.min(1, speed / 10);

/** Loudness of feet scraping along, from 0 to 1. Without weight they hardly touch the floor. */
export const scrapeLoudness = (slip: number, weight: number): number =>
  0.5 * Math.min(1, Math.max(0, slip) / 15) ** 0.6 * Math.min(1, Math.sqrt(Math.max(0, weight)));

/** What something the player hits sounds like, of the surfaces here. */
export const materialOf = (what: Collision['what']): Surface => {
  if ((what === 'end wall') || (what === 'light tube')) return 'metal';
  return what === 'person' ? 'grass' : 'track';
};

/** A few seconds of white noise, which repeats without a join that can be heard. */
const makeNoise = (context: BaseAudioContext): AudioBuffer => {
  const buffer = context.createBuffer(1, context.sampleRate * 4, context.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  return buffer;
};

const filter = (context: BaseAudioContext, type: BiquadFilterType, frequency: number, q = 0.7): BiquadFilterNode =>
  new BiquadFilterNode(context, { type, frequency, Q: q });

/** A steady rush of air that gets louder and higher with speed, and comes and goes a little. */
export class Wind {
  private readonly rush: BiquadFilterNode;
  private readonly hiss: BiquadFilterNode;
  private readonly volume: GainNode;

  constructor(private readonly context: BaseAudioContext, noise: AudioBuffer, out: AudioNode) {
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    this.rush = filter(context, 'lowpass', 200);
    this.hiss = filter(context, 'bandpass', 600, 1.2);
    const hissVolume = new GainNode(context, { gain: 0.35 });
    const gusts = new GainNode(context, { gain: 1 });
    this.volume = new GainNode(context, { gain: 0 });
    for (const [frequency, gain] of [[0.23, 0.12], [0.61, 0.08]]) {
      const swing = new OscillatorNode(context, { frequency });
      swing.connect(new GainNode(context, { gain })).connect(gusts.gain);
      swing.start();
    }
    source.connect(this.rush).connect(gusts);
    source.connect(this.hiss).connect(hissVolume).connect(gusts);
    gusts.connect(this.volume).connect(out);
    source.start();
  }

  setAirspeed(airspeed: number): void {
    const now = this.context.currentTime;
    const loudness = windLoudness(airspeed);
    this.volume.gain.setTargetAtTime(loudness, now, 0.08);
    this.rush.frequency.setTargetAtTime(180 + 30 * Math.min(airspeed, loudestAir), now, 0.08);
    this.hiss.frequency.setTargetAtTime(400 + 55 * Math.min(airspeed, loudestAir), now, 0.08);
  }
}

/**
 * A short burst of filtered noise, with the filter and length that make it sound like each surface.
 * `attack` is how many seconds it takes to reach its loudest. Grass gives way, so it is dull and starts softly.
 */
const scuffs = {
  grass: { type: 'lowpass', frequency: 420, q: 0.5, seconds: 0.14, gain: 1.3, attack: 0.018 },
  track: { type: 'lowpass', frequency: 900, q: 0.7, seconds: 0.07, gain: 0.7, attack: 0.004 },
  metal: { type: 'bandpass', frequency: 1500, q: 0.8, seconds: 0.05, gain: 0.6, attack: 0.004 },
} as const;
/** The thud of the heel: a tone that falls as it fades, not so low that small speakers lose it. */
const thuds = { grass: 0.3, track: 0.75, metal: 0.6 } as const;
/** Metal plates also ring a little, at notes that do not make a chord. */
const ringing = [310, 745, 1190];

/** No two knocks are quite alike. */
const vary = (amount: number): number => 1 + (Math.random() * 2 - 1) * amount;

/** Somewhere to play a sound that starts at `when`, in the context's time, and dies away. */
const fading = (out: AudioNode, loudest: number, attack: number, seconds: number, when: number): GainNode => {
  const node = new GainNode(out.context, { gain: 0 });
  node.gain.setValueAtTime(0, when);
  node.gain.linearRampToValueAtTime(loudest, when + attack);
  node.gain.exponentialRampToValueAtTime(0.0005, when + seconds);
  node.connect(out);
  return node;
};

/** A tone that slides from one pitch to another as it dies away. */
const playTone = (
  out: AudioNode, from: number, to: number, loudest: number, attack: number, seconds: number, when: number,
): void => {
  const oscillator = new OscillatorNode(out.context, { frequency: from });
  oscillator.frequency.setValueAtTime(from, when);
  oscillator.frequency.exponentialRampToValueAtTime(to, when + seconds);
  oscillator.connect(fading(out, loudest, attack, seconds, when));
  oscillator.start(when);
  oscillator.stop(when + seconds + 0.02);
};

/** The surface's own burst of noise, with its pitch and length multiplied by these. */
const playScuff = (
  out: AudioNode, noise: AudioBuffer, surface: Surface, pitch: number, stretch: number, when: number,
): void => {
  const { type, frequency, q, seconds, gain, attack } = scuffs[surface];
  const source = new AudioBufferSourceNode(out.context, { buffer: noise });
  source.connect(filter(out.context, type, frequency * pitch * vary(0.15), q))
    .connect(fading(out, gain, attack, seconds * stretch, when));
  source.start(when, Math.random() * 3, seconds * stretch + 0.02);
};

/** Plays one footstep. `side` is -1 for the left foot and 1 for the right. */
export const playStep = (
  context: BaseAudioContext, noise: AudioBuffer, out: AudioNode,
  surface: Surface, loudness: number, side: number, when: number,
): void => {
  const pan = new StereoPannerNode(context, { pan: side * 0.15 });
  const volume = new GainNode(context, { gain: loudness * vary(0.15) });
  volume.connect(pan).connect(out);
  const { attack } = scuffs[surface];
  const pitch = vary(0.08);
  playScuff(volume, noise, surface, 1, 1, when);
  playTone(volume, 190 * pitch, 85 * pitch, thuds[surface], attack, 0.11, when);
  if (surface !== 'metal') return;
  for (const note of ringing) playTone(volume, note * pitch, note * pitch, 0.06, attack, 0.16, when);
};

/** Plays the thump of a whole body landing on, or running into, something. It is lower and longer than a step. */
export const playThump = (
  context: BaseAudioContext, noise: AudioBuffer, out: AudioNode, surface: Surface, loudness: number, when: number,
): void => {
  const volume = new GainNode(context, { gain: loudness });
  volume.connect(out);
  const { attack } = scuffs[surface];
  const pitch = vary(0.06);
  playScuff(volume, noise, surface, 0.6, 2, when);
  playTone(volume, 150 * pitch, 55 * pitch, 0.6, attack, 0.28, when);
  if (surface !== 'metal') return;
  for (const note of ringing) playTone(volume, note * 0.6 * pitch, note * 0.6 * pitch, 0.05, attack, 0.5, when);
};

/** The pitch of feet scraping along each surface, in Hz, and how loud it is. */
const scrapes = { grass: [500, 0.9], track: [900, 0.8], metal: [1500, 0.6] } as const;

/** Feet sliding over the floor, for as long as they slip. */
export class Scrape {
  private readonly tone: BiquadFilterNode;
  private readonly volume: GainNode;

  constructor(private readonly context: BaseAudioContext, noise: AudioBuffer, out: AudioNode) {
    const source = new AudioBufferSourceNode(context, { buffer: noise, loop: true });
    this.tone = filter(context, 'bandpass', 900, 0.8);
    this.volume = new GainNode(context, { gain: 0 });
    source.connect(this.tone).connect(this.volume).connect(out);
    source.start();
  }

  /** `slip` in m/s, and `weight` compared with standing on Earth. */
  set(surface: Surface, slip: number, weight: number): void {
    const now = this.context.currentTime;
    const [pitch, gain] = scrapes[surface];
    this.volume.gain.setTargetAtTime(gain * scrapeLoudness(slip, weight), now, 0.04);
    this.tone.frequency.setTargetAtTime(pitch * (0.7 + 0.03 * Math.min(slip, 20)), now, 0.04);
  }
}

/** What the sound needs to know about the player in each frame. */
export interface Heard {
  readonly airspeed: number;
  readonly surface: Surface;
  readonly slip: number;
  readonly weight: number;
}

/** What the player hears. Browsers allow no sound until the player has clicked, so `start` must follow a click. */
export class Sound {
  on = true;
  private context: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  private output: GainNode | null = null;
  private wind: Wind | null = null;
  private scrape: Scrape | null = null;
  private side = 1;

  constructor() {
    // The picture stops while the page is hidden, so the wind would otherwise carry on as it was.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.context?.suspend();
      else void this.context?.resume();
    });
  }

  start(): void {
    try {
      if (!this.context) {
        this.context = new AudioContext();
        this.noise = makeNoise(this.context);
        this.output = new GainNode(this.context, { gain: 0 });
        this.output.connect(this.context.destination);
        this.wind = new Wind(this.context, this.noise, this.output);
        this.scrape = new Scrape(this.context, this.noise, this.output);
      }
      // A refusal leaves the simulator silent, and it works without.
      this.context.resume().catch(() => {});
    } catch {
      this.context = null;
    }
  }

  /** Call for every frame, whether or not anything is moving. */
  update({ airspeed, surface, slip, weight }: Heard, paused: boolean): void {
    if (!this.context) return;
    this.output?.gain.setTargetAtTime((this.on && !paused) ? 1 : 0, this.context.currentTime, 0.05);
    this.wind?.setAirspeed(airspeed);
    this.scrape?.set(surface, slip, weight);
  }

  step(surface: Surface, speed: number, weight: number): void {
    this.side = -this.side;
    this.play((context, noise, out) => {
      playStep(context, noise, out, surface, stepLoudness(speed, weight), this.side, context.currentTime);
    });
  }

  /** A landing or collision at this speed, in m/s. */
  knock(surface: Surface, speed: number): void {
    const loudness = knockLoudness(speed);
    if (loudness === 0) return;
    this.play((context, noise, out) => playThump(context, noise, out, surface, loudness, context.currentTime));
  }

  private play(make: (context: AudioContext, noise: AudioBuffer, out: AudioNode) => void): void {
    // If the sound is not running, these would pile up and all play at once when it starts.
    if (!this.context || !this.noise || !this.output || !this.on || (this.context.state !== 'running')) return;
    make(this.context, this.noise, this.output);
  }
}
