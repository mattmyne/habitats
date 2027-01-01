import { describe, expect, it } from 'vitest';
import { Shake, shakeSize } from '../src/shake';

const dt = 1 / 60;

describe('shake', () => {
  it('happens only for a hard knock, and is bigger the harder it is', () => {
    expect(shakeSize(3, 5.5)).toBe(0);
    expect(shakeSize(5.5, 5.5)).toBe(0);
    expect(shakeSize(7, 5.5)).toBeGreaterThan(0.01);
    expect(shakeSize(9, 5.5)).toBeGreaterThan(shakeSize(7, 5.5));
    expect(shakeSize(100, 5.5)).toBe(0.05);
  });

  it('starts at once, stays within its size and is over in about a third of a second', () => {
    const shake = new Shake();
    shake.start(0.05);
    let most = 0;
    for (let i = 0; i < 21; i++) {
      shake.advance(dt);
      most = Math.max(most, Math.hypot(shake.up, shake.right));
    }
    expect(most).toBeGreaterThan(0.02);
    expect(most).toBeLessThan(0.05);
    shake.advance(dt);
    expect(Math.hypot(shake.up, shake.right)).toBeLessThan(1e-9);
  });

  it('is not cut short by a smaller knock', () => {
    const [alone, both] = [new Shake(), new Shake()];
    for (const shake of [alone, both]) {
      shake.start(0.05);
      shake.advance(dt);
    }
    both.start(0.01);
    alone.advance(dt);
    both.advance(dt);
    expect([both.up, both.right]).toEqual([alone.up, alone.right]);
  });
});
