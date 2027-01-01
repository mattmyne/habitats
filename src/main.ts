import * as THREE from 'three';
import { defaultSettings, makeLayout, type HabitatSettings } from './layout';
import { ballTypes, predictFlight, type Ball } from './physics/ball';
import { axialDistance, earthGravity } from './physics/rotatingFrame';
import { body, type PlayerInput } from './physics/player';
import {
  add, addScaled, cross, dot, length, normalise, scale, sub, zero, type Vec3,
} from './physics/vec3';
import { World } from './physics/world';
import { hardLanding } from './climbGauge';
import { Hud, describeCollision, describeLanding, describeTouchdown, hardCollision } from './hud';
import { Input, wheelStep, type Aim } from './input';
import { SettingsPanel } from './settingsPanel';
import { Shake, shakeSize } from './shake';
import { materialOf, Sound, surfaceAt, type Surface } from './sound';
import { Stride, type Walking } from './stride';
import { nextPace, TouchControls } from './touchControls';
import { isTouchDevice, usingTouch } from './touchMode';
import { BallMarkers, type MarkedBall, type Rect } from './view/ballMarkers';
import { GliderModel } from './view/gliderModel';
import { PathLine } from './view/pathLine';
import { buildSky } from './view/sky';
import { buildStation, disposeStation } from './view/station';

const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.autoClear = false;

// The habitat is drawn standing still, and everything outside turns the other way round it. It looks the
// same. But shadows are worked out on a grid that cannot turn, so their edges would creep if the habitat did.
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x020306);
/** Everything that does not turn with the habitat: the sky, and the outside view. */
const space = new THREE.Group();
space.add(buildSky());
scene.add(space, new THREE.AmbientLight(0xdfe8f2, 0.85));
const gliderModel = new GliderModel();
scene.add(gliderModel.object);

const insideCamera = new THREE.PerspectiveCamera(78, 1, 0.1, 20000);
scene.add(insideCamera);
const outsideCamera = new THREE.PerspectiveCamera(30, 1, 1, 20000);
space.add(outsideCamera);
/** Compared with the radius of the habitat. */
let outsideDistance = 5.6;

// These are replaced when the radius or spin is changed.
let layout = makeLayout(defaultSettings);
let station = buildStation(layout);
scene.add(station.group);
let world = new World(layout.habitat, layout.surroundings);
world.player.placeOnFloor(layout.startPlace.angle, layout.startPlace.z);

const hud = new Hud();
let started = false;
const input = new Input(canvas, (open) => {
  if (!open && !started) started = true;
  hud.setMenu(open, started);
  if (!open && !input.captured) {
    hud.say('This browser will not capture the mouse. Drag to look round, and hold G to throw.');
  }
});
const touchControls = new TouchControls(document.getElementById('touch')!, input);

/** Hides the browser's bars and turns the picture sideways, where the phone allows it. */
const fillScreen = async (): Promise<void> => {
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as unknown as { lock(way: string): Promise<void> }).lock('landscape');
  } catch {
    // Some browsers refuse either, and the simulator works without.
  }
};
const sound = new Sound();
document.getElementById('enter')!.addEventListener('click', () => {
  sound.start();
  if (usingTouch() && isTouchDevice() && !document.fullscreenElement) void fillScreen();
  void input.enter(usingTouch());
});

// --- Balls and the lines that show their paths ---

const stripeTexture = (() => {
  const stripe = document.createElement('canvas');
  stripe.width = 64;
  stripe.height = 32;
  const g = stripe.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, 64, 32);
  g.fillStyle = '#444';
  g.fillRect(0, 14, 64, 3);
  g.fillRect(0, 0, 3, 32);
  g.fillRect(32, 0, 3, 32);
  const texture = new THREE.CanvasTexture(stripe);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
})();
const ballLooks = new Map(ballTypes.map((type) => [type, {
  geometry: new THREE.SphereGeometry(type.radius, 28, 18),
  material: new THREE.MeshStandardMaterial({
    color: type.colour, map: stripeTexture,
    roughness: type.name === 'Steel ball' ? 0.25 : 0.7, metalness: type.name === 'Steel ball' ? 0.6 : 0,
  }),
}]));

