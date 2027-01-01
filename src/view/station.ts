import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Layout } from '../layout';
import { makeRandom } from '../random';
import { type Bar, type Furniture } from '../physics/surroundings';
import { curvedPatch } from './curvedPatch';
import {
  crateTexture, grassTexture, letteringTexture, plateTexture, rubberTexture,
} from './textures';

const fullCircle = Math.PI * 2;

/** Stand an object on the floor: its +y points to the axis, +x spinward, +z along the axis. */
const standOnFloor = (object: THREE.Object3D, radius: number, angle: number, z: number): void => {
  const outward = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
  const spinward = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0);
  object.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(spinward, outward.clone().negate(), new THREE.Vector3(0, 0, 1)),
  );
  object.position.copy(outward).multiplyScalar(radius).setZ(z);
};

/** Textures that are the same for every size of habitat, so they are drawn only once. */
const drawn = new Map<string, THREE.Texture>();
const shared = (name: string, draw: () => THREE.Texture): THREE.Texture => {
  let texture = drawn.get(name);
  if (!texture) {
    texture = draw();
    drawn.set(name, texture);
  }
  return texture;
};

/**
 * For paint and trim lying on the floor. In a large habitat the depth buffer cannot separate
 * surfaces a few millimetres apart in the distance, so this draws them slightly nearer.
 */
const onFloor = { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 } as const;

/** Join copies of `make(material)` pieces that share a material into one mesh. */
const mesh = (
  parts: THREE.BufferGeometry[], material: THREE.Material, castShadow = false,
): THREE.Mesh => {
  const plain = parts.map((part) => (part.index ? part.toNonIndexed() : part));
  const result = new THREE.Mesh(mergeGeometries(plain), material);
  result.castShadow = castShadow;
  result.receiveShadow = true;
  return result;
};

const barGeometry = (bar: Bar): THREE.BufferGeometry => {
  const a = new THREE.Vector3(bar.a.x, bar.a.y, bar.a.z);
  const b = new THREE.Vector3(bar.b.x, bar.b.y, bar.b.z);
  const along = b.clone().sub(a);
  const geometry = new THREE.CylinderGeometry(bar.radius, bar.radius, along.length(), 14);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize()),
  );
  const middle = a.add(b).multiplyScalar(0.5);
  geometry.translate(middle.x, middle.y, middle.z);
  return geometry;
};

