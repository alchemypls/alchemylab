"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { useDesignDoc, type SaveResult } from './useDesignDoc';
import { pageHash } from '@/lib/design/validate';
import type { FitReport } from '@/lib/design/types';

const SAVE_DEBOUNCE_MS = 450;
const COALESCE_MS = 1200;   // keystrokes on one field within this window = one undo step
const HISTORY_MAX = 50;

export type SaveState = { kind: 'idle' | 'saving' | 'saved' } | { kind: 'error' | 'conflict'; message: string };

// A file on disk, editable: a local draft with undo and autosave. `docKey` names the file.
// Hand edits live in the draft until saved. While it's dirty, reloads from disk don't touch it.
// Warn sooner (bible alchemy-lab, k-warn-sooner): the draft knows which versions on disk are its own (what it took in,
// what it saved). Another version arriving while there are unsaved edits (the agent, another tab) makes it `stale`:
// the save is held (saving then would quietly overwrite their change: the watch has already moved the base mtime on)
// until the user picks: takeDisk (theirs; undo brings yours back) or keepMine (saves over theirs, on purpose).
// `version`: what makes two copies the same version, for the stale check (default: the whole page). The Web wireframe
// leaves out its size: the device sets its least height, so a device change isn't someone else's edit.
export function useFileDraft<P extends object>(docKey: string, page: P | null, savePage: (p: P) => Promise<SaveResult>, { version = pageHash as (p: P) => string } = {}) {
  const [draft,  setDraftState] = useState<P | null>(null);
  const [past,   setPast]   = useState<P[]>([]);
  const [future, setFuture] = useState<P[]>([]);
  const [save,   setSave]   = useState<SaveState>({ kind: 'idle' });
  const draftRef = useRef<P | null>(null);
  const dirty    = useRef(false);
  const timer    = useRef<ReturnType<typeof setTimeout>>();
  const lastEdit = useRef<{ key?: string; at: number }>({ at: 0 });
  const known    = useRef<string[]>([]);
  const versionRef = useRef(version);
  versionRef.current = version;   // hashes of the versions on disk that are ours: taken in or saved
  const [stale, setStaleState] = useState(false);
  const staleRef = useRef(false);
  const setStale = (v: boolean) => { staleRef.current = v; setStaleState(v); };

  const setDraft = (p: P | null) => { draftRef.current = p; setDraftState(p); };

  const flush = useCallback(async (next: P): Promise<boolean> => {
    if (staleRef.current) return false;   // held: the user picks theirs or mine first
    known.current = [...known.current.slice(-7), versionRef.current(next)];   // before the write: its echo (a watch reload, a store update) may land first
    setSave({ kind: 'saving' });
    const r = await savePage(next);
    if (draftRef.current === next) dirty.current = false;   // no newer edits arrived while saving
    if (r.ok) { setSave({ kind: 'saved' }); return true; }
    dirty.current = false;   // let the disk copy back in
    if (r.conflict) { setPast([]); setFuture([]); }
    setSave({ kind: r.conflict ? 'conflict' : 'error', message: r.conflict ? 'Changed on disk — reloaded; your last edit was dropped' : r.error });
    return false;
  }, [savePage]);

  // Switching file: drop history. Leaving (or unmounting) saves what's pending first,
  // through this file's own `flush`, so a quick edit-then-switch keeps the edit.
  useEffect(() => {
    setPast([]); setFuture([]); setSave({ kind: 'idle' }); setStale(false); known.current = [];
    return () => {
      clearTimeout(timer.current);
      if (dirty.current && draftRef.current && !staleRef.current) flush(draftRef.current);   // held edits: disk wins
      dirty.current = false;
    };
  }, [docKey]); // eslint-disable-line react-hooks/exhaustive-deps -- flush belongs to this file

  // Follow disk unless there are unsaved hand edits. A change that isn't our own save echoing back
  // means someone else (the agent) wrote the file — clear undo so it can't revert their work.
  useEffect(() => {
    if (dirty.current) {
      if (page && !known.current.includes(versionRef.current(page))) setStale(true);   // someone else's version, under unsaved edits
      return;
    }
    if (page && draftRef.current && pageHash(page) !== pageHash(draftRef.current)) { setPast([]); setFuture([]); }
    if (page) known.current = [versionRef.current(page)];
    setDraft(page);
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps -- setDraft only sets a ref and state

  // The two ways out of `stale`. Theirs: the disk copy, your draft kept one undo step back. Mine: save over theirs.
  const takeDisk = () => {
    const cur = draftRef.current;
    clearTimeout(timer.current);
    dirty.current = false;
    setStale(false);
    if (cur) setPast((p) => [...p.slice(-(HISTORY_MAX - 1)), cur]);
    setFuture([]);
    if (page) known.current = [versionRef.current(page)];
    setDraft(page);
  };
  const keepMine = () => {
    setStale(false);
    if (draftRef.current) flush(draftRef.current);
  };

  const commit = (next: P) => {
    setDraft(next);
    dirty.current = true;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(next), SAVE_DEBOUNCE_MS);
  };

  const apply = (next: P, key?: string) => {
    const cur = draftRef.current;
    if (!cur) return;
    const now = Date.now();
    if (!(key && key === lastEdit.current.key && now - lastEdit.current.at < COALESCE_MS)) {
      setPast((p) => [...p.slice(-(HISTORY_MAX - 1)), cur]);
      setFuture([]);
    }
    lastEdit.current = { key, at: now };
    commit(next);
  };

  const undo = () => {
    const prev = past[past.length - 1], cur = draftRef.current;
    if (!prev || !cur) return;
    setPast(past.slice(0, -1)); setFuture([cur, ...future]);
    lastEdit.current = { at: 0 };
    commit(prev);
  };
  const redo = () => {
    const next = future[0], cur = draftRef.current;
    if (!next || !cur) return;
    setFuture(future.slice(1)); setPast([...past, cur]);
    lastEdit.current = { at: 0 };
    commit(next);
  };

  // Write pending hand edits now, not after the debounce: before something reads the files (the hand-off). False when they
  // weren't written: held behind a choice between theirs and mine, or the save was refused
  const saveNow = async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (staleRef.current) return false;
    return dirty.current && draftRef.current ? flush(draftRef.current) : true;
  };

  return {
    shown: draft ?? page, current: draftRef, saveNow,
    stale: stale ? { takeDisk, keepMine } : null,
    apply, undo, redo, canUndo: past.length > 0, canRedo: future.length > 0,
    save, setSave,
  };
}

