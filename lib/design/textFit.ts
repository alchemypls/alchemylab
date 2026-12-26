// A vector page's fit, measured without a browser: each text element laid out the way TextBox draws it (pre-wrap,
// overflow-wrap anywhere, line-height 1.3, caps = uppercase + 0.16em tracking, a topic link's glyph after the words) with
// the page fonts' real advance widths, and every shown element checked against the artboard, as VectorArtboard does.
// The same verdict the canvas reports, from the file alone, so design:check never waits for a page to be opened.
// Pure: the font widths come in as `advance` (fontFaces.ts reads them from disk). Relative imports only.
import { boundText, type KnowledgeIndex } from './bind';
import { drawOrder, layersOf } from './layers';
import { linkTarget, pageSize, type Bible, type DesignPage, type FitReport } from './types';
import { outOfBounds, visualBounds, type VText } from './vector';
import type { PageFont } from './pageFonts';

/** em width of a character in a page font, or null when no page font has it */
export type Advance = (font: PageFont, weight: number, cp: number) => number | null;

/** A character no page font has: the browser borrows a system font, so its width is a guess (a wide one) */
export const UNKNOWN_EM = 1;
const LINE = 1.3, TRACK = 0.16, GLYPH = 0.35 + 0.72;   // LinkGlyph: margin + width, in em

// Break opportunities: after a space (kept on the line, it hangs) and after a hyphen or dash between words
const PIECE = /[^ \-‐–—]*(?:[\-‐–—]+(?=[^ \-‐–—])| +|[\-‐–—]+ *|$)/g;

/** Lines a text takes in a box `w` wide, breaking as Chrome does for pre-wrap + overflow-wrap: anywhere. `tail`: the
 *  width of an unbreakable piece after the last word (a link's glyph) */
export function lineCount(text: string, w: number, width: (s: string) => number, tail = 0): number {
  const fits = (x: number) => x <= w + 0.01;
  let lines = 0;
  const paras = text.split('\n');
  paras.forEach((para, i) => {
    let cur = 0;
    lines++;
    const pieces = (para.match(PIECE) ?? []).filter(Boolean).map((p) => ({ bw: width(p.replace(/ +$/, '')), full: width(p), body: p.replace(/ +$/, '') }));
    if (tail && i === paras.length - 1) pieces.push({ bw: tail, full: tail, body: '' });
    for (const { bw, full, body } of pieces) {
      if (cur > 0 && !fits(cur + bw)) { lines++; cur = 0; }
      if (cur === 0 && !fits(bw) && body) {   // longer than a line: breaks anywhere
        let line = 0;
        for (const ch of body) { const c = width(ch); if (line > 0 && !fits(line + c)) { lines++; line = 0; } line += c; }
        cur = line + (full - bw);
      } else cur += full;
    }
  });
  return lines;
}

export interface MeasuredFit extends Omit<FitReport, 'hash' | 'at'> { unknown: string[] }   // unknown: characters no page font has

export function measurePage(page: DesignPage, bible: Bible | null, knowledge: KnowledgeIndex | null, advance: Advance): MeasuredFit {
  const els = page.elements ?? [];
  const { width: W, height: H } = pageSize(page);
  const shown = drawOrder(els, layersOf(page));
  const overflowing: string[] = [], unknown = new Set<string>();
  let overflowPx = 0;
  for (const el of shown) {
    if (el.type !== 'text') continue;
    const t = el as VText, size = t.size ?? 24, font = (t.font === 'serif' || t.font === 'mono' ? t.font : 'sans') as PageFont;
    let text = t.bind ? (boundText(t.bind, bible, knowledge) ?? '') : t.text;
    if (t.caps) text = text.toUpperCase();
    const track = t.caps ? TRACK * size : 0;
    const width = (s: string) => {
      let a = 0;
      for (const ch of s) {
        const em = advance(font, t.weight ?? 400, ch.codePointAt(0)!);
        if (em === null) unknown.add(ch);
        a += (em ?? UNKNOWN_EM) * size + track;
      }
      return a;
    };
    const shape = t.bg ? t.bgShape ?? 'block' : null;
    const padX = shape === 'ellipse' ? t.w * 0.15 : shape ? 12 : 0, padY = shape === 'ellipse' ? t.h * 0.15 : shape ? 8 : 0;
    const tail = linkTarget(t.link, bible) ? GLYPH * size : 0;
    const lines = text || tail ? lineCount(text, Math.max(t.w - 2 * padX, 1), width, tail) : 0;   // an empty box has no line
    const over = Math.round(lines * size * LINE) - Math.round(Math.max(t.h - 2 * padY, 1));   // offsetHeight − clientHeight
    if (over > 0) { overflowing.push(t.id); overflowPx = Math.max(overflowPx, over); }
  }
  const ids = new Set(shown.map((x) => x.id));
  for (const el of els) if (ids.has(el.id) && el.type !== 'line' && outOfBounds(visualBounds(el, els), { width: W, height: H })) overflowing.push(el.id);
  return { fits: overflowing.length === 0, overflowPx, overflowing, unknown: Array.from(unknown) };
}