const buildFloor = (group: THREE.Group, { habitat, zones, floorWindows }: Layout): void => {
  const { radius } = habitat;
  const halfLength = habitat.length / 2;
  /** Texture repeats that keep the pattern the same size on the floor. */
  const repeats = (at10m: number): number => Math.round((at10m * radius) / 10);
  const deck = new THREE.MeshStandardMaterial({ map: shared('deck', () => plateTexture('#a9adab', '#5f6463', 2)), roughness: 0.62, metalness: 0.15 });
  const store = new THREE.MeshStandardMaterial({ map: shared('store', () => plateTexture('#7c8588', '#43494b', 2)), roughness: 0.7, metalness: 0.2 });
  const grass = new THREE.MeshStandardMaterial({ map: shared('grass', grassTexture), roughness: 1 });
  const rubber = new THREE.MeshStandardMaterial({ map: shared('rubber', rubberTexture), roughness: 0.95 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x33393c, roughness: 0.5, metalness: 0.6, ...onFloor });
  const paint = new THREE.MeshStandardMaterial({ color: 0xf0eadb, roughness: 0.8, ...onFloor });
  const hull = new THREE.MeshStandardMaterial({ color: 0xb9bfc2, roughness: 0.55, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x9fc4d6, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false,
  });

  const { from, to, angularWidth, angles } = floorWindows;
  const ring = (r: number, z0: number, z1: number, texture: number, facing: 'axis' | 'outside' = 'axis') =>
    curvedPatch(r, 0, fullCircle, z0, z1, { texture, facing });
  // The window band is the deck between neighbouring windows.
  const windowBand = (r: number, texture: number, facing: 'axis' | 'outside' = 'axis') =>
    angles.map((angle, i) => {
      const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + fullCircle;
      return curvedPatch(r, angle + angularWidth / 2, next - angularWidth / 2, from, to, { texture, facing });
    });

  const lawns = zones.meadow ? [zones.garden, zones.meadow] : [zones.garden];
  group.add(mesh(lawns.map((lawn) => ring(radius, lawn.from, lawn.to, repeats(20))), grass));
  group.add(mesh([
    ring(radius, zones.deck.from, from, repeats(31)), ...windowBand(radius, repeats(31)),
    ring(radius, to, zones.deck.to, repeats(31)),
  ], deck));
  group.add(mesh([ring(radius, zones.track.from, zones.track.to, repeats(24))], rubber));
  group.add(mesh([ring(radius, zones.store.from, zones.store.to, repeats(31))], store));

  const edge = 0.06;
  const trims = [zones.garden.to, zones.track.from, zones.track.to, ...(zones.meadow ? [zones.meadow.from] : [])]
    .map((z) => ring(radius - 0.004, z - edge, z + edge, 1));
  const panes: THREE.BufferGeometry[] = [];
  for (const angle of angles) {
    const a0 = angle - angularWidth / 2;
    const a1 = angle + angularWidth / 2;
    const rim = edge / radius;
    panes.push(curvedPatch(radius, a0, a1, from, to));
    trims.push(
      curvedPatch(radius - 0.004, a0 - rim, a1 + rim, from - edge, from + edge),
      curvedPatch(radius - 0.004, a0 - rim, a1 + rim, to - edge, to + edge),
      curvedPatch(radius - 0.004, a0 - rim, a0 + rim, from, to),
      curvedPatch(radius - 0.004, a1 - rim, a1 + rim, from, to),
      curvedPatch(radius - 0.003, angle - rim / 2, angle + rim / 2, from, to),
    );
    // The sides of the opening, through the thickness of the hull.
    for (const [a, facing] of [[a0, 1], [a1, -1]] as const) {
      const side = new THREE.PlaneGeometry(0.4, to - from);
      side.rotateX(Math.PI / 2);
      if (facing < 0) side.rotateZ(Math.PI);
      side.rotateZ(a);
      side.translate(Math.cos(a) * (radius + 0.2), Math.sin(a) * (radius + 0.2), (from + to) / 2);
      trims.push(side);
    }
  }
  const trimMesh = mesh(trims, trim);
  trim.side = THREE.DoubleSide;
  group.add(trimMesh);
  const paneMesh = mesh(panes, glass);
  paneMesh.receiveShadow = false;
  group.add(paneMesh);

  // Track lanes, with a tick every metre, longer every five.
  const lanes = [0.1, 1.33, 2.67, 3.9].map((offset) => {
    const z = zones.track.from + offset;
    return ring(radius - 0.004, z - 0.025, z + 0.025, 1);
  });
  const metre = 1 / radius;
  const around = Math.floor(fullCircle * radius);
  for (let m = 0; m < around; m++) {
    const long = m % 5 === 0 ? 0.35 : 0.15;
    lanes.push(curvedPatch(radius - 0.004, (m - 0.015) * metre, (m + 0.015) * metre, zones.track.to - 0.1 - long, zones.track.to - 0.1));
  }
  group.add(mesh(lanes, paint));

  const lettering = (text: string, arrow: boolean, places: number[], z: number, width: number, reading: 'spinward' | 'antispinward') => {
    const height = arrow ? width / 2 : width / 4;
    const decal = new THREE.Mesh(
      mergeGeometries(places.map((place) => curvedPatch(
        radius - 0.006, (place - height / 2) * metre, (place + height / 2) * metre, z - width / 2, z + width / 2, { texture: reading },
      ))),
      new THREE.MeshStandardMaterial({
        map: shared(text, () => letteringTexture(text, arrow)), transparent: true, roughness: 0.8, depthWrite: false, ...onFloor,
      }),
    );
    decal.receiveShadow = true;
    group.add(decal);
  };
  const trackMiddle = (zones.track.from + zones.track.to) / 2;
  // Places are distances round the floor, in metres. The arrows are about 16 m apart.
  const arrowPairs = repeats(4);
  const arrows = Array.from({ length: arrowPairs }, (_, i) => (i * fullCircle * radius) / arrowPairs);
  lettering('SPINWARD', true, arrows.map((place) => place + 1.2), trackMiddle, 2.4, 'spinward');
  lettering('ANTISPINWARD', true, arrows.map((place) => place - 1.2), trackMiddle, 2.4, 'antispinward');
  const numberEvery = [5, 10, 25, 50].find((step) => around / step <= 16) ?? 100;
  for (let m = numberEvery; m < around; m += numberEvery) {
    lettering(`${m} m`, false, [m], zones.track.to + 0.75, 3, 'spinward');
  }

  // Outside of the hull, with stiffening ribs.
  const outer = radius + 0.4;
  const skin = [
    ring(outer, -halfLength, from, 1, 'outside'), ...windowBand(outer, 1, 'outside'), ring(outer, to, halfLength, 1, 'outside'),
  ];
  const ribs = Math.min(20, Math.round(habitat.length / 3));
  for (let i = 0; i <= ribs; i++) {
    const z = habitat.length * (i / ribs - 0.5);
    const rib = new THREE.TorusGeometry(outer, 0.14, 8, 256);
    rib.translate(0, 0, z);
    skin.push(rib);
  }
  // Close the gap between floor and hull at each end.
  for (const z of [-halfLength, halfLength]) skin.push(new THREE.RingGeometry(radius, outer, 256).translate(0, 0, z));
  hull.side = THREE.DoubleSide;
  group.add(mesh(skin, hull));
};