// One design page, editable. Also reports whether the page fits (design/<bible>/.render.json),
// so the agent can check without seeing it.
export function useDesignEditor(bibleId: string | undefined, pageId: string) {
  const { list, bible, page, error, knowledge, savePage, saveBible, saveKnowledge } = useDesignDoc(bibleId, pageId);
  const draft = useFileDraft(`${bibleId}/${pageId}`, page, savePage);
  const [fit, setFit] = useState<Omit<FitReport, 'at'> | null>(null);
  const { current } = draft;

  useEffect(() => setFit(null), [bibleId, pageId]);

  const lastReport = useRef('');
  const onFit = useCallback((r: Omit<FitReport, 'at' | 'hash'>) => {
    const shown = current.current;
    if (!bibleId || !shown) return;
    const report = { ...r, hash: pageHash(shown) };
    setFit(report);
    const key = `${bibleId}/${pageId}:${JSON.stringify(report)}`;
    if (key === lastReport.current) return;
    lastReport.current = key;
    fetch(`/api/design/fit?bible=${bibleId}&page=${pageId}`, {
      method: 'PUT',
      body: JSON.stringify({ ...report, at: new Date().toISOString() }),
    }).catch(() => { /* fit report is best-effort */ });
  }, [bibleId, pageId, current]);

  return { ...draft, list, bible, error, knowledge, saveBible, saveKnowledge, fit, onFit };
}
