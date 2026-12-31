"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Eye, EyeOff, Pencil, Plus, Trash2 } from 'lucide-react';
import type { KnowledgeIndex } from '@/lib/design/bind';
import { addTerm, allTerms, dismissTerm, initials, keepTerm, legendOf, shapeWordOf, spellings, updateTerm } from '@/lib/design/terms';
import type { Bible, DesignPage, Term } from '@/lib/design/types';
import { useVault } from '@/workbench/hooks/useVault';
import { inProject } from '@/lib/workspace';
import { VAULT_DRAG } from '@/workbench/shell/FileVault';
import { AssetThumb } from './AssetPicker';
import { askText, tell } from './Ask';

// Ideation's Legend box (under the minimap, opened by the Legend button beside Vault): the terms this page's words use
// (lib/design/terms.ts), each with its icon and plain words. Two sorts: the Shape's kinds and things, read straight from
// the Shape (title, icon, summary: edited there, read-only here), and bible.json's `terms`, the words the Shape doesn't
// have. Everything edited here is bible.json's, so every page's legend and the Glossary (bound to the terms) follow. It
// only shows until Edit is pressed; in edit mode: Add, a stored term's fields (Delete everywhere among them), a vault
// icon dropped on its picture becomes its icon (Fab's icons are vault files), new terms (from an older scan) are accepted
// or hidden, and Hide / Show here change only this page's legend (page.legendHide), for either sort.

const BTN = 'text-[11px] px-2 py-0.5 rounded border border-neutral-700 text-neutral-300 hover:bg-neutral-800 disabled:opacity-30 inline-flex items-center gap-1';
const FIELD = 'w-full bg-neutral-800/70 border border-neutral-700 rounded px-1.5 py-0.5 text-[11px] text-neutral-100 focus:outline-none focus:border-indigo-500/70';
const LABEL = 'text-[9px] uppercase tracking-widest text-neutral-500';

// A term's picture: its vault icon, or a badge with its first letters. Drop a vault asset on it to make that the icon
function TermPicture({ term, onIcon, size = 28 }: { term: Term; onIcon?: (id: string) => void; size?: number }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`shrink-0 rounded ${over ? 'ring-2 ring-indigo-400' : ''}`} style={{ width: size, height: size }}
      title={!onIcon ? term.icon : term.icon ? `${term.icon}: drop a vault icon here to change it` : 'No icon yet: drop one from the vault'}
      onDragOver={(e) => { if (onIcon && e.dataTransfer.types.includes(VAULT_DRAG)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { const id = e.dataTransfer.getData(VAULT_DRAG); setOver(false); if (id && onIcon) { e.preventDefault(); e.stopPropagation(); onIcon(id); } }}
    >
      {term.icon ? <AssetThumb id={term.icon} /> : (
        <svg viewBox="0 0 100 100" className="w-full h-full">
          <circle cx="50" cy="50" r="44" fill="#262b33" stroke="#6b7280" strokeWidth="4" strokeDasharray="10 7" />
          <text x="50" y="50" dy="0.35em" textAnchor="middle" fontSize="34" fontWeight="700" fill="#cbd5e1" fontFamily="sans-serif">{initials(term.word)}</text>
        </svg>
      )}
    </div>
  );
}