/** Paths as seen from inside, turning with the habitat, and from outside, not turning. */
const insideColour = 0xf2b33d;
const outsideColour = 0x2e9bff;
/** The same paths while the ball is on the floor. */
const insideGroundColour = 0xd4148e;
const outsideGroundColour = 0x7a2be0;
/** Metres between ball and floor below which it counts as on the floor. */
const groundTolerance = 0.05;
/** Enough for a ball that rolls for more than a minute. */
const maxTrackSegments = 8000;
let tracksOn = true;

const ballMeshes = new Map<Ball, THREE.Mesh>();

/** The track of the last ball released, both as the habitat sees it and as an outside observer does. */
const hereTrack = new PathLine(maxTrackSegments, {
  colour: insideColour, groundColour: insideGroundColour, width: 3, opacity: 0.85,
});
const outsideTrack = new PathLine(maxTrackSegments, {
  colour: outsideColour, groundColour: outsideGroundColour, width: 3,
});
scene.add(hereTrack.object);
space.add(outsideTrack.object);
/** The ball being tracked, until it stops. */
let trackedBall: Ball | null = null;

const startTrack = (ball: Ball | null): void => {
  hereTrack.clear();
  outsideTrack.clear();
  trackedBall = ball;
};
const recordTrack = (): void => {
  if (!trackedBall) return;
  const { position, type } = trackedBall;
  const { radius } = layout.habitat;
  const onGround = radius - axialDistance(position) - type.radius < groundTolerance;
  hereTrack.extend(position, 0.03, onGround);
  // Seen from outside, balls travel further in larger habitats, so the points are further apart.
  outsideTrack.extend(world.toOutside(position), radius / 100, onGround);
  if (trackedBall.asleep) trackedBall = null;
};
const showBalls = (): void => {
  for (const [ball, ballMesh] of ballMeshes) {
    if (world.balls.includes(ball)) continue;
    ballMesh.removeFromParent();
    ballMeshes.delete(ball);
  }
  for (const ball of world.balls) {
    let ballMesh = ballMeshes.get(ball);
    if (!ballMesh) {
      const look = ballLooks.get(ball.type)!;
      ballMesh = new THREE.Mesh(look.geometry, look.material);
      ballMesh.castShadow = true;
      ballMesh.receiveShadow = true;
      scene.add(ballMesh);
      ballMeshes.set(ball, ballMesh);
    }
    ballMesh.position.copy(ball.position);
    ballMesh.quaternion.copy(ball.orientation);
  }
};

// Cross-hairs over the balls, which are hard to see from more than a few metres away.
const markers = new BallMarkers(document.getElementById('markers') as HTMLCanvasElement);
let markersOn = true;

const markBalls = (outside: boolean, rect: Rect, small: boolean): void => {
  markers.clear(rect);
  if (!markersOn) return;
  const camera = outside ? outsideCamera : insideCamera;
  const latest = world.balls[world.balls.length - 1];
  // The inset is too small to mark every ball in it.
  const marked = (small && latest) ? [latest] : world.balls;
  markers.draw(marked.map((ball): MarkedBall => ({
    seen: new THREE.Vector3().copy(ball.position).applyMatrix4(camera.matrixWorldInverse),
    radius: ball.type.radius,
    colour: ball.type.colour,
    moving: !ball.asleep,
    latest: ball === latest,
    label: `${length(sub(ball.position, world.player.eye)).toFixed(1)} m`,
  })), THREE.MathUtils.degToRad(camera.fov), rect, small, outside ? outsideColour : insideColour);
};

const predictedLine = new PathLine(720, { colour: insideColour, width: 4 });
scene.add(predictedLine.object);

// --- Controls ---

const paces = [
  { name: 'Walk', gait: 'walking', speed: 1.5 },
  { name: 'Run', gait: 'running', speed: 5 },
  { name: 'Sprint', gait: 'sprinting', speed: 10 },
];
let pace = 0;
let ballIndex = 0;
let slow = false;
let outsideIsMain = false;
let aimingFor: Aim = 'none';
let aimTime = 0;

const throwSpeed = (): number => (aimingFor === 'drop' ? 0 : Math.min(18, 3 + aimTime * 9));

/** The chosen pace, or the next one up while Shift is held. */
const paceNow = (): (typeof paces)[number] => {
  const faster = input.held.has('ShiftLeft') || input.held.has('ShiftRight');
  return paces[Math.min(paces.length - 1, pace + (faster ? 1 : 0))];
};

