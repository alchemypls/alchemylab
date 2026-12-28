"use client";

import { useSyncExternalStore } from 'react';

// Phone mode: on a small screen, or a touch screen with no mouse, the canvases are for looking and moving around
// only. One finger pans, two pinch and pan (useSheetView), a tap opens a link; nothing can be drawn, moved or
// deleted: the rails show only the Read tool, the edit boxes, tool menus, right-click menus, vault and edit keys go.

const NARROW = '(max-width: 599.98px)';   // below the tablet tier (lib/devices.ts)
const TOUCH = '(any-pointer: coarse)';
const MOUSE = '(any-pointer: fine)';

export function viewOnlyFor(m: { narrow: boolean; touch: boolean; mouse: boolean }): boolean {
  return m.narrow || (m.touch && !m.mouse);
}

const query = (q: string) => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(q) : null);
function read(): boolean {
  return viewOnlyFor({ narrow: !!query(NARROW)?.matches, touch: !!query(TOUCH)?.matches, mouse: !!query(MOUSE)?.matches });
}
function subscribe(change: () => void) {
  const lists = [NARROW, TOUCH, MOUSE].map(query).filter((l): l is MediaQueryList => !!l);
  lists.forEach((l) => l.addEventListener?.('change', change));
  return () => lists.forEach((l) => l.removeEventListener?.('change', change));
}

export function useViewOnly(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
