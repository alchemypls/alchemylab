// The shape (bible kinds + links) is what the hand-off hands agents as their bounds: a broken one must not save.
import { describe, expect, it } from 'vitest';
import { validateBible, validatePage } from './validate';

const bible = (extra: object) => ({ title: 'T', template: 'game', pitch: '', created: '2026-12-14', topics: [], ...extra });
const kind = (id: string, is?: string) => ({ id, title: id, status: 'hypothesis', summary: id, ...(is && { is }) });

describe('shape', () => {
  it('accepts kinds nested by `is` and links between them', () => {
    const r = validateBible(bible({ kinds: [kind('mob'), kind('boss', 'mob')], links: [{ from: 'boss', rel: 'raises', to: 'mob', status: 'decided' }] }));
    expect(r.errors).toEqual([]);
  });
  it('refuses an `is` loop, a missing parent and a link to no kind', () => {
    const r = validateBible(bible({ kinds: [kind('a', 'b'), kind('b', 'a'), kind('c', 'zz')], links: [{ from: 'a', rel: 'x', to: 'nope', status: 'decided' }] }));
    expect(r.errors.some((e) => e.includes('loops'))).toBe(true);
    expect(r.errors.some((e) => e.includes('no kind "zz"'))).toBe(true);
    expect(r.errors.some((e) => e.includes('links[0].to'))).toBe(true);
  });
  it('a guard is a decision or hypothesis; `about` names kinds', () => {
    const page = { title: 'P', blocks: [], knowledge: [{ id: 'q', kind: 'question', text: 't', guard: true, about: ['ghost'] }] };
    const r = validatePage(page, { pages: [], assets: [], kinds: ['mob'] });
    expect(r.errors.some((e) => e.includes('guard'))).toBe(true);
    expect(r.warnings.some((w) => w.includes('ghost'))).toBe(true);
  });

  it('an icon names a vault asset: a bad id is refused, one the vault lacks is warned', () => {
    const topic = (icon: unknown) => ({ id: 'store', group: 'G', title: 'Store', status: 'blank', summary: '', icon });
    const ctx = { pages: ['index'], assets: [], vault: ['db'] };
    expect(validateBible(bible({ topics: [topic('db')], kinds: [{ ...kind('row'), icon: 'db' }] }), ctx)).toEqual({ errors: [], warnings: [] });
    const r = validateBible(bible({ topics: [topic('Not An Id')], kinds: [{ ...kind('row'), icon: 'ghost' }] }), ctx);
    expect(r.errors).toEqual(['topics[0] "store".icon: a vault asset id']);
    expect(r.warnings).toEqual(['kinds[0] "row".icon: "ghost" not in vault/assets/']);
  });

  it('a stage is a whole number from 1; a box\'s own stage that it has anyway is warned', () => {
    const topic = (stage: unknown) => ({ id: 'store', group: 'G', title: 'Store', status: 'blank', summary: '', stage });
    const thing = (id: string, of: string, stage?: number) => ({ id, title: id, of, status: 'decided', summary: id, ...(stage && { stage }) });
    expect(validateBible(bible({ topics: [topic(0)] })).errors).toEqual(['topics[0] "store".stage: a whole number from 1 (its place in the flow)']);
    expect(validateBible(bible({ topics: [topic(1.5)] })).errors).toHaveLength(1);
    const r = validateBible(bible({ topics: [topic(2)], kinds: [{ ...kind('row'), topic: 'store', stage: 2 }, { ...kind('total'), topic: 'store', stage: 3 }], things: [thing('one', 'total', 3), thing('two', 'total', 2)] }));
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual(['"row".stage: 2 is the stage it has anyway; drop it', '"one".stage: 3 is the stage it has anyway; drop it']);   // two differs from its kind's: kept
  });

  it('things: `of` names a kind, ids are shared with kinds, a kind is never a kind of a thing', () => {
    const thing = (id: string, of: string) => ({ id, title: id, of, status: 'decided', summary: id });
    const ok = validateBible(bible({ kinds: [kind('boss')], things: [thing('dragon', 'boss')], links: [{ from: 'dragon', rel: 'guards', to: 'boss', status: 'decided' }] }));
    expect(ok.errors).toEqual([]);
    const bad = validateBible(bible({ kinds: [kind('boss'), kind('wyrm', 'dragon')], things: [thing('dragon', 'boss'), thing('egg', 'dragon'), thing('boss', 'boss')] }));
    expect(bad.errors.some((e) => e.includes('"dragon" is a thing; a kind'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('"egg".of'))).toBe(true);
    expect(bad.errors.some((e) => e.includes('duplicate id'))).toBe(true);
  });
  it('warns early on a thing filed as a kind', () => {
    const w = (extra: object) => validateBible(bible(extra)).warnings.join('\n');
    expect(w({ kinds: [kind('cave'), kind('boss-cave', 'cave')] })).toContain('one subkind');
    expect(w({ kinds: [kind('dungeon'), kind('crypt', 'dungeon')], things: ['warren', 'lair'].map((id) => ({ id, title: id, of: 'dungeon', status: 'decided', summary: id })) })).toContain('sits among things');
    expect(w({ kinds: [kind('player'), kind('flipper', 'player')], things: [{ id: 'ball', title: 'b', of: 'player', status: 'decided', summary: 'b' }] })).not.toContain('sits among');
    // a kind the user decided is their answer: no more asking
    const things = ['artboard', 'ops'].map((id) => ({ id, title: id, of: 'module', status: 'decided', summary: id }));
    expect(w({ kinds: [kind('module'), { ...kind('recipe', 'module'), status: 'decided' }], things })).not.toContain('sits among');
    expect(w({ kinds: [kind('module'), { ...kind('recipe', 'module'), status: 'hypothesis' }], things })).toContain('sits among');
    expect(w({ kinds: [kind('agent'), { ...kind('build-agent', 'agent'), status: 'decided' }] })).not.toContain('one subkind');
    expect(w({ kinds: [{ ...kind('x'), title: 'The Tome' }] })).toContain('names one thing');
  });
});
