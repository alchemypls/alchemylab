// Draws a bible's shape page (pages/shape.json) from its data: every kind and thing a box in its topic's column, the
// links as arrows between them; and its guards page (pages/guards.json): every guard, grouped by the page it's on.
//   npm run shape:draw -- <bible> [--relayout] [--take-old]
//
// Everything that comes from the data is bound to it (lib/design/bind.ts), so the pages follow the data and editing a
// bound text on the canvas edits the data: column heads → topics, box titles → kinds and things, arrow labels → links,
// guard lines → their knowledge entries. A kind's or topic's `icon` (a vault asset) is placed in its box and at the
// head of its column; a thing without one takes its kind's, a kind its parent's. Run it again when the shape's
// STRUCTURE changes (a kind, thing or link added or removed, a guard set): boxes already on the page keep where they
// were moved, a new one goes to its topic's column, on its row in the flow or the first below it that clears every box
// and every shape the user drew (lines and pen strokes aside; turned or in a plane, by what it covers), and anything the
// user added that this script doesn't own stays where it is (one sitting on a box, or two boxes on each other, are named,
// never moved). `--relayout` puts every box back in its column. A pages/guards.json this script didn't draw stops it
// before either page is written. Both pages are checked before either is written, so a page that wouldn't validate
// leaves both as they were.
// The ids it gives: `<prefix>-<slug>` and, for a part of one, `.<part>` after it; slugs have no dot, so a topic, kind or
// page named like another's part ("store-icon") can't take its id. Guards are numbered on their page, as knowledge ids
// can be any text. Relative imports only (runs via jiti).

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import type { Bible, DesignPage, Kind, Knowledge, Link, Thing, Topic } from '../lib/design/types';
import { validateBible, validatePage } from '../lib/design/validate';
import { visualBounds, type VElement } from '../lib/design/vector';
import { SLUG } from '../lib/design/types';

const bible = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!bible) { console.error('usage: shape:draw -- <bible>'); process.exit(1); }
const dir = path.join('design', bible), file = path.join(dir, 'pages', 'shape.json'), gfile = path.join(dir, 'pages', 'guards.json');
const doc = JSON.parse(readFileSync(path.join(dir, 'bible.json'), 'utf8')) as Bible;
{ // a broken shape (an `is` loop, a link to nothing) can't be drawn: say what's wrong, as design:check would
  const bad = validateBible(doc).errors;
  if (bad.length) { console.error(`${bible}/bible.json has errors; fix them first:\n${bad.map((e) => `  ${e}`).join('\n')}`); process.exit(1); }
}
const all: (Kind | Thing)[] = [...(doc.kinds ?? []), ...(doc.things ?? [])];
if (!all.length) { console.error(`${bible} has no kinds yet (bible.json "kinds")`); process.exit(1); }
const byId = new Map(all.map((k) => [k.id, k]));
const links = (doc.links ?? []).filter((l): l is Link & { id: string } => !!l.id && byId.has(l.from) && byId.has(l.to));
const unnamedLinks = (doc.links ?? []).length - links.length;
const old: DesignPage | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
// Who made what: every element this script writes carries `by: "ai"`, and only those are its own, redrawn each run;
// anything else (the user's own notes, arrows, pictures, and copies they made of its pieces: a copy drops the mark) is
// kept and never moved. A page drawn before the mark has none, and the script never decides by itself what on it is its
// own: it lists the elements it would take (by the names it gave them, `names`), writes nothing and stops. Run again with
// `--take-old` to take that list; the page records that it was drawn (`drawnBy: "ai"`) and only marks count from then on,
// even with every marked element deleted.
type Mine = (e: { id: string }) => boolean;
const takeOld = process.argv.includes('--take-old');
const asks: string[] = [];   // pages waiting for --take-old, with what would be taken
const ownedBy = (prev: DesignPage | null, f: string, names: RegExp): Mine => {
  const marked = !prev || prev.drawnBy === 'ai' || (prev.elements ?? []).some((e) => e.by === 'ai');
  if (marked) return (e) => (e as { by?: string }).by === 'ai';
  const els = prev.elements ?? [], take = els.filter((e) => names.test(e.id));
  const line = (e: { id: string; name?: string }) => `    ${e.id}${e.name ? ` (${e.name})` : ''}`;
  if (take.length && !takeOld) asks.push(`${f}: drawn before the script marked its pieces. With --take-old it takes these ${take.length} as its own and redraws them:\n${take.map(line).join('\n')}${els.length > take.length ? `\n  and keeps these ${els.length - take.length} as yours:\n${els.filter((e) => !take.includes(e)).map(line).join('\n')}` : ''}`);
  return (e) => names.test(e.id);
};
// The names the script gave on the shape page before the mark, for a page without marks (shown to the user first, see
// ownedBy). g- and rule2 were the guards' when they were on this page: they're dropped, the guards page has them now.
const OWN = ownedBy(old, file, /^(title|back|guards-link|summary|rule|rule2|rule-kinds|links-label|kinds-label|kinds-key|guards-label)$|^(n|l|k|t|g|lane)[-.]/);
const oldEl = new Map((old?.elements ?? []).filter(OWN).map((e) => [e.id, e as unknown as Record<string, number>]));   // the script's own, by id
// The user's own shapes (everything but lines and pen strokes), by the box they cover on the page once turned or laid in
// a plane, as the canvas draws them: new boxes keep clear of them too, and they're never moved
const oldAll = (old?.elements ?? []) as unknown as VElement[];
const drawn = oldAll.filter((e) => !OWN(e) && e.type !== 'line' && e.type !== 'stroke')
  .map((e) => ({ id: e.id, name: (e as { name?: string }).name || e.id, ...visualBounds(e, oldAll) }))
  .filter((d) => [d.x, d.y, d.w, d.h].every(Number.isFinite));

