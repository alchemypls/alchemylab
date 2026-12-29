import { describe, expect, it } from 'vitest';
import { addTerm, dismissTerm, fileCandidates, findCandidates, hideOnPage, initials, keepTerm, legendOf, pageTexts, pageUsesTerm, termKey, termsOnPage, usesTerm } from './terms';
import { writeBound } from './bind';
import { validateBible, validatePage } from './validate';
import type { Bible, DesignPage, Term } from './types';

const bible = (terms: Term[] = [], extra: Partial<Bible> = {}): Bible => ({
  title: 'T', template: 'backend', pitch: '', created: '2026-12-28', topics: [], terms, ...extra,
});
const page = (...texts: string[]): DesignPage => ({
  title: 'P', updated: '2026-12-28', blocks: [],
  elements: texts.map((text, i) => ({ id: `t${i}`, type: 'text', x: 0, y: i * 40, w: 400, h: 30, text })),
} as DesignPage);

describe('a page uses a term', () => {
  const open: Term = { id: 'open', word: 'open', plain: '', caps: true };
  const table: Term = { id: 'table', word: 'table', plain: '', also: ['run id'] };
  it('by whole words, any case, plural folded', () => {
    expect(usesTerm('Readers see views, never TABLES', table)).toBe(true);
    expect(usesTerm('a tablet', table)).toBe(false);
    expect(usesTerm('each run id is kept', table)).toBe(true);
  });
  it('a caps term only in capitals: the label, not the verb', () => {
    expect(usesTerm('click to open its page', open)).toBe(false);
    expect(usesTerm('DECIDED | OPEN', open)).toBe(true);
  });
  it('"a / b" counts either half', () => {
    expect(usesTerm('ALWAYS (TO TRY)', { id: 'try', word: 'to try / leaning', plain: '' })).toBe(true);
  });
  it('the legend lists them in the bible order, bound text read as shown', () => {
    const b = bible([open, table, { id: 'row', word: 'row', plain: '' }]);
    const p = page('ROWS land in a table');
    p.elements!.push({ id: 'b', type: 'text', x: 0, y: 200, w: 300, h: 30, text: '', bind: { term: 'open', field: 'word' } } as never);
    expect(termsOnPage(p, b).map((t) => t.id)).toEqual(['table', 'row']);
  });
});

describe('block pages', () => {
  const blockPage = {
    title: 'Ingest', updated: '2026-12-28',
    knowledge: [{ id: 'k1', kind: 'decision', text: 'Every checksum is kept' }],
    blocks: [
      { id: 'a', type: 'text', body: 'Raw files land in a table' },
      { id: 'b', type: 'cards', items: [{ title: 'Manifest', body: 'one per run' }] },
      { id: 'c', type: 'links', items: [{ page: 'x', label: 'Next: the manifest' }] },
      { id: 'd', type: 'knowledge' },
    ],
  } as DesignPage;
  const terms: Term[] = ['table', 'manifest', 'checksum'].map((w) => ({ id: w, word: w, plain: '' }));
  it('the legend reads their blocks, knowledge as shown', () => {
    expect(termsOnPage(blockPage, bible(terms)).map((t) => t.id)).toEqual(['table', 'manifest', 'checksum']);
  });
  it('the scan leaves out their links and the bible\'s own words', () => {
    const texts = pageTexts(blockPage, bible(terms), null, { skipLinks: true, skipBound: true });
    expect(texts).toEqual(['Ingest', 'Raw files land in a table', 'Manifest', 'one per run']);
  });
});

describe('hidden on one page', () => {
  const b = bible(['table', 'row'].map((w) => ({ id: w, word: w, plain: '' })));
  it('leaves that page\'s legend only, and comes back', () => {
    const p = hideOnPage(page('a row in a table'), 'row', true);
    expect(p.legendHide).toEqual(['row']);
    expect(legendOf(p, b).shown.map((t) => t.id)).toEqual(['table']);
    expect(legendOf(p, b).hidden.map((t) => t.id)).toEqual(['row']);
    expect(legendOf(page('a row'), b).shown.map((t) => t.id)).toEqual(['row']);   // another page still shows it
    expect('legendHide' in hideOnPage(p, 'row', false)).toBe(false);
  });
  it('the check takes term ids and warns on an unknown one', () => {
    const p = { ...page('x'), legendHide: ['row', 'gone'] };
    const r = validatePage(p, { pages: [], assets: [], terms: ['row'] });
    expect(r.errors).toEqual([]);
    expect(r.warnings.join()).toContain('unknown term "gone"');
    expect(validatePage({ ...page('x'), legendHide: 'row' }).errors.join()).toContain('legendHide');
  });
});