const buildEndWall = (side: 1 | -1, { habitat, lightTube }: Layout): THREE.Group => {
  const { radius } = habitat;
  const group = new THREE.Group();
  // A ring of windows, which people on the floor can see out of.
  const windowDistance = radius - 3.8;
  const windows = Math.min(60, Math.round((fullCircle * windowDistance) / 6.5));
  const windowRadius = 1.9;
  const shape = new THREE.Shape().absarc(0, 0, radius + 0.4, 0, fullCircle, false);
  const centres = Array.from({ length: windows }, (_, i) => {
    const angle = (i * fullCircle) / windows + Math.PI / windows;
    return new THREE.Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(windowDistance);
  });
  for (const c of centres) shape.holes.push(new THREE.Path().absarc(c.x, c.y, windowRadius, 0, fullCircle, true));
  const wallTexture = shared('wall', () => plateTexture('#cfcfc8', '#8b8d88', 2));
  wallTexture.repeat.set(0.25, 0.25);
  const wall = new THREE.Mesh(
    new THREE.ShapeGeometry(shape, 96),
    new THREE.MeshStandardMaterial({ map: wallTexture, roughness: 0.75, metalness: 0.1, side: THREE.DoubleSide }),
  );
  wall.receiveShadow = true;
  group.add(wall);
  const rims = centres.map((c) => new THREE.TorusGeometry(windowRadius, 0.11, 12, 64).translate(c.x, c.y, 0));
  rims.push(new THREE.TorusGeometry(radius - 0.05, 0.12, 10, 256), new THREE.TorusGeometry(lightTube.radius + 0.58, 0.12, 12, 96));
  group.add(mesh(rims, new THREE.MeshStandardMaterial({ color: 0x3b4246, roughness: 0.4, metalness: 0.7 })));
  const panes = mesh(
    centres.map((c) => new THREE.CircleGeometry(windowRadius, 48).translate(c.x, c.y, 0)),
    new THREE.MeshStandardMaterial({ color: 0x9fc4d6, transparent: true, opacity: 0.08, roughness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
  );
  panes.receiveShadow = false;
  group.add(panes);
  group.position.z = (side * habitat.length) / 2;
  return group;
};

const buildPerson = (suit: number): THREE.Group => {
  const group = new THREE.Group();
  const cloth = new THREE.MeshStandardMaterial({ color: suit, roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x9a6b4c, roughness: 0.7 });
  const limb = (r: number, l: number, x: number, y: number, z: number, tilt = 0) => {
    const g = new THREE.CapsuleGeometry(r, l, 6, 14);
    g.rotateX(tilt);
    return g.translate(x, y, z);
  };
  group.add(mesh([
    limb(0.085, 0.66, 0, 0.42, 0.1), limb(0.085, 0.66, 0, 0.42, -0.1),
    limb(0.17, 0.34, 0, 1.12, 0),
    limb(0.055, 0.5, 0, 1.08, 0.25, -0.12), limb(0.055, 0.5, 0, 1.08, -0.25, 0.12),
  ], cloth, true));
  group.add(mesh([new THREE.SphereGeometry(0.115, 20, 16).translate(0, 1.62, 0), limb(0.05, 0.08, 0, 1.47, 0)], skin, true));
  return group;
};

const buildPlants = (planter: Furniture, seed: number): THREE.Group => {
  const group = new THREE.Group();
  const random = makeRandom(seed);
  const greens = [0x3f7a35, 0x5b9440, 0x2f6438];
  const leaves: THREE.BufferGeometry[][] = [[], [], []];
  const wood: THREE.BufferGeometry[] = [];
  const blob = (size: number, x: number, y: number, z: number) => {
    const g = new THREE.IcosahedronGeometry(size, 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      // Displace by position, so vertices shared between faces stay together.
      const n = Math.sin(p.getX(i) * 9 + seed) * Math.sin(p.getY(i) * 11) * Math.sin(p.getZ(i) * 10 + 1);
      p.setXYZ(i, p.getX(i) * (1 + n * 0.35), p.getY(i) * (0.85 + n * 0.3), p.getZ(i) * (1 + n * 0.35));
    }
    g.computeVertexNormals();
    leaves[Math.floor(random() * 3)].push(g.translate(x, y, z));
  };
  if (seed % 2 === 0) {
    const trunk = 1.3 + random() * 0.5;
    wood.push(new THREE.CylinderGeometry(0.05, 0.09, trunk, 9).translate(0, planter.height + trunk / 2, 0));
    for (let i = 0; i < 7; i++) {
      blob(0.34 + random() * 0.22, (random() - 0.5) * 1.1, planter.height + trunk + random() * 0.7, (random() - 0.5) * 1.0);
    }
  }
  for (let i = 0; i < 16; i++) {
    blob(0.13 + random() * 0.14, (random() - 0.5) * (planter.width - 0.5), planter.height + 0.06, (random() - 0.5) * (planter.depth - 0.5));
  }
  leaves.forEach((parts, i) => {
    if (parts.length) group.add(mesh(parts, new THREE.MeshStandardMaterial({ color: greens[i], roughness: 0.95, flatShading: true }), true));
  });
  if (wood.length) group.add(mesh(wood, new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.9 }), true));
  return group;
};