const readControls = (dt: number): PlayerInput => {
  const { player } = world;
  const look = input.takeLook();
  player.turn(look.yaw, look.pitch);
  if (outsideIsMain && look.wheel) {
    outsideDistance = Math.min(14, Math.max(3.5, outsideDistance * wheelStep ** look.wheel));
  }
  for (let i = 0; i < paces.length; i++) if (input.take(`Digit${i + 1}`)) pace = i;
  if (input.take(nextPace)) pace = (pace + 1) % paces.length;
  if (input.take('KeyB')) ballIndex = (ballIndex + 1) % ballTypes.length;
  if (input.take('KeyV')) outsideIsMain = !outsideIsMain;
  if (input.take('KeyT')) slow = !slow;
  if (input.take('KeyM')) markersOn = !markersOn;
  if (input.take('KeyP')) tracksOn = !tracksOn;
  if (input.take('KeyN')) {
    sound.on = !sound.on;
    hud.say(sound.on ? 'Sound on.' : 'Sound off.');
  }
  if (input.take('KeyJ')) {
    headBobOn = !headBobOn;
    hud.say(headBobOn ? 'Head bob on.' : 'Head bob off.');
  }
  if (input.take('KeyC')) {
    world.balls.length = 0;
    startTrack(null);
  }
  if (input.take('KeyR')) {
    player.placeOnFloor(layout.startPlace.angle, layout.startPlace.z);
    lastEye = null;
  }

  const aim = input.aim;
  if (aim !== 'none') {
    aimTime = aim === aimingFor ? aimTime + dt : 0;
    aimingFor = aim;
  } else if (aimingFor !== 'none') {
    // Opening the menu cancels a throw; letting go of the button makes it.
    if (!input.menuOpen) startTrack(world.release(ballTypes[ballIndex], throwSpeed()));
    aimingFor = 'none';
    aimTime = 0;
  }

  const gliderPressed = input.take('KeyH');
  if (gliderPressed && (player.mode !== 'air')) {
    hud.say('The glider opens only in the air. Press L to go to the top of the ladder, then Space to push off.');
  }
  if (input.take('KeyL')) {
    player.goToLadderTop();
    lastEye = null;
  }

  return {
    forward: input.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']) || input.stick.forward,
    strafe: input.axis(['KeyD', 'ArrowRight'], ['KeyA', 'ArrowLeft']) || input.stick.strafe,
    speed: paceNow().speed,
    jump: input.take('Space'),
    grab: input.take('KeyE'),
    jet: input.held.has('KeyF'),
    glider: gliderPressed,
  };
};

const showPrediction = (): void => {
  if (aimingFor === 'none') {
    predictedLine.clear();
    return;
  }
  const type = ballTypes[ballIndex];
  const hand = world.hand(aimingFor === 'drop');
  const velocity = add(hand.velocity, scale(world.player.look, throwSpeed()));
  predictedLine.setPoints(predictFlight(layout.habitat, layout.surroundings, type, hand.position, velocity));
};

// --- Walking ---

const stride = new Stride();
const shake = new Shake();
/**
 * Whether steps and hard knocks move the view. Off to begin with for anyone who has asked their device to
 * show less movement.
 */
let headBobOn = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Null unless the player is on their feet and using them, rather than standing or sliding. */
const walkingNow = ({ forward, strafe, speed }: PlayerInput): Walking | null => {
  const { player } = world;
  const wish = add(scale(player.forward, forward), scale(player.right, strafe));
  if ((player.mode !== 'ground') || player.sliding || (length(wish) < 1e-6)) return null;
  return {
    speed: Math.min(speed, dot(player.velocity, normalise(wish))), weight: player.load.vertical / earthGravity,
  };
};

const floorHere = (): Surface => surfaceAt(layout.zones, world.player.position.z);

const takeSteps = (controls: PlayerInput, dt: number): void => {
  const walking = walkingNow(controls);
  if (walking && world.player.touchdown) stride.land(walking);
  if (!stride.advance(walking, dt) || !walking) return;
  sound.step(floorHere(), walking.speed, walking.weight);
};

// --- Cameras ---

/** Eases the eyes over sudden moves, such as stepping up or taking hold of the ladder. */
let eyeOffset: Vec3 = zero;
let lastEye: Vec3 | null = null;

/** Seconds for which a collision message is not replaced by one about landing. */
const collisionPriority = 3;
let lastCollision = -Infinity;

