import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floorWindows, habitat, ladderBarCount, lightTube, surroundings, zones } from '../layout';
import { type Bar, type Furniture } from '../physics/surroundings';
import { curvedPatch } from './curvedPatch';
import {
  crateTexture, grassTexture, letteringTexture, makeRandom, plateTexture, rubberTexture,
} from './textures';

const fullCircle = Math.PI * 2;
const { radius, length: stationLength } = habitat;
const halfLength = stationLength / 2;

/** Stand an object on the floor: its +y points to the axis, +x spinward, +z along the axis. */
export const standOnFloor = (object: THREE.Object3D, angle: number, z: number, height = 0): void => {
  const outward = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0);
  const spinward = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0);
  object.quaternion.setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(spinward, outward.clone().negate(), new THREE.Vector3(0, 0, 1)),
  );
  object.position.copy(outward).multiplyScalar(radius - height).setZ(z);
};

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

const buildFloor = (group: THREE.Group): void => {
  const deck = new THREE.MeshStandardMaterial({ map: plateTexture('#a9adab', '#5f6463', 2), roughness: 0.62, metalness: 0.15 });
  const store = new THREE.MeshStandardMaterial({ map: plateTexture('#7c8588', '#43494b', 2), roughness: 0.7, metalness: 0.2 });
  const grass = new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 });
  const rubber = new THREE.MeshStandardMaterial({ map: rubberTexture(), roughness: 0.95 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x33393c, roughness: 0.5, metalness: 0.6 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xf0eadb, roughness: 0.8 });
  const hull = new THREE.MeshStandardMaterial({ color: 0xb9bfc2, roughness: 0.55, metalness: 0.4 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x9fc4d6, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false,
  });

  const { from, to, angularWidth, angles } = floorWindows;
  const ring = (r: number, z0: number, z1: number, repeats: number, facing: 'axis' | 'outside' = 'axis') =>
    curvedPatch(r, 0, fullCircle, z0, z1, { texture: repeats, facing });
  // The window band is the deck between neighbouring windows.
  const windowBand = (r: number, repeats: number, facing: 'axis' | 'outside' = 'axis') =>
    angles.map((angle, i) => {
      const next = i + 1 < angles.length ? angles[i + 1] : angles[0] + fullCircle;
      return curvedPatch(r, angle + angularWidth / 2, next - angularWidth / 2, from, to, { texture: repeats, facing });
    });

  group.add(mesh([ring(radius, zones.garden.from, zones.garden.to, 20)], grass));
  group.add(mesh([
    ring(radius, zones.deck.from, from, 31), ...windowBand(radius, 31), ring(radius, to, zones.deck.to, 31),
  ], deck));
  group.add(mesh([ring(radius, zones.track.from, zones.track.to, 24)], rubber));
  group.add(mesh([ring(radius, zones.store.from, zones.store.to, 31)], store));

  const edge = 0.06;
  const trims = [zones.garden.to, zones.track.from, zones.track.to]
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

  // Track lanes, with a tick every metre and a number every five.
  const lanes = [0.1, 1.33, 2.67, 3.9].map((offset) => {
    const z = zones.track.from + offset;
    return ring(radius - 0.004, z - 0.025, z + 0.025, 1);
  });
  const metre = 1 / radius;
  const around = Math.floor(fullCircle * radius);
  for (let m = 0; m < around; m++) {
    const long = m % 5 === 0 ? 0.35 : 0.15;
    lanes.push(curvedPatch(radius - 0.004, m * metre - 0.0015, m * metre + 0.0015, zones.track.to - 0.1 - long, zones.track.to - 0.1));
  }
  group.add(mesh(lanes, paint));

  const lettering = (text: string, arrow: boolean, angle: number, z: number, width: number, reading: 'spinward' | 'antispinward') => {
    const height = arrow ? width / 2 : width / 4;
    const decal = new THREE.Mesh(
      curvedPatch(radius - 0.006, angle - height / 2 / radius, angle + height / 2 / radius, z - width / 2, z + width / 2, { texture: reading }),
      new THREE.MeshStandardMaterial({ map: letteringTexture(text, arrow), transparent: true, roughness: 0.8, depthWrite: false }),
    );
    decal.receiveShadow = true;
    group.add(decal);
  };
  const trackMiddle = (zones.track.from + zones.track.to) / 2;
  for (let i = 0; i < 4; i++) {
    const angle = (i * Math.PI) / 2;
    lettering('SPINWARD', true, angle + 0.12, trackMiddle, 2.4, 'spinward');
    lettering('ANTISPINWARD', true, angle - 0.12, trackMiddle, 2.4, 'antispinward');
  }
  for (let m = 5; m < around; m += 5) lettering(`${m} m`, false, m * metre, zones.track.to + 0.75, 3, 'spinward');

  // Outside of the hull, with stiffening ribs.
  const outer = radius + 0.4;
  const skin = [
    ring(outer, -halfLength, from, 1, 'outside'), ...windowBand(outer, 1, 'outside'), ring(outer, to, halfLength, 1, 'outside'),
  ];
  for (let z = -halfLength; z <= halfLength + 0.01; z += 3) {
    const rib = new THREE.TorusGeometry(outer, 0.14, 8, 128);
    rib.translate(0, 0, z);
    skin.push(rib);
  }
  // Close the gap between floor and hull at each end.
  for (const z of [-halfLength, halfLength]) skin.push(new THREE.RingGeometry(radius, outer, 128).translate(0, 0, z));
  hull.side = THREE.DoubleSide;
  group.add(mesh(skin, hull));
};

