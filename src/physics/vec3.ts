/** Minimal immutable vector maths, so the physics has no dependency on the renderer. */
export interface Vec3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const vec = (x: number, y: number, z: number): Vec3 => ({ x, y, z });
export const zero: Vec3 = vec(0, 0, 0);

export const add = (a: Vec3, b: Vec3): Vec3 => vec(a.x + b.x, a.y + b.y, a.z + b.z);
export const sub = (a: Vec3, b: Vec3): Vec3 => vec(a.x - b.x, a.y - b.y, a.z - b.z);
export const scale = (a: Vec3, s: number): Vec3 => vec(a.x * s, a.y * s, a.z * s);
/** a + b * s */
export const addScaled = (a: Vec3, b: Vec3, s: number): Vec3 =>
  vec(a.x + b.x * s, a.y + b.y * s, a.z + b.z * s);
export const dot = (a: Vec3, b: Vec3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const cross = (a: Vec3, b: Vec3): Vec3 =>
  vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
export const length = (a: Vec3): number => Math.hypot(a.x, a.y, a.z);
export const normalise = (a: Vec3, fallback: Vec3 = zero): Vec3 => {
  const l = length(a);
  return l > 1e-12 ? scale(a, 1 / l) : fallback;
};

/** Rotate about the z axis (the habitat's spin axis). */
export const rotateZ = (a: Vec3, angle: number): Vec3 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return vec(c * a.x - s * a.y, s * a.x + c * a.y, a.z);
};

/** Rotate about any unit axis (Rodrigues' formula). */
export const rotateAbout = (a: Vec3, axis: Vec3, angle: number): Vec3 => {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = dot(axis, a) * (1 - c);
  const w = cross(axis, a);
  return vec(a.x * c + w.x * s + axis.x * k, a.y * c + w.y * s + axis.y * k, a.z * c + w.z * s + axis.z * k);
};

/** Signed difference between two angles, wrapped to -pi..pi. */
export const angleDifference = (a: number, b: number): number => {
  const d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) return d - 2 * Math.PI;
  if (d < -Math.PI) return d + 2 * Math.PI;
  return d;
};
