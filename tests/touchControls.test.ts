import { describe, expect, it } from 'vitest';
import { buttonsFor, stickPush, type TouchSituation } from '../src/touchControls';

const standing: TouchSituation = { mode: 'ground', gliding: false, height: 0, nearLadder: false, pace: 'Walk' };
const labels = (situation: Partial<TouchSituation>): (string | undefined)[] => {
  const { main, context, extra } = buttonsFor({ ...standing, ...situation });
  return [main?.label, context?.label, extra?.label];
};

describe('touch buttons', () => {
  it('offer what can be done on the floor, on the ladder and in the air', () => {
    expect(labels({})).toEqual(['Jump', 'Walk', undefined]);
    expect(labels({ pace: 'Sprint', nearLadder: true })).toEqual(['Jump', 'Sprint', 'Ladder']);
    expect(labels({ mode: 'ladder', height: 5, nearLadder: true })).toEqual(['Push off', 'Let go', undefined]);
    expect(labels({ mode: 'air', height: 5 })).toEqual(['Jet', 'Glider', undefined]);
  });

  it('stay the same during an ordinary jump, so that a second tap does not do something else', () => {
    expect(labels({ mode: 'air', height: 0.5 })).toEqual(labels({}));
  });

  it('let a glider be folded at any height', () => {
    expect(labels({ mode: 'air', gliding: true, height: 0.5 })).toEqual(['Jet', 'Fold', undefined]);
  });

  it('always let a ball be thrown or dropped', () => {
    for (const mode of ['ground', 'ladder', 'air'] as const) {
      const { throw: thrown, drop } = buttonsFor({ ...standing, mode, height: 5 });
      expect([thrown?.code, drop?.code]).toEqual(['KeyG', 'KeyQ']);
    }
  });
});

describe('touch stick', () => {
  it('goes further the more it is pushed, up to its reach', () => {
    expect(stickPush(0, -50, 50)).toEqual({ forward: 1, strafe: 0 });
    expect(stickPush(0, -500, 50)).toEqual({ forward: 1, strafe: 0 });
    expect(stickPush(50, 0, 50)).toEqual({ forward: 0, strafe: 1 });
    const half = stickPush(0, 25, 50).forward;
    expect(half).toBeLessThan(-0.3);
    expect(half).toBeGreaterThan(-0.5);
  });

  it('ignores a small push, and a thumb that is not quite straight', () => {
    expect(stickPush(5, -5, 50)).toEqual({ forward: 0, strafe: 0 });
    expect(stickPush(6, -48, 50).strafe).toBe(0);
  });

  it('never asks for more than full speed in any direction', () => {
    const { forward, strafe } = stickPush(200, -200, 50);
    expect(Math.hypot(forward, strafe)).toBeLessThanOrEqual(1);
  });
});