type El = Record<string, unknown> & { id: string; type: string };
let els: El[] = [];
const isThing = (id: string) => 'of' in byId.get(id)!;
const parent = (id: string) => { const k = byId.get(id)!; return 'of' in k ? k.of : k.is; };
const root = (id: string): string => { let r = id; for (let p = parent(r); p && byId.has(p); p = parent(r)) r = p; return r; };
const roots = (doc.kinds ?? []).filter((k) => !k.is).map((k) => k.id);

const INK = '#1f1b16', MUTED = '#6b6257', CARD = '#fbf8f2', PAPER = '#f4efe6';
// The game template's roots keep their colors on every game bible; other roots take the next of a fixed set
const ROOT_COLORS: Record<string, [string, string]> = {
  player: ['#2f6fd6', '#2f6fd6'], piece: ['#9aa0a6', '#5b5f63'], foe: ['#d6332f', '#b3202a'], item: ['#b8733a', '#9a5c2a'],
  resource: ['#f2c230', '#8a6a10'], place: ['#c9a36b', '#8a6a3a'], run: [INK, INK],
};
const SPARE: [string, string][] = [['#2f6fd6', '#2f6fd6'], ['#b8733a', '#9a5c2a'], ['#d6332f', '#b3202a'], ['#5b8a3a', '#46702a'], ['#8a5bb8', '#6e449a'], ['#9aa0a6', '#5b5f63'], [INK, INK]];
const colorOf = (r: string): [string, string] => ROOT_COLORS[r] ?? SPARE[Math.max(0, roots.indexOf(r)) % SPARE.length];

const T = (id: string, x: number, y: number, w: number, h: number, text: string, size: number, extra: Record<string, unknown> = {}) =>
  els.push({ id, type: 'text', x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), text, size, ...extra });
const titleOf = (id: string) => byId.get(id)!.title.toLowerCase();

// A box's topic: its own, else its kind's (a thing) or its parent's; '' when none names a topic the bible has
const topicOf = (id: string): string => {
  for (let k: Kind | Thing | undefined = byId.get(id), n = 0; k && n < 50; k = byId.get(parent(k.id) ?? ''), n++) if (k.topic && doc.topics.some((t) => t.id === k.topic)) return k.topic;
  return '';
};
// A box's icon: its own, else its kind's or parent's, as the topic
const iconOf = (id: string): string | undefined => {
  for (let k: Kind | Thing | undefined = byId.get(id), n = 0; k && n < 50; k = byId.get(parent(k.id) ?? ''), n++) if (k.icon) return k.icon;
  return undefined;
};
const topicById = new Map<string, Topic>(doc.topics.map((t) => [t.id, t]));
const topicsOn = (pid: string) => doc.topics.filter((t) => t.page === pid);   // a page two topics share is headed by its own title
// A link to a page, written so the canvas opens that page: it reads a link that names a topic as that topic's page
// (linkTarget), so a page is named by a topic whose page it is, or by its own id when no topic has that id. A page that
// can't be reached either way (a topic has its id and another page) gets no link, and is named at the end.
const unlinked = new Set<string>();
const pageLink = (pid: string): { link?: string } => {
  const via = doc.topics.find((t) => t.id === pid && t.page === pid) ?? doc.topics.find((t) => t.page === pid);
  if (via) return { link: via.id };
  if (!doc.topics.some((t) => t.id === pid)) return { link: pid };
  unlinked.add(pid);
  return {};
};
const icon = (id: string, name: string, asset: string, x: number, y: number, size: number, extra: Record<string, unknown> = {}) =>
  els.push({ id, type: 'asset', name, asset, x: Math.round(x), y: Math.round(y), w: size, h: size, ...extra });

