import { describe, expect, it } from 'vitest';
import { pinchView } from './useSheetView';
import { viewOnlyFor } from './useViewOnly';

const start = { x: 100, y: 50, scale: 0.5 };
const sheetAt = (v: typeof start, p: { x: number; y: number }) => ({ x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale });

describe('pinch zoom', () => {
  it('follows the fingers’ spread and keeps the sheet point under their middle', () => {
    const a0 = { x: 200, y: 200 }, b0 = { x: 300, y: 200 }, a1 = { x: 150, y: 200 }, b1 = { x: 350, y: 200 };
    const v = pinchView(start, a0, b0, a1, b1);
    expect(v.scale).toBeCloseTo(1);
    expect(sheetAt(v, { x: 250, y: 200 })).toEqual(sheetAt(start, { x: 250, y: 200 }));
  });
  it('pans with the fingers when they move together', () => {
    const v = pinchView(start, { x: 200, y: 200 }, { x: 300, y: 200 }, { x: 240, y: 230 }, { x: 340, y: 230 });
    expect(v).toEqual({ scale: 0.5, x: 140, y: 80 });
  });
  it('stays within the zoom limits, still about the fingers’ middle', () => {
    const a0 = { x: 200, y: 200 }, b0 = { x: 300, y: 200 };
    const v = pinchView(start, a0, b0, { x: 0, y: 200 }, { x: 500, y: 200 }, 0.25, 2);
    expect(v.scale).toBe(2);
    expect(sheetAt(v, { x: 250, y: 200 })).toEqual(sheetAt(start, { x: 250, y: 200 }));
    expect(pinchView(start, a0, b0, { x: 249, y: 200 }, { x: 251, y: 200 }, 0.25, 2).scale).toBe(0.25);
  });
});

describe('phone mode', () => {
  it('is on for a small screen, or a touch screen with no mouse', () => {
    expect(viewOnlyFor({ narrow: true, touch: true, mouse: false })).toBe(true);    // a phone
    expect(viewOnlyFor({ narrow: true, touch: false, mouse: true })).toBe(true);    // a narrow window
    expect(viewOnlyFor({ narrow: false, touch: true, mouse: false })).toBe(true);   // a tablet
    expect(viewOnlyFor({ narrow: false, touch: true, mouse: true })).toBe(false);   // a touch laptop
    expect(viewOnlyFor({ narrow: false, touch: false, mouse: true })).toBe(false);  // a desktop
  });
});
