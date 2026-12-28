// Draws a bible's shape page (pages/shape.json) from its data: the links as a graph, the kinds tree, the guards.
//   npm run shape:draw -- <bible>
//
// Everything that comes from the data is bound to it (lib/design/bind.ts), so the page follows the data and editing a
// bound text on the canvas edits the data: box titles → kinds and things, arrow labels → links, guard lines → their
// knowledge entries. Run it again when the shape's STRUCTURE changes (a kind, thing or link added or removed, a guard
// set): boxes already on the page keep where they were moved, a new one takes its slot in a layered layout (below),
// moved down a row at a time until it clears every box on the page and every shape the user drew (lines and pen strokes
// aside; turned or in a plane, by what it covers), and anything the user added that this script doesn't own stays where
// it is (one sitting on a box, or two boxes on each other, are named, never moved). Relative
// imports only (runs via jiti).

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import type { Bible, DesignPage, Kind, Knowledge, Link, Thing } from '../lib/design/types';
import { validateBible, validatePage } from '../lib/design/validate';
import { visualBounds, type VElement } from '../lib/design/vector';

const bible = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!bible) { console.error('usage: shape:draw -- <bible>'); process.exit(1); }
const dir = path.join('design', bible), file = path.join(dir, 'pages', 'shape.json');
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
const oldEl = new Map((old?.elements ?? []).map((e) => [e.id, e as unknown as Record<string, number>]));
// What this script owns; anything else on the page (the user's own notes, arrows, pictures) is kept
const OWN = /^(title|back|summary|rule2?|links-label|kinds-label|kinds-key|guards-label)$|^(n|l|k|t|g)-/;
// The user's own shapes (everything but lines and pen strokes), by the box they cover on the page once turned or laid in
// a plane, as the canvas draws them: new boxes keep clear of them too, and they're never moved
const oldAll = (old?.elements ?? []) as unknown as VElement[];
const drawn = oldAll.filter((e) => !OWN.test(e.id) && e.type !== 'line' && e.type !== 'stroke')
  .map((e) => ({ id: e.id, name: (e as { name?: string }).name || e.id, ...visualBounds(e, oldAll) }))
  .filter((d) => [d.x, d.y, d.w, d.h].every(Number.isFinite));

type El = Record<string, unknown> & { id: string; type: string };
const els: El[] = [];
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

// ── header ──
const W = 2880;
T('title', 56, 36, 1500, 82, 'The Shape', 60, { weight: 600, font: 'serif' });
T('back', 2480, 52, 344, 40, '← Overview', 20, { weight: 600, align: 'right', valign: 'middle', link: 'index' });
T('summary', 56, 120, 2200, 90, 'What the project is made of, for agents. Kinds are the taxonomy (what sorts exist, nested by “is a”), things the one-offs (◆, only ever one), links the ontology (how they act on each other), guards the rules the build must hold and test. The words here are the data: edit them and bible.json and the topic pages change.', 20, { color: MUTED });
els.push({ id: 'rule', type: 'line', name: 'header rule', from: { x: 56, y: 236 }, to: { x: 2824, y: 236 }, stroke: INK, strokeWidth: 3, arrow: 'none' });