// ── header ──
const MARGIN = 56;
const header = (title: string, summary: string, links: [string, string][], W: number) => {
  T('title', MARGIN, 36, 1500, 82, title, 60, { weight: 600, font: 'serif' });
  links.forEach(([text, to], i) => T(i ? 'guards-link' : 'back', W - MARGIN - 344 - i * 364, 52, 344, 40, text, 20, { weight: 600, align: 'right', valign: 'middle', ...pageLink(to) }));
  T('summary', MARGIN, 120, Math.min(2200, W - 2 * MARGIN), 90, summary, 20, { color: MUTED });
  els.push({ id: 'rule', type: 'line', name: 'header rule', from: { x: MARGIN, y: 236 }, to: { x: W - MARGIN, y: 236 }, stroke: INK, strokeWidth: 3, arrow: 'none' });
};

// ── the links, as a graph: one column per topic ──
const NW = 260, NH = 84, LANE_W = NW + 120, LANE_Y = 300, ROW0 = 380, ROW_H = 170;
const nodes = all.map((k) => k.id);   // every kind and thing is a box, linked or not
const lanes = [...doc.topics.map((t) => t.id).filter((t) => nodes.some((n) => topicOf(n) === t)), ...(nodes.some((n) => !topicOf(n)) ? [''] : [])];
const laneX = (t: string) => MARGIN + lanes.indexOf(t) * LANE_W;
const W = Math.max(1920, MARGIN * 2 + lanes.length * LANE_W);   // the header's; the page grows to what's kept on it (WIDE)
const relayout = process.argv.includes('--relayout');
const box = new Map<string, { x: number; y: number }>();
const oldBox = (id: string) => { const o = oldEl.get(`n-${id}`); return o && (o as unknown as { type: string }).type === 'rect' ? o : undefined; };   // a box, not a label of an old page named like one
if (!relayout) for (const id of nodes) { const o = oldBox(id); if (o) box.set(id, { x: o.x, y: o.y }); }   // kept where they were moved
const columnsBefore = !relayout && old && box.size && !(old.elements ?? []).filter(OWN).some((e) => /^lane[-.]/.test(e.id));
// New boxes go down their topic's column, each on the row of its rank: its longest path from a box nothing points at (a
// cycle's back edge ignored), so what feeds a box sits above it. Two of one column on one row: the later moves down.
{
  const inn = new Map<string, string[]>(nodes.map((n) => [n, []]));
  const back = new Set<string>(), state = new Map<string, 1 | 2>();
  const dfs = (n: string) => {
    state.set(n, 1);
    for (const l of links.filter((x) => x.from === n)) {
      if (state.get(l.to) === 1) { back.add(l.id); continue; }
      if (!state.has(l.to)) dfs(l.to);
    }
    state.set(n, 2);
  };
  for (const n of nodes) if (!links.some((l) => l.to === n)) dfs(n);
  for (const n of nodes) if (!state.has(n)) dfs(n);
  for (const l of links) if (!back.has(l.id)) inn.get(l.to)!.push(l.from);
  const rank = new Map<string, number>();
  const rankOf = (n: string): number => {
    if (!rank.has(n)) rank.set(n, Math.max(0, ...inn.get(n)!.map((p) => rankOf(p) + 1)));
    return rank.get(n)!;
  };
  nodes.forEach(rankOf);
  // A new box never lands on one already there (kept or new) or on a shape the user drew: while it would, it moves down a row
  const hits = (x: number, y: number) => [...Array.from(box.values()).map((b) => ({ ...b, w: NW, h: NH })), ...drawn]
    .some((b) => x < b.x + b.w + 16 && b.x < x + NW + 16 && y < b.y + b.h + 16 && b.y < y + NH + 16);
  for (const t of lanes) {
    const col = nodes.filter((n) => topicOf(n) === t).sort((a, b) => rankOf(a) - rankOf(b) || roots.indexOf(root(a)) - roots.indexOf(root(b)) || nodes.indexOf(a) - nodes.indexOf(b));
    for (const n of col) {
      if (box.has(n)) continue;
      const x = laneX(t) + 24;
      let y = ROW0 + rankOf(n) * ROW_H;   // its row is its place in the flow, so arrows run down, not through a row of boxes
      while (hits(x, y)) y += ROW_H;
      box.set(n, { x, y });
    }
  }
}
const graphBottom = Math.max(ROW0 + NH, ...Array.from(box.values()).map((b) => b.y + NH)) + 40;
// The columns: a faint band each (every other one), its topic's icon and title at the head, linked to the topic's page
const laneEls: El[] = [];
{
  const mark = els.length;
  lanes.forEach((t, i) => {
    const x = laneX(t), tp = topicById.get(t), ic = tp?.icon;
    const lid = t ? `lane-${t}` : 'lane.none';
    if (i % 2 === 0) els.push({ id: `${lid}.bg`, type: 'rect', name: `column: ${tp?.title ?? 'no topic'}`, x, y: LANE_Y - 8, w: LANE_W, h: graphBottom - LANE_Y + 8, fill: '#ece5d8', radius: 12 });
    if (ic) icon(`${lid}.icon`, `icon: ${tp?.title ?? t}`, ic, x + 16, LANE_Y, 44, tp?.page ? pageLink(tp.page) : {});
    const tx = x + (ic ? 70 : 16);
    if (tp) T(`lane-${t}`, tx, LANE_Y, x + LANE_W - 12 - tx, 44, '', 17, { weight: 700, valign: 'middle', bind: { topic: t, field: 'title' }, ...(tp.page && pageLink(tp.page)) });
    else T(lid, tx, LANE_Y, x + LANE_W - 12 - tx, 44, 'No topic', 17, { weight: 700, valign: 'middle', color: MUTED });
  });
  laneEls.push(...els.splice(mark));
}
for (const id of nodes) {
  const { x, y } = box.get(id)!, [stroke, tag] = colorOf(root(id)), k = byId.get(id)!, g = `node-${id}`, ic = iconOf(id);
  els.push({ id: `n-${id}`, type: 'rect', name: `${isThing(id) ? 'thing' : 'kind'}: ${titleOf(id)}`, x, y, w: NW, h: NH, fill: CARD, stroke, strokeWidth: 3, radius: 10, group: g });
  if (ic) icon(`n-${id}.i`, `icon: ${titleOf(id)}`, ic, x + 10, y + 14, 56, { group: g });
  const tx = x + (ic ? 74 : 16);
  if (isThing(id)) T(`n-${id}.g`, tx, y + 12, 22, 30, '◆', 21, { weight: 700, group: g });
  const ttx = tx + (isThing(id) ? 24 : 0);
  T(`n-${id}.t`, ttx, y + 12, x + NW - 12 - ttx, 30, '', ic ? 19 : 21, { weight: 700, group: g, bind: { kind: id, field: 'title' } });
  const p = parent(id), label = 'of' in k ? `one ${titleOf(k.of)}` : !p || p === root(id) ? root(id) : `${root(id)} · is a ${titleOf(p)}`;
  T(`n-${id}.k`, tx, y + 46, x + NW - 12 - tx, 28, label, ic ? 11 : 13, { weight: 700, color: tag, caps: true, group: g });
}
// An arrow that would cross another box bends around it; its label sits on the curve's middle
type P = { x: number; y: number };
const center = (id: string): P => { const b = box.get(id)!; return { x: b.x + NW / 2, y: b.y + NH / 2 }; };
const edge = (id: string, toward: P): P => {   // where the ray from a box's center toward a point leaves the box
  const c = center(id), dx = toward.x - c.x, dy = toward.y - c.y;
  const t = Math.min(dx ? NW / 2 / Math.abs(dx) : Infinity, dy ? NH / 2 / Math.abs(dy) : Infinity);
  return { x: c.x + dx * t, y: c.y + dy * t };
};
const curve = (a: string, b: string, bend: number) => {
  const A = center(a), B = center(b), dx = B.x - A.x, dy = B.y - A.y, len = Math.hypot(dx, dy) || 1;
  const C = { x: (A.x + B.x) / 2 - (dy / len) * bend * 2, y: (A.y + B.y) / 2 + (dx / len) * bend * 2 };
  const s = bend ? edge(a, C) : edge(a, B), e = bend ? edge(b, C) : edge(b, A);
  const at = (t: number) => ({ x: (1 - t) ** 2 * s.x + 2 * (1 - t) * t * (bend ? C.x : (s.x + e.x) / 2) + t ** 2 * e.x, y: (1 - t) ** 2 * s.y + 2 * (1 - t) * t * (bend ? C.y : (s.y + e.y) / 2) + t ** 2 * e.y });
  return at;
};
const blocked = (a: string, b: string, bend: number) => {
  const at = curve(a, b, bend);
  for (let i = 1; i < 40; i++) {
    const p = at(i / 40);
    if (p.y < LANE_Y + 52) return true;   // over the column heads
    for (const [id, q] of Array.from(box)) if (id !== a && id !== b && p.x > q.x - 6 && p.x < q.x + NW + 6 && p.y > q.y - 6 && p.y < q.y + NH + 6) return true;
  }
  return false;
};
const placed: number[][] = [];   // link labels so far: x, y, w, h
const LH = 36;   // a link label: one 14px line inside the pill's 8px padding
links.forEach((l) => {
  const bend = [0, 80, -80, 140, -140].find((b) => !blocked(l.from, l.to, b)) ?? 0;
  els.push({ id: `l-${l.id}`, type: 'line', name: `link: ${l.from} ${l.rel} ${l.to}`, from: { el: `n-${l.from}` }, to: { el: `n-${l.to}` }, stroke: INK, strokeWidth: 2, arrow: 'end', ...(bend && { bend }), ...(l.status !== 'decided' && { dash: true }) });
  const w = Math.max(90, Math.min(240, l.rel.length * 8.5 + 32));   // the pill pads 12 a side
  const A = center(l.from), B = center(l.to);
  const at = (t: number): [number, number] => {
    const m = curve(l.from, l.to, bend)(t);
    return bend ? [m.x - w / 2, m.y - LH / 2] : A.x === B.x ? [m.x + 8, m.y - LH / 2] : A.y === B.y && Math.abs(A.x - B.x) - NW >= w + 16 ? [m.x - w / 2, m.y - LH - 8] : [m.x - w / 2, m.y - LH / 2];
  };
  // The middle of its line, else the nearest spot along it clear of every box, the column heads and every label placed so far
  const level = !bend && A.y === B.y && A.x !== B.x && Math.abs(A.x - B.x) - NW >= w + 16;   // above a level line with room between its boxes: no pill
  const heads = lanes.map((t) => [laneX(t), LANE_Y - 8, LANE_W, 60]);
  const covered = ([x, y]: [number, number]) => [...Array.from(box).filter(([id]) => !level || (id !== l.from && id !== l.to)).map(([, b]) => [b.x, b.y, NW, NH]), ...heads, ...placed]
    .reduce((sum, [bx, by, bw, bh]) => sum + Math.max(0, Math.min(x + w, bx + bw + 4) - Math.max(x, bx - 4)) * Math.max(0, Math.min(y + LH, by + bh + 4) - Math.max(y, by - 4)), 0);
  const along = [0.5, ...Array.from({ length: 10 }, (_, i) => [0.5 - (i + 1) * 0.04, 0.5 + (i + 1) * 0.04]).flat()].map(at);
  const spots = [...along, ...[-(LH + 6), LH + 6, -2 * (LH + 6), 2 * (LH + 6)].flatMap((dy) => along.map(([x, y]): [number, number] => [x, y + dy]))];   // on the line first, then just off it
  const [x, y] = spots.find((q) => covered(q) === 0) ?? spots.reduce((a, b) => (covered(b) < covered(a) ? b : a));
  placed.push([x, y, w, LH]);
  T(`l-${l.id}.t`, x, y, w, LH, '', 14, { weight: 600, color: INK, align: 'center', valign: level ? 'bottom' : 'middle', ...(!level && { bg: PAPER, bgShape: 'pill' }), bind: { link: l.id, field: 'rel' } });
});
T('links-label', MARGIN, 256, 1500, 30, 'Kinds and things, in a column per topic; links: how they act on each other', 19, { weight: 700, color: MUTED, caps: true });

