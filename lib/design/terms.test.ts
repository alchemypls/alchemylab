import { describe, expect, it } from 'vitest';
import { addTerm, allTerms, dismissTerm, dropTerms, glossaryGroups, hideOnPage, initials, keepTerm, legendOf, pageTexts, pageUsesTerm, shapeCopies, shapeWordOf, termIcon, termKey, termsOnPage, usesTerm } from './terms';
import { boundText, bindMissing, writeBound } from './bind';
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

describe('the Shape\'s words are terms, read from the Shape', () => {
  const shape = (terms: Term[] = [], extra: Partial<Bible> = {}) => bible(terms, {
    kinds: [{ id: 'file', title: 'raw file', status: 'decided', summary: 'The file as downloaded.', icon: 'i-file' }],
    things: [{ id: 'fx', title: 'test dataset', of: 'file', status: 'decided', summary: 'Rows the tests run on.' }], ...extra });
  it('a page that uses one lists it, with the title, the summary as plain words and the icon (a thing takes its kind\'s)', () => {
    const b = shape([{ id: 'checksum', word: 'checksum', plain: 'A fingerprint.' }]);
    expect(termsOnPage(page('Each raw file has a checksum'), b).map((t) => [t.id, t.word, t.plain, t.icon, t.from]))
      .toEqual([['checksum', 'checksum', 'A fingerprint.', undefined, undefined], ['file', 'raw file', 'The file as downloaded.', 'i-file', 'shape']]);
    expect(termsOnPage(page('nothing here'), b)).toEqual([]);   // not used: not listed
    expect(allTerms(b).find((t) => t.id === 'fx')?.icon).toBe('i-file');
    expect(b.terms).toHaveLength(1);   // nothing copied
  });
  it('a stored copy of the word wins until it is dropped; a dismissed word stays out', () => {
    const copy: Term = { id: 'raw', word: 'raw files', plain: 'Short line.' };
    const b = shape([copy]);
    expect(allTerms(b).map((t) => t.id)).toEqual(['raw', 'fx']);
    expect(allTerms(shape([], { notTerms: ['test dataset'] })).map((t) => t.id)).toEqual(['file']);
    const drawn = page(); drawn.elements!.push({ id: 'b', type: 'text', x: 0, y: 0, w: 100, h: 30, text: '', bind: { term: 'raw', field: 'plain' } } as never);
    expect(shapeCopies(b, [{ id: 'glossary', page: drawn }])).toEqual([{ term: copy, of: 'file', drawnBy: ['glossary'] }]);
    expect(shapeCopies(shape([{ id: 'file', word: 'raw file', plain: '' }]), [{ id: 'glossary', page: drawn }])[0].drawnBy).toEqual([]);   // same id: still resolves
    expect(allTerms(dropTerms(b, ['raw'])).map((t) => t.id)).toEqual(['file', 'fx']);
  });
  it('a term that only has a Shape word among its other spellings is its own, never listed to drop', () => {
    const own: Term = { id: 'session', word: 'game session', plain: 'One sitting.', also: ['raw file'] };
    expect(shapeCopies(shape([own]))).toEqual([]);
    expect(validateBible(shape([own])).warnings).toEqual([expect.stringContaining('.also: a spelling the Shape has')]);
    expect(shapeWordOf(shape(), 'Raw Files')).toBe('file');
    expect(shapeWordOf(shape(), 'checksum')).toBeUndefined();
  });
  it('bound text and icons by a Shape id read the Shape, and an edit writes it there', () => {
    const b = shape();
    expect(boundText({ term: 'file', field: 'plain' }, b)).toBe('The file as downloaded.');
    expect(bindMissing({ term: 'fx', field: 'word' }, b)).toBeNull();
    expect(termIcon(b, 'fx')).toBe('i-file');
    expect(writeBound({ term: 'fx', field: 'plain' }, 'Made-up rows.', b)?.things![0].summary).toBe('Made-up rows.');
    expect(writeBound({ term: 'file', field: 'word' }, 'download', b)?.kinds![0].title).toBe('download');
    expect(addTerm(b, 'file').id).toBe('file-2');   // a new term never takes a Shape id
  });
  it('the Glossary\'s groups: hand-added words by their group first, then the Shape\'s by topic, a thing under its kind\'s', () => {
    const b = shape([{ id: 'sql', word: 'SQL', plain: '', group: 'Jargon' }, { id: 'utc', word: 'UTC', plain: '' }], {
      topics: [{ id: 'store', group: 'G', title: 'Storage', status: 'decided', summary: '' }],
      kinds: [{ id: 'file', title: 'raw file', status: 'decided', summary: '', topic: 'store' }, { id: 'loose', title: 'loose end', status: 'decided', summary: '' }] });
    expect(glossaryGroups(b).map((g) => [g.title, g.terms.map((t) => t.id)])).toEqual([['Jargon', ['sql']], ['Other words', ['utc']], ['Storage', ['file', 'fx']], ['No topic', ['loose']]]);
  });
  it('what a script drew on its own page (the Glossary) doesn\'t hold a term back from being removed', () => {
    const drawn = { ...page(), drawnBy: 'ai', elements: [{ id: 'gl-row', type: 'text', x: 0, y: 0, w: 100, h: 30, text: '', by: 'ai', bind: { term: 'row', field: 'word' } }] } as unknown as DesignPage;
    expect(pageUsesTerm(drawn, 'row')).toBe(false);
    expect(pageUsesTerm({ ...drawn, elements: [{ ...drawn.elements![0], by: undefined }] } as DesignPage, 'row')).toBe(true);   // the user's copy counts
  });
  it('kept and dismissed', () => {
    let b = bible([{ id: 'row', word: 'row', plain: '', state: 'new' }]);
    b = keepTerm(b, 'row');
    expect(b.terms![0].state).toBeUndefined();
    b = dismissTerm(b, 'row');
    expect(b.notTerms).toEqual(['row']);
    expect(addTerm(b, 'rows').bible.notTerms).toEqual([]);   // made by hand: no longer dismissed
    expect(validateBible(b).errors).toEqual([]);
  });
  it('a stored copy of a Shape word is warned about', () => {
    expect(validateBible(shape([{ id: 'raw', word: 'raw files', plain: '' }])).warnings).toEqual([expect.stringContaining('copies a word the Shape has')]);
    expect(validateBible(shape([{ id: 'checksum', word: 'checksum', plain: '' }])).warnings).toEqual([]);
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
