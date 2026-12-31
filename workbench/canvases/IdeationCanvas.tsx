"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspace } from '@/workbench/hooks/useWorkspace';
import { useWorkbenchStore } from '@/lib/store';
import { useDesignEditor } from '@/workbench/hooks/useDesignEditor';
import { useSheetView } from '@/workbench/hooks/useSheetView';
import { usePlacedVault } from '@/workbench/hooks/useVault';
import { useVectorTools } from '@/workbench/hooks/useVectorTools';
import { DesignArtboard } from '@/workbench/ui/DesignArtboard';
import { DesignInspector } from '@/workbench/ui/DesignInspector';
import { GridIcon, ICON_SIZE, PANEL_SELECT as SELECT, PanelDivider, PanelIcon, PanelToggle, SheetPanel, TraceFields, TraceMover } from '@/workbench/ui/SheetPanel';
import { Inbox, Loader2, PackageOpen } from 'lucide-react';
import { Banner, CANVAS_BG, StaleBanner, EmptyNote, SaveDot, Sheet, SheetSurface } from '@/workbench/ui/SheetShell';
import { useTrace } from '@/workbench/hooks/useTrace';
import { toolsFor, type ToolKey } from '@/workbench/ui/ToolRail';
import { VectorArtboard } from '@/workbench/ui/VectorArtboard';
import { VectorBox, VectorRail, VectorToolMenu } from '@/workbench/ui/VectorKit';
import { LegendBox } from '@/workbench/ui/LegendBox';
import { SelectionBar } from '@/workbench/ui/vector/actions';
import { addElement, newId } from '@/lib/design/vector';
import { removeBlock, resizeBlock, updateKnowledge } from '@/lib/design/ops';
import { hideOnPage } from '@/lib/design/terms';
import { writeBound, type TextBind } from '@/lib/design/bind';
import { Bound, type BoundData } from '@/workbench/ui/vector/shapes';
import { pageSize, type Bible, type DesignPage } from '@/lib/design/types';
import { fitBlocks, placeAsset } from '@/lib/design/vault';
import { VAULT_DRAG } from '@/workbench/shell/FileVault';
import { askConfirm, askText, tell } from '@/workbench/ui/Ask';

// The Ideation canvas: one page of a design bible (design/<bible>/pages/<page>.json) fills the screen,
// live from disk. The agent writes the files (design-bible skill); this draws them and edits them by hand.
// Read is a tool, not a mode: with it, links navigate and dragging pans. Any other tool edits.

const TBTN   = 'text-xs text-neutral-400 hover:text-white disabled:opacity-30 px-1';
const DEL_BTN = 'self-start text-[11px] px-2 py-0.5 rounded border border-red-900/70 text-red-300 hover:bg-red-950/60';
const NEW_PAGE = '__new__';
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const VECTOR_TOOLS = toolsFor(['select', 'shape', 'text', 'zone', 'pen', 'erase', 'read']);   // placing from the vault starts in the Vault panel
const BLOCK_TOOLS = toolsFor(['read', 'select']);

