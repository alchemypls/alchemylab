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
