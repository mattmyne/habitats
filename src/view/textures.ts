import * as THREE from 'three';

const makeCanvas = (width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return [canvas, canvas.getContext('2d')!];
};

/** Small repeatable random numbers, so the station looks the same on every visit. */
export const makeRandom = (seed: number) => (): number => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const toTexture = (canvas: HTMLCanvasElement, repeating: boolean): THREE.CanvasTexture => {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  if (repeating) {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
  }
  return texture;
};

const speckle = (
  g: CanvasRenderingContext2D, size: number, count: number, seed: number, strength: number, dot: number,
): void => {
  const random = makeRandom(seed);
  for (let i = 0; i < count; i++) {
    const light = random() > 0.5;
    g.fillStyle = light ? `rgba(255,255,255,${random() * strength})` : `rgba(0,0,0,${random() * strength})`;
    g.fillRect(random() * size, random() * size, dot * (0.5 + random()), dot * (0.5 + random()));
  }
};

export const plateTexture = (base: string, seam: string, divisions: number): THREE.CanvasTexture => {
  const size = 1024;
  const [canvas, g] = makeCanvas(size, size);
  const random = makeRandom(7);
  const cell = size / divisions;
  for (let i = 0; i < divisions; i++) {
    for (let j = 0; j < divisions; j++) {
      g.fillStyle = base;
      g.fillRect(i * cell, j * cell, cell, cell);
      g.fillStyle = `rgba(0,0,0,${random() * 0.07})`;
      g.fillRect(i * cell, j * cell, cell, cell);
    }
  }
  speckle(g, size, 9000, 11, 0.05, 3);
  g.strokeStyle = seam;
  g.lineWidth = 5;
  for (let i = 0; i <= divisions; i++) {
    g.beginPath();
    g.moveTo(i * cell, 0);
    g.lineTo(i * cell, size);
    g.moveTo(0, i * cell);
    g.lineTo(size, i * cell);
    g.stroke();
  }
  g.fillStyle = seam;
  for (let i = 0; i < divisions; i++) {
    for (let j = 0; j < divisions; j++) {
      for (const [dx, dy] of [[0.07, 0.07], [0.93, 0.07], [0.07, 0.93], [0.93, 0.93]]) {
        g.beginPath();
        g.arc((i + dx) * cell, (j + dy) * cell, 5, 0, Math.PI * 2);
        g.fill();
      }
    }
  }
  return toTexture(canvas, true);
};

export const grassTexture = (): THREE.CanvasTexture => {
  const size = 1024;
  const [canvas, g] = makeCanvas(size, size);
  g.fillStyle = '#4c7a35';
  g.fillRect(0, 0, size, size);
  const random = makeRandom(3);
  for (let i = 0; i < 26000; i++) {
    g.strokeStyle = `hsla(${88 + random() * 28},${35 + random() * 25}%,${20 + random() * 26}%,0.55)`;
    const x = random() * size;
    const y = random() * size;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (random() - 0.5) * 9, y + (random() - 0.5) * 14);
    g.stroke();
  }
  return toTexture(canvas, true);
};

export const rubberTexture = (): THREE.CanvasTexture => {
  const size = 512;
  const [canvas, g] = makeCanvas(size, size);
  g.fillStyle = '#a5492f';
  g.fillRect(0, 0, size, size);
  speckle(g, size, 14000, 5, 0.16, 2.5);
  return toTexture(canvas, true);
};

export const crateTexture = (): THREE.CanvasTexture => {
  const size = 256;
  const [canvas, g] = makeCanvas(size, size);
  g.fillStyle = '#c79a4b';
  g.fillRect(0, 0, size, size);
  speckle(g, size, 1500, 9, 0.08, 3);
  g.strokeStyle = '#6d5122';
  g.lineWidth = 14;
  g.strokeRect(7, 7, size - 14, size - 14);
  g.lineWidth = 6;
  g.strokeRect(44, 44, size - 88, size - 88);
  return toTexture(canvas, false);
};

/** Painted floor lettering on a transparent background, with an optional arrow above it. */
export const letteringTexture = (text: string, arrow: boolean): THREE.CanvasTexture => {
  const [canvas, g] = makeCanvas(1024, arrow ? 512 : 256);
  g.fillStyle = '#f4efe2';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 128px "Segoe UI", system-ui, sans-serif';
  g.fillText(text, 512, arrow ? 400 : 128, 1000);
  if (arrow) {
    g.beginPath();
    g.moveTo(512, 20);
    g.lineTo(660, 170);
    g.lineTo(562, 170);
    g.lineTo(562, 300);
    g.lineTo(462, 300);
    g.lineTo(462, 170);
    g.lineTo(364, 170);
    g.closePath();
    g.fill();
  }
  return toTexture(canvas, false);
};