const reportImpacts = (): void => {
  const { player } = world;
  if (player.touchdown) {
    sound.knock(floorHere(), player.touchdown.down);
    shake.start(shakeSize(player.touchdown.down, hardLanding));
  }
  if (player.collision) {
    sound.knock(materialOf(player.collision.what), player.collision.speed);
    shake.start(shakeSize(player.collision.speed, hardCollision));
  }
  const landed = player.touchdown && describeTouchdown(player.touchdown, paceNow().gait);
  if (landed && (world.time - lastCollision > collisionPriority)) hud.say(landed);
  const struck = player.collision && describeCollision(player.collision);
  if (struck) {
    hud.say(struck);
    lastCollision = world.time;
  }
  player.touchdown = null;
  player.collision = null;
};

const placeCameras = (dt: number): void => {
  const { player } = world;
  const eye = player.eye;
  if (lastEye) {
    const surprise = sub(addScaled(lastEye, player.velocity, dt), eye);
    if (length(surprise) > 0.06) eyeOffset = add(eyeOffset, surprise);
  } else {
    eyeOffset = zero;
  }
  lastEye = eye;
  if (player.touchdown) {
    // Knees bend on landing.
    eyeOffset = addScaled(eyeOffset, player.up, -Math.min(0.35, player.touchdown.down * 0.04));
  }
  eyeOffset = scale(eyeOffset, Math.exp(-dt * 9));

  const look = player.look;
  const cameraUp = normalise(addScaled(player.up, look, -dot(player.up, look)));
  shake.advance(dt);
  const moved = headBobOn
    ? add(scale(player.up, stride.lift + shake.up), scale(player.right, shake.right)) : zero;
  insideCamera.position.copy(add(add(eye, eyeOffset), moved));
  insideCamera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3().copy(cross(look, cameraUp)), new THREE.Vector3().copy(cameraUp),
    new THREE.Vector3().copy(scale(look, -1)),
  ));

  const facing = (object: THREE.Object3D, forward: Vec3, up: Vec3): void => {
    object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
      new THREE.Vector3().copy(forward), new THREE.Vector3().copy(up), new THREE.Vector3().copy(cross(forward, up)),
    ));
  };
  gliderModel.object.position.copy(player.position);
  facing(gliderModel.object, player.forward, player.up);
  gliderModel.setOpening(player.gliderOpening);
  const { playerFigure } = station;
  if (player.gliding) {
    // Lying face down under the glider, head towards its nose.
    playerFigure.position.copy(addScaled(player.position, player.forward, -body.centreHeight));
    facing(playerFigure, scale(player.up, -1), player.forward);
  } else {
    playerFigure.position.copy(player.feet);
    facing(playerFigure, player.forward, player.up);
  }

  const { radius } = layout.habitat;
  outsideCamera.near = radius / 10;
  // Looks at the middle of the test station if there is nothing beyond it, or else further out.
  const target = layout.habitat.length / 2 - 12;
  outsideCamera.position.set(0.5 * radius, 0.4 * radius, target + outsideDistance * radius);
  // Not the camera's own lookAt, which would keep it upright compared with the habitat.
  outsideCamera.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(
    outsideCamera.position, new THREE.Vector3(0, 0, target), outsideCamera.up,
  ));
};

/** The player's own body is not drawn in the inside view, but still casts a shadow there. */
const figureMaterials = (): THREE.Material[] => station.playerFigure.children
  .map((child) => (child as THREE.Mesh).material as THREE.Material);

/** The angle from top to bottom of a view, in degrees, widened if the screen is so narrow that it shows too little. */
const fieldOfView = (usual: number, leastAcross: number, aspect: number): number => {
  const across = Math.tan(THREE.MathUtils.degToRad(leastAcross) / 2);
  return Math.max(usual, 2 * THREE.MathUtils.radToDeg(Math.atan(across / aspect)));
};

const draw = (outside: boolean, rect: Rect): void => {
  const camera = outside ? outsideCamera : insideCamera;
  camera.aspect = rect.width / rect.height;
  camera.fov = outside ? fieldOfView(30, 28, camera.aspect) : fieldOfView(78, 56, camera.aspect);
  camera.updateProjectionMatrix();
  station.nearEndWall.visible = !outside;
  for (const material of figureMaterials()) {
    material.colorWrite = outside;
    material.depthWrite = outside;
  }
  hereTrack.object.visible = tracksOn && !outside;
  outsideTrack.object.visible = tracksOn && outside;
  const bottom = window.innerHeight - rect.top - rect.height;
  renderer.setViewport(rect.left, bottom, rect.width, rect.height);
  renderer.setScissor(rect.left, bottom, rect.width, rect.height);
  renderer.setScissorTest(true);
  renderer.clear();
  renderer.render(scene, camera);
};