// ── the links, as a graph ──
T('links-label', 56, 256, 800, 30, 'Links: how kinds and things act on each other', 19, { weight: 700, color: MUTED, caps: true });
const ROW0 = 340, NW = 260, NH = 84, GRAPH_W = 1800;
const nodes = Array.from(new Set(links.flatMap((l) => [l.from, l.to])));
const relayout = process.argv.includes('--relayout');
const box = new Map<string, { x: number; y: number }>();
if (!relayout) for (const id of nodes) { const o = oldEl.get(`n-${id}`); if (o) box.set(id, { x: o.x, y: o.y }); }   // kept where they were moved
// New boxes: a layered layout. Each box's column is its longest path from a box nothing points at (arrows run left to
// right; a cycle's back edge is ignored), and each column is ordered by where its neighbours sit, so arrows stay short.
{
  const out = new Map<string, string[]>(nodes.map((n) => [n, []])), inn = new Map<string, string[]>(nodes.map((n) => [n, []]));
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
  for (const l of links) if (!back.has(l.id)) { out.get(l.from)!.push(l.to); inn.get(l.to)!.push(l.from); }
  const rank = new Map<string, number>();
  const rankOf = (n: string): number => {
    if (!rank.has(n)) rank.set(n, Math.max(0, ...inn.get(n)!.map((p) => rankOf(p) + 1)));
    return rank.get(n)!;
  };
  nodes.forEach(rankOf);
  const cols = Math.max(...Array.from(rank.values())) + 1;
  const layers: string[][] = Array.from({ length: cols }, () => []);
  for (const n of nodes) layers[rank.get(n)!].push(n);
  layers.forEach((l) => l.sort((a, b) => roots.indexOf(root(a)) - roots.indexOf(root(b))));
  const pos = (n: string) => layers[rank.get(n)!].indexOf(n);
  for (let sweep = 0; sweep < 6; sweep++) {
    const idx = layers.map((_, i) => i), order = sweep % 2 ? idx.reverse() : idx;
    for (const c of order) {
      const near = (n: string) => [...inn.get(n)!, ...out.get(n)!].map(pos);
      const bary = (n: string) => { const ps = near(n); return ps.length ? ps.reduce((x, y) => x + y, 0) / ps.length : pos(n); };
      const keyed = layers[c].map((n) => [n, bary(n)] as const);
      layers[c] = keyed.sort((x, y) => x[1] - y[1]).map((x) => x[0]);
    }
  }
  const gap = cols > 1 ? Math.min(360, (GRAPH_W - NW) / (cols - 1)) : 0, rowH = 200;
  // A new box never lands on one already there (kept or new) or on a shape the user drew: while it would, it moves down a row
  const hits = (x: number, y: number) => [...Array.from(box.values()).map((b) => ({ ...b, w: NW, h: NH })), ...drawn]
    .some((b) => x < b.x + b.w + 16 && b.x < x + NW + 16 && y < b.y + b.h + 16 && b.y < y + NH + 16);
  layers.forEach((l, c) => l.forEach((n, r) => {
    if (box.has(n)) return;
    const x = Math.round(80 + c * gap);
    let y = ROW0 + r * rowH;
    while (hits(x, y)) y += rowH;
    box.set(n, { x, y });
  }));
}
for (const id of nodes) {
  const { x, y } = box.get(id)!, [stroke, tag] = colorOf(root(id)), k = byId.get(id)!, g = `node-${id}`;
  els.push({ id: `n-${id}`, type: 'rect', name: `${isThing(id) ? 'thing' : 'kind'}: ${titleOf(id)}`, x, y, w: NW, h: NH, fill: CARD, stroke, strokeWidth: 3, radius: 10, group: g });
  if (isThing(id)) T(`n-${id}-g`, x + 16, y + 12, 22, 30, '◆', 21, { weight: 700, group: g });
  T(`n-${id}-t`, x + (isThing(id) ? 40 : 16), y + 12, NW - (isThing(id) ? 56 : 32), 30, '', 21, { weight: 700, group: g, bind: { kind: id, field: 'title' } });
  const p = parent(id), label = 'of' in k ? `one ${titleOf(k.of)}` : !p || p === root(id) ? root(id) : `${root(id)} · is a ${titleOf(p)}`;
  T(`n-${id}-k`, x + 16, y + 46, NW - 32, 24, label, 13, { weight: 700, color: tag, caps: true, group: g });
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
    if (p.y < 250) return true;   // over the header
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
    return bend ? [m.x - w / 2, m.y - LH / 2] : A.x === B.x ? [m.x + 8, m.y - LH / 2] : A.y === B.y ? [m.x - w / 2, m.y - LH - 8] : [m.x - w / 2, m.y - LH / 2];
  };
  // The middle of its line, else the nearest spot along it clear of every box and every label placed so far
  const level = !bend && A.y === B.y && A.x !== B.x;   // above a level line, between two boxes: no pill, so it never covers their corners
  const covered = ([x, y]: [number, number]) => [...Array.from(box).filter(([id]) => !level || (id !== l.from && id !== l.to)).map(([, b]) => [b.x, b.y, NW, NH]), ...placed]
    .reduce((sum, [bx, by, bw, bh]) => sum + Math.max(0, Math.min(x + w, bx + bw + 4) - Math.max(x, bx - 4)) * Math.max(0, Math.min(y + LH, by + bh + 4) - Math.max(y, by - 4)), 0);
  const along = [0.5, ...Array.from({ length: 10 }, (_, i) => [0.5 - (i + 1) * 0.04, 0.5 + (i + 1) * 0.04]).flat()].map(at);
  const spots = [...along, ...[-(LH + 6), LH + 6, -2 * (LH + 6), 2 * (LH + 6)].flatMap((dy) => along.map(([x, y]): [number, number] => [x, y + dy]))];   // on the line first, then just off it
  const [x, y] = spots.find((q) => covered(q) === 0) ?? spots.reduce((a, b) => (covered(b) < covered(a) ? b : a));
  placed.push([x, y, w, LH]);
  T(`l-${l.id}-t`, x, y, w, LH, '', 14, { weight: 600, color: INK, align: 'center', valign: level ? 'bottom' : 'middle', ...(!level && { bg: PAPER, bgShape: 'pill' }), bind: { link: l.id, field: 'rel' } });
});
const graphBottom = Math.max(ROW0 + 4 * 200 + NH, ...Array.from(box.values()).map((b) => b.y + NH));