export function IdeationCanvas() {
  const active        = useWorkbenchStore((s) => s.activeScene === 'ideation');
  const pageId = useWorkbenchStore((s) => s.designView.page);
  const setDesignView = useWorkbenchStore((s) => s.setDesignView);
  const { current: project, loaded: listed } = useWorkspace();   // the bible is the workspace project's (header picker)
  const bibleId = project?.bible ? project.id : undefined;
  const doc = useDesignEditor(bibleId, pageId);
  const { list, bible, shown, apply, current, setSave } = doc;

  const [nav,      setNav]      = useState<string[]>([]);
  useEffect(() => setNav([]), [bibleId]);   // back history is per project
  const [selected, setSelected] = useState<string | null>(null);   // block page
  const [pageProps, setPageProps] = useState(false);
  const [layersOpen, setLayersOpen] = useState(false);
  const legendOpen = useWorkbenchStore((s) => s.legendOpen);   // the Legend button beside Vault: the page's terms in the box
  const setLegendOpen = useWorkbenchStore((s) => s.setLegendOpen);
  const projectId = useWorkbenchStore((s) => s.lastProjectId);
  const armed = useWorkbenchStore((s) => s.vaultArmed);   // picked in the Vault panel: the next clicks place it
  const setArmed = useWorkbenchStore((s) => s.setVaultArmed);
  const vault = usePlacedVault().entries;   // structures as built, so they're sized and placed like any block
  const placing = vault.find((e) => e.id === armed);
  // Placed blocks drawn at the size their Fab file gives them now; the next edit saves it
  const fitted = useMemo(() => (shown?.elements ? fitBlocks(shown, (id) => vault.find((e) => e.id === id)?.asset) : shown), [shown, vault]);
  const toolOnOpen = useRef<ToolKey>('read');

  const isVector = !!shown?.elements;
  const pages = list.find((b) => b.id === bibleId)?.pages ?? [];
  const tools = isVector ? VECTOR_TOOLS : BLOCK_TOOLS;
  const sheet = pageSize(shown);
  const { width: W, height: H } = sheet;

  const tr = useTrace(isVector && bibleId ? `ideation:${bibleId}/${pageId}` : null, sheet);
  // The box under the minimap holds one panel: opening the tracing image's settings closes page and layers
  const vt = useVectorTools({ doc, tools, enabled: isVector, onDeselect: () => { setSelected(null); setPageProps(false); } });
  const { tool, setTool, selected: vsel, select: setVsel, gridOn, setGridOn } = vt;

  // Delete on a block page; everything else is shared with the vector tools
  const onKey = (e: KeyboardEvent) => {
    const cur = current.current;
    if (!isVector && cur && selected && (e.key === 'Delete' || e.key === 'Backspace')) {
      e.preventDefault(); e.stopImmediatePropagation();
      apply(removeBlock(cur, selected)); setSelected(null);
      return;
    }
    vt.onKey(e);
  };
  const sv = useSheetView({ sheet, active, panOnDrag: tool === 'read', onKey, onCtrlWheel: isVector ? vt.stepLayer : undefined });   // Ctrl + wheel walks the layer pips
  const { view, fit } = sv;

  // Each page opens fitted, with the Read tool unless it was just created.
  useEffect(() => {
    fit();
    setSelected(null); setVsel([]); setPageProps(false);
    setTool(toolOnOpen.current);
    toolOnOpen.current = 'read';
  }, [bibleId, pageId, fit]); // eslint-disable-line react-hooks/exhaustive-deps -- setters are stable

  // ── Navigation ──
  const open = (next: string) => {
    if (next === pageId) return;
    setNav((h) => [...h, pageId]);
    setDesignView({ page: next });
  };
  const back = () => {
    const prev = nav[nav.length - 1];
    if (!prev) return;
    setNav((h) => h.slice(0, -1));
    setDesignView({ page: prev });
  };

  const createPage = async () => {
    const title = await askText('New page title', { ok: 'Create' });
    const id = title ? slug(title) : '';
    if (!title || !id || !bibleId) return;
    if (!pages.some((p) => p.id === id)) {
      const res = await fetch(`/api/design?bible=${bibleId}&page=${id}`, {
        method: 'PUT',
        body: JSON.stringify({ title, updated: new Date().toISOString().slice(0, 10), blocks: [], elements: [] }),
      }).catch(() => null);
      if (!res?.ok) return setSave({ kind: 'error', message: `Could not create page "${id}"` });
    }
    toolOnOpen.current = 'select';
    open(id);
  };

  // The page goes to design/.trash/ (the API moves it, never erases it). It asks first, and names what still points at
  // it: the topic that has it as its page, the pages linking to it. Those links aren't changed.
  const deletePage = async () => {
    if (!bibleId || pageId === 'index') return;
    const title = shown?.title || pageId;
    if (!(await askConfirm(`Delete the page "${title}"? It moves to design/.trash/, where it can be moved back by hand.`, { ok: 'Delete', danger: true }))) return;
    // Unsaved edits are written first; held ones (a change on disk waits for your pick) or a refused save stop it
    if (!(await doc.saveNow())) return tell(`"${title}" was not deleted: it has edits that aren't saved. Pick yours or theirs in the banner first, then delete it.`);
    const url = `/api/design?bible=${bibleId}&page=${pageId}`;
    let res = await fetch(url, { method: 'DELETE' }).catch(() => null);
    if (res?.status === 409) {
      const u = await res.json() as { topics: string[]; linkedFrom: string[] };
      const lines = [...u.topics.map((t) => `the topic "${t}" has it as its page`), ...u.linkedFrom.map((p) => `"${p}" links to it`)];
      if (!(await askConfirm(`"${title}" is still in use: ${lines.join('; ')}. Those links stay and will lead nowhere. Delete it anyway?`, { ok: 'Delete anyway', danger: true }))) return;
      res = await fetch(`${url}&force=1`, { method: 'DELETE' }).catch(() => null);
    }
    if (!res?.ok) return tell(`Could not delete "${title}"${res ? `: ${((await res.json().catch(() => ({}))) as { error?: string }).error ?? res.status}` : ''}.`);
    setNav((h) => h.filter((p) => p !== pageId));
    setDesignView({ page: 'index' });
  };
  const deleteButton = bibleId && pageId !== 'index' && (
    <button className={DEL_BTN} onClick={deletePage} title="Move this page to design/.trash/">Delete page…</button>
  );

  // Puts a picked image file in assets/ and on the page, centered, at its own proportions
  const addImage = async (file: File) => {
    const cur = current.current;
    if (!bibleId || !cur) return;
    const dot = file.name.lastIndexOf('.');
    const stem = slug(dot > 0 ? file.name.slice(0, dot) : file.name) || 'image';
    const src = `${stem}-${Date.now().toString(36)}${dot > 0 ? file.name.slice(dot).toLowerCase() : '.png'}`;
    const res = await fetch(`/api/design?bible=${bibleId}&asset=${encodeURIComponent(src)}`, { method: 'PUT', body: file }).catch(() => null);
    if (!res?.ok) return setSave({ kind: 'error', message: `Could not upload ${file.name}` });
    const bmp = await createImageBitmap(file).catch(() => null);
    const w = 480, h = bmp ? Math.round((w * bmp.height) / bmp.width) : 360;
    const id = newId('image');
    vt.apply(addElement(current.current ?? cur, { id, type: 'image', src, x: (W - w) / 2, y: (H - h) / 2, w, h }));
    setVsel([id]); setTool('select');
  };

  // Picking in the Vault panel puts the place tool in hand; picking any other tool (or Esc) puts the asset back
  useEffect(() => {
    if (armed && isVector && placing) { setTool('asset'); setVsel([]); }
  }, [armed, isVector, !!placing]); // eslint-disable-line react-hooks/exhaustive-deps -- setters are stable
  useEffect(() => { if (tool !== 'asset' && armed) setArmed(null); }, [tool]); // eslint-disable-line react-hooks/exhaustive-deps -- only when the tool changes

  // Text bound to the bible's data reads every page's knowledge (this page's from the draft, so it follows edits at
  // once) and writes back to the data: a topic, kind, thing or link to bible.json, knowledge to the page it lives on
  // Both kept stable across renders: the artboard re-measures the page when the knowledge changes, and that measuring
  // sets state here, so a fresh object every render would loop. The write reads what it needs through a ref.
  const live = useRef({ bible, pageId, doc, apply, current, setSave });
  live.current = { bible, pageId, doc, apply, current, setSave };
  const writeBoundText = useCallback(async (b: TextBind, text: string) => {
    const { bible, pageId, doc, apply, current, setSave } = live.current;
    if ('page' in b) {
      const patch = { [b.field]: text };
      if (b.page === pageId) { if (current.current) apply(updateKnowledge(current.current, b.knowledge, patch), `knowledge:${b.knowledge}`); return; }
      const r = await doc.saveKnowledge(b.page, b.knowledge, patch);
      if (!r.ok) setSave({ kind: r.conflict ? 'conflict' : 'error', message: r.conflict ? `${b.page} changed on disk: edit not saved` : r.error });
      return;
    }
    const next = bible && writeBound(b, text, bible);
    if (!next) return;
    const r = await doc.saveBible(next);
    if (!r.ok) setSave({ kind: r.conflict ? 'conflict' : 'error', message: r.conflict ? 'bible.json changed on disk: edit not saved' : r.error });
  }, []);
  const knowledge = useMemo(
    () => (doc.knowledge && shown?.knowledge ? { ...doc.knowledge, [pageId]: shown.knowledge } : doc.knowledge),
    [doc.knowledge, shown?.knowledge, pageId],
  );
  const bound = useMemo<BoundData>(() => ({ knowledge, write: writeBoundText }), [knowledge, writeBoundText]);
  // The Legend box edits bible.json's terms; a stale copy is refused like any bible write
  const saveTerms = useCallback(async (next: Bible) => {
    const r = await live.current.doc.saveBible(next);
    if (!r.ok) live.current.setSave({ kind: r.conflict ? 'conflict' : 'error', message: r.conflict ? 'bible.json changed on disk: edit not saved' : r.error });
    return r.ok;
  }, []);
  // One box under the minimap at a time: the legend closes page and layers, and they close it
  useEffect(() => { if (legendOpen) { setPageProps(false); setLayersOpen(false); } }, [legendOpen]);

  // ── Render ──
  const editing = tool !== 'read';
  const banner = vt.blocked(isVector) ?? ('message' in doc.save ? doc.save.message : doc.error && shown ? `${doc.error} — showing last good copy` : null);
  const showInspector = !!shown && (isVector ? vsel.length > 0 || pageProps || layersOpen : editing);
  const showLegend = active && legendOpen && !pageProps && !layersOpen;

  return (
    <Bound.Provider value={bound}>
    <div className={CANVAS_BG}>
      <SheetSurface
        sv={sv} grab={!editing}
        onBackground={() => { if (editing) { setVsel([]); setSelected(null); } }}
        // A vault asset dropped on the page is placed where it lands (on a floor, it snaps to its tiles), then selected
        onDragOver={(e) => { if (isVector && fitted && vt.layer && e.dataTransfer.types.includes(VAULT_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } }}
        onDrop={(e) => {
          const a = vault.find((v) => v.id === e.dataTransfer.getData(VAULT_DRAG));
          if (!a || !isVector || !fitted || !vt.layer) return;
          e.preventDefault();
          const r = e.currentTarget.getBoundingClientRect();
          const placed = placeAsset(fitted as DesignPage, a.id, a.asset, { x: (e.clientX - r.left - view.x) / view.scale, y: (e.clientY - r.top - view.y) / view.scale });
          vt.apply(placed.page);
          setArmed(null);
          setTool('select'); setVsel([placed.id]);
        }}
      >
        {shown && bibleId ? (
          <Sheet sv={sv} size={sheet}>
            {isVector ? (
              <VectorArtboard
                bibleId={bibleId} bible={bible} page={fitted!} onOpen={open} onFit={doc.onFit} trace={tr.box}
                edit={vt.edit({ scale: view.scale, placing: placing && { id: placing.id, asset: placing.asset } })}
                penInput={vt.penInput}
              />
            ) : (
              <DesignArtboard
                bibleId={bibleId} bible={bible} page={shown} onOpen={open} onFit={doc.onFit}
                edit={editing ? {
                  selected, scale: view.scale,
                  onSelect: setSelected,
                  onSpan: (bid, span) => current.current && apply(resizeBlock(current.current, bid, span), `${bid}:span`),
                } : undefined}
              />
            )}
            <TraceMover t={tr} scale={view.scale} />
          </Sheet>
        ) : (
          <EmptyNote>
            {!listed ? 'Loading…' : !bibleId
              ? <span>{project ? `“${project.name}” has no design bible yet.` : 'No project open.'}<br /><span className="font-mono text-sm">Run /design-bible in Claude Code to start one.</span></span>
              : `Page “${pageId}” isn’t built yet.`}
          </EmptyNote>
        )}
      </SheetSurface>

      {shown && <VectorRail vt={vt} tools={tools} addImage={isVector ? { title: 'Add image', add: addImage } : undefined} />}
      {shown && isVector && <VectorToolMenu vt={vt} tools={tools} page={shown as DesignPage} />}
      {tool === 'asset' && placing && !banner && <Banner tone="hint">Placing “{placing.asset.title}”: click the page. Esc stops.</Banner>}
      <StaleBanner stale={doc.stale} />
      {banner && <Banner>{banner}</Banner>}

      {active && (
        <SheetPanel
          sv={sv} page={fitted} bible={bible}
          trace={isVector ? tr : undefined}
          mapFocus={vt.mapLayer} onMapFocus={isVector ? vt.focusLayer : undefined}
          undo={doc.undo} redo={doc.redo} canUndo={doc.canUndo} canRedo={doc.canRedo}
          pickers={
            <>
              <button onClick={back} disabled={!nav.length} className={TBTN} title="Back" aria-label="Back">←</button>
              <select
                value={pageId} className={SELECT} title="Page"
                onChange={(e) => { const v = e.target.value; e.target.blur(); if (v === NEW_PAGE) createPage(); else open(v); }}
              >
                {!pages.some((p) => p.id === pageId) && <option value={pageId}>{pageId}</option>}
                {pages.map((p) => <option key={p.id} value={p.id} className="bg-neutral-900">{p.title}</option>)}
                {bibleId && <option value={NEW_PAGE} className="bg-neutral-900">+ New vector page…</option>}
              </select>
            </>
          }
          status={<SaveDot save={doc.save} />}
          controls={
            <>
              {doc.fit && shown && (
                <span
                  className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${doc.fit.fits ? 'text-emerald-400 bg-emerald-400/10' : 'text-red-400 bg-red-400/10'}`}
                  title={doc.fit.fits ? 'Page fits the artboard' : `Overflowing: ${doc.fit.overflowing.join(', ')}`}
                >
                  {doc.fit.fits ? 'fits' : `+${Math.round(doc.fit.overflowPx)}px`}
                </span>
              )}
              {bibleId && <><HandOff bible={bibleId} saveNow={doc.saveNow} /><PanelDivider /></>}
              {isVector && (
                <PanelIcon on={gridOn} onClick={() => { setGridOn(!gridOn); if (tool === 'read') setTool('select'); }} title="Grid: show the placement grid (G). It also shows while placing or editing a floor zone."><GridIcon /></PanelIcon>
              )}
            </>
          }
          panels={isVector && (
            <>
              <PanelToggle on={pageProps} onClick={() => { setPageProps(!pageProps); setLayersOpen(false); setLegendOpen(false); setVsel([]); if (tool === 'read') setTool('select'); }} title="Page title, background, size and grid">page</PanelToggle>
              <PanelToggle on={layersOpen} onClick={() => { setLayersOpen(!layersOpen); setPageProps(false); setLegendOpen(false); if (tool === 'read') setTool('select'); }} title="This page's layers: draw on one, hide or lock others">layers</PanelToggle>
            </>
          )}
          belowAux={isVector && showInspector && !showLegend && <SelectionBar page={fitted as DesignPage} selected={vt.selected} host={vt} />}
          below={showLegend ? (
            <LegendBox bible={bible} bibleId={bibleId} pageId={pageId} page={shown as DesignPage} knowledge={knowledge} pages={pages} save={saveTerms} hide={(id, hidden) => { const cur = current.current; if (cur) apply(hideOnPage(cur, id, hidden)); }} projectId={projectId} />
          ) : showInspector && shown ? (
            isVector
              ? <VectorBox vt={vt} page={fitted as DesignPage} layersOpen={layersOpen} apply={apply} bible={bible} pages={pages} always>{pageProps && <><TraceFields t={tr} />{deleteButton}</>}</VectorBox>
              : <>
                  <DesignInspector page={shown as DesignPage} bible={bible} selected={selected} apply={apply} select={setSelected} saveBible={doc.saveBible} />
                  {!selected && <div className="px-3 pb-3">{deleteButton}</div>}
                </>
          ) : undefined}
        />
      )}
    </div>
    </Bound.Provider>
  );
}

// Hand off: packs the bible into design/<bible>/handoff/ (the PDF, AGENT.md, briefs.md, the shape for agents, stamp.json,
// and the web project's tokens, components, behaviors and mockup) through /api/design/handoff; pending hand edits are
// saved first, so what's packed is what's on screen. Pressed again it rebuilds the folder.
// Take in: the way back, what the build wrote in the site's .alchemy/<bible>/ (bible:intake). A dot on it says there's
// something new there (amber: apply entries or feedback not in the bible yet; grey: only the site moved since the last
// take in; red: the site is named but isn't on this machine, said in the tooltip), checked on open, every 30 s and when
// the window comes back into focus.
function HandOff({ bible, saveNow }: { bible: string; saveNow: () => Promise<boolean> }) {
  const [busy, setBusy] = useState<'out' | 'in' | null>(null);
  const [pending, setPending] = useState<{ items: number; reasons: string[]; site?: string; error?: string } | null>(null);
  const check = useCallback(async () => {
    const r = await fetch(`/api/design/handoff?bible=${encodeURIComponent(bible)}`, { cache: 'no-store' }).catch(() => null);
    setPending(r?.ok ? await r.json() : null);
  }, [bible]);
  useEffect(() => {
    check();
    const t = setInterval(check, 30_000);
    window.addEventListener('focus', check);
    return () => { clearInterval(t); window.removeEventListener('focus', check); };
  }, [check]);
  const run = async (step: 'out' | 'in') => {
    setBusy(step);
    try {
      if (step === 'out') await saveNow();
      const res = await fetch(`/api/design/handoff?bible=${encodeURIComponent(bible)}${step === 'in' ? '&step=intake' : ''}`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) await tell(`${step === 'in' ? 'Intake' : 'Hand-off'} failed: ${body.error ?? res.status}`);
      else await tell(step === 'in' ? `Taken in from the build:\n${body.report}` : `Hand-off written to ${body.dir}/: ${(body.files ?? []).join(', ')}${body.notes?.length ? `\n\n${body.notes.join('\n')}` : ''}`);
    } finally { setBusy(null); check(); }
  };
  const why = pending && [...(pending.error ? [pending.error] : []), ...pending.reasons, ...(pending.site ? [pending.site] : [])];
  const dot = pending?.error ? 'bg-red-500' : pending?.items ? 'bg-amber-400' : pending?.site ? 'bg-neutral-400' : null;
  const spin = <Loader2 size={ICON_SIZE} className="animate-spin" />;
  return (
    <>
      <PanelIcon onClick={() => run('out')} disabled={!!busy}
        title="Hand off: pack the bible to hand over, as it is on screen: design/<bible>/handoff/ (the PDF without the as-is pages, AGENT.md, briefs.md, the shape for agents, stamp.json, and the web project's tokens, components and mockup)">
        {busy === 'out' ? spin : <PackageOpen size={ICON_SIZE} />}
      </PanelIcon>
      <PanelIcon onClick={() => run('in')} disabled={!!busy}
        title={`Take in: what the build sent back, the apply log and its leanings, questions and facts from the site's .alchemy/<bible>/ (into log.md and the topics' pages)${why?.length ? `\n\n${pending?.error ? "Can't take in" : 'Waiting'}: ${why.join('; ')}` : ''}`}>
        {busy === 'in' ? spin : <Inbox size={ICON_SIZE} />}
        {dot && !busy && <span className={`absolute -top-1 -right-1 w-2 h-2 rounded-full ${dot}`} />}
      </PanelIcon>
    </>
  );
}
