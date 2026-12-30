/** What the station contains and where, for any radius. The parts keep their real size as it grows. */
import { earthGravity, makeHabitat, type HabitatSpec } from './physics/rotatingFrame';
import { makeRandom } from './random';
import { ladderBars, type Bar, type Furniture, type Ladder, type Surroundings } from './physics/surroundings';

export interface HabitatSettings {
  /** Axis to floor, in metres. */
  readonly radius: number;
  /** Weight at the floor, as a fraction of Earth's. The spin rate follows from this and the radius. */
  readonly floorGravity: number;
  /** End wall to end wall, in metres. */
  readonly length: number;
}

export const defaultSettings: HabitatSettings = { radius: 10, floorGravity: 1, length: 24 };
/** Below 10 m the furniture would no longer fit round the floor. */
export const radiusLimits = { min: 10, max: 250 } as const;
export const maxFloorGravity = 1.5;
/** The shortest is just long enough for the test station itself. */
export const lengthLimits = { min: 24, max: 300 } as const;

export const rpmFor = ({ radius, floorGravity }: Omit<HabitatSettings, 'length'>): number =>
  (Math.sqrt((floorGravity * earthGravity) / radius) * 60) / (2 * Math.PI);

export const floorGravityFor = (radius: number, rpm: number): number =>
  (((rpm * 2 * Math.PI) / 60) ** 2 * radius) / earthGravity;

/** A band of floor, between two positions along the axis in metres. */
export interface Zone { readonly from: number; readonly to: number }

export interface Zones {
  readonly garden: Zone;
  readonly deck: Zone;
  readonly track: Zone;
  readonly store: Zone;
  /** Grass beyond the store, in habitats longer than the test station. */
  readonly meadow: Zone | null;
}

const makeZones = (length: number): Zones => ({
  garden: { from: -length / 2, to: -7 },
  deck: { from: -7, to: 2.4 },
  track: { from: 2.4, to: 6.4 },
  store: { from: 6.4, to: 12 },
  meadow: length > 24 ? { from: 12, to: length / 2 } : null,
});

export interface FloorWindows {
  /** Positions along the axis. */
  readonly from: number;
  readonly to: number;
  /** In radians, as are the angles of their centres. */
  readonly angularWidth: number;
  readonly angles: readonly number[];
}

export interface Layout {
  readonly habitat: HabitatSpec;
  readonly zones: Zones;
  readonly surroundings: Surroundings;
  readonly ladderBarCount: number;
  readonly floorWindows: FloorWindows;
  /** Glowing tubes along the axis, from this far either side of the middle to the end walls. */
  readonly lightTube: { readonly innerEnd: number; readonly radius: number };
  /** On the running track, facing spinward, a few steps from the ladder. */
  readonly startPlace: { readonly angle: number; readonly z: number };
}

/**
 * Trees scattered over the grass at both ends of a long habitat. They also make it easier to judge
 * height and speed from the air. Only the trunks are solid.
 */
const plantTrees = (radius: number, length: number): Furniture[] => {
  /** The grass at each end, clear of the test station and the end wall. */
  const depth = length / 2 - 15.5;
  if (depth <= 0) return [];
  const random = makeRandom(5);
  const trees: Furniture[] = [];
  const wanted = Math.min(240, Math.round((2 * depth * 2 * Math.PI * radius) / 400));
  while (trees.length < wanted) {
    const side = trees.length % 2 === 0 ? 1 : -1;
    const height = 1.6 + random();
    trees.push({
      kind: 'tree', angle: random() * 2 * Math.PI, z: side * (13.5 + random() * depth), width: 0.3, height, depth: 0.3,
    });
  }
  return trees;
};

export const makeLayout = ({ radius, floorGravity, length }: HabitatSettings): Layout => {
  const habitat = makeHabitat(radius, length, floorGravity * earthGravity);
  const zones = makeZones(length);
  /** The arrangement was worked out in angles for a 10 m radius; this keeps the same distances. */
  const angleAt10m = (angle: number): number => (angle * 10) / radius;
  /** So many evenly spaced items for each 10 m of radius. */
  const count = (per10m: number, most = Infinity): number => Math.min(most, Math.round((per10m * radius) / 10));

  const furniture: Furniture[] = [];
  const planters = count(8, 48);
  for (let i = 0; i < planters; i++) {
    const angle = angleAt10m(0.2) + (i * 2 * Math.PI) / planters;
    furniture.push({ kind: 'planter', angle, z: -9.6, width: 2.6, height: 0.5, depth: 1.6 });
  }
  const benches = count(4, 24);
  for (let i = 0; i < benches; i++) {
    const angle = angleAt10m(0.6) + (i * 2 * Math.PI) / benches;
    furniture.push({ kind: 'bench', angle, z: -7.6, width: 1.7, height: 0.45, depth: 0.45 });
  }
  // One set of these fills a 10 m habitat. Larger ones have more sets, evenly spaced.
  const sets = Math.min(6, Math.floor(radius / 10));
  for (let set = 0; set < sets; set++) {
    const place = (angle: number): number => angleAt10m(angle) + (set * 2 * Math.PI) / sets;
    const crate = (angle: number, z: number, size: number, height = size): void => {
      furniture.push({ kind: 'crate', angle: place(angle), z, width: size, height, depth: size });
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
    for (const angle of [1.35, 3.6]) {
      furniture.push({ kind: 'table', angle: place(angle), z: 0.2, width: 1.8, height: 0.75, depth: 0.9 });
    }
    for (const [angle, z] of [[1.52, 0.4], [3.2, -1.2], [4.0, 8.2]]) {
      furniture.push({ kind: 'person', angle: place(angle), z, width: 0.45, height: 1.75, depth: 0.35 });
    }
  }

  furniture.push(...plantTrees(radius, length));

  const ladder: Ladder = { angle: 0, z: 0, width: 0.45, rungSpacing: 0.3, standOff: 0.45 };
  // Thicker in larger habitats, so that it can still be seen from the floor.
  // Longer habitats have a wider gap in the middle, which leaves room to launch a glider.
  const lightTube = { innerEnd: 4 + Math.min(8, (length - 24) / 10), radius: 0.012 * radius };
  const tube = (side: 1 | -1): Bar => ({
    a: { x: 0, y: 0, z: side * lightTube.innerEnd },
    b: { x: 0, y: 0, z: (side * habitat.length) / 2 },
    radius: lightTube.radius,
  });
  const rungs = ladderBars(habitat, ladder);

  // About one window for every 10 m of floor.
  const windows = count(6);
  return {
    habitat,
    zones,
    surroundings: {
      furniture,
      bars: [tube(1), tube(-1), ...rungs],
      ladder,
      // Estimates: short grass, and the rubber surface of a running track.
      softFloor: [
        { ...zones.garden, rollingResistance: 0.1, bounce: 0.55 },
        { ...zones.track, rollingResistance: 0.02, bounce: 0.85 },
        ...(zones.meadow ? [{ ...zones.meadow, rollingResistance: 0.1, bounce: 0.55 }] : []),
      ],
    },
    ladderBarCount: rungs.length,
    floorWindows: {
      from: -5.4,
      to: -3.4,
      angularWidth: angleAt10m(0.24),
      angles: Array.from({ length: windows }, (_, i) => angleAt10m(0.55) + (i * 2 * Math.PI) / windows),
    },
    lightTube,
    startPlace: { angle: angleAt10m(-0.3), z: 3.2 },
  };
};
