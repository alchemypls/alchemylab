// @vitest-environment jsdom
// Smoke test: each canvas mounts on real files and settles, with no render loop ("Maximum update depth exceeded").
// The 2026-12-14 loop (the artboard re-measured on bound data rebuilt every render) passed every other test and check.
// Reads go to the app's own API route handlers on the repo's real files; writes are answered but never reach disk.
// Bible: design/alchemy-lab, rendering k-smoke.

import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { existsSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as design from '@/app/api/design/route';
import * as vault from '@/app/api/vault/route';
import * as projects from '@/app/api/projects/route';
import { useWorkbenchStore } from '@/lib/store';
import { useProjectSync } from '@/lib/projectSync';

const ORIGIN = 'http://localhost';
const routes: [string, { GET: (r: Request) => Promise<Response> }][] = [['/api/design', design], ['/api/vault', vault], ['/api/projects', projects]];

const writes: string[] = [];   // every write a canvas tried: answered, never done
beforeAll(() => {
  globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, ORIGIN);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (method !== 'GET') writes.push(`${method} ${url.pathname}${url.search}`);
    if (method !== 'GET') return Response.json({}, { headers: { 'x-mtime': '1' } });   // never write
    const route = routes.find(([p]) => url.pathname === p);
    if (!route) return Response.json({ items: 0, reasons: [] });   // fit, handoff, lan, pen: nothing to read
    return route[1].GET(new Request(url, { method: 'GET' }));
  }) as typeof fetch;
  class Stream { onmessage = null; onerror = null; addEventListener() {} removeEventListener() {} close() {} }
  Object.assign(globalThis, {
    EventSource: Stream,
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} },
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } },
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  Element.prototype.setPointerCapture ??= () => {};   // jsdom has no pointer capture
  Element.prototype.releasePointerCapture ??= () => {};
  Element.prototype.hasPointerCapture ??= () => false;
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false })) as typeof window.matchMedia;
});

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; });

// Mount, let the fetches land and effects settle, and collect every error React reports on the way
// `ready`: what says it really drew; waited for up to 5 s past the settle, as a busy machine (the suite in parallel) loads slower
async function mount(load: () => Promise<{ default?: unknown } & Record<string, unknown>>, name: string, ready: (host: HTMLElement) => boolean = () => true) {
  const errors: string[] = [];
  const spy = vi.spyOn(console, 'error').mockImplementation((...a: unknown[]) => { errors.push(a.map(String).join(' ')); });
  const onError = (e: ErrorEvent) => { errors.push(String(e.error ?? e.message)); e.preventDefault(); };
  window.addEventListener('error', onError);
  try {
    const Canvas = (await load())[name] as React.ComponentType;
    const App = () => { useProjectSync(); return createElement(Canvas); };   // as app/page.tsx: web projects from disk into the store
    const host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
    await act(async () => { root!.render(createElement(App)); });
    for (let i = 0; i < 20 || (i < 250 && !ready(host)); i++) await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    return { host, errors };
  } finally {
    spy.mockRestore();
    window.removeEventListener('error', onError);
  }
}
const loops = (errors: string[]) => errors.filter((e) => /Maximum update depth|Too many re-renders/.test(e));

describe('canvases mount without a render loop', () => {
  it('Ideation, on a page with text bound to kinds, links and other pages’ knowledge', async () => {
    useWorkbenchStore.setState({ lastProjectId: 'pinball-crawl', designView: { page: 'shape' } });
    const { host, errors } = await mount(() => import('./IdeationCanvas'), 'IdeationCanvas', (h) => !!h.querySelector('svg [data-text]'));
    expect(loops(errors)).toEqual([]);
    expect(host.querySelector('svg [data-text]')).not.toBeNull();   // the page really drew
  }, 30_000);

  // Web and Live on the star-survey project (pages, components, a live backdrop), Fab on its components editor.
  // projects/ isn't committed: where it's missing (CI) these three skip
  const hasProject = existsSync('projects/star-survey.json');
  for (const [file, name] of [['./FabCanvas', 'FabCanvas'], ['./WebCanvas', 'WebCanvas'], ['./LiveCanvas', 'LiveCanvas']] as const) {
    it.skipIf(!hasProject)(name, async () => {
      useWorkbenchStore.setState({ lastProjectId: 'star-survey', designView: { page: 'index' } });
      const { host, errors } = await mount(() => import(/* @vite-ignore */ file), name, () => !!useWorkbenchStore.getState().projects['star-survey']?.pages?.length);
      expect(loops(errors)).toEqual([]);
      expect(host.childElementCount).toBeGreaterThan(0);
      expect(useWorkbenchStore.getState().projects['star-survey']?.pages?.length).toBeGreaterThan(0);   // the project really loaded
      expect(host.textContent).not.toMatch(/no web project/i);
    }, 30_000);
  }
});