const buildEndWall = (side: 1 | -1): THREE.Group => {
  const group = new THREE.Group();
  const windows = 6;
  const windowDistance = 6.2;
  const windowRadius = 1.9;
  const shape = new THREE.Shape().absarc(0, 0, radius + 0.4, 0, fullCircle, false);
  const centres = Array.from({ length: windows }, (_, i) => {
    const angle = (i * fullCircle) / windows + Math.PI / windows;
    return new THREE.Vector2(Math.cos(angle), Math.sin(angle)).multiplyScalar(windowDistance);
  });
  for (const c of centres) shape.holes.push(new THREE.Path().absarc(c.x, c.y, windowRadius, 0, fullCircle, true));
  const wallTexture = plateTexture('#cfcfc8', '#8b8d88', 2);
  wallTexture.repeat.set(0.25, 0.25);
  const wall = new THREE.Mesh(
    new THREE.ShapeGeometry(shape, 96),
    new THREE.MeshStandardMaterial({ map: wallTexture, roughness: 0.75, metalness: 0.1, side: THREE.DoubleSide }),
  );
  wall.receiveShadow = true;
  group.add(wall);
  const rims = centres.map((c) => new THREE.TorusGeometry(windowRadius, 0.11, 12, 64).translate(c.x, c.y, 0));
  rims.push(new THREE.TorusGeometry(radius - 0.05, 0.12, 10, 160), new THREE.TorusGeometry(0.7, 0.12, 12, 48));
  group.add(mesh(rims, new THREE.MeshStandardMaterial({ color: 0x3b4246, roughness: 0.4, metalness: 0.7 })));
  const panes = mesh(
    centres.map((c) => new THREE.CircleGeometry(windowRadius, 48).translate(c.x, c.y, 0)),
    new THREE.MeshStandardMaterial({ color: 0x9fc4d6, transparent: true, opacity: 0.08, roughness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
  );
  panes.receiveShadow = false;
  group.add(panes);
  group.position.z = side * halfLength;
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

const buildFurniture = (group: THREE.Group): void => {
  const crateMaterial = new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.75 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe6e3da, roughness: 0.6 });
  const timber = new THREE.MeshStandardMaterial({ color: 0xa87a4a, roughness: 0.7 });
  const soil = new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 1 });
  const suits = [0x2e5f8a, 0x7c3f58, 0x40685a];
  let people = 0;
  surroundings.furniture.forEach((item, i) => {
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
    standOnFloor(holder, item.angle, item.z);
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

export const buildStation = (): Station => {
  const group = new THREE.Group();
  buildFloor(group);
  buildFurniture(group);
  const nearEndWall = buildEndWall(1);
  group.add(nearEndWall, buildEndWall(-1));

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
  for (const side of [1, -1]) {
    const light = new THREE.PointLight(0xfff1dc, 290, 0, 2);
    light.position.set(0, 0, side * (lightTube.innerEnd + 1));
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.camera.near = 0.3;
    light.shadow.camera.far = 20;
    light.shadow.bias = -0.002;
    light.shadow.normalBias = 0.02;
    light.shadow.radius = 3;
    group.add(light);
  }
  const playerFigure = buildPerson(0xe07b2c);
  group.add(playerFigure);
  return { group, nearEndWall, playerFigure };
};
