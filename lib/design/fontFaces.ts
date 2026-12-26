// The page fonts on disk, for measuring text outside a browser (design:check) and for inlining into exports: parses
// lib/design/page-fonts.css and picks a face as a browser would (family stack, weight matching, unicode-range).
// Node only (reads files). Relative imports only: design:check runs it through jiti.
import { readFileSync } from 'fs';
import path from 'path';
import { readFont, type FontMetrics } from './fontMetrics';
import { PAGE_FAMILIES, type PageFont } from './pageFonts';

export const PAGE_FONTS_CSS = path.join(process.cwd(), 'lib', 'design', 'page-fonts.css');

export interface Face { family: string; weight: number; file: string; ranges: [number, number][] | null; block: string }

export function pageFaces(cssFile = PAGE_FONTS_CSS): Face[] {
  const css = readFileSync(cssFile, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return Array.from(css.matchAll(/@font-face\s*\{([^}]*)\}/g)).map((m) => {
    const body = m[1];
    const get = (k: string) => body.match(new RegExp(`${k}\\s*:\\s*([^;]+);`))?.[1].trim();
    const url = body.match(/url\(['"]?([^'")]+)['"]?\)/)?.[1];
    if (!url) throw new Error('page-fonts.css: a face without a url');
    const range = get('unicode-range');
    return {
      family: (get('font-family') ?? '').replace(/['"]/g, ''),
      weight: Number(get('font-weight') ?? 400),
      file: path.resolve(path.dirname(cssFile), url),
      ranges: range ? range.split(',').map((r: string) => {
        const [a, b] = r.trim().replace(/^U\+/i, '').split('-').map((h: string) => parseInt(h, 16));
        return [a, b ?? a] as [number, number];
      }) : null,
      block: m[0],
    };
  });
}

// CSS font matching for weight: 400–500 look up to 500 first, then down, then up; lighter asks look down first,
// heavier ones up first.
export function matchWeight(want: number, have: number[]): number {
  const up = have.filter((w) => w >= want).sort((a, b) => a - b), down = have.filter((w) => w < want).sort((a, b) => b - a);
  if (want >= 400 && want <= 500) {
    const mid = up.filter((w) => w <= 500);
    return mid[0] ?? down[0] ?? up[0];
  }
  return want < 400 ? (down[0] ?? up[0] ?? have[0]) : (up[0] ?? down[0]);
}

// Advance width of a character (in em) as a page font draws it: the first family in the stack that has it. null = no
// page font has it (the browser falls back to a system font, so its width isn't known)
export type Advance = (cp: number) => number | null;

export function pageFontMeasure(faces = pageFaces()): (font: PageFont, weight: number) => Advance {
  const metrics = new Map<string, FontMetrics>();
  const load = (f: Face) => { let m = metrics.get(f.file); if (!m) metrics.set(f.file, (m = readFont(readFileSync(f.file)))); return m; };
  const cache = new Map<string, Advance>();
  return (font, weight) => {
    const key = `${font}:${weight}`;
    let adv = cache.get(key);
    if (adv) return adv;
    const sets = PAGE_FAMILIES[font].map((fam) => {
      const own = faces.filter((f) => f.family === fam);
      const w = matchWeight(weight, Array.from(new Set(own.map((f) => f.weight))));
      return own.filter((f) => f.weight === w);
    });
    adv = (cp) => {
      for (const set of sets) for (const f of set) {
        if (f.ranges && !f.ranges.some(([a, b]) => cp >= a && cp <= b)) continue;
        const m = load(f);
        if (m.has(cp)) return m.advance(cp) / m.upm;
      }
      return null;
    };
    cache.set(key, adv);
    return adv;
  };
}

// page-fonts.css with every face's file inlined as a data URI, for a page printed outside the app (bible:export)
export function inlinedPageFonts(faces = pageFaces()): string {
  return faces.map((f) => f.block.replace(/url\([^)]*\)/, `url(data:font/woff2;base64,${readFileSync(f.file).toString('base64')})`)).join('\n');
}
