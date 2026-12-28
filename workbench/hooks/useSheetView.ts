"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { useViewOnly } from './useViewOnly';

// Pan and zoom over one fixed-size sheet, shared by the full-screen canvases.
// The wheel zooms, space or middle drag pans, Ctrl+0 fits, Ctrl+1 is 100%. `panOnDrag` makes a plain drag pan too.
// `onKey` gets every other key press while the canvas is active and nothing is being typed in.
// Touch: two fingers pinch to zoom about their middle and pan with it. Phone mode (useViewOnly): one finger pans, the
// canvas gets no keys or Ctrl + wheel, and the sheet fits the whole screen (no rail or panel beside it).
// `onCtrlWheel`, when given, takes Ctrl + mouse wheel notches (Web: its layers; Ideation/Fab: the drawing layer) (up = -1, down = 1) instead of zooming; a trackpad pinch still zooms.

export type View = { x: number; y: number; scale: number };   // sheet's top-left in screen px; screen px per sheet px
export type Sheet = { width: number; height: number };

const MARGIN = { left: 72, right: 325, top: 20, bottom: 20 };   // room for the tool rail and panel when fitted
const PHONE_MARGIN = { left: 8, right: 8, top: 8, bottom: 8 };   // under 600 px wide the panel floats over the sheet
const KEEP_VISIBLE = 160;   // px of sheet that always stays on screen
const MAX_SCALE = 4;
const DRAG_START = 4;       // px of movement before a press counts as a pan, so clicks on links still work

const marginFor = (w: number) => (w < 600 ? PHONE_MARGIN : MARGIN);

function fitView(w: number, h: number, sheet: Sheet): View {
  const MARGIN = marginFor(w);
  const aw = Math.max(w - MARGIN.left - MARGIN.right, 100), ah = Math.max(h - MARGIN.top - MARGIN.bottom, 100);
  const scale = Math.min(aw / sheet.width, ah / sheet.height);
  return { scale, x: MARGIN.left + (aw - sheet.width * scale) / 2, y: MARGIN.top + (ah - sheet.height * scale) / 2 };
}

type Pt = { x: number; y: number };
// Two fingers moved from a0, b0 to a1, b1 (screen px): the zoom follows their spread, and the sheet point that was
// under their middle stays under it. The scale is kept within min..max.
export function pinchView(start: View, a0: Pt, b0: Pt, a1: Pt, b1: Pt, min = 0, max = Infinity): View {
  const d0 = Math.hypot(a0.x - b0.x, a0.y - b0.y) || 1, d1 = Math.hypot(a1.x - b1.x, a1.y - b1.y);
  const s = Math.min(Math.max(start.scale * (d1 / d0), min), max), k = s / start.scale;
  const m0 = { x: (a0.x + b0.x) / 2, y: (a0.y + b0.y) / 2 }, m1 = { x: (a1.x + b1.x) / 2, y: (a1.y + b1.y) / 2 };
  return { scale: s, x: m1.x - (m0.x - start.x) * k, y: m1.y - (m0.y - start.y) * k };
}

function clampView(v: View, w: number, h: number, sheet: Sheet): View {
  return {
    scale: v.scale,
    x: Math.min(Math.max(v.x, KEEP_VISIBLE - sheet.width * v.scale), w - KEEP_VISIBLE),
    y: Math.min(Math.max(v.y, KEEP_VISIBLE - sheet.height * v.scale), h - KEEP_VISIBLE),
  };
}

