// A vector page's fit, measured without a browser: each text element laid out the way TextBox draws it (pre-wrap,
// overflow-wrap anywhere, line-height 1.3, caps = uppercase + 0.16em tracking, a topic link's glyph after the words) with
// the page fonts' real advance widths, and every shown element checked against the artboard, as VectorArtboard does.
// Text inside placed assets counts too, measured as PosedAsset draws it. The same verdict the canvas reports, from the files alone, so design:check never waits for a page to be opened.
// Pure: the font widths come in as `advance` (fontFaces.ts reads them from disk). Relative imports only.
import { boundText, type KnowledgeIndex } from './bind';
import { drawOrder, layersOf } from './layers';
import { linkTarget, pageSize, type Bible, type DesignPage, type FitReport } from './types';
import { outOfBounds, visualBounds, type VAsset, type VElement, type VText } from './vector';
import { fitBlocks, NEST_MAX, posedAsset, type VaultAsset } from './vault';
import { pageHash } from './validate';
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
  if (paras.length > 1 && paras[paras.length - 1] === '' && !tail) paras.pop();   // a last new line with nothing after it makes no line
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

export interface MeasuredFit extends Omit<FitReport, 'hash' | 'at' | 'inputs'> { unknown: string[] }   // unknown: characters no page font has

export type AssetOf = (id: string) => VaultAsset | undefined;   // the vault as placements see it: structures built

// How far one text box's words run past its bottom, in its own units (offsetHeight − clientHeight, as the canvas reads it)
function textOver(t: VText, bible: Bible | null, knowledge: KnowledgeIndex | null, advance: Advance, unknown: Set<string>, linked: boolean): number {
  const size = t.size ?? 24, font = (t.font === 'serif' || t.font === 'mono' ? t.font : 'sans') as PageFont;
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
  const tail = linked ? GLYPH * size : 0;
  const lines = text || tail ? lineCount(text, Math.max(t.w - 2 * padX, 1), width, tail) : 0;   // an empty box has no line
  return Math.round(lines * size * LINE) - Math.round(Math.max(t.h - 2 * padY, 1));
}

// The most a text inside a placed asset runs over, in page units: the asset drawn as PosedAsset draws it (its words
// bound with no bible and no link glyph, as the canvas draws them), nested assets too, up to NEST_MAX deep
function assetOver(el: VAsset, knowledge: KnowledgeIndex | null, advance: Advance, unknown: Set<string>, assetOf: AssetOf, around: string[]): number {
  if (around.includes(el.asset) || around.length >= NEST_MAX) return 0;   // drawn as a warning box: no text
  const a = assetOf(el.asset);
  if (!a) return 0;
  const { view, drawn } = posedAsset(a, el);
  const scale = Math.min(el.w / view.w, el.h / view.h);   // the view fits the box, kept in proportion (SVG's default)
  let over = 0;
  for (const x of drawn) {
    const o = x.type === 'text' ? textOver(x as VText, null, knowledge, advance, unknown, false)
      : x.type === 'asset' ? assetOver(x as VAsset, knowledge, advance, unknown, assetOf, [...around, el.asset]) : 0;
    over = Math.max(over, o);
  }
  return over * scale;
}

/** A page's fit as the canvas would report it. With `assetOf`, placed blocks are first fitted to their vault size
 *  (fitBlocks, as the canvas and the PDF draw them) and the text inside placed assets counts, under the placement's id */
export function measurePage(page: DesignPage, bible: Bible | null, knowledge: KnowledgeIndex | null, advance: Advance, assetOf?: AssetOf): MeasuredFit {
  const fitted = assetOf ? fitBlocks(page, assetOf) : page;
  const els = fitted.elements ?? [];
  const { width: W, height: H } = pageSize(fitted);
  const shown = drawOrder(els, layersOf(fitted));
  const overflowing: string[] = [], unknown = new Set<string>();
  let overflowPx = 0;
  for (const el of shown) {
    const over = el.type === 'text' ? textOver(el as VText, bible, knowledge, advance, unknown, !!linkTarget(el.link, bible))
      : el.type === 'asset' && assetOf ? assetOver(el as VAsset, knowledge, advance, unknown, assetOf, []) : 0;
    if (over > 0) { overflowing.push(el.id); overflowPx = Math.max(overflowPx, Math.round(over)); }
  }
  const ids = new Set(shown.map((x) => x.id));
  for (const el of els) if (ids.has(el.id) && el.type !== 'line' && outOfBounds(visualBounds(el, els), { width: W, height: H })) overflowing.push(el.id);
  return { fits: overflowing.length === 0, overflowPx, overflowing, unknown: Array.from(unknown) };
}

// What a page's fit depends on besides the page file: the words of its bound texts and whether its links show a glyph
// (from bible.json and every page's knowledge), and the vault assets it places, nested ones too. A fit report carries
// this as `inputs`, so editing a bound title in bible.json or an asset on Fab makes the canvas's old report stale
const assetHash = new WeakMap<object, string>();
export function fitInputs(page: DesignPage, bible: Bible | null, knowledge: KnowledgeIndex | null, assetOf?: AssetOf): string {
  const words: [string, string | null, boolean][] = [], assets: [string, string | null][] = [];
  const seen = new Set<string>();
  const walk = (els: VElement[], at: string, top: boolean) => {
    for (const e of els) {
      if (e.type === 'text' && (e.bind || (top && e.link))) words.push([`${at}${e.id}`, e.bind ? boundText(e.bind, top ? bible : null, knowledge) ?? null : null, top && !!linkTarget(e.link, bible)]);
      if (e.type !== 'asset' || seen.has(e.asset)) continue;
      seen.add(e.asset);
      const a = assetOf?.(e.asset);
      let h = a ? assetHash.get(a) : undefined;
      if (a && !h) assetHash.set(a, h = pageHash(a));
      assets.push([e.asset, h ?? null]);
      if (a) walk(a.elements ?? [], `${e.asset}/`, false);
    }
  };
  walk(page.elements ?? [], '', true);
  return pageHash({ words, assets });
}
