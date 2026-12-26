import { describe, expect, it } from 'vitest';
import { existsSync } from 'fs';
import { lineCount, measurePage } from './textFit';
import { pageFaces, pageFontMeasure } from './fontFaces';
import type { DesignPage } from './types';

const tenPx = (s: string) => Array.from(s).length * 10;

describe('lineCount', () => {
  it('breaks after spaces and lets trailing spaces hang', () => {
    expect(lineCount('aaa bbb', 70, tenPx)).toBe(1);
    expect(lineCount('aaa bbb', 69, tenPx)).toBe(2);
    expect(lineCount('aaa ', 30, tenPx)).toBe(1);
  });
  it('breaks after a hyphen, and inside a word longer than the line', () => {
    expect(lineCount('aaa-bbb', 40, tenPx)).toBe(2);
    expect(lineCount('aaaaaaaaaa', 40, tenPx)).toBe(3);
  });
  it('counts new lines, and a link glyph that wraps on its own', () => {
    expect(lineCount('a\nb', 100, tenPx)).toBe(2);
    expect(lineCount('aaa', 40, tenPx, 15)).toBe(2);
  });
});

describe('measurePage', () => {
  const page = (text: string, h: number): DesignPage => ({
    title: 't', blocks: [], updated: '2026-12-26',
    elements: [{ id: 'g-1', type: 'text', x: 0, y: 0, w: 100, h, size: 10, text }],
  });
  const em = () => 1;   // every character 1em = 10px
  it('reports a box one line short as the browser does (offsetHeight − clientHeight)', () => {
    // 4 lines × 13px = 52px in a 40px box
    expect(measurePage(page('aaaaaaaaa aaaaaaaaa aaaaaaaaa aaaaaaaaa', 40), null, null, em)).toMatchObject({ fits: false, overflowPx: 12, overflowing: ['g-1'] });
    expect(measurePage(page('aaaaaaaaa aaaaaaaaa aaaaaaaaa aaaaaaaaa', 52), null, null, em).fits).toBe(true);
  });
  it('names characters no page font has', () => {
    expect(measurePage(page('a♩', 40), null, null, (_f, _w, cp) => (cp === 0x2669 ? null : 1)).unknown).toEqual(['♩']);
  });
});

describe('page fonts', () => {
  it('every face in page-fonts.css is installed, and the stacks have their arrows', () => {
    const faces = pageFaces();
    expect(faces.length).toBeGreaterThan(0);
    for (const f of faces) expect(existsSync(f.file), f.file).toBe(true);
    const measure = pageFontMeasure(faces);
    for (const font of ['sans', 'serif', 'mono'] as const) for (const ch of 'aW→←·') expect(measure(font, 400)(ch.codePointAt(0)!), `${font} ${ch}`).toBeGreaterThan(0);
    expect(measure('sans', 700)('W'.codePointAt(0)!)!).toBeGreaterThan(measure('sans', 400)('W'.codePointAt(0)!)!);
  });
});