export function useSheetView({ sheet, active, panOnDrag, onKey, onCtrlWheel }: {
  sheet: Sheet; active: boolean; panOnDrag: boolean; onKey: (e: KeyboardEvent) => void; onCtrlWheel?: (dir: 1 | -1) => void;
}) {
  const viewOnly = useViewOnly();
  if (viewOnly) { panOnDrag = true; onCtrlWheel = undefined; }
  const onCtrlWheelRef = useRef(onCtrlWheel);
  onCtrlWheelRef.current = onCtrlWheel;
  const sheetRef = useRef(sheet);
  sheetRef.current = sheet;
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [view, setViewState] = useState<View>({ x: 0, y: 0, scale: 0.5 });
  const viewRef = useRef(view);
  const sizeRef = useRef(size);
  const fitted  = useRef(true);   // while true, the sheet refits when the window changes

  const setView = useCallback((v: View) => {
    const next = clampView(v, sizeRef.current.w, sizeRef.current.h, sheetRef.current);
    viewRef.current = next;
    setViewState(next);
  }, []);
  const fit = useCallback(() => {
    fitted.current = true;
    const next = fitView(sizeRef.current.w, sizeRef.current.h, sheetRef.current);
    viewRef.current = next;
    setViewState(next);
  }, []);
  // Centers the sheet in the space beside the rail and panel, without changing the zoom
  const recenter = useCallback(() => {
    const { w, h } = sizeRef.current, { width, height } = sheetRef.current, { scale } = viewRef.current;
    const MARGIN = marginFor(w), aw = w - MARGIN.left - MARGIN.right, ah = h - MARGIN.top - MARGIN.bottom;
    setView({ scale, x: MARGIN.left + (aw - width * scale) / 2, y: MARGIN.top + (ah - height * scale) / 2 });
  }, [setView]);
  const minScale = useCallback(() => fitView(sizeRef.current.w, sizeRef.current.h, sheetRef.current).scale * 0.5, []);
  const zoomAt = useCallback((scale: number, cx: number, cy: number) => {
    const v = viewRef.current;
    const min = minScale();
    const s = Math.min(Math.max(scale, min), MAX_SCALE);
    fitted.current = false;
    setView({ scale: s, x: cx - ((cx - v.x) * s) / v.scale, y: cy - ((cy - v.y) * s) / v.scale });
  }, [setView, minScale]);
  // Puts this sheet point at the middle of the screen, as the minimap does
  const centerOn = useCallback((x: number, y: number) => {
    fitted.current = false;
    const s = viewRef.current.scale;
    setView({ scale: s, x: sizeRef.current.w / 2 - x * s, y: sizeRef.current.h / 2 - y * s });
  }, [setView]);

  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const next = { w: e.contentRect.width, h: e.contentRect.height };
      sizeRef.current = next;
      setSize(next);
      if (fitted.current) fit(); else setView(viewRef.current);
    });
    ro.observe(el);
    // Native listener: React's wheel handler is passive and can't stop the browser zooming the tab
    let notchAt = 0;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY * (e.deltaMode === 1 ? 16 : 1);
      // A pinch arrives as Ctrl + small pixel deltas; a mouse notch is a line or a big jump
      if (e.ctrlKey && onCtrlWheelRef.current && (e.deltaMode !== 0 || Math.abs(delta) >= 40)) {
        if (e.timeStamp - notchAt > 120) onCtrlWheelRef.current(delta < 0 ? -1 : 1);   // one step per notch, even with smooth scrolling
        notchAt = e.timeStamp;
        return;
      }
      const r = el.getBoundingClientRect();
      zoomAt(viewRef.current.scale * Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { ro.disconnect(); el.removeEventListener('wheel', onWheel); };
  }, [fit, setView, zoomAt]);

  // The sheet's size can arrive after it opens, or be changed in its properties.
  useEffect(() => {
    if (fitted.current) fit(); else setView(viewRef.current);
  }, [sheet.width, sheet.height, fit, setView]);

  const [spaceHeld, setSpaceHeld] = useState(false);
  const pan = useRef<{ id: number; x: number; y: number; view: View; moved: boolean } | null>(null);
  const justPanned = useRef(false);
  // Fingers on the surface (screen px inside it), and the pinch two of them are making
  const touches = useRef(new Map<number, Pt>());
  const pinch = useRef<{ ids: [number, number]; a: Pt; b: Pt; view: View } | null>(null);
  const local = (e: React.PointerEvent<HTMLDivElement>): Pt => { const r = e.currentTarget.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };

  const surfaceProps = {
    onPointerDownCapture: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType === 'touch') {
        touches.current.set(e.pointerId, local(e));
        if (touches.current.size === 2) {
          // The second finger: a pinch takes over from the pan and from whatever the first finger started
          const [[ia, a], [ib, b]] = Array.from(touches.current.entries());
          pinch.current = { ids: [ia, ib], a, b, view: viewRef.current };
          pan.current = null; fitted.current = false; justPanned.current = true;
          for (const id of [ia, ib]) { try { e.currentTarget.setPointerCapture(id); } catch { /* already lifted */ } }
          e.stopPropagation();
          return;
        }
        if (touches.current.size > 2) { e.stopPropagation(); return; }
      }
      justPanned.current = false;
      const plain = panOnDrag && e.button === 0;
      if (!(plain || e.button === 1 || (e.button === 0 && spaceHeld))) return;
      pan.current = { id: e.pointerId, x: e.clientX, y: e.clientY, view: viewRef.current, moved: false };
      if (!plain) e.stopPropagation();   // don't start a drawing gesture underneath
    },
    onPointerMoveCapture: (e: React.PointerEvent<HTMLDivElement>) => {
      if (!touches.current.has(e.pointerId)) return;
      touches.current.set(e.pointerId, local(e));
      const g = pinch.current;
      if (!g || !g.ids.includes(e.pointerId)) return;
      e.stopPropagation();
      const a = touches.current.get(g.ids[0]), b = touches.current.get(g.ids[1]);
      if (a && b) setView(pinchView(g.view, g.a, g.b, a, b, minScale(), MAX_SCALE));
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const p = pan.current;
      if (!p || p.id !== e.pointerId) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (!p.moved && Math.hypot(dx, dy) < DRAG_START) return;
      if (!p.moved) { p.moved = true; fitted.current = false; e.currentTarget.setPointerCapture(e.pointerId); }
      setView({ ...p.view, x: p.view.x + dx, y: p.view.y + dy });
    },
    onPointerUp: endPan,
    onPointerCancel: endPan,
    onMouseDown: (e: React.MouseEvent) => { if (e.button === 1) e.preventDefault(); },   // no browser autoscroll on middle-drag
    onClickCapture: (e: React.MouseEvent) => { if (justPanned.current) { justPanned.current = false; e.stopPropagation(); } },
  };
  function endPan(e: React.PointerEvent<HTMLDivElement>) {
    touches.current.delete(e.pointerId);
    const g = pinch.current;
    if (g?.ids.includes(e.pointerId)) {
      // One finger lifted: the other one goes on panning from here
      pinch.current = null; justPanned.current = true;
      const [id, at] = Array.from(touches.current.entries())[0] ?? [];
      if (id !== undefined && at && panOnDrag) { const r = e.currentTarget.getBoundingClientRect(); pan.current = { id, x: at.x + r.left, y: at.y + r.top, view: viewRef.current, moved: true }; }
      return;
    }
    if (pan.current?.id !== e.pointerId) return;
    justPanned.current = pan.current.moved;
    pan.current = null;
  }

  // Nothing else on these canvases owns the keys, so they work without focusing anything.
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  const viewOnlyRef = useRef(viewOnly);
  viewOnlyRef.current = viewOnly;
  useEffect(() => {
    if (!active) return;
    const typing = (t: EventTarget | null) => t instanceof HTMLElement && !!t.closest('input, textarea, select, [contenteditable="true"]');
    const down = (e: KeyboardEvent) => {
      if (e.altKey || typing(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      const done = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (e.key === ' ') { done(); if (!e.repeat) setSpaceHeld(true); }
      else if (mod && e.key === '0') { done(); fit(); }
      else if (mod && e.key === '1') { done(); zoomAt(1, sizeRef.current.w / 2, sizeRef.current.h / 2); }
      else if (!viewOnlyRef.current) onKeyRef.current(e);   // phone mode: no edit keys
    };
    const up = (e: KeyboardEvent) => { if (e.key === ' ') setSpaceHeld(false); };
    const blur = () => setSpaceHeld(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, [active, fit, zoomAt]);

  return {
    surfaceRef, surfaceProps, view, spaceHeld, fit, recenter, centerOn, viewOnly,
    visible: { x: -view.x / view.scale, y: -view.y / view.scale, w: size.w / view.scale, h: size.h / view.scale },   // visible part of the sheet
  };
}
