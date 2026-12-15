// Taking in the build's feedback never undoes the owner: a build item the owner decided, tagged or guarded keeps that,
// and an item the build didn't change isn't touched (no new stamp, no rewrite, no take-in dot).
import { describe, expect, it } from 'vitest';
import { buildChanged, buildEntry } from './intake';
import type { Knowledge } from '@/lib/design/types';

const item = { kind: 'hypothesis', text: 'Dash is 0.4 s.', why: 'Felt slow at 0.6.' };
const first = buildEntry('build-dash', item, 'abc123');

describe('take in: build items', () => {
  it('an unchanged item stays as it came in, whatever the site is at now', () => {
    expect(first.text).toBe('From the build (abc123): Dash is 0.4 s.');
    expect(buildChanged(first, item)).toBe(false);
    expect(buildEntry('build-dash', item, 'def456', first)).toEqual(first);
  });

  it('the owner’s decision, about and guard survive, and stop the dot', () => {
    const owned: Knowledge = { ...first, kind: 'decision', about: ['player'], guard: true };
    expect(buildChanged(owned, item)).toBe(false);
    const next = buildEntry('build-dash', { ...item, text: 'Dash is 0.35 s.' }, 'def456', owned);
    expect(next).toMatchObject({ kind: 'decision', about: ['player'], guard: true, text: 'From the build (def456): Dash is 0.35 s.' });
  });

  it('the build’s own changes come in: its kind, its words, its why (gone included)', () => {
    expect(buildChanged(first, { ...item, kind: 'evidence' })).toBe(true);
    const noWhy = JSON.parse(JSON.stringify(buildEntry('build-dash', { kind: 'hypothesis', text: item.text }, 'def456', first)));
    expect(noWhy.why).toBeUndefined();
    expect(buildChanged(noWhy, { kind: 'hypothesis', text: item.text })).toBe(false);
  });
});
