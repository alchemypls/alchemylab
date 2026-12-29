// The term kit: words the pages keep using, each with its picture and a line in plain words (Bible.terms).
//   termsOnPage — the terms a page's words use: its legend (the Legend box on Ideation)
//   findCandidates — the Shape's kinds and things that aren't terms yet: what Find files as new terms (npm run terms:scan,
//                    the box's Find); other words are added by hand
//   pure edits — fileCandidates, keepTerm, dismissTerm, updateTerm, addTerm: each returns the next bible
//   legendOf, hideOnPage — a page hides terms from its own legend (page.legendHide); they stay terms everywhere else
// Relative imports only (the CLI uses this).

import { boundText, type KnowledgeIndex } from './bind';
import type { Bible, DesignPage, Term } from './types';
import type { VElement } from './vector';

// A word's key: lowercase, plural folded ("plays" → "play", "matches" → "match"), spaces single. Terms, dismissed words
// and candidates are compared by key.
export function termKey(word: string): string {
  return word.toLowerCase().replace(/[’']/g, '').split(/\s+/).filter(Boolean).map(singular).join(' ');
}
function singular(w: string) {
  if (w.length <= 3 || /(ss|is|us)$/.test(w)) return w;
  if (/(ches|shes|xes|sses)$/.test(w)) return w.slice(0, -2);
  if (/ies$/.test(w) && w.length > 4) return `${w.slice(0, -3)}y`;
  return w.endsWith('s') ? w.slice(0, -1) : w;
}

// Every way a term is written: its word, each half of "a / b", its other spellings
export function spellings(t: Term): string[] {
  const out = [t.word, ...(t.word.includes(' / ') ? t.word.split(' / ') : []), ...(t.also ?? [])];
  return Array.from(new Set(out.map((s) => s.trim()).filter(Boolean)));
}

const L = 'A-Za-z0-9\\u00C0-\\u024F';   // letters and digits, Latin with accents
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Does the text use this spelling? Whole words, any case, plural allowed; `caps`: only written in capitals
function usesSpelling(text: string, spelling: string, caps?: boolean): boolean {
  const body = caps ? esc(spelling.toUpperCase()) : esc(spelling);
  const plural = /[a-z]$/i.test(spelling) ? (caps ? '(?:S|ES)?' : '(?:s|es)?') : '';
  return new RegExp(`(^|[^${L}])${body}${plural}(?=$|[^${L}])`, caps ? '' : 'i').test(text);
}
export const usesTerm = (text: string, t: Term) => spellings(t).some((s) => usesSpelling(text, s, t.caps));

// A page's words, one string per text element (a vector page) or per piece of a block (a block page: its title and kicker,
// each block's title and words), bound text as the page shows it. `skipLinks`: leave out navigation (linked text, a links
// block); `skipBound`: leave out the bible's own words (bound text; a block page's knowledge and topics blocks)
export function pageTexts(page: DesignPage, bible: Bible | null | undefined, knowledge?: KnowledgeIndex | null, opts?: { skipLinks?: boolean; skipBound?: boolean }): string[] {
  const out: string[] = [];
  const add = (...ws: (string | undefined)[]) => { for (const w of ws) if (w?.trim()) out.push(w); };
  if (!page.elements) {
    add(page.title, page.kicker);
    for (const b of page.blocks ?? []) {
      if (b.type === 'links' && opts?.skipLinks) continue;
      if ((b.type === 'knowledge' || b.type === 'topics') && opts?.skipBound) continue;
      add(b.title);
      switch (b.type) {
        case 'text': add(b.body); break;
        case 'bullets': add(...b.items); break;
        case 'callout': add(b.text); break;
        case 'cards': for (const c of b.items) add(c.title, c.body); break;
        case 'flow': add(...b.steps); break;
        case 'stats': for (const s of b.items) add(s.label, s.value); break;
        case 'links': for (const l of b.items) add(l.label, l.note); break;
        case 'image': add(b.caption); break;
        case 'knowledge':
          for (const k of page.knowledge ?? []) if ((!b.ids || b.ids.includes(k.id)) && (!b.kinds || b.kinds.includes(k.kind))) add(k.text, k.why);
          break;
        case 'topics': {
          const groups = b.groups ?? Array.from(new Set((bible?.topics ?? []).map((t) => t.group)));
          for (const t of bible?.topics ?? []) if (groups.includes(t.group)) add(t.title, b.compact ? undefined : t.summary);
          add(...groups);
          break;
        }
      }
    }
    return out;
  }
  for (const e of page.elements as VElement[]) {
    if (e.type !== 'text') continue;
    if (opts?.skipLinks && e.link) continue;
    if (opts?.skipBound && e.bind) continue;
    add(e.bind ? boundText(e.bind, bible, knowledge) : e.text);
  }
  return out;
}

// Does the page draw this term: text bound to it (its word or plain words) or its icon (an asset element with `term`)?
// Removing such a term would leave that text blank (the Legend box refuses, GET /api/design?bible=x&termUses=id)
export const pageUsesTerm = (page: DesignPage, id: string) =>
  ((page.elements ?? []) as VElement[]).some((e) => (e.type === 'text' && !!e.bind && 'term' in e.bind && e.bind.term === id) || (e.type === 'asset' && e.term === id));

// The terms a page uses, in the bible's order: its legend. New terms included (the box marks them)
export function termsOnPage(page: DesignPage, bible: Bible | null | undefined, knowledge?: KnowledgeIndex | null): Term[] {
  const text = pageTexts(page, bible, knowledge).join('\n');
  return (bible?.terms ?? []).filter((t) => usesTerm(text, t));
}

// The page's legend split: the terms it uses that show, and those it hides (page.legendHide)
export function legendOf(page: DesignPage, bible: Bible | null | undefined, knowledge?: KnowledgeIndex | null): { shown: Term[]; hidden: Term[] } {
  const hide = new Set(page.legendHide ?? []);
  const used = termsOnPage(page, bible, knowledge);
  return { shown: used.filter((t) => !hide.has(t.id)), hidden: used.filter((t) => hide.has(t.id)) };
}

// The page with a term hidden from its legend, or shown again (the list dropped when empty)
export function hideOnPage(page: DesignPage, id: string, hidden: boolean): DesignPage {
  const rest = (page.legendHide ?? []).filter((x) => x !== id);
  const next = hidden ? [...rest, id] : rest;
  const { legendHide: _, ...p } = page;   // eslint-disable-line @typescript-eslint/no-unused-vars
  return next.length ? { ...p, legendHide: next } : p;
}

export const termIcon = (bible: Bible | null | undefined, id: string) => bible?.terms?.find((t) => t.id === id)?.icon;

// A term without an icon shows a badge with these: the first letters of its first two words
export function initials(word: string): string {
  const ws = word.split(/[\s/]+/).filter((w) => /[A-Za-z0-9\u00C0-\u024F]/.test(w));
  return (ws.length > 1 ? ws[0][0] + ws[1][0] : (ws[0] ?? '?').slice(0, 2)).toUpperCase();
}

// ── candidates ──

export interface Candidate { word: string; key: string; pages: string[]; icon?: string; from?: 'shape' }

// The Shape's kinds and things that aren't terms yet (any spelling) or were dismissed: the project's own words. Other
// words a page uses come in only by hand (addTerm), so the Glossary stays the size of the Shape plus what the user adds.
// Each comes with the pages that use its whole name and its icon (a thing's: its own or its kind's).
export function findCandidates(pages: { id: string; texts: string[] }[], bible: Bible): Candidate[] {
  const known = new Set<string>([...(bible.terms ?? []).flatMap((t) => spellings(t).map(termKey)), ...(bible.notTerms ?? []).map(termKey)]);
  const out: Candidate[] = [];
  const kindIcon = new Map((bible.kinds ?? []).map((k) => [k.id, k.icon]));
  for (const k of [...(bible.kinds ?? []), ...(bible.things ?? [])]) {
    const key = termKey(k.title);
    if (known.has(key)) continue;
    known.add(key);
    const icon = k.icon ?? ('of' in k ? kindIcon.get(k.of) : undefined);
    const on = pages.filter((p) => p.texts.some((t) => usesSpelling(t, k.title))).map((p) => p.id).sort();
    out.push({ word: k.title, key, pages: on, icon, from: 'shape' });
  }
  return out;
}

// ── pure edits ──

const slugOf = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'term';
function freeId(bible: Bible, word: string) {
  const ids = new Set((bible.terms ?? []).map((t) => t.id));
  const base = slugOf(word);
  let id = base, n = 2;
  while (ids.has(id)) id = `${base}-${n++}`;
  return id;
}

// The candidates filed as new terms (their icon, if the Shape gave one); words already terms or dismissed are skipped
export function fileCandidates(bible: Bible, cands: Candidate[]): Bible {
  let next = bible;
  const known = new Set([...(bible.terms ?? []).flatMap((t) => spellings(t).map(termKey)), ...(bible.notTerms ?? []).map(termKey)]);
  for (const c of cands) {
    if (known.has(c.key)) continue;
    known.add(c.key);
    const t: Term = { id: freeId(next, c.word), word: c.word, plain: '', state: 'new', ...(c.icon ? { icon: c.icon } : {}) };
    next = { ...next, terms: [...(next.terms ?? []), t] };
  }
  return next;
}

export const updateTerm = (bible: Bible, id: string, patch: Partial<Omit<Term, 'id'>>): Bible => ({
  ...bible,
  terms: (bible.terms ?? []).map((t) => {
    if (t.id !== id) return t;
    const n = { ...t, ...patch } as Term;
    for (const k of Object.keys(n) as (keyof Term)[]) if (n[k] === undefined || (Array.isArray(n[k]) && !(n[k] as unknown[]).length)) delete n[k];
    return n;
  }),
});

export const keepTerm = (bible: Bible, id: string) => updateTerm(bible, id, { state: undefined });

// Off the list, and its word (every spelling) never suggested again
export function dismissTerm(bible: Bible, id: string): Bible {
  const t = bible.terms?.find((x) => x.id === id);
  if (!t) return bible;
  const not = new Set([...(bible.notTerms ?? []), ...spellings(t).map(termKey)]);
  return { ...bible, terms: bible.terms!.filter((x) => x.id !== id), notTerms: Array.from(not).sort() };
}

// A term made by hand (kept); its word taken off the dismissed list
export function addTerm(bible: Bible, word: string, plain = ''): { bible: Bible; id: string } {
  const id = freeId(bible, word);
  const key = termKey(word);
  const notTerms = (bible.notTerms ?? []).filter((k) => k !== key);
  return { id, bible: { ...bible, terms: [...(bible.terms ?? []), { id, word: word.trim(), plain }], ...(bible.notTerms ? { notTerms } : {}) } };
}
