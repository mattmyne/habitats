/** The stage 1 habitat: a small test station, 10 m from axis to floor. */
import { makeHabitat } from './physics/rotatingFrame';
import { ladderBars, type Bar, type Furniture, type Ladder, type Surroundings } from './physics/surroundings';

export const habitat = makeHabitat(10, 24);

/** Floor zones, as positions along the axis in metres. */
export const zones = {
  garden: { from: -12, to: -7 },
  deck: { from: -7, to: 2.4 },
  track: { from: 2.4, to: 6.4 },
  store: { from: 6.4, to: 12 },
} as const;

/** Glazed floor panels in the deck: position along the axis, and their centre angles. */
export const floorWindows = {
  from: -5.4,
  to: -3.4,
  angularWidth: 0.24,
  angles: Array.from({ length: 6 }, (_, i) => 0.55 + (i * Math.PI) / 3),
};

export const lightTube = { innerEnd: 4, radius: 0.12 };

const ladder: Ladder = { angle: 0, z: 0, width: 0.45, rungSpacing: 0.3, standOff: 0.45 };

const furniture: Furniture[] = [];
for (let i = 0; i < 8; i++) {
  furniture.push({ kind: 'planter', angle: 0.2 + (i * Math.PI) / 4, z: -9.6, width: 2.6, height: 0.5, depth: 1.6 });
}
for (let i = 0; i < 4; i++) {
  furniture.push({ kind: 'bench', angle: 0.6 + (i * Math.PI) / 2, z: -7.6, width: 1.7, height: 0.45, depth: 0.45 });
}
const crate = (angle: number, z: number, size: number, height = size): void => {
  furniture.push({ kind: 'crate', angle, z, width: size, height, depth: size });
};
crate(0.5, 9.6, 1.1);
crate(0.63, 8.5, 0.7);
crate(0.38, 8.7, 0.5);
crate(2.3, 10.2, 1.2);
crate(2.44, 10.2, 1.2, 0.7);
crate(2.36, 8.9, 0.6);
crate(4.1, 9.4, 1.0);
crate(4.25, 9.8, 0.8);
crate(5.4, 10.4, 1.2, 0.9);
furniture.push({ kind: 'table', angle: 1.35, z: 0.2, width: 1.8, height: 0.75, depth: 0.9 });
furniture.push({ kind: 'table', angle: 3.6, z: 0.2, width: 1.8, height: 0.75, depth: 0.9 });
furniture.push({ kind: 'person', angle: 1.52, z: 0.4, width: 0.45, height: 1.75, depth: 0.35 });
furniture.push({ kind: 'person', angle: 3.2, z: -1.2, width: 0.45, height: 1.75, depth: 0.35 });
furniture.push({ kind: 'person', angle: 4.0, z: 8.2, width: 0.45, height: 1.75, depth: 0.35 });

const tube = (side: 1 | -1): Bar => ({
  a: { x: 0, y: 0, z: side * lightTube.innerEnd },
  b: { x: 0, y: 0, z: (side * habitat.length) / 2 },
  radius: lightTube.radius,
});

export const surroundings: Surroundings = {
  furniture,
  bars: [tube(1), tube(-1), ...ladderBars(habitat, ladder)],
  ladder,
  // Estimates: short grass, and the rubber surface of a running track.
  softFloor: [
    { ...zones.garden, rollingResistance: 0.1, bounce: 0.55 },
    { ...zones.track, rollingResistance: 0.02, bounce: 0.85 },
  ],
};
export const ladderBarCount = surroundings.bars.length - 2;

/** On the running track, facing spinward, a few steps from the ladder. */
export const startPlace = { angle: -0.3, z: 3.2 };
