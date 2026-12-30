import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { length, sub, type Vec3 } from '../physics/vec3';

export interface PathStyle {
  colour: number;
  /** For lines made with extend: the colour of the parts on the ground. */
  groundColour?: number;
  /** Pixels. */
  width: number;
  opacity?: number;
}

const interleavedBuffer = (geometry: LineSegmentsGeometry, name: string): THREE.InterleavedBuffer => {
  const buffer = (geometry.attributes[name] as THREE.InterleavedBufferAttribute).data as THREE.InterleavedBuffer;
  return buffer.setUsage(THREE.DynamicDrawUsage);
};

/** A thick line whose points change often. Its buffer is allocated once and then reused. */
export class PathLine {
  readonly object: LineSegments2;
  private readonly data: Float32Array;
  private readonly buffer: THREE.InterleavedBuffer;
  private readonly colours: { buffer: THREE.InterleavedBuffer; air: number[]; ground: number[] } | null = null;
  /** For lines made with extend: the segments finished so far, and where the next one starts. */
  private finished = 0;
  private corner: Vec3 | null = null;
  private cornerOnGround = false;

  constructor(private readonly maxSegments: number, style: PathStyle) {
    const geometry = new LineSegmentsGeometry();
    geometry.setPositions(new Float32Array(maxSegments * 6));
    this.buffer = interleavedBuffer(geometry, 'instanceStart');
    this.data = this.buffer.array as Float32Array;
    if (style.groundColour !== undefined) {
      geometry.setColors(new Float32Array(maxSegments * 6));
      // Each segment has a colour at both ends.
      const bothEnds = (hex: number): number[] => {
        const colour = new THREE.Color(hex).toArray();
        return [...colour, ...colour];
      };
      this.colours = {
        buffer: interleavedBuffer(geometry, 'instanceColorStart'),
        air: bothEnds(style.colour),
        ground: bothEnds(style.groundColour),
      };
    }
    this.object = new LineSegments2(geometry, new LineMaterial({
      color: this.colours ? 0xffffff : style.colour, vertexColors: this.colours !== null,
      linewidth: style.width, transparent: true, opacity: style.opacity ?? 1, depthWrite: false,
    }));
    this.object.frustumCulled = false;
    this.clear();
  }

  clear(): void {
    this.finished = 0;
    this.corner = null;
    this.object.geometry.instanceCount = 0;
    this.object.visible = false;
  }

  setPoints(points: readonly Vec3[]): void {
    let used = 0;
    for (let i = 1; (i < points.length) && (used < this.maxSegments); i++) {
      const a = points[i - 1];
      const b = points[i];
      this.data.set([a.x, a.y, a.z, b.x, b.y, b.z], used * 6);
      used++;
    }
    this.object.geometry.instanceCount = used;
    this.object.visible = used > 0;
    this.buffer.needsUpdate = true;
  }

  /**
   * Lengthens the line to a new end point. Points closer together than the spacing are merged, so
   * a slow ball does not use up the line. Once the line is full, its oldest part disappears.
   * A segment has the ground colour only if both its ends are on the ground, so a fast bounce
   * leaves little or no mark of its own.
   */
  extend(end: Vec3, spacing: number, onGround = false): void {
    if (!this.corner) {
      this.corner = end;
      this.cornerOnGround = onGround;
    }
    const { corner, colours, maxSegments } = this;
    const start = (this.finished % maxSegments) * 6;
    this.write(this.buffer, start, [corner.x, corner.y, corner.z, end.x, end.y, end.z]);
    if (colours) {
      this.write(colours.buffer, start, (this.cornerOnGround && onGround) ? colours.ground : colours.air);
    }
    this.object.geometry.instanceCount = Math.min(this.finished + 1, maxSegments);
    if (length(sub(end, corner)) >= spacing) {
      this.finished++;
      this.corner = end;
      this.cornerOnGround = onGround;
    }
  }

  /** Changes one segment, sending only that part to the graphics card. */
  private write(buffer: THREE.InterleavedBuffer, start: number, values: number[]): void {
    buffer.array.set(values, start);
    if (buffer.updateRanges.length < 64) {
      buffer.addUpdateRange(start, 6);
    } else {
      // Changes have piled up while the line was hidden, so send everything.
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(0, buffer.array.length);
    }
    buffer.needsUpdate = true;
  }
}