/** The inset is left out on phones, where there is no room for it. */
const layoutViews = (): { main: Rect; inset: Rect | null } => {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const main = { left: 0, top: 0, width, height };
  if (usingTouch()) {
    if (Math.min(width, height) < 600) return { main, inset: null };
    // The stick is at the bottom left, so the inset goes at the top right, below the buttons there.
    const size = Math.round(Math.min(height * 0.24, width * 0.28));
    return { main, inset: { left: width - size - 16, top: 96, width: size, height: size } };
  }
  const size = Math.round(Math.min(height * 0.36, width * 0.3));
  return {
    main,
    inset: { left: 16, top: height - size - 16, width: size, height: size },
  };
};

const resize = (): void => {
  // Phones have more pixels than they can draw quickly, too small to see.
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, usingTouch() ? 1.5 : 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  markers.resize(window.innerWidth, window.innerHeight, renderer.getPixelRatio());
};
window.addEventListener('resize', resize);
resize();

// --- Main loop ---

const frame = (realDt: number): void => {
  const paused = started && input.menuOpen;
  const dt = paused ? 0 : Math.min(realDt, 0.05) * (slow ? 0.2 : 1);
  const controls = readControls(realDt);
  input.endFrame();
  if (dt > 0) {
    world.advance(dt, controls);
    takeSteps(controls, dt);
    recordTrack();
    for (const landing of world.takeLandings()) {
      const text = describeLanding(landing);
      if (text) hud.say(text);
    }
    placeCameras(dt);
    reportImpacts();
  }
  const { velocity, slip, load } = world.player;
  sound.update({
    airspeed: length(velocity), surface: floorHere(), slip: world.player.mode === 'ground' ? slip : 0,
    weight: load.vertical / earthGravity,
  }, input.menuOpen);
  showBalls();
  showPrediction();
  space.rotation.z = -world.turned;

  const status = [
    paces[pace].name, ballTypes[ballIndex].name, ...(slow ? ['Slow motion'] : []),
    ...(world.player.gliding ? ['Gliding'] : []),
  ].join('  ·  ');
  const touch = usingTouch();
  hud.update(world, realDt, { status, aim: aimingFor, throwSpeed: throwSpeed(), touch });
  if (touch) {
    const { player } = world;
    touchControls.update({
      mode: player.mode, gliding: player.gliding, nearLadder: player.nearLadder(), pace: paces[pace].name,
      height: layout.habitat.radius - player.radius - body.centreHeight,
    }, {
      ball: ballTypes[ballIndex].name, outside: outsideIsMain, slow, markers: markersOn, path: tracksOn,
      sound: sound.on, headBob: headBobOn,
    });
  }

  const { main, inset } = layoutViews();
  hud.placeInset(inset, outsideIsMain);
  renderer.shadowMap.needsUpdate = true;
  draw(outsideIsMain, main);
  markBalls(outsideIsMain, main, false);
  if (!inset) return;
  draw(!outsideIsMain, inset);
  markBalls(!outsideIsMain, inset, true);
};

// --- Changing the habitat ---

/** Replaces the habitat with one of another size or spin, and starts again inside it. */
const rebuild = (settings: HabitatSettings): void => {
  disposeStation(station);
  station.group.removeFromParent();
  layout = makeLayout(settings);
  station = buildStation(layout);
  scene.add(station.group);
  world = new World(layout.habitat, layout.surroundings);
  world.player.placeOnFloor(layout.startPlace.angle, layout.startPlace.z);
  startTrack(null);
  lastCollision = -Infinity;
  lastEye = null;
  placeCameras(0);
};
new SettingsPanel(defaultSettings, rebuild);

const timer = new THREE.Timer();
renderer.setAnimationLoop((now) => {
  timer.update(now);
  frame(timer.getDelta());
});

if (import.meta.env.DEV) {
  // For checking the simulation from the browser console.
  Object.assign(window, {
    habitatDebug: { get world() { return world; }, input, renderer, frame, rebuild },
  });
}
