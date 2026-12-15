// Bound text is the data: what a page shows must read from it, and an edit on the page must land in it (and nowhere else).
import { describe, expect, it } from 'vitest';
import { boundText, checkBind, writeBound } from './bind';
import { validatePage } from './validate';
import type { Bible } from './types';

const bible: Bible = {
  title: 'T', template: 'game', pitch: '', created: '2026-12-14',
  topics: [{ id: 'core', group: 'Play', title: 'Core', status: 'decided', summary: 's' }],
  kinds: [{ id: 'mob', title: 'Mob', status: 'decided', summary: 'a target' }],
  things: [{ id: 'dragon', title: 'Dragon', of: 'mob', status: 'decided', summary: 'the boss' }],
  links: [{ id: 'mob-pays-gold', from: 'mob', rel: 'pays', to: 'dragon', status: 'decided' }],
};

describe('bound text', () => {
  it('reads topics, kinds, things, links and knowledge on any page', () => {
    expect(boundText({ topic: 'core', field: 'title' }, bible)).toBe('Core');
    expect(boundText({ kind: 'dragon', field: 'summary' }, bible)).toBe('the boss');
    expect(boundText({ link: 'mob-pays-gold', field: 'rel' }, bible)).toBe('pays');
    expect(boundText({ page: 'p', knowledge: 'k', field: 'text' }, bible, { p: [{ id: 'k', kind: 'decision', text: 'rule' }] })).toBe('rule');
  });
  it('an edit changes that one field in bible.json; a title or rel is never emptied', () => {
    const next = writeBound({ kind: 'dragon', field: 'title' }, 'Wyrm', bible)!;
    expect(next.things![0].title).toBe('Wyrm');
    expect({ ...next, things: bible.things }).toEqual(bible);
    expect(writeBound({ link: 'mob-pays-gold', field: 'rel' }, ' ', bible)).toBeNull();
    expect(writeBound({ kind: 'nope', field: 'title' }, 'x', bible)).toBeNull();
    expect(writeBound({ page: 'p', knowledge: 'k', field: 'text' }, 'x', bible)).toBeNull();   // knowledge lives on its page
  });
  it('a malformed bind is refused; one naming nothing warns', () => {
    expect(checkBind({ kind: 'mob', field: 'rel' })).not.toBeNull();
    const page = { title: 'P', blocks: [], elements: [{ id: 't', type: 'text', x: 0, y: 0, w: 10, h: 10, text: '', bind: { link: 'ghost', field: 'rel' } }] };
    expect(validatePage(page, { pages: [], assets: [], links: ['mob-pays-gold'] }).warnings.join()).toContain('ghost');
  });
});
