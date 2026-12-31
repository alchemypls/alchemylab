import { describe, expect, it } from 'vitest';
import type { Bible, DesignPage } from '../lib/design/types';
import { exportOrder, trimLinks } from './export-pages';

const bible = (topics: Bible['topics']) => ({ title: 'T', topics } as unknown as Bible);
const page = (extra: Partial<DesignPage> = {}) => ({ elements: [], ...extra } as unknown as DesignPage);

describe('bible:export --handoff pages', () => {
  it('takes guards.json only when the drawing script drew it', () => {
    const doc = bible([]);
    const files = ['index', 'shape', 'guards'];
    expect(exportOrder(doc, files, () => page({ drawnBy: 'ai' }), true)).toContain('guards');
    expect(exportOrder(doc, files, () => page(), true)).not.toContain('guards');
    // a topic naming guards as its page doesn't bring an unmarked one in
    const named = bible([{ id: 'rules', title: 'Rules', status: 'decided', summary: '', page: 'guards' }] as Bible['topics']);
    expect(exportOrder(named, files, () => page(), true)).not.toContain('guards');
    expect(exportOrder(named, files, () => page(), false)).toContain('guards');
  });

  it('takes the Glossary: a page whose text is bound to the terms, after the topic pages', () => {
    const files = ['index', 'words', 'notes'];
    const read = (id: string) => page(id === 'words' ? { elements: [{ id: 'w', type: 'text', bind: { term: 'run', field: 'word' } }] } as unknown as Partial<DesignPage> : {});
    expect(exportOrder(bible([]), files, read, true)).toEqual(['index', 'words']);
    // the user's own guards.json (not drawn by the script) stays out even when its text names a term
    const termed = () => page({ elements: [{ id: 'w', type: 'text', bind: { term: 'run', field: 'word' } }] } as unknown as Partial<DesignPage>);
    expect(exportOrder(bible([]), ['index', 'guards'], termed, true)).toEqual(['index']);
  });

  it('reads a link naming a topic as that topic’s page, as the canvas does', () => {
    // the topic store opens the page shop; an unrelated store.json is left out of the hand-off
    const doc = bible([{ id: 'store', title: 'Store', status: 'decided', summary: '', page: 'shop' }] as Bible['topics']);
    const files = ['index', 'shop', 'store'];
    const order = exportOrder(doc, files, () => page(), true);
    const leftOut = new Set(files.filter((f) => !order.includes(f)));
    expect(leftOut).toEqual(new Set(['store']));
    const p = page({ elements: [{ id: 'lane-store', type: 'text', link: 'store' }, { id: 'odd', type: 'text', link: 'gone' }] } as unknown as Partial<DesignPage>);
    expect(trimLinks(p, doc, new Set(Array.from(leftOut).concat('gone'))).elements!.map((e) => e.id)).toEqual(['lane-store']);
  });
});