// The page holds what's kept on it too: the user's own elements and boxes moved out past the columns
const reach = (e: Record<string, unknown>, axis: 'x' | 'y', size: 'w' | 'h') => Math.max(...[e as Record<string, unknown>, e.from, e.to]
  .map((q) => (q && typeof q === 'object' ? q as Record<string, unknown> : {}))
  .map((q) => (typeof q[axis] === 'number' ? (q[axis] as number) + (typeof q[size] === 'number' ? (q[size] as number) : 0) : 0)),
  ...(Array.isArray(e.points) ? (e.points as number[][]).map((p) => p[axis === 'x' ? 0 : 1]) : []));   // a pen stroke's points
// A kept element's far edge: a line's or pen stroke's points, else the box it covers once turned or in a plane
const extent = (all: Record<string, unknown>[]) => (e: Record<string, unknown>, axis: 'x' | 'y', size: 'w' | 'h') => {
  if (e.type === 'line' || e.type === 'stroke' || typeof e.w !== 'number') return reach(e, axis, size);
  const b = visualBounds(e as unknown as VElement, all as unknown as VElement[]);
  return Number.isFinite(b[axis] + b[size]) ? b[axis] + b[size] : reach(e, axis, size);
};
const keptOn = (prev: DesignPage | null, own: Mine) => (prev?.elements ?? []).filter((e) => !own(e)) as unknown as Record<string, unknown>[];
// Header last, so the page's width is known; the columns' bands go behind everything
const graphEls = els;
els = [];
header('The Shape', 'What the project is made of, for agents. Each box is a kind (a sort of thing; its “is a” under the name) or a thing (◆, only ever one), in the column of the topic that defines it; the arrows are links, how they act on each other. The rules the build must hold are on the Guards page. The words here are the data: edit them and bible.json and the topic pages change.', [['← Overview', 'index'], ['Guards →', 'guards']], W);
const shapeEls = [...laneEls, ...els, ...graphEls];
const keptShapeEls = keptOn(old, OWN);
const far = extent((old?.elements ?? []) as unknown as Record<string, unknown>[]);
const H = Math.max(1080, graphBottom + 40, ...keptShapeEls.map((e) => far(e, 'y', 'h') + 40));
const WIDE = Math.max(W, ...keptShapeEls.map((e) => far(e, 'x', 'w') + MARGIN), ...Array.from(box.values()).map((b) => b.x + NW + MARGIN));

