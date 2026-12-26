import { describe, expect, it } from 'vitest';
import { existsSync } from 'fs';
import { fitInputs, lineCount, lineLayout, measurePage } from './textFit';
import { pageFaces, pageFontMeasure } from './fontFaces';
import type { Bible, DesignPage } from './types';
import type { VaultAsset } from './vault';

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
  it('a tab runs to the next stop, 8 spaces apart, and breaks like a space', () => {
    expect(lineCount('a\tb', 90, tenPx)).toBe(1);    // a, then the stop at 80: b ends at 90
    expect(lineCount('a\tbb', 90, tenPx)).toBe(2);   // two letters don't fit after it
    expect(lineCount('a\tb', 89, tenPx)).toBe(2);
    expect(lineLayout('aaaaaaaa\tb', 200, tenPx).widest).toBe(170);   // a tab right at a stop runs to the next one
  });
  it('the widest line is wider than the box only when one letter is', () => {
    expect(lineLayout('aaa bbb', 40, tenPx).widest).toBe(30);
    expect(lineLayout('a', 5, tenPx)).toEqual({ lines: 1, widest: 10 });
  });
  it('a last new line with nothing after it adds no line, unless a link glyph follows', () => {
    expect(lineCount('a\n', 100, tenPx)).toBe(1);
    expect(lineCount('a\n\n', 100, tenPx)).toBe(2);
    expect(lineCount('a\n', 100, tenPx, 15)).toBe(2);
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
  it('a letter wider than its box is cut off at the side', () => {
    const narrow: DesignPage = { ...page('a', 40), elements: [{ id: 'g-1', type: 'text', x: 0, y: 0, w: 5, h: 40, size: 10, text: 'a' }] };
    expect(measurePage(narrow, null, null, em)).toMatchObject({ fits: false, overflowPx: 5, overflowing: ['g-1'] });
  });
  it('a pasted tab can push the words onto a second line', () => {
    // 24px letters 0.6em wide (14.4px): a, then the tab stop at 8 spaces (115.2px); b no longer fits in 90px
    const mono = () => 0.6;
    const tab: DesignPage = { ...page('', 32), elements: [{ id: 'g-1', type: 'text', x: 0, y: 0, w: 90, h: 32, size: 24, font: 'mono', text: 'A\tB' }] };
    expect(measurePage(tab, null, null, mono)).toMatchObject({ fits: false, overflowing: ['g-1'] });
  });
  it('names characters no page font has', () => {
    expect(measurePage(page('a♩', 40), null, null, (_f, _w, cp) => (cp === 0x2669 ? null : 1)).unknown).toEqual(['♩']);
  });
});

describe('placed assets', () => {
  // A 200 × 40 shape with a 10px label 100 wide: placed at half size, so 13px of overflow inside is 6.5px on the page
  const label: VaultAsset = {
    title: 'button', blocks: [], updated: '2026-12-26', kind: 'shape',
    elements: [{ id: 'label', type: 'text', x: 0, y: 0, w: 200, h: 40, size: 10, text: 'short' }],
  } as VaultAsset;
  const page: DesignPage = {
    title: 't', blocks: [], updated: '2026-12-26',
    elements: [{ id: 'kit-1', type: 'asset', asset: 'button', x: 0, y: 0, w: 100, h: 20, texts: { label: 'a'.repeat(80) } }],
  };
  const em = () => 1;
  it('counts the text inside a placed asset, with the placement\'s own words, under the placement', () => {
    // 80 characters × 10px in a 200px box: 4 lines × 13px = 52px in 40px, 12px over, 6px on the page
    expect(measurePage(page, null, null, em, () => label)).toMatchObject({ fits: false, overflowPx: 6, overflowing: ['kit-1'] });
    const short = { ...page, elements: [{ ...page.elements![0], texts: { label: 'fits' } }] } as DesignPage;
    expect(measurePage(short, null, null, em, () => label).fits).toBe(true);
  });
  it('a report goes stale when a bound title or a placed asset changes, not the page file', () => {
    const bible = { title: 'b', template: 'game', pitch: '', created: '2026-12-26', topics: [{ id: 'core', group: 'g', title: 'Core', status: 'decided', summary: '' }] } as Bible;
    const bound: DesignPage = { title: 't', blocks: [], updated: '2026-12-26', elements: [{ id: 'g-1', type: 'text', x: 0, y: 0, w: 100, h: 20, size: 10, text: '', bind: { topic: 'core', field: 'title' } }] };
    const before = fitInputs(bound, bible, null);
    expect(fitInputs(bound, { ...bible, topics: [{ ...bible.topics[0], title: 'Core loop' }] }, null)).not.toBe(before);
    expect(fitInputs(bound, bible, null)).toBe(before);
    const other = { ...label, elements: [{ ...label.elements![0], w: 150 }] } as VaultAsset;
    expect(fitInputs(page, null, null, () => other)).not.toBe(fitInputs(page, null, null, () => label));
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