// ── the kinds tree ──
const KX = 1960;
T('kinds-label', KX, 256, 420, 30, 'Kinds: what exists', 19, { weight: 700, color: MUTED, caps: true });
T('kinds-key', KX + 440, 256, 424, 30, '◆ a thing: only ever one', 16, { color: MUTED, valign: 'middle' });
const kids = (id: string) => all.filter((k) => parent(k.id) === id);
const half = Math.ceil(roots.length / 2), LINE = 23;
let treeBottom = 0;
[roots.slice(0, half), roots.slice(half)].forEach((col, ci) => {
  let y = 300;
  for (const r of col) {
    const lines: { id: string; depth: number }[] = [];
    const walk = (id: string, depth: number) => { for (const c of kids(id)) { lines.push({ id: c.id, depth }); walk(c.id, depth + 1); } };
    walk(r, 0);
    const [bar, tag] = colorOf(r), x = KX + ci * 440;
    els.push({ id: `k-${r}-bar`, type: 'rect', name: `${r} color`, x, y: y + 4, w: 8, h: 26 + lines.length * LINE, fill: bar, radius: 4 });
    T(`k-${r}`, x + 22, y, 400, 30, '', 20, { weight: 700, color: tag, caps: true, bind: { kind: r, field: 'title' } });
    lines.forEach(({ id, depth }, i) => {
      const ly = y + 32 + i * LINE, lx = x + 22 + Math.max(0, depth - 1) * 18 + (depth ? 4 : 0);
      const glyph = `${depth ? '└ ' : ''}${isThing(id) ? '◆' : ''}`.trim();
      const gw = glyph ? glyph.length * 11 + 4 + (glyph === '◆' ? 4 : 0) : 0, gx = lx + (glyph ? gw + 2 : 0);   // a lone ◆ is 1.05em: 18px at 17
      if (glyph) T(`t-${id}-g`, lx, ly, gw, LINE, glyph, 17, { color: MUTED });
      T(`t-${id}`, gx, ly, x + 420 - gx, LINE, '', 17, { bind: { kind: id, field: 'title' } });
    });
    y += 32 + lines.length * LINE + 30;
  }
  treeBottom = Math.max(treeBottom, y);
});

