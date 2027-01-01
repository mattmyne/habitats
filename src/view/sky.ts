import * as THREE from 'three';
import { makeRandom } from '../random';

/** Stars and a planet. The group is turned as a whole, and the sunlight on the planet turns with it. */
export const buildSky = (): THREE.Group => {
  const group = new THREE.Group();
  const random = makeRandom(42);
  const count = 6000;
  const positions = new Float32Array(count * 3);
  const colours = new Float32Array(count * 3);
  const colour = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const z = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    positions.set([r * Math.cos(angle) * 5000, r * Math.sin(angle) * 5000, z * 5000], i * 3);
    const brightness = 0.15 + 0.85 * random() ** 4;
    colour.setHSL(random() < 0.3 ? 0.07 : 0.6, 0.35 * random(), 0.85).multiplyScalar(brightness);
    colours.set([colour.r, colour.g, colour.b], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const stars = new THREE.Points(geometry, new THREE.PointsMaterial({
    size: 2.2, sizeAttenuation: false, vertexColors: true, depthWrite: false,
  }));
  stars.frustumCulled = false;
  group.add(stars);

  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(900, 96, 64),
    new THREE.ShaderMaterial({
      uniforms: { sun: { value: new THREE.Vector3(-0.75, 0.35, 0.55).normalize() } },
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        varying vec3 vWorld;
        varying vec3 vNormalWorld;
        void main() {
          vLocal = normalize(position);
          vNormalWorld = normalize(mat3(modelMatrix) * normal);
          vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 sun;
        varying vec3 vLocal;
        varying vec3 vWorld;
        varying vec3 vNormalWorld;
        float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float noise(vec3 x) {
          vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float fbm(vec3 p) { float s = 0.0; float a = 0.5; for (int i = 0; i < 6; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
        void main() {
          vec3 n = normalize(vNormalWorld);
          float land = smoothstep(0.50, 0.54, fbm(vLocal * 2.2 + 3.0));
          float cloud = smoothstep(0.50, 0.72, fbm(vLocal * vec3(3.2, 5.5, 3.2) + 11.0));
          vec3 ground = mix(vec3(0.10, 0.22, 0.07), vec3(0.42, 0.32, 0.17), smoothstep(0.4, 0.65, fbm(vLocal * 6.0)));
          vec3 colour = mix(vec3(0.015, 0.07, 0.20), ground, land);
          colour = mix(colour, vec3(0.85), cloud * 0.85);
          float day = smoothstep(-0.12, 0.35, dot(normalize(vLocal), sun));
          vec3 toEye = normalize(cameraPosition - vWorld);
          float rim = pow(1.0 - max(dot(n, toEye), 0.0), 3.0);
          gl_FragColor = vec4(colour * (0.01 + day) + vec3(0.25, 0.5, 1.0) * rim * day * 0.9, 1.0);
          #include <colorspace_fragment>
        }`,
    }),
  );
  planet.position.set(1500, 750, -3000);
  group.add(planet);
  return group;
};
