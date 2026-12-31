// @vitest-environment jsdom
// A placed piece's link arrow is drawn after every element, so a nearer piece drawn later never covers it
// (the musical-taste hub, 2026-12-31: a booth's arrow sat under the next booth).
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { VectorArtboard } from './VectorArtboard';
import type { Bible, DesignPage } from '@/lib/design/types';

describe('link arrows', () => {
  it('come after every element, and open the link', async () => {
    Object.assign(globalThis, {
      IS_REACT_ACT_ENVIRONMENT: true,
      ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
      EventSource: class { onmessage = null; onerror = null; addEventListener() {} removeEventListener() {} close() {} },
    });
    globalThis.fetch = vi.fn(async () => Response.json({ items: [] })) as typeof fetch;
    const page = {
      title: 't', updated: '2026-12-31', blocks: [],
      elements: [
        { id: 'far', type: 'image', x: 100, y: 100, w: 200, h: 200, src: '', link: 'a' },
        { id: 'near', type: 'image', x: 200, y: 150, w: 200, h: 200, src: '' },
      ],
    } as unknown as DesignPage;
    const bible = { title: 'b', pitch: '', topics: [{ id: 'a', title: 'A', status: 'blank', summary: '', page: 'a-page' }] } as unknown as Bible;
    const onOpen = vi.fn();
    const host = document.createElement('div'); document.body.append(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(VectorArtboard, { page, bible, bibleId: 'b', onOpen })); });
    const all = Array.from(host.querySelectorAll('[data-el], [data-badge]'));
    const badge = all.findIndex((n) => n.getAttribute('data-badge') === 'far');
    expect(badge).toBeGreaterThan(all.findIndex((n) => n.getAttribute('data-el') === 'near'));
    expect(host.querySelector('[data-el="far"] circle')).toBeNull();   // drawn once, on top
    expect(all[badge].querySelector('[pointer-events="none"]')).toBeNull();   // and it takes the click, not the piece under it
    await act(async () => { (all[badge] as SVGGElement).dispatchEvent(new MouseEvent('click', { bubbles: true })); });
    expect(onOpen).toHaveBeenCalledWith('a-page');
    act(() => root.unmount());
  });
});