// ── the guards ──
const GY = Math.max(graphBottom, treeBottom) + 56;
els.push({ id: 'rule2', type: 'line', name: 'guards rule', from: { x: 56, y: GY }, to: { x: 2824, y: GY }, stroke: INK, strokeWidth: 2, arrow: 'none' });
T('guards-label', 56, GY + 20, 1800, 30, 'Guards: rules the build must hold and test', 19, { weight: 700, color: MUTED, caps: true });
const guards: { page: string; k: Knowledge }[] = [];
// Every page's: the topics' in the bible's order, then the rest (the overview, pages no topic names), as the hand-off reads them
const topicPages = doc.topics.map((t) => t.page).filter((x): x is string => !!x);
const otherPages = readdirSync(path.join(dir, 'pages')).filter((f) => f.endsWith('.json') && f !== 'shape.json').map((f) => f.slice(0, -5)).sort();
for (const pid of Array.from(new Set([...topicPages, ...otherPages]))) {
  if (!existsSync(path.join(dir, 'pages', `${pid}.json`))) continue;
  for (const k of (JSON.parse(readFileSync(path.join(dir, 'pages', `${pid}.json`), 'utf8')) as DesignPage).knowledge ?? []) if (k.guard) guards.push({ page: pid, k });
}
const per = Math.max(1, Math.ceil(guards.length / 3)), GW = 880, GH = 76;
guards.forEach(({ page, k }, i) => {
  const c = Math.floor(i / per), r = i % per, x = 56 + c * (GW + 44), y = GY + 70 + r * GH, tryIt = k.kind === 'hypothesis';
  const about = (k.about ?? []).filter((a) => byId.has(a)).map(titleOf).join(' · ');
  T(`g-${page}-${k.id}-a`, x, y, GW, 20, `${page} ${k.id}${about ? `  ·  ${about}` : ''}${tryIt ? '  ·  to try' : ''}`, 12, { weight: 700, color: tryIt ? '#b4532a' : MUTED, font: 'mono', link: page });
  T(`g-${page}-${k.id}`, x, y + 22, GW, 46, '', 16, { bind: { page, knowledge: k.id, field: 'text' } });
});
const H = Math.max(1080, GY + 70 + per * GH + 56);

const kept = (old?.elements ?? []).filter((e) => !OWN.test(e.id));
const page = {
  ...(old ?? {}), title: old?.title ?? 'The Shape', kicker: 'Shape', updated: new Date().toISOString().slice(0, 10),
  background: old?.background ?? PAPER, size: { width: W, height: H }, blocks: [], elements: [...els, ...kept],
} as unknown as DesignPage;
const { errors } = validatePage(page);
if (errors.length) { console.error(errors.slice(0, 5).join('\n')); process.exit(1); }
writeFileSync(file, JSON.stringify(page, null, 2) + '\n');
console.log(`${file}: ${nodes.length} boxes (${nodes.filter((n) => !oldEl.has(`n-${n}`)).length} new), ${links.length} links, ${all.length} in the kinds tree, ${guards.length} guards${kept.length ? `, ${kept.length} of your own elements kept` : ''}${unnamedLinks ? `; ${unnamedLinks} links left out (no id: give each link an id to draw it)` : ''}`);
// The user's edits are kept as they are; where one now sits on a box (a shape of theirs, or two boxes they moved onto
// each other), say so and leave it to them
const onPage = Array.from(box);
for (const [id, b] of onPage) for (const d of drawn) {
  if (b.x < d.x + d.w && d.x < b.x + NW && b.y < d.y + d.h && d.y < b.y + NH) console.log(`Check: ${id} sits on your ${d.name}; both left where they are.`);
}
onPage.forEach(([a, p], i) => onPage.slice(i + 1).forEach(([b, q]) => {
  if (p.x < q.x + NW && q.x < p.x + NW && p.y < q.y + NH && q.y < p.y + NH) console.log(`Check: boxes ${a} and ${b} overlap; both left where they are.`);
}));
