// The term kit: words the pages keep using, each with its picture and a line in plain words (Bible.terms).
//   termsOnPage — the terms a page's words use: its legend (the Legend box on Ideation)
//   findCandidates — words and two-word phrases on several pages, and the Shape's kinds and things, not terms yet:
//                    what the scan files as new terms (npm run terms:scan, the box's "look for new words")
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

// Everyday words: never a candidate on their own, and a phrase needs both its words outside this list
const STOP = new Set(`a about above across after again against all almost alone along already also although always am among an and
another any anyone anything are around as ask at away back be because been before being below best better between both but by can
cannot could did do does doing done down during each either else enough even ever every few first for from full further get gets
give given go goes going good had has have having he her here hers him his how however i if in into is it its just keep kept know
last least less let like made make makes many may me might more most much must my need needs never new next no none nor not now of
off often on once one only or other others our out over own part per put rather same see seem set several shall she should show
shows since so some something still such take than that the their them then there these they thing things this those though three
through to together too two under until up upon us use used uses using very was way we well were what when where whether which
while who whole why will with within without would yes yet you your four five six ten end ends start starts top left right
side line lines word words page pages click open opens see here note notes example examples yes ok later now first second third
already each every own same new old big small long short high low early late whole half less more most only also just each
add adds added come comes came count counts counted check checks checked stay stays stayed leave leaves left name names named
build builds built change changes changed run runs ran find finds found keep keeps hold holds held read reads write writes
written say says said tell tells look looks show shown try tries tried turn turns turned move moves moved stop stops stopped
work works worked play plays played time times data rule rules thing kind kinds sort type types case cases way ways point
number numbers lot lots kept once twice again yet able sure true false real clear clean exact plain simple given known
possible want wants wanted mean means meant call calls called follow follows next last least none every everyone everything`.split(/\s+/));

const TOKEN = /[A-Za-z0-9\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F’'.+#-]*[A-Za-z0-9\u00C0-\u024F+#]|[A-Za-z0-9\u00C0-\u024F]/g;

// Words and two-word phrases on at least `min` pages (navigation links left out: breadcrumbs and next links repeat on
// every page), plus every kind and thing title, minus what's already a term (any spelling) or was dismissed.
// Sorted by how many pages use them; the Shape's names first. A kind's icon comes along (a thing's: its own or its kind's).
export function findCandidates(pages: { id: string; texts: string[] }[], bible: Bible, min = 3, max = 40): Candidate[] {
  const known = new Set<string>([...(bible.terms ?? []).flatMap((t) => spellings(t).map(termKey)), ...(bible.notTerms ?? []).map(termKey)]);
  const seen = new Map<string, { pages: Set<string>; forms: Map<string, number> }>();
  const note = (key: string, form: string, page: string) => {
    const s = seen.get(key) ?? { pages: new Set(), forms: new Map() };
    s.pages.add(page); s.forms.set(form, (s.forms.get(form) ?? 0) + 1); seen.set(key, s);
  };
  for (const p of pages) for (const text of p.texts) {
    const toks = (text.match(TOKEN) ?? []).map((m) => m.replace(/[.’']+$/, ''));
    toks.forEach((w, i) => {
      const k = termKey(w);
      const plain = (x: string) => x.length >= 3 && !STOP.has(x.toLowerCase()) && !STOP.has(termKey(x)) && !/^\d/.test(x);
      if (plain(w)) note(k, w, p.id);
      const n = toks[i + 1];
      if (n && plain(w) && plain(n)) note(`${k} ${termKey(n)}`, `${w} ${n}`, p.id);
    });
  }
  const formOf = (forms: Map<string, number>) => {
    const best = Array.from(forms.entries()).sort((a, b) => b[1] - a[1])[0][0];
    const lower = Array.from(forms.keys()).find((f) => f === f.toLowerCase());
    return best === best.toUpperCase() && lower ? lower : best === best.toUpperCase() ? best.toLowerCase() : best;   // labels in capitals: lowercase
  };
  const out: Candidate[] = [];
  const kindIcon = new Map((bible.kinds ?? []).map((k) => [k.id, k.icon]));
  for (const k of [...(bible.kinds ?? []), ...(bible.things ?? [])]) {
    const key = termKey(k.title);
    if (known.has(key)) continue;
    known.add(key);
    const icon = k.icon ?? ('of' in k ? kindIcon.get(k.of) : undefined);
    const on = pages.filter((p) => p.texts.some((t) => usesSpelling(t, k.title))).map((p) => p.id).sort();   // by its whole name: an everyday word too
    out.push({ word: k.title, key, pages: on, icon, from: 'shape' });
  }
  const often = Array.from(seen.entries()).filter(([, s]) => s.pages.size >= min)
    .sort((a, b) => b[1].pages.size - a[1].pages.size || a[0].localeCompare(b[0]));
  // a single word that comes inside a phrase on as many pages is that phrase (a term already, or a candidate)
  const phrases = often.filter(([k]) => k.includes(' '));
  for (const [key, s] of often) {
    if (known.has(key)) continue;
    if (!key.includes(' ') && phrases.some(([pk, ps]) => pk.split(' ').includes(key) && ps.pages.size >= s.pages.size)) continue;
    out.push({ word: formOf(s.forms), key, pages: Array.from(s.pages).sort() });
  }
  return out.slice(0, max);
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
