import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { glider } from '../physics/glider';

const halfSpan = glider.span / 2;
const rootChord = 2.3;
const tipChord = (2 * glider.wingArea) / glider.span - rootChord;
/** The nose of the wing, in metres ahead of the pilot's centre of mass and above it. */
const nose = { x: 1.6, y: 1.25 };
/** How much further back the wing tips are than the nose. */
const sweep = 2.3;
/** The bar the pilot holds. */
const bar = { x: 1.25, y: -0.35, halfWidth: 0.75 };

/** A point on the sail: `out` from the middle to a tip, `back` from the front edge to the rear, both 0 to 1. */
const sailPoint = (side: number, out: number, back: number): THREE.Vector3 => {
  const chord = rootChord + (tipChord - rootChord) * out;
  return new THREE.Vector3(
    nose.x - sweep * out - chord * back,
    nose.y + 0.15 * Math.sin(Math.PI * Math.min(1, back * 1.3)) - 0.1 * out,
    side * halfSpan * out,
  );
};

const buildSail = (): THREE.BufferGeometry => {
  const panels = 10;
  const strips = 5;
  const colours = [new THREE.Color(0x1f8a8c), new THREE.Color(0xf3ead8), new THREE.Color(0xe8b23a)];
  const positions: number[] = [];
  const shades: number[] = [];
  for (const side of [1, -1]) {
    for (let i = 0; i < panels; i++) {
      for (let j = 0; j < strips; j++) {
        const corner = (di: number, dj: number): THREE.Vector3 => sailPoint(side, (i + di) / panels, (j + dj) / strips);
        for (const point of [corner(0, 0), corner(0, 1), corner(1, 1), corner(0, 0), corner(1, 1), corner(1, 0)]) {
          positions.push(point.x, point.y, point.z);
          colours[Math.floor(i / 2) % colours.length].toArray(shades, shades.length);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  geometry.computeVertexNormals();
  return geometry;
};

const tube = (a: THREE.Vector3, b: THREE.Vector3, radius: number): THREE.BufferGeometry => {
  const along = b.clone().sub(a);
  const geometry = new THREE.CylinderGeometry(radius, radius, along.length(), 8);
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize()));
  const middle = a.clone().add(b).multiplyScalar(0.5);
  return geometry.translate(middle.x, middle.y, middle.z);
};

/**
 * The hang glider. Its axes are x out of the nose, y out of the top and z to the right, with the
 * origin at the pilot's centre of mass.
 */
export class GliderModel {
  readonly object = new THREE.Group();

  constructor() {
    const sail = new THREE.Mesh(buildSail(), new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.75, side: THREE.DoubleSide,
    }));
    const point = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
    const top = point(0.45, nose.y, 0);
    const tubes = [
      tube(point(nose.x, nose.y, 0), point(nose.x - rootChord - 0.3, nose.y - 0.02, 0), 0.025),
      tube(point(bar.x, bar.y, -bar.halfWidth), point(bar.x, bar.y, bar.halfWidth), 0.017),
    ];
    for (const side of [1, -1]) {
      tubes.push(
        tube(sailPoint(side, 0, 0), sailPoint(side, 1, 0), 0.03),
        tube(top, point(bar.x, bar.y, side * bar.halfWidth), 0.017),
      );
    }
    const frame = new THREE.Mesh(
      mergeGeometries(tubes), new THREE.MeshStandardMaterial({ color: 0x33393c, roughness: 0.4, metalness: 0.6 }),
    );
    for (const part of [sail, frame]) {
      part.castShadow = true;
      this.object.add(part);
    }
    this.setOpening(0);
  }

  /** 0 is folded and hidden, 1 is fully open. */
  setOpening(opening: number): void {
    this.object.visible = opening > 0;
    this.object.scale.set(0.6 + 0.4 * opening, 1, Math.max(0.05, opening));
  }
}