/** All the trees together, because there can be hundreds of them. */
const buildTrees = (group: THREE.Group, { habitat, surroundings }: Layout): void => {
  const trees = surroundings.furniture.filter(({ kind }) => kind === 'tree');
  if (trees.length === 0) return;
  // Shapes for a tree with a trunk 1 m high.
  const trunk = new THREE.CylinderGeometry(0.05, 0.085, 1.2, 7).translate(0, 0.6, 0);
  const crown = mergeGeometries([[0.62, 0, 1.45, 0], [0.45, 0.42, 1.25, 0.2], [0.42, -0.3, 1.3, -0.35]]
    .map(([size, x, y, z]) => new THREE.IcosahedronGeometry(size, 1).translate(x, y, z)));
  const trunks = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: 0x6b4f35, roughness: 0.9 }), trees.length);
  const crowns = new THREE.InstancedMesh(
    crown, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, flatShading: true }), trees.length,
  );
  const holder = new THREE.Object3D();
  const greens = [0x3f7a35, 0x5b9440, 0x2f6438, 0x6a8f3a].map((green) => new THREE.Color(green));
  trees.forEach((tree, i) => {
    standOnFloor(holder, habitat.radius, tree.angle, tree.z);
    holder.rotateY(i * 2.4);
    holder.scale.setScalar(tree.height);
    holder.updateMatrix();
    trunks.setMatrixAt(i, holder.matrix);
    crowns.setMatrixAt(i, holder.matrix);
    crowns.setColorAt(i, greens[i % greens.length]);
  });
  for (const part of [trunks, crowns]) {
    part.castShadow = true;
    part.receiveShadow = true;
    group.add(part);
  }
};

const buildFurniture = (group: THREE.Group, { habitat, surroundings }: Layout): void => {
  const crateMaterial = new THREE.MeshStandardMaterial({ map: shared('crate', crateTexture), roughness: 0.75 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.6 });
  const timber = new THREE.MeshStandardMaterial({ color: 0xa87a4a, roughness: 0.7 });
  const soil = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 1 });
  const suits = [0x2e5f8a, 0x7c3f58, 0x40685a];
  let people = 0;
  surroundings.furniture.forEach((item, i) => {
    if (item.kind === 'tree') return;
    const holder = new THREE.Group();
    const { width, height, depth } = item;
    const box = (w: number, h: number, d: number, x: number, y: number, z: number) =>
      new THREE.BoxGeometry(w, h, d).translate(x, y, z);
    if (item.kind === 'crate') {
      holder.add(mesh([box(width, height, depth, 0, height / 2, 0)], crateMaterial, true));
    } else if (item.kind === 'planter') {
      holder.add(mesh([box(width, height, depth, 0, height / 2, 0)], white, true));
      holder.add(mesh([box(width - 0.16, 0.02, depth - 0.16, 0, height, 0)], soil));
      holder.add(buildPlants(item, i));
    } else if (item.kind === 'person') {
      holder.add(buildPerson(suits[people++ % suits.length]));
    } else {
      const top = item.kind === 'table' ? 0.05 : 0.07;
      holder.add(mesh([box(width, top, depth, 0, height - top / 2, 0)], timber, true));
      const inset = item.kind === 'table' ? 0.08 : 0.2;
      holder.add(mesh(
        [1, -1].map((s) => box(0.07, height - top, depth - 0.1, s * (width / 2 - inset), (height - top) / 2, 0)),
        white, true,
      ));
    }
    standOnFloor(holder, habitat.radius, item.angle, item.z);
    group.add(holder);
  });
};

