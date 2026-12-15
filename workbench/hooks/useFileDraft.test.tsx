// @vitest-environment jsdom
// Warn sooner (bible alchemy-lab, k-warn-sooner): a version on disk that isn't ours, arriving under unsaved edits, holds
// the save until the user picks. Before it, the watch moved the base mtime on and the next save quietly overwrote it.

import { act, createElement, useMemo } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useFileDraft } from './useDesignEditor';
import { sketchPage, pageSketch, wireVersion as version } from '@/workbench/ui/web/WebLayers';
import type { DesignPage } from '@/lib/design/types';
import type { PageSketch } from '@/lib/project';

type Doc = { text: string };
type Draft = ReturnType<typeof useFileDraft<Doc>>;
let root: Root, d: Draft;
const save = vi.fn(async (p: Doc) => ({ ok: !!p as true }));
const Host = ({ page }: { page: Doc }) => { d = useFileDraft<Doc>('f', page, save); return null; };
const show = (page: Doc) => act(() => root.render(createElement(Host, { page })));
const edit = (text: string) => act(() => d.apply({ text }));
const settle = () => act(async () => { vi.advanceTimersByTime(1000); await Promise.resolve(); });

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.useFakeTimers(); save.mockClear();
  root = createRoot(document.createElement('div'));
});
afterEach(() => { act(() => root.unmount()); vi.useRealTimers(); });

describe('useFileDraft: someone else writes under unsaved edits', () => {
  it('holds the save and warns, then Keep mine saves over theirs', async () => {
    await show({ text: 'a' });
    await edit('mine');
    await show({ text: 'theirs' });   // the agent wrote the file; the watch reloaded it
    expect(d.stale).not.toBeNull();
    await settle();
    expect(save).not.toHaveBeenCalled();   // held, not quietly saved over theirs
    await act(() => d.stale!.keepMine());
    expect(save).toHaveBeenLastCalledWith({ text: 'mine' });
    expect(d.stale).toBeNull();
  });

  it('Take theirs shows the disk copy, and undo brings mine back', async () => {
    await show({ text: 'a' });
    await edit('mine');
    await show({ text: 'theirs' });
    await act(() => d.stale!.takeDisk());
    expect(d.shown).toEqual({ text: 'theirs' });
    await settle();
    expect(save).not.toHaveBeenCalled();
    await act(() => d.undo());
    expect(d.shown).toEqual({ text: 'mine' });
  });

  it('our own save echoing back is not a warning, even under newer edits', async () => {
    await show({ text: 'a' });
    await edit('one');
    await settle();                       // saved "one"
    await edit('two');                    // dirty again
    await show({ text: 'one' });          // the watch brings back our own save
    expect(d.stale).toBeNull();
  });
});

// The Web wireframe, wired as WebCanvas wires it: the draft saves a sketch into the project, which comes back
// through disk (JSON) as the page again, at least as tall as the device.
describe('useFileDraft: the Web wireframe', () => {
  it('warns on another tab’s drawing, not on its own saves or a device change', async () => {
    type Page = DesignPage;
    type Sketch = PageSketch;
    let disk: Sketch = { elements: [], width: 390, deviceId: 'phone' };
    let w!: ReturnType<typeof useFileDraft<Page>>;
    let rev = 0;
    const Web = ({ vh, at }: { vh: number; at: number }) => {
      const page = useMemo(() => sketchPage(disk, 'Home', vh), [vh, at]); // eslint-disable-line react-hooks/exhaustive-deps -- as WebCanvas: one page per version (at = disk's)
      w = useFileDraft<Page>('web', page, async (p) => {
        disk = JSON.parse(JSON.stringify(pageSketch(p, { width: disk.width, deviceId: disk.deviceId }))); rev++;
        rerender();
        return { ok: true as const };
      }, { version });
      return null;
    };
    let vh = 844;
    const rerender = () => root.render(createElement(Web, { vh, at: rev }));
    await act(rerender);
    const rect = (id: string) => ({ id, type: 'rect', x: 0, y: 0, w: 10, h: 10 }) as never;
    await act(() => w.apply({ ...w.shown!, elements: [rect('a')] }));
    await settle();                                              // saved, echoed back through JSON
    await act(() => w.apply({ ...w.shown!, elements: [rect('a'), rect('b')] }));
    expect(w.stale).toBeNull();
    vh = 1200; await act(rerender);                              // a taller device, mid-edit
    expect(w.stale).toBeNull();
    await settle();
    expect(disk.elements).toHaveLength(2);
    await act(() => w.apply({ ...w.shown!, elements: [rect('a')] }));
    disk = { ...disk, elements: [rect('z')] }; rev++; await act(rerender);   // another tab drew
    expect(w.stale).not.toBeNull();
  });
});
