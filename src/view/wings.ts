import * as THREE from 'three';

/** Panels of fabric in each wing. */
const panels = 6;
/** Strips along each panel, so that it can curve. */
const strips = 6;
const length = 3.2;
/** How far the wing tips curve forward, so that the pair forms a cup that catches the air. */
const tipForward = 2;
/** Angles of the top and bottom edges above the horizontal, when open. */
const topAngle = THREE.MathUtils.degToRad(75);
const bottomAngle = THREE.MathUtils.degToRad(-15);
const shoulder = { back: 0.16, height: 1.38, sideways: 0.14 };

const vertexCount = 2 * panels * strips * 6;

/**
 * The player's wings, in the same axes as their figure: x forward, y up, z to the right, with the
 * origin at the feet. Each is a fan of fabric that closes upwards behind the shoulder.
 */
export class Wings {
  readonly object: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly positions = new THREE.BufferAttribute(new Float32Array(vertexCount * 3), 3);
  private opening = -1;

  constructor() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', this.positions);
    const colours = new Float32Array(vertexCount * 3);
    const stripes = [new THREE.Color(0xe07b2c), new THREE.Color(0xf3ead8)];
    for (let i = 0; i < vertexCount; i++) {
      stripes[Math.floor(i / (strips * 6)) % 2].toArray(colours, i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    this.object = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.8, side: THREE.DoubleSide, flatShading: true,
    }));
    this.object.castShadow = true;
    this.object.frustumCulled = false; // The shape changes, so a stored bounding sphere would be wrong.
    this.setOpening(0);
  }

  /** 0 is folded and hidden, 1 is fully open. */
  setOpening(opening: number): void {
    if (opening === this.opening) return;
    this.opening = opening;
    this.object.visible = opening > 0;
    let vertex = 0;
    for (const side of [1, -1]) {
      const put = (panel: number, strip: number): void => {
        const open = topAngle + ((bottomAngle - topAngle) * panel) / panels;
        const angle = Math.PI / 2 + (open - Math.PI / 2) * opening;
        const along = strip / strips;
        const reach = along * length * (0.3 + 0.7 * opening);
        this.positions.setXYZ(
          vertex++,
          -shoulder.back + tipForward * opening * along ** 2,
          shoulder.height + reach * Math.sin(angle),
          side * (shoulder.sideways + reach * Math.cos(angle)),
        );
      };
      for (let panel = 0; panel < panels; panel++) {
        for (let strip = 0; strip < strips; strip++) {
          put(panel, strip);
          put(panel, strip + 1);
          put(panel + 1, strip + 1);
          put(panel, strip);
          put(panel + 1, strip + 1);
          put(panel + 1, strip);
        }
      }
    }
    this.positions.needsUpdate = true;
  }
}
