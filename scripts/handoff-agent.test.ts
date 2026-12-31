import { describe, expect, it } from 'vitest';
import type { Bible } from '../lib/design/types';
import { validateBible, validatePage } from '../lib/design/validate';
import { decidedLine, phaseParts, wayBack, type Guard } from './handoff-agent';

const kind = (id: string, phase?: 'first' | 'later') => ({ id, title: id.toUpperCase(), status: 'decided', summary: '', ...(phase && { phase }) });
const guard = (id: string, phase?: 'first' | 'later'): Guard => ({ page: 'p', k: { id, kind: 'decision', text: `rule ${id}`, guard: true, ...(phase && { phase }) } });
const line = (g: Guard) => g.k.text;

describe('AGENT.md: the first version and later', () => {
  it('without firstVersion lists every guard and adds no sections', () => {
    const gs = [guard('a'), guard('b', 'later')];
    const r = phaseParts({ kinds: [] }, gs, line);
    expect(r.guards).toEqual(gs);
    expect(r.first).toEqual([]);
    expect(r.later).toEqual([]);
  });

  it('opens with the first version, lists only its guards, and puts the rest under Later', () => {
    const doc = { firstVersion: 'Load the plays.', kinds: [kind('play', 'first'), kind('song', 'later')], things: [kind('fixture')] } as unknown as Bible;
    const r = phaseParts(doc, [guard('a', 'first'), guard('b', 'later'), guard('c')], line);
    expect(r.first.join('\n')).toContain('Load the plays.');
    expect(r.first.join('\n')).toContain('PLAY, FIXTURE');   // unmarked counts as the first version's
    expect(r.first.join('\n')).not.toContain('SONG');
    expect(r.guards.map((g) => g.k.id)).toEqual(['a', 'c']);   // a guard with no phase is never dropped
    const later = r.later.join('\n');
    expect(later).toContain("## Later: don't build");
    expect(later).toContain('SONG');
    expect(later).toContain('rule b');
    expect(later).not.toContain('rule a');
  });

  it("tells the builder a decision under Later waits, only when there's a first version", () => {
    expect(decidedLine(true)).toContain("build it as written, unless it's under **Later: don't build**");
    expect(decidedLine(false)).toContain('build it as written. A leaning');
  });

  it('with no repo named, sends questions to Ada on the board, not .alchemy/', () => {
    const none = wayBack('mt', false);
    expect(none.files).toBe(false);
    expect(none.intro).toContain('Ada on the board');
    expect(none.intro).toContain("don't write them to `.alchemy/`");
    const site = wayBack('mt', true);
    expect(site.files).toBe(true);
    expect(site.intro).toContain('.alchemy/mt/');
  });
});

describe('phase in the bible', () => {
  const bible = (extra: object) => ({ title: 'T', template: 'backend', pitch: '', created: '2026-12-31', topics: [], ...extra });
  it('is first or later; once firstVersion is set, a kind without one is warned', () => {
    expect(validateBible(bible({ kinds: [{ ...kind('play'), phase: 'soon' }] })).errors.join()).toContain('phase: one of first | later');
    expect(validateBible(bible({ kinds: [kind('play')] })).warnings.join()).not.toContain('phase');
    expect(validateBible(bible({ firstVersion: 'x', kinds: [kind('play')] })).warnings.join()).toContain('no phase');
    expect(validateBible(bible({ firstVersion: 'x', kinds: [kind('play', 'later')] })).warnings.join()).not.toContain('phase');
  });
  it('warns on a guard without one only in a bible with firstVersion', () => {
    const page = { title: 'p', updated: '2026-12-31', blocks: [], knowledge: [{ id: 'g', kind: 'decision', text: 't', guard: true }] };
    const ctx = { pages: ['p'], assets: [] };
    expect(validatePage(page, ctx).warnings.join()).not.toContain('phase');
    expect(validatePage(page, { ...ctx, phased: true }).warnings.join()).toContain('a guard with no phase');
  });
});