// A page as it will be written, checked; nothing is written until both pages pass
const build = (f: string, prev: DesignPage | null, title: string, kicker: string, size: { width: number; height: number }, elements: El[], own: Mine) => {
  const kept = (prev?.elements ?? []).filter((e) => !own(e));
  // an element of the user's with an id this script writes: say which, rather than fail on a duplicate id
  const taken = kept.filter((e) => elements.some((x) => x.id === e.id)).map((e) => e.id);
  if (taken.length) { console.error(`${f}: not written, nor the other page: your ${taken.length > 1 ? 'elements' : 'element'} ${taken.join(', ')} ${taken.length > 1 ? 'have ids' : 'has an id'} this script draws. Give ${taken.length > 1 ? 'them' : 'it'} another id, then run again.`); process.exit(1); }
  const page = {
    ...(prev ?? {}), title: prev?.title ?? title, kicker, updated: new Date().toISOString().slice(0, 10),
    background: prev?.background ?? PAPER, size, drawnBy: 'ai', blocks: [], elements: [...elements.map((e) => ({ ...e, by: 'ai' })), ...kept],
  } as unknown as DesignPage;
  const { errors } = validatePage(page);
  if (errors.length) { console.error(`${f}: not written, nor the other page:\n${errors.slice(0, 5).join('\n')}`); process.exit(1); }
  return { f, page, kept: kept.length };
};