// Phone mode (a screen under 600 px): every canvas shows only the Read tool, and edit keys, long presses and drags
// change nothing. Writes a canvas makes on its own (the fit report) don't count: only the project, vault and bible files.
describe('phone mode allows no edits', () => {
  let real: typeof window.matchMedia;
  beforeAll(() => {
    real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q.includes('max-width'), media: q })) as typeof window.matchMedia;
  });
  afterAll(() => { window.matchMedia = real; });

  const tryEditing = async (host: HTMLElement) => {
    const target = host.querySelector('svg [data-text], svg *, [data-block]') ?? host;
    const key = (k: string, mod = {}) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, ...mod }));
    // A shape on the app's clipboard: Ctrl+V pastes it on any vector page, with nothing selected (an edit that, with
    // phone mode off, is saved and seen here as a write)
    localStorage.setItem('alchemy.clipboard', JSON.stringify({ layers: [], elements: [{ id: 'clip-r', type: 'rect', x: 40, y: 40, w: 80, h: 80, fill: '#888' }] }));
    await act(async () => {
      key('v', { ctrlKey: true });
      for (const k of ['v', 's', 't', 'p', 'e', 'x']) key(k);   // tool keys
      key('Delete'); key('Backspace'); key('d', { ctrlKey: true }); key('z', { ctrlKey: true }); key('ArrowRight');
      target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 300, clientY: 300 }));
      for (const [type, x] of [['pointerdown', 300], ['pointermove', 340], ['pointermove', 400], ['pointerup', 400]] as const) {
        target.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: 300 }));
      }
      await new Promise((r) => setTimeout(r, 900));   // past any autosave debounce
    });
  };
  const fileWrites = () => writes.filter((w) => /^(PUT|POST|DELETE) \/api\/(projects|vault|design)(\?|$)/.test(w) && !/\/fit/.test(w));
  const railTools = (host: HTMLElement) => Array.from(document.querySelectorAll('button[aria-label]')).map((b) => b.getAttribute('aria-label')).filter((l) => l && /Select|Shapes|Text|Pen|Eraser|Floor|Walls|Roofs|Place from vault|Undo|Redo/.test(l));

  it('Ideation', async () => {
    useWorkbenchStore.setState({ lastProjectId: 'pinball-crawl', designView: { page: 'shape' } });
    writes.length = 0;
    const { host } = await mount(() => import('./IdeationCanvas'), 'IdeationCanvas', (h) => !!h.querySelector('svg [data-text]'));
    expect(railTools(host)).toEqual([]);
    await tryEditing(host);
    expect(fileWrites()).toEqual([]);
  }, 30_000);

  const hasProject = existsSync('projects/star-survey.json');
  for (const [file, name] of [['./FabCanvas', 'FabCanvas'], ['./WebCanvas', 'WebCanvas'], ['./LiveCanvas', 'LiveCanvas']] as const) {
    it.skipIf(!hasProject)(name, async () => {
      useWorkbenchStore.setState({ lastProjectId: 'star-survey', designView: { page: 'index' } });
      writes.length = 0;
      const { host } = await mount(() => import(/* @vite-ignore */ file), name, () => !!useWorkbenchStore.getState().projects['star-survey']?.pages?.length);
      const loaded = JSON.stringify(useWorkbenchStore.getState().projects['star-survey']);
      expect(railTools(host)).toEqual([]);
      await tryEditing(host);
      expect(fileWrites()).toEqual([]);
      expect(JSON.stringify(useWorkbenchStore.getState().projects['star-survey'])).toBe(loaded);   // the working copy didn't change either
    }, 30_000);
  }
});
