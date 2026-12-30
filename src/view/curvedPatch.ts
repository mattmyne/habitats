import * as THREE from 'three';

export interface PatchOptions {
  /** Which way the surface faces. */
  facing?: 'axis' | 'outside';
  /**
   * How the texture is laid on. A number repeats it that many times round a full circle, with
   * the same scale along the axis. A direction stretches it once over the patch, with its top
   * towards that direction, so lettering reads correctly to someone facing that way.
   */
  texture?: number | 'spinward' | 'antispinward';
}

/** Straight pieces needed for a full circle to stay within about 1 mm of a true curve. */
const segmentsRound = (radius: number): number => Math.max(256, Math.ceil(Math.PI * Math.sqrt(radius / 0.002)));

/** Part of a cylinder about the z axis. */
export const curvedPatch = (
  radius: number, fromAngle: number, toAngle: number, fromZ: number, toZ: number,
  { facing = 'axis', texture = 'spinward' }: PatchOptions = {},
): THREE.BufferGeometry => {
  const segments = Math.max(2, Math.ceil(((toAngle - fromAngle) / (2 * Math.PI)) * segmentsRound(radius)));
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const sign = facing === 'axis' ? -1 : 1;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const angle = fromAngle + (toAngle - fromAngle) * t;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (const end of [0, 1]) {
      const z = end === 0 ? fromZ : toZ;
      positions.push(radius * c, radius * s, z);
      normals.push(sign * c, sign * s, 0);
      if (texture === 'spinward') uvs.push(end, t);
      else if (texture === 'antispinward') uvs.push(1 - end, 1 - t);
      else uvs.push((angle / (2 * Math.PI)) * texture, (z / (2 * Math.PI * radius)) * texture);
    }
    if (i === segments) continue;
    const a = i * 2;
    if (facing === 'axis') index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    else index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  return geometry;
};
