import { type Vec3 } from '../physics/vec3';

/** Part of the window, in CSS pixels. */
export interface Rect { left: number; top: number; width: number; height: number }

export interface MarkedBall {
  /** Position relative to the camera: x right, y up, z towards the viewer. */
  readonly seen: Vec3;
  readonly radius: number;
  readonly colour: number;
  readonly moving: boolean;
  /** The last ball released, which is marked more strongly than the rest. */
  readonly latest: boolean;
  /** Text beside the marker. */
  readonly label: string;
}

export type MarkerPlace =
  | { kind: 'onScreen'; x: number; y: number; ballPixels: number }
  /** Out of view: a point on a circle round the middle of the view, and the direction to turn. */
  | { kind: 'offScreen'; x: number; y: number; angle: number };

/** Where to draw a ball's marker. Angles are clockwise from right, as on a canvas. */
export const placeMarker = (seen: Vec3, radius: number, verticalFov: number, rect: Rect): MarkerPlace => {
  const centreX = rect.left + rect.width / 2;
  const centreY = rect.top + rect.height / 2;
  const depth = -seen.z;
  if (depth > 0.01) {
    const pixelsPerSlope = rect.height / 2 / Math.tan(verticalFov / 2);
    const offsetX = (seen.x / depth) * pixelsPerSlope;
    const offsetY = (-seen.y / depth) * pixelsPerSlope;
    if ((Math.abs(offsetX) <= rect.width / 2) && (Math.abs(offsetY) <= rect.height / 2)) {
      return {
        kind: 'onScreen', x: centreX + offsetX, y: centreY + offsetY, ballPixels: (radius / depth) * pixelsPerSlope,
      };
    }
  }
  const angle = Math.atan2(-seen.y, seen.x);
  const ring = 0.28 * Math.min(rect.width, rect.height);
  return { kind: 'offScreen', x: centreX + ring * Math.cos(angle), y: centreY + ring * Math.sin(angle), angle };
};

const otherColour = '#f3efe4';
const cssColour = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

/** Draws cross-hairs over the balls on a canvas that lies on top of the 3D view. */
export class BallMarkers {
  private readonly pen: CanvasRenderingContext2D;
  private latestColour = otherColour;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.pen = canvas.getContext('2d')!;
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.canvas.width = Math.round(width * pixelRatio);
    this.canvas.height = Math.round(height * pixelRatio);
    this.pen.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  }

  /** Clears one view, so that markers from a view underneath do not show through it. */
  clear(rect: Rect): void {
    this.pen.clearRect(rect.left, rect.top, rect.width, rect.height);
  }

  /** The latest ball is marked in the given colour, to match its track in this view. */
  draw(
    balls: readonly MarkedBall[], verticalFov: number, rect: Rect, small: boolean, latestColour: number,
  ): void {
    const { pen } = this;
    this.latestColour = cssColour(latestColour);
    pen.save();
    pen.beginPath();
    pen.rect(rect.left, rect.top, rect.width, rect.height);
    pen.clip();
    for (const ball of balls) {
      const place = placeMarker(ball.seen, ball.radius, verticalFov, rect);
      if (place.kind === 'onScreen') this.drawCrosshair(ball, place, small);
      else if (ball.latest && ball.moving && !small) this.drawArrow(ball, place);
    }
    pen.restore();
  }

  private drawCrosshair(ball: MarkedBall, place: { x: number; y: number; ballPixels: number }, small: boolean): void {
    const { pen } = this;
    const { x, y, ballPixels } = place;
    // A ball that already looks large needs no marker.
    const needed = Math.min(1, Math.max(0, (14 - ballPixels) / 6));
    if (needed === 0) return;
    pen.globalAlpha = needed * (ball.latest ? 1 : ball.moving ? 0.75 : 0.35);

    if (ballPixels < 2) {
      pen.beginPath();
      pen.arc(x, y, 2, 0, 2 * Math.PI);
      pen.fillStyle = cssColour(ball.colour);
      pen.fill();
    }
    const inner = Math.max(small ? 3 : ball.latest ? 7 : 5, ballPixels + 3);
    const outer = inner + (small ? 4 : ball.latest ? 9 : 5);
    pen.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      pen.moveTo(x + dx * inner, y + dy * inner);
      pen.lineTo(x + dx * outer, y + dy * outer);
    }
    this.strokeOutlined(ball.latest ? this.latestColour : otherColour, (ball.latest && !small) ? 2 : 1.5);
    if (ball.latest && !small) this.write(ball.label, x + outer + 5, y, 'left');
  }

  private drawArrow(ball: MarkedBall, place: { x: number; y: number; angle: number }): void {
    const { pen } = this;
    const { x, y, angle } = place;
    const along = (forward: number, side: number): [number, number] => [
      x + forward * Math.cos(angle) - side * Math.sin(angle),
      y + forward * Math.sin(angle) + side * Math.cos(angle),
    ];
    pen.globalAlpha = 1;
    pen.beginPath();
    pen.moveTo(...along(-5, -10));
    pen.lineTo(...along(5, 0));
    pen.lineTo(...along(-5, 10));
    this.strokeOutlined(this.latestColour, 3);
    this.write(ball.label, ...along(-32, 0), 'center');
  }

  /** A dark edge keeps the marker visible against pale walls as well as dark sky. */
  private strokeOutlined(colour: string, width: number): void {
    const { pen } = this;
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    pen.lineWidth = width + 2.5;
    pen.strokeStyle = 'rgb(0 0 0 / 60%)';
    pen.stroke();
    pen.lineWidth = width;
    pen.strokeStyle = colour;
    pen.stroke();
  }

  private write(text: string, x: number, y: number, align: CanvasTextAlign): void {
    const { pen } = this;
    pen.font = '600 16px "Segoe UI", system-ui, sans-serif';
    pen.textAlign = align;
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    pen.lineWidth = 3;
    pen.strokeStyle = 'rgb(0 0 0 / 70%)';
    pen.strokeText(text, x, y);
    pen.fillStyle = '#fff';
    pen.fillText(text, x, y);
  }
}