// ── the guards page: every page's guards, the topics' in the bible's order, then the rest (the overview, pages no topic
// names), as the hand-off reads them; each page a card with its topic's icon, what must hold apart from what's to try ──
const guards: { page: string; k: Knowledge; n: number }[] = [];   // n: its number among its page's guards
const topicPages = doc.topics.map((t) => t.page).filter((x): x is string => !!x);
const otherPages = readdirSync(path.join(dir, 'pages')).filter((f) => f.endsWith('.json') && f !== 'guards.json').map((f) => f.slice(0, -5)).filter((f) => SLUG.test(f)).sort();   // a page id, as the app reads it
const pageTitle = new Map<string, string>();
for (const pid of Array.from(new Set([...topicPages, ...otherPages]))) {
  if (!existsSync(path.join(dir, 'pages', `${pid}.json`))) continue;
  const pg = JSON.parse(readFileSync(path.join(dir, 'pages', `${pid}.json`), 'utf8')) as DesignPage;
  pageTitle.set(pid, pg.title);
  (pg.knowledge ?? []).filter((k) => k.guard).forEach((k, n) => guards.push({ page: pid, k, n: n + 1 }));
}
const gOld: DesignPage | null = existsSync(gfile) ? JSON.parse(readFileSync(gfile, 'utf8')) : null;
// A guards page is this script's when it drew it: marked as drawn by it, or elements marked (before the mark: kicker Guards and
// its heads or its "no guards yet" line), and no blocks or knowledge (this script writes none). Anyone else's page by
// that name stops the drawing before either page is written: the Shape page links to guards.json, so the guards have
// nowhere else to go.
const gEls = gOld?.elements ?? [];
const gDrawn = gOld?.drawnBy === 'ai' || gEls.some((e) => e.by === 'ai') || (gOld?.kicker === 'Guards' && gEls.some((e) => /^gh-|^guards-none$/.test(e.id)));
if (gOld && !(gDrawn && !gOld.blocks?.length && !gOld.knowledge?.length)) {
  console.error(`${gfile} is a page this script didn't draw: nothing written. Rename or move it, then run again; the guards page is drawn there.`);
  process.exit(1);
}
const GW_ = 2880, GCOLS = 3, CW = 880, GAP = 44, GH = 76, HEAD = 60, SUB = 30;
els = [];
const gcolY = Array.from({ length: GCOLS }, () => 270);
for (const pid of Array.from(new Set(guards.map((g) => g.page)))) {
  const mine = guards.filter((g) => g.page === pid), must = mine.filter((g) => g.k.kind !== 'hypothesis'), tryIt = mine.filter((g) => g.k.kind === 'hypothesis');
  const ci = gcolY.indexOf(Math.min(...gcolY)), x = MARGIN + ci * (CW + GAP);
  let y = gcolY[ci];
  // Grouped by page: one topic on it gives the head its title and icon; several, the page's own title and each one's icon
  const on = topicsOn(pid), tp = on.length === 1 ? on[0] : undefined, ics = Array.from(new Set(on.map((t) => t.icon).filter((i): i is string => !!i)));
  const hTop = y;
  ics.forEach((ic, j) => icon(`gh-${pid}.icon${j || ''}`, `icon: ${on.find((t) => t.icon === ic)!.title}`, ic, x + j * 54, y, 48, pageLink(pid)));
  const tx = x + ics.length * 54 + (ics.length ? 8 : 0);
  T(`gh-${pid}`, tx, y + 4, x + CW - tx, 40, tp ? '' : pageTitle.get(pid) ?? pid, 24, { weight: 700, valign: 'middle', ...pageLink(pid), ...(tp && { bind: { topic: tp.id, field: 'title' } }) });
  y += HEAD;
  for (const [label, list, color] of [['Must hold', must, INK], ['To try', tryIt, '#b4532a']] as const) {
    if (!list.length) continue;
    T(`gh-${pid}.${label === 'To try' ? 'try' : 'must'}`, x, y, CW, 24, `${label} · ${list.length}`, 14, { weight: 700, color, caps: true });
    y += SUB;
    for (const { k, n } of list) {
      const kinds = (k.about ?? []).filter((a) => byId.has(a)), about = kinds.map(titleOf).join(' · ');
      // the icons of the kinds it's about, then its id and their names
      const ics = Array.from(new Set(kinds.map(iconOf).filter((i): i is string => !!i)));
      ics.forEach((ic, j) => icon(`g-${pid}.${n}.i${j}`, `icon: ${ic}`, ic, x + j * 24, y - 1, 22));
      const ax = x + ics.length * 24 + (ics.length ? 4 : 0);
      const label = `${k.id}${about ? `  ·  ${about}` : ''}`, lines = Math.ceil((label.length * 7.3) / (x + CW - ax - 4));   // mono: 0.6em a character
      T(`g-${pid}.${n}.a`, ax, y, x + CW - ax, 18 * lines + 2, label, 12, { weight: 700, color: list === tryIt ? '#b4532a' : MUTED, font: 'mono' });
      y += 18 * (lines - 1);
      T(`g-${pid}.${n}`, x, y + 22, CW, 46, '', 16, { bind: { page: pid, knowledge: k.id, field: 'text' } });
      y += GH;
    }
  }
  els.push({ id: `gh-${pid}.rule`, type: 'line', name: `guards of ${pid}`, from: { x: x - 20, y: hTop }, to: { x: x - 20, y: y - 12 }, stroke: tryIt.length && !must.length ? '#b4532a' : INK, strokeWidth: 3, arrow: 'none' });
  gcolY[ci] = y + 40;
}
const guardEls = els;
els = [];
header('The Guards', 'The rules the build must hold and test, from every page’s knowledge, under the page they’re on. “Must hold” are decisions: a hard rule. “To try” are leanings: a rule to try, until the owner decides it. Each line is the entry itself: edit it here and its page changes.', [['← The Shape', 'shape']], GW_);
if (!guards.length) T('guards-none', MARGIN, 270, 1200, 40, 'No guards yet: a knowledge entry with guard: true shows up here.', 20, { color: MUTED });
const GH_ = Math.max(1080, Math.max(...gcolY) + 20);