describe('a page that draws a term', () => {
  it('bound text or its icon; plain words that use it don\'t count', () => {
    const p = page('a table');
    expect(pageUsesTerm(p, 'table')).toBe(false);
    p.elements!.push({ id: 'b', type: 'text', x: 0, y: 200, w: 300, h: 30, text: '', bind: { term: 'table', field: 'plain' } } as never);
    expect(pageUsesTerm(p, 'table')).toBe(true);
    expect(pageUsesTerm(page(), 'row')).toBe(false);
    const q = page();
    q.elements!.push({ id: 'i', type: 'asset', x: 0, y: 0, w: 30, h: 30, asset: 'x', term: 'row' } as never);
    expect(pageUsesTerm(q, 'row')).toBe(true);
  });
});

describe('candidates', () => {
  const pages = [
    { id: 'a', texts: ['The checksum of each raw file', 'PROJECT PLAN'] },
    { id: 'b', texts: ['A raw file has a checksum'] },
    { id: 'c', texts: ['raw files are deleted; checksums stay'] },
  ];
  const shape = (extra: Partial<Bible> = {}) => bible([], { kinds: [{ id: 'file', title: 'raw file', status: 'decided', summary: '', icon: 'i-file' }], things: [{ id: 'fx', title: 'test dataset', of: 'file', status: 'decided', summary: '' }], ...extra });
  it('only the Shape\'s kinds and things, with their pages and icon (a thing takes its kind\'s); words on many pages are not offered', () => {
    const c = findCandidates(pages, shape());
    expect(c.map((x) => [x.word, x.pages, x.icon, x.from])).toEqual([['raw file', ['a', 'b', 'c'], 'i-file', 'shape'], ['test dataset', [], 'i-file', 'shape']]);
    expect(findCandidates(pages, bible())).toEqual([]);   // "checksum" is on every page, but isn't in the Shape
  });
  it('filed as new terms, once; kept and dismissed', () => {
    let b = fileCandidates(shape(), findCandidates(pages, shape()));
    b = fileCandidates(b, findCandidates(pages, b));
    expect(b.terms!.map((t) => [t.id, t.state])).toEqual([['raw-file', 'new'], ['test-dataset', 'new']]);
    b = keepTerm(b, 'raw-file');
    expect(b.terms![0].state).toBeUndefined();
    b = dismissTerm(b, 'test-dataset');
    expect(b.notTerms).toEqual(['test dataset']);
    expect(findCandidates(pages, b)).toEqual([]);
    expect(addTerm(b, 'test datasets').bible.notTerms).toEqual([]);   // made by hand: no longer dismissed
    expect(validateBible(b).errors).toEqual([]);
  });
});

describe('the term kit', () => {
  it('keys and badges', () => {
    expect(termKey('Matches  Plays')).toBe('match play');
    expect(initials('peak memory')).toBe('PM');
    expect(initials('SQL')).toBe('SQ');
  });
  it('bound text writes the term; a word can\'t be emptied', () => {
    const b = bible([{ id: 'row', word: 'row', plain: '' }]);
    expect(writeBound({ term: 'row', field: 'plain' }, 'One record.', b)?.terms![0].plain).toBe('One record.');
    expect(writeBound({ term: 'row', field: 'word' }, ' ', b)).toBeNull();
  });
  it('validates', () => {
    const bad = validateBible({ ...bible(), terms: [{ id: 'Row', word: '', plain: 1, state: 'old' }] }).errors;
    expect(bad).toEqual(expect.arrayContaining([expect.stringContaining('.id'), expect.stringContaining('.word'), expect.stringContaining('.plain'), expect.stringContaining('.state')]));
  });
});