export function LegendBox({ bible, bibleId, pageId, page, knowledge, pages, save, hide, projectId }: {
  bible: Bible | null; bibleId: string | undefined; pageId: string; page: DesignPage | null | undefined; knowledge: KnowledgeIndex | null;
  pages: { id: string; title: string }[];
  save: (next: Bible) => Promise<boolean>;   // writes bible.json: false when refused (the canvas reports why)
  hide: (id: string, hidden: boolean) => void;   // this page's legendHide (the page's own file, through its draft)
  projectId: string | null | undefined;
}) {
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);   // nothing changes until Edit is pressed
  // The bible as it is now: a removal checks the pages first, so an edit saved meanwhile isn't written over
  const latest = useRef(bible);
  latest.current = bible;
  useEffect(() => setOpen(null), [pageId]);
  useEffect(() => { if (!editing) setOpen(null); }, [editing]);   // a term left open doesn't follow you to the next page
  const vault = useVault().entries;
  const icons = useMemo(() => vault.filter((v) => v.asset.kind !== 'block' && inProject(v.asset, projectId ?? ''))
    .sort((a, b) => (a.asset.title ?? a.id).localeCompare(b.asset.title ?? b.id)), [vault, projectId]);
  if (!bible || !bibleId) return <div className="p-3 text-[11px] text-neutral-500">No design bible open.</div>;

  const legend = page ? legendOf(page, bible, knowledge) : { shown: [], hidden: [] };
  const onPage = legend.shown;
  const here = new Set(onPage.map((t) => t.id));
  const hiddenHere = new Set(legend.hidden.map((t) => t.id));
  // The term being edited stays in the list until it's closed, even if an edit (only in capitals, a spelling) takes it off this page
  const terms = allTerms(bible);
  const shown = all ? terms : terms.filter((t) => (here.has(t.id) || t.id === open) && !hiddenHere.has(t.id));
  const kept = shown.filter((t) => t.state !== 'new'), fresh = shown.filter((t) => t.state === 'new');
  // A Shape word is a term already: a stored term may not take it as its word or another spelling (it would hide the Shape's)
  const shapeClash = (words: string[]) => words.find((w) => shapeWordOf(bible, w));
  const refuseShape = (w: string) => tell(`“${w}” is a word from the Shape: it's a term already, with the Shape's description. Edit it on the Shape.`);
  const edit = (id: string, patch: Partial<Omit<Term, 'id'>>) => {
    const clash = shapeClash([...(patch.word ? spellings({ id, word: patch.word, plain: '' }) : []), ...(patch.also ?? [])]);   // "a / b": either half
    if (clash) { refuseShape(clash); return Promise.resolve(false); }
    return save(updateTerm(bible, id, patch));
  };

  // Off the list (Remove, or dismissing a new one), unless a page draws it: its bound text would go blank
  const remove = async (t: Term) => {
    const r = await fetch(`/api/design?bible=${encodeURIComponent(bibleId)}&termUses=${encodeURIComponent(t.id)}`, { cache: 'no-store' }).catch(() => null);
    const body = r?.ok ? await r.json() as { usedIn: string[] } : null;
    if (!body) return tell('Could not check which pages use this term. Nothing was removed.');
    if (body.usedIn.length) {
      const names = body.usedIn.map((id) => pages.find((p) => p.id === id)?.title ?? id).join(', ');
      return tell(`“${t.word}” is drawn on ${names}: its word, plain words or icon there would go blank. Take it off ${body.usedIn.length === 1 ? 'that page' : 'those pages'} first. Nothing was removed.`);
    }
    const now = latest.current;
    if (now && await save(dismissTerm(now, t.id)) && open === t.id) setOpen(null);
  };
  const add = async () => {
    const word = await askText('A new term', { ok: 'Add' });
    if (!word?.trim()) return;
    const clash = shapeClash(spellings({ id: '', word: word.trim(), plain: '' }));
    if (clash) return refuseShape(clash);
    const r = addTerm(bible, word.trim());
    save(r.bible); setOpen(r.id);
  };

  const row = (t: Term) => {
    const isOpen = open === t.id;
    const shape = t.from === 'shape';
    return (
      <div key={t.id} className={`border-b border-neutral-800 last:border-b-0 ${isOpen ? 'bg-neutral-800/40' : ''}`}>
        <div className={`flex items-start gap-2 px-2 py-1.5 ${editing && !shape ? 'cursor-pointer hover:bg-neutral-800/50' : ''}`} onClick={editing && !shape ? () => setOpen(isOpen ? null : t.id) : undefined}
          title={editing && shape ? 'From the Shape: its title, icon and description are edited there' : undefined}>
          <TermPicture term={t} onIcon={editing && !shape ? (icon) => edit(t.id, { icon }) : undefined} />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[12px] font-semibold text-neutral-100 truncate">{t.word}</span>
              {t.state === 'new' && <span className="text-[9px] px-1 rounded bg-amber-400/15 text-amber-300 uppercase tracking-wider">new</span>}
              {shape && editing && <span className="text-[9px] px-1 rounded bg-neutral-700/60 text-neutral-400 uppercase tracking-wider">shape</span>}
            </div>
            <div className={`text-[11px] leading-snug ${t.plain ? 'text-neutral-400' : 'text-neutral-600 italic'}`}>{t.plain || 'No plain words yet'}</div>
            {!all && !here.has(t.id) && !hiddenHere.has(t.id) && <div className="text-[10px] leading-snug text-amber-300/80 mt-0.5">Not on this page now: it isn’t written here{t.caps ? ' in capitals' : ' any of its ways'}. It leaves the list when you close it.</div>}
          </div>
          {editing && (
            <div className="flex gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
              {t.state === 'new' && <button className={BTN} title="Keep it as a term" onClick={() => save(keepTerm(bible, t.id))}><Check size={11} />Accept</button>}
              {here.has(t.id) && <button className={BTN} title="Leave it out of this page's legend: it stays a term on every other page" onClick={() => { hide(t.id, true); if (open === t.id) setOpen(null); }}><EyeOff size={11} />Hide</button>}
            </div>
          )}
        </div>
        {isOpen && editing && !shape && (
          <div key={`${t.id}:${t.word}:${t.plain}:${(t.also ?? []).join()}:${t.group}:${t.page}`} className="px-2 pb-2 pt-0.5 grid gap-1.5" onClick={(e) => e.stopPropagation()}>
            <label className="grid gap-0.5"><span className={LABEL}>Word</span>
              <input className={FIELD} defaultValue={t.word} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== t.word) edit(t.id, { word: v }); }} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            </label>
            <label className="grid gap-0.5"><span className={LABEL}>In plain words</span>
              <textarea rows={2} className={FIELD} defaultValue={t.plain} onBlur={(e) => { if (e.target.value !== t.plain) edit(t.id, { plain: e.target.value }); }} />
            </label>
            <label className="grid gap-0.5"><span className={LABEL}>Other spellings, with commas</span>
              <input className={FIELD} defaultValue={(t.also ?? []).join(', ')} placeholder="tables, run id"
                onBlur={(e) => { const also = e.target.value.split(',').map((s) => s.trim()).filter(Boolean); if (also.join() !== (t.also ?? []).join()) edit(t.id, { also }); }} />
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <label className="grid gap-0.5"><span className={LABEL}>Explained on</span>
                <select className={FIELD} value={t.page ?? ''} onChange={(e) => edit(t.id, { page: e.target.value || undefined })}>
                  <option value="">nowhere yet</option>
                  {pages.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
                </select>
              </label>
              <label className="grid gap-0.5"><span className={LABEL}>Group</span>
                <input className={FIELD} defaultValue={t.group ?? ''} list="legend-groups" onBlur={(e) => { const v = e.target.value.trim() || undefined; if (v !== t.group) edit(t.id, { group: v }); }} />
              </label>
            </div>
            <label className="grid gap-0.5"><span className={LABEL}>Icon (or drop one from the vault on the picture)</span>
              <select className={FIELD} value={t.icon ?? ''} onChange={(e) => edit(t.id, { icon: e.target.value || undefined })}>
                <option value="">none: a badge with its first letters</option>
                {t.icon && !icons.some((v) => v.id === t.icon) && <option value={t.icon}>{t.icon}</option>}
                {icons.map((v) => <option key={v.id} value={v.id}>{v.asset.title ?? v.id}</option>)}
              </select>
            </label>
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-[11px] text-neutral-400" title="For an everyday word like “open”: it counts only written in capitals, as a label (OPEN)">
                <input type="checkbox" checked={!!t.caps} onChange={(e) => edit(t.id, { caps: e.target.checked || undefined })} /> only in capitals
              </label>
              <button className={BTN} title="Not a term: off every page's legend, and never suggested again" onClick={() => remove(t)}><Trash2 size={11} />Delete everywhere</button>
            </div>
          </div>
        )}
      </div>
    );
  };

  // A term hidden on this page: dimmed, in edit mode only, with Show here to bring it back
  const hiddenRow = (t: Term) => (
    <div key={t.id} className="flex items-center gap-2 px-2 py-1 border-b border-neutral-800 last:border-b-0 opacity-50 hover:opacity-80">
      <TermPicture term={t} size={20} />
      <span className="flex-1 min-w-0 text-[11px] text-neutral-300 truncate">{t.word}</span>
      <button className={BTN} title="Show it in this page's legend again" onClick={() => hide(t.id, false)}><Eye size={11} />Show here</button>
    </div>
  );

  return (
    <div className="text-neutral-200">
      <datalist id="legend-groups">{Array.from(new Set((bible.terms ?? []).map((t) => t.group).filter(Boolean))).map((g) => <option key={g} value={g} />)}</datalist>
      <div className="flex items-center gap-1.5 px-2 py-1.5 border-b border-neutral-700/60">
        <div className="flex rounded border border-neutral-700 overflow-hidden text-[10px]">
          <button className={`px-2 py-0.5 ${!all ? 'bg-neutral-700 text-white' : 'text-neutral-400 hover:text-white'}`} onClick={() => setAll(false)}>this page · {onPage.length}</button>
          <button className={`px-2 py-0.5 ${all ? 'bg-neutral-700 text-white' : 'text-neutral-400 hover:text-white'}`} onClick={() => setAll(true)}>all · {terms.length}</button>
        </div>
        <span className="flex-1" />
        {editing && <>
          <button className={BTN} onClick={add} title="Add a word the Shape doesn't have (its kinds and things are terms already)"><Plus size={11} /></button>
        </>}
        <button className={`${BTN} ${editing ? 'bg-indigo-500/20 border-indigo-500/60 text-indigo-200' : ''}`} onClick={() => setEditing(!editing)} title={editing ? 'Stop editing' : 'Edit the terms: nothing changes until you press this'}>
          {editing ? <><Check size={11} />Done</> : <><Pencil size={11} />Edit</>}
        </button>
      </div>
      {!shown.length && (
        <div className="px-3 py-3 text-[11px] text-neutral-500 leading-snug">
          {all ? `No terms yet: the Shape's kinds and things show here once it has them.${editing ? ' Add other words with +.' : ''}` : legend.hidden.length ? 'Every term on this page is hidden here.' : 'None of the terms is on this page.'}
        </div>
      )}
      {fresh.length > 0 && <div className={`${LABEL} px-2 pt-2 text-amber-300/80`}>{editing ? 'New: accept or hide' : 'New: press Edit to accept or hide'}</div>}
      {fresh.map(row)}
      {fresh.length > 0 && kept.length > 0 && <div className={`${LABEL} px-2 pt-2`}>Kept</div>}
      {kept.map(row)}
      {editing && !all && legend.hidden.length > 0 && <div className={`${LABEL} px-2 pt-2`}>Hidden on this page</div>}
      {editing && !all && legend.hidden.map(hiddenRow)}
    </div>
  );
}