export interface Station {
  /** Everything that turns with the habitat. */
  readonly group: THREE.Group;
  /** The end wall nearest the outside camera, hidden in that view so you can see in. */
  readonly nearEndWall: THREE.Group;
  /** The player, for the outside view and for their shadow. */
  readonly playerFigure: THREE.Group;
}

/**
 * Positions along the axis of the lights on one side of the middle. The first is just inside the end
 * of the tube. Long habitats have more, so that the ends are not dark.
 */
const lightPlaces = ({ habitat, lightTube }: Layout): number[] => {
  const places = [lightTube.innerEnd + 1];
  const spacing = Math.max(20, habitat.radius);
  for (let z = places[0] + spacing; z < habitat.length / 2 - spacing / 4; z += spacing) places.push(z);
  return places;
};

/**
 * How the light of the tubes fades with distance d, as intensity / d^decay. At 10 m radius it is the
 * usual inverse square. In larger habitats it fades more slowly. That keeps the floor equally bright
 * and stops everything near the axis being far too bright, as real tubes along the axis would.
 */
const lightFor = (radius: number): { intensity: number; decay: number } => {
  const decay = Math.min(2, Math.log(4) / Math.log(radius / 5));
  return { intensity: 2.9 * radius ** decay, decay };
};

export const buildStation = (layout: Layout): Station => {
  const { surroundings, ladderBarCount } = layout;
  const { radius } = layout.habitat;
  const group = new THREE.Group();
  buildFloor(group, layout);
  buildFurniture(group, layout);
  buildTrees(group, layout);
  const nearEndWall = buildEndWall(1, layout);
  group.add(nearEndWall, buildEndWall(-1, layout));

  const bars = surroundings.bars;
  group.add(mesh(
    bars.slice(-ladderBarCount).map(barGeometry),
    new THREE.MeshStandardMaterial({ color: 0xe8b23a, roughness: 0.45, metalness: 0.3 }), true,
  ));
  // Glowing tubes along the axis; point lights near their inner ends do the actual lighting.
  const glow = new THREE.Mesh(
    mergeGeometries(bars.slice(0, 2).map(barGeometry)),
    new THREE.MeshBasicMaterial({ color: 0xfffaf0 }),
  );
  group.add(glow);
  const { intensity, decay } = lightFor(radius);
  const places = lightPlaces(layout);
  /** Brightness of the floor at the middle of the habitat, from lights at these positions. */
  const floorLight = (from: number[]): number =>
    from.reduce((sum, z) => sum + radius / Math.hypot(radius, z) ** (1 + decay), 0);
  // More lights share the same total, so that every length is equally bright in the middle.
  const each = intensity * (floorLight([5]) / floorLight(places));
  for (const z of places.flatMap((place) => [place, -place])) {
    const light = new THREE.PointLight(0xfff1dc, each, 0, decay);
    light.position.set(0, 0, z);
    group.add(light);
    // Shadows are costly, so only the two lights nearest the middle cast them.
    if (Math.abs(z) > places[0]) continue;
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    // Scaled so that shadows are equally accurate, for their distance, in every size of habitat.
    const size = radius / 10;
    light.shadow.camera.near = Math.min(3, 0.3 * size);
    light.shadow.camera.far = 20 * size;
    // Allows for error of about 1.5 cm at the floor of a 10 m habitat, and in proportion in others. Any more
    // and a shadow would visibly stop short of the foot of whatever casts it.
    light.shadow.bias = -0.00015 * light.shadow.camera.near / size;
    light.shadow.normalBias = 0.02 * size;
    light.shadow.radius = 3;
  }
  const playerFigure = buildPerson(0xe07b2c);
  group.add(playerFigure);
  return { group, nearEndWall, playerFigure };
};

/** Frees the graphics memory of a station that is being replaced. Shared textures are kept. */
export const disposeStation = ({ group }: Station): void => {
  group.traverse((object) => {
    if (object instanceof THREE.PointLight) object.dispose();
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    if (object instanceof THREE.InstancedMesh) object.dispose();
    (object.material as THREE.Material).dispose();
  });
};