// The same on an unmarked guards page; taking them marks the page as the script's, so it goes into the hand-off PDF
const GOWN = ownedBy(gOld, gfile, /^(title|back|summary|rule|guards-none)$|^(g|gh)-/);
if (asks.length) {
  console.error(`Nothing written: the script doesn't take what it didn't mark without asking.\n${asks.join('\n')}\nLook them over (rename one of yours to keep it), then run again with --take-old.`);
  process.exit(1);
}
const shapePage = build(file, old, 'The Shape', 'Shape', { width: WIDE, height: H }, shapeEls, OWN);
const gfar = extent((gOld?.elements ?? []) as unknown as Record<string, unknown>[]);
const GHH = Math.max(GH_, ...keptOn(gOld, GOWN).map((e) => gfar(e, 'y', 'h') + 40)), GWW = Math.max(GW_, ...keptOn(gOld, GOWN).map((e) => gfar(e, 'x', 'w') + MARGIN));
const guardsPage = build(gfile, gOld, 'The Guards', 'Guards', { width: GWW, height: GHH }, [...els, ...guardEls], GOWN);
for (const { f, page } of [shapePage, guardsPage]) writeFileSync(f, JSON.stringify(page, null, 2) + '\n');
const keptShape = shapePage.kept, keptGuards = guardsPage.kept;
console.log(`${file}: ${nodes.length} boxes (${nodes.filter((n) => !oldBox(n)).length} new) in ${lanes.length} topic columns, ${links.length} links${keptShape ? `, ${keptShape} of your own elements kept` : ''}${unnamedLinks ? `; ${unnamedLinks} links left out (no id: give each link an id to draw it)` : ''}`);
console.log(`${gfile}: ${guards.length} guards from ${new Set(guards.map((g) => g.page)).size} pages${keptGuards ? `, ${keptGuards} of your own elements kept` : ''}`);
// Columns whose heads moved since the last draw (a topic before them gained its first box): boxes kept where they were
// moved stay put, so say which columns no longer sit over them
const oldX = new Map((old?.elements ?? []).filter(OWN).map((e) => [e.id, (e as unknown as { x?: number }).x]));
const moved = relayout ? [] : laneEls.filter((e) => e.type === 'text' && oldX.has(e.id) && oldX.get(e.id) !== e.x)
  .map((e) => (e.id === 'lane.none' ? 'No topic' : topicById.get(e.id.slice(5))?.title ?? e.id));
if (moved.length) console.log(`Columns moved since the last draw: ${moved.join(', ')}. Boxes you placed stay where they are; move them under their column's head, or run with --relayout (it moves every box).`);
if (unlinked.size) console.log(`Check: no link to ${Array.from(unlinked).join(', ')}: a topic has that id and another page, so a link by that name opens the topic's page. Rename the topic or the page.`);
if (columnsBefore) console.log(`The boxes kept where they were are from before the topic columns: run again with --relayout to put them in their columns (it moves boxes you placed by hand too).`);
// The user's edits are kept as they are; where one now sits on a box (a shape of theirs, or two boxes they moved onto
// each other), say so and leave it to them
const onPage = Array.from(box);
for (const [id, b] of onPage) for (const d of drawn) {
  if (b.x < d.x + d.w && d.x < b.x + NW && b.y < d.y + d.h && d.y < b.y + NH) console.log(`Check: ${id} sits on your ${d.name}; both left where they are.`);
}
onPage.forEach(([a, p], i) => onPage.slice(i + 1).forEach(([b, q]) => {
  if (p.x < q.x + NW && q.x < p.x + NW && p.y < q.y + NH && q.y < p.y + NH) console.log(`Check: boxes ${a} and ${b} overlap; both left where they are.`);
}));
