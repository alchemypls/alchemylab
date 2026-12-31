// Draws a bible's shape page (pages/shape.json) from its data as a subway map: every kind and thing a box in the column of
// its stage, each link a line between its two boxes; its guards page (pages/guards.json): every guard, grouped by
// the page it's on; and its Glossary (pages/glossary.json): every term, the Shape's words under their topics and the
// ones added by hand under their groups, each with the room its meaning needs (the page grows taller).
//   npm run shape:draw -- <bible> [--relayout] [--take-old]
//
// Everything that comes from the data is bound to it (lib/design/bind.ts), so the pages follow the data and editing a
// bound text on the canvas edits the data: column heads → topics, box titles → kinds and things, guard lines → their
// knowledge entries. A kind's or topic's `icon` (a vault asset) is placed in its box and at the head of its column; a
// thing without one takes its kind's, a kind its parent's. The page draws only what's in the data: one line per link
// (with an id), nothing else as a line, and it never writes bible.json. Run it again when the shape's STRUCTURE changes
// (a kind, thing or link added or removed, a stage or a guard set): a box already on the page keeps its row, its column
// follows its stage; a new one goes on the mean row of the boxes it links to, or the first below it that clears every
// box and every shape the user drew (lines and pen strokes aside; turned or in a plane, by what it covers), and anything
// the user added that this script doesn't own stays where it is (one sitting on a box is named, never moved).
// `--relayout` lays every box out afresh. A pages/guards.json this script didn't draw stops it before either page is
// written. All three pages are checked before any is written, so a page that wouldn't validate leaves them all as they were.
// The ids it gives: `<prefix>-<slug>` and, for a part of one, `.<part>` after it; slugs have no dot, so a topic, kind or
// page named like another's part ("store-icon") can't take its id. Guards are numbered on their page, as knowledge ids
// can be any text. Relative imports only (runs via jiti).

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import type { Bible, DesignPage, Kind, Knowledge, Link, Thing, Topic } from '../lib/design/types';
import { validateBible, validatePage } from '../lib/design/validate';
import { linkBadge, visualBounds, type VElement } from '../lib/design/vector';
import { SLUG } from '../lib/design/types';
import { glossaryGroups } from '../lib/design/terms';
import { lineCount } from '../lib/design/textFit';
import { pageFaces, pageFontMeasure } from '../lib/design/fontFaces';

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
const groupTopic = (id: string) => topicById.get(topicOf(id));   // a Shape word's topic, for its Glossary link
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
// Where words may start after an icon: past its link arrow when it opens a page (linkBadge), else a small gap
const after = (x: number, size: number, linked: boolean) => Math.ceil(linked ? linkBadge({ x, y: 0, w: size, h: size }).x + linkBadge({ x, y: 0, w: size, h: size }).reach + 8 : x + size + 6);
const icon = (id: string, name: string, asset: string, x: number, y: number, size: number, extra: Record<string, unknown> = {}) =>
  els.push({ id, type: 'asset', name, asset, x: Math.round(x), y: Math.round(y), w: size, h: size, ...extra });

// ── header ──
const MARGIN = 56;
const header = (title: string, summary: string, links: [string, string][], W: number) => {
  T('title', MARGIN, 36, Math.min(1500, W - 2 * MARGIN - 2 * 364), 82, title, 60, { weight: 600, font: 'serif' });
  links.forEach(([text, to], i) => T(i ? 'guards-link' : 'back', W - MARGIN - 344 - i * 364, 52, 344, 40, text, 20, { weight: 600, align: 'right', valign: 'middle', ...pageLink(to) }));
  T('summary', MARGIN, 120, Math.min(2200, W - 2 * MARGIN), 90, summary, 20, { color: MUTED });
  els.push({ id: 'rule', type: 'line', name: 'header rule', from: { x: MARGIN, y: 236 }, to: { x: W - MARGIN, y: 236 }, stroke: INK, strokeWidth: 3, arrow: 'none' });
};

// ── the links as a subway map: a column per stage of the flow, each topic a colored line ──
// A box's stage: its own, else its kind's or parent's, else its topic's (bible.json `stage`, 1 first). The columns are
// the stages in order, then a column for each topic that has boxes but no stage (in the bible's order; with no stages at
// all that's a column per topic), then the boxes with no topic. A box keeps the row it was moved to; its column always
// follows its stage, since the lines run in the gaps between columns. A link is a line from one box to the other in the
// color of the topic of its first box (its `from`, where its sentence starts), dashed while it isn't decided; a box on
// lines of more than one color is an interchange: white, a dark frame, a dot per color.
const NW = 260, NH = 84, PAD = 60, CH = 150, STEP = PAD + NW + 20 + CH, LANE_Y = 300, RS = 140, HEAD_ROW = 40;
const nodes = all.map((k) => k.id);   // every kind and thing is a box, linked or not
const stageOf = (id: string): number | undefined => {
  for (let k: Kind | Thing | undefined = byId.get(id), n = 0; k && n < 50; k = byId.get(parent(k.id) ?? ''), n++) if (k.stage !== undefined) return k.stage;
  return topicById.get(topicOf(id))?.stage;
};
const colKey = (id: string) => { const st = stageOf(id), t = topicOf(id); return st !== undefined ? `s${st}` : t ? `t${t}` : 'none'; };
const withBoxes = doc.topics.filter((t) => nodes.some((n) => topicOf(n) === t.id));
const stages = Array.from(new Set([...nodes.map(stageOf), ...withBoxes.map((t) => t.stage)].filter((x): x is number => x !== undefined))).sort((x, y) => x - y);
const cols = [...stages.map((st) => `s${st}`), ...withBoxes.filter((t) => t.stage === undefined).map((t) => `t${t.id}`), ...(nodes.some((n) => colKey(n) === 'none') ? ['none'] : [])];
const staged = stages.length > 0;
// The topics headed in a column: a stage's are the topics with that stage; a topic's column, that topic
const headed = (c: string) => (c.startsWith('s') ? withBoxes.filter((t) => `s${t.stage}` === c) : withBoxes.filter((t) => `t${t.id}` === c));
const PALETTE = ['#2b67b0', '#e8822a', '#c2185b', '#5b8a3a', '#7d4fc2', '#0a8fa0', '#d6332f', '#9a6a3e', '#1f9e6e', '#b8a01a', '#6f7f8f', '#8fae3c'];
const colorOfTopic = (t: string) => (withBoxes.some((x) => x.id === t) ? PALETTE[withBoxes.findIndex((x) => x.id === t) % PALETTE.length] : MUTED);
const colX = (c: string) => MARGIN + cols.indexOf(c) * STEP;
const W = Math.max(1920, MARGIN * 2 + cols.length * STEP - CH);   // the header's; the page grows to what's kept on it (WIDE)
const headH = Math.max(1, ...cols.map((c) => (staged && c.startsWith('s') ? 30 : 0) + Math.max(1, headed(c).length) * HEAD_ROW));
const ROW0 = LANE_Y + headH + 60;
const rowY = (r: number) => ROW0 + r * RS;
const relayout = process.argv.includes('--relayout');
const row = new Map<string, number>();
const oldBox = (id: string) => { const o = oldEl.get(`n-${id}`); return o && (o as unknown as { type: string }).type === 'rect' ? o : undefined; };   // a box, not a label of an old page named like one
// The rows of the page before: from its heads' rule (rows start 50 under it), else the layout before the subway (380, 170 apart)
const oldRule = oldEl.get('heads-rule') as unknown as { from?: { y: number } } | undefined;
const subwayBefore = !!oldRule?.from;
const [oldRow0, oldRS] = subwayBefore ? [oldRule!.from!.y + 50, RS] : [380, 170];
const hits = (c: string, r: number, self: string) => {
  const x = colX(c) + PAD, y = rowY(r);
  if (nodes.some((n) => n !== self && row.get(n) === r && colKey(n) === c)) return true;
  return drawn.some((b) => x < b.x + b.w + 16 && b.x < x + NW + 16 && y < b.y + b.h + 16 && b.y < y + NH + 16);
};
const keep = relayout ? [] : nodes.filter((n) => oldBox(n));
for (const n of keep) {   // kept on its row; two kept on one row of a column: the later goes down
  let r = Math.max(0, Math.round((oldBox(n)!.y - oldRow0) / oldRS));
  while (nodes.some((m) => m !== n && row.get(m) === r && colKey(m) === colKey(n))) r++;
  row.set(n, r);
}
const nbrs = (n: string) => links.filter((l) => l.from === n || l.to === n).map((l) => (l.from === n ? l.to : l.from)).filter((m) => m !== n);
if (!keep.length) {
  // A first draw (or --relayout): each column in the bible's order, then sorted a few times by the mean row of the boxes it
  // links to (and its own), so lines run level and linked boxes sit near each other
  const order = new Map(cols.map((c) => [c, nodes.filter((n) => colKey(n) === c).sort((a, b) => doc.topics.findIndex((t) => t.id === topicOf(a)) - doc.topics.findIndex((t) => t.id === topicOf(b)) || nodes.indexOf(a) - nodes.indexOf(b))]));
  const at = (n: string) => order.get(colKey(n))!.indexOf(n);
  for (let pass = 0; pass < 8; pass++) for (const c of pass % 2 ? [...cols].reverse() : cols) {
    const list = order.get(c)!, key = new Map(list.map((n, i) => { const o = nbrs(n); return [n, o.length ? (o.reduce((s, m) => s + at(m), 0) + i) / (o.length + 1) : i]; }));
    order.set(c, [...list].sort((a, b) => key.get(a)! - key.get(b)! || list.indexOf(a) - list.indexOf(b)));
  }
  for (const c of cols) { let r = 0; for (const n of order.get(c)!) { while (hits(c, r, n)) r++; row.set(n, r++); } }
} else {
  // A new box: the mean row of the boxes it links to, else the top, or the first row below that's free
  for (const n of nodes) {
    if (row.has(n)) continue;
    const o = nbrs(n).filter((m) => row.has(m));
    let r = o.length ? Math.round(o.reduce((s, m) => s + row.get(m)!, 0) / o.length) : 0;
    while (hits(colKey(n), r, n)) r++;
    row.set(n, r);
  }
}
const box = new Map<string, { x: number; y: number }>(nodes.map((n) => [n, { x: colX(colKey(n)) + PAD, y: rowY(row.get(n)!) }]));
const graphBottom = Math.max(ROW0 + NH, ...Array.from(box.values()).map((b) => b.y + NH)) + 40;

// The routes. Each link leaves one box and enters the other, ordered so the first is the one further left (or higher in
// one column): from a box to itself → a small loop off its right side; beside it in its column, the next row down → bottom to top; further down its column → out of its left
// side, along the column's left edge, into the other's left side; the next column → right side, down or up the gap
// after the column, into the left side; further → the gap after its column, across the row gap above the other box, the
// gap before the other's column, its left side. Lines sharing a side, a gap or a row gap sit side by side, 11 apart at most.
type P = [number, number];
type Route = { l: Link & { id: string }; a: string; b: string; kind: 'self' | 'down' | 'lane' | 'next' | 'far' };
const ca = (n: string) => cols.indexOf(colKey(n));
const routes: Route[] = links.map((l) => {
  if (l.from === l.to) return { l, a: l.from, b: l.to, kind: 'self' as const };
  const [a, b] = ca(l.from) < ca(l.to) || (ca(l.from) === ca(l.to) && row.get(l.from)! < row.get(l.to)!) ? [l.from, l.to] : [l.to, l.from];
  const kind = ca(a) === ca(b) ? (row.get(b)! - row.get(a)! === 1 ? 'down' : 'lane') : ca(b) === ca(a) + 1 ? 'next' : 'far';
  return { l, a, b, kind };
});
const cy = (n: string) => box.get(n)!.y + NH / 2;
// Lines of one color leaving one box run as one trunk, as a subway line does, and branch off at their stops: they share
// its side, the gap after its column and, to one column further on, the row gap and the gap before that column.
const lineColor = (l: Link) => colorOfTopic(topicOf(l.from));
const trunk = (r: Route) => `${r.a}|${lineColor(r.l)}`;
const slots = new Map<string, Map<string, number[]>>();   // slot → group → the keys it was taken with (their mean orders it)
const take = (k: string, g: string, key: number) => { const m = slots.get(k) ?? new Map<string, number[]>(); m.set(g, [...(m.get(g) ?? []), key]); slots.set(k, m); };
const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
const laneOf = (r: Route) => `lane|${r.l.from}|${lineColor(r.l)}`;
const farRow = (r: Route) => Math.min(...routes.filter((q) => q.kind === 'far' && trunk(q) === trunk(r) && ca(q.b) === ca(r.b)).map((q) => row.get(q.b)!));
for (const r of routes) {
  const { a, b, kind } = r, t = trunk(r), own = r.l.id;
  if (kind === 'self') { take(`R:${a}`, own, cy(a)); continue; }
  if (kind === 'down') { take(`bot:${a}`, own, 0); take(`top:${b}`, own, 0); continue; }
  if (kind === 'lane') {   // down its column's left edge: one trunk per box its links start from
    const g = laneOf(r), other = r.l.from === a ? b : a;
    take(`L:${r.l.from}`, g, cy(other)); take(`L:${other}`, own, cy(r.l.from)); take(`lane:${colKey(a)}`, g, Math.abs(row.get(b)! - row.get(a)!)); continue;
  }
  take(`R:${a}`, t, cy(b)); take(`L:${b}`, own, cy(a));
  // in a gap, a line going down sits further right the higher it starts, one going up the lower: so they don't cross
  const key = cy(b) > cy(a) ? 1e6 - cy(a) : 2e6 + cy(a);
  take(`gap:${ca(a)}`, t, key);
  if (kind === 'far') { const g = `${t}|${ca(b)}`; take(`gap:${ca(b) - 1}`, g, key); take(`bus:${farRow(r)}`, g, ca(a) * 1e4 + cy(a)); }
}
const off = (k: string, g: string, room: number) => {
  const m = slots.get(k)!, list = Array.from(m.keys()).sort((x, y) => mean(m.get(x)!) - mean(m.get(y)!)), sp = Math.min(11, room / Math.max(1, list.length));
  return (list.indexOf(g) - (list.length - 1) / 2) * sp;
};
const routeOf = (r: Route): P[] => {
  const { a, b, kind } = r, A = box.get(a)!, B = box.get(b)!, t = trunk(r), own = r.l.id;
  if (kind === 'self') { const y = A.y + NH / 2 + off(`R:${a}`, own, NH - 16), x = A.x + NW; return [[x, y - 12], [x + 18, y - 12], [x + 18, y + 12], [x, y + 12]]; }
  if (kind === 'down') { const x = A.x + NW / 2 + off(`bot:${a}`, own, NW - 40); return [[x, A.y + NH], [x, B.y]]; }
  const q: P = [B.x, B.y + NH / 2 + off(`L:${b}`, own, NH - 16)];
  if (kind === 'lane') {
    const g = laneOf(r), at = (n: string, Q: { x: number; y: number }): P => [Q.x, Q.y + NH / 2 + off(`L:${n}`, n === r.l.from ? g : own, NH - 16)];
    const p = at(a, A), q2 = at(b, B), x = colX(colKey(a)) + PAD / 2 + off(`lane:${colKey(a)}`, g, PAD - 16);
    return [p, [x, p[1]], [x, q2[1]], q2];
  }
  const p: P = [A.x + NW, A.y + NH / 2 + off(`R:${a}`, t, NH - 16)];
  const gx = (c: number, g: string) => MARGIN + c * STEP + PAD + NW + 20 + CH / 2 + off(`gap:${c}`, g, CH - 30);
  const x1 = gx(ca(a), t);
  if (kind === 'next') return Math.abs(p[1] - q[1]) < 1 ? [p, q] : [p, [x1, p[1]], [x1, q[1]], q];
  const g = `${t}|${ca(b)}`, fr = farRow(r), by = rowY(fr) - (RS - NH) / 2 + off(`bus:${fr}`, g, RS - NH - 12), x2 = gx(ca(b) - 1, g);
  return [p, [x1, p[1]], [x1, by], [x2, by], [x2, q[1]], q];
};
// corners cut at 45°, as a subway map draws them
const cut = (pts: P[], d = 12): P[] => {
  const out: P[] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
    const l1 = Math.hypot(x1 - x0, y1 - y0) || 1, l2 = Math.hypot(x2 - x1, y2 - y1) || 1, e = Math.min(d, l1 / 2, l2 / 2);
    out.push([x1 - ((x1 - x0) / l1) * e, y1 - ((y1 - y0) / l1) * e], [x1 + ((x2 - x1) / l2) * e, y1 + ((y2 - y1) / l2) * e]);
  }
  return [...out, pts[pts.length - 1]];
};

// The columns: a faint band each, the stage, and each topic's line color, icon and title, linked to its page (the key)
const laneEls: El[] = [];
{
  const mark = els.length;
  cols.forEach((c, i) => {
    const x = colX(c);
    els.push({ id: `col-${i}.bg`, type: 'rect', name: `column: ${c === 'none' ? 'no topic' : c.startsWith('s') ? `stage ${c.slice(1)}` : topicById.get(c.slice(1))!.title}`, x, y: LANE_Y - 12, w: PAD + NW + 20, h: graphBottom - LANE_Y + 12, fill: i % 2 ? '#efe9de' : '#ece5d8', radius: 12 });
    let y = LANE_Y;
    if (staged && c.startsWith('s')) { T(`col-${i}.stage`, x + 16, y, PAD + NW - 12, 24, `Stage ${c.slice(1)}`, 14, { weight: 700, color: MUTED, caps: true }); y += 30; }
    if (c === 'none') T('lane.none', x + 16, y, PAD + NW - 12, HEAD_ROW - 4, 'No topic', 17, { weight: 700, valign: 'middle', color: MUTED });
    for (const tp of headed(c)) {
      const t = tp.id, ic = tp.icon, link = tp.page ? pageLink(tp.page) : {};
      els.push({ id: `lane-${t}.c`, type: 'line', name: `line color: ${tp.title}`, from: { x: x + 14, y: y + HEAD_ROW / 2 - 2 }, to: { x: x + 44, y: y + HEAD_ROW / 2 - 2 }, stroke: colorOfTopic(t), strokeWidth: 7, arrow: 'none' });
      if (ic) icon(`lane-${t}.icon`, `icon: ${tp.title}`, ic, x + 52, y + 2, 32, link);
      const tx = ic ? after(x + 52, 32, !!link.link) : x + 54;
      T(`lane-${t}`, tx, y, x + PAD + NW + 12 - tx, HEAD_ROW - 4, '', 17, { weight: 700, valign: 'middle', bind: { topic: t, field: 'title' }, ...link });
      y += HEAD_ROW;
    }
  });
  els.push({ id: 'heads-rule', type: 'line', name: 'under the column heads', from: { x: MARGIN, y: ROW0 - 50 }, to: { x: MARGIN + cols.length * STEP - CH, y: ROW0 - 50 }, stroke: '#d8cfbf', strokeWidth: 2, arrow: 'none' });
  laneEls.push(...els.splice(mark));
}
// The lines, under the boxes: one poly each, its points in its own box
for (const r of routes) {
  const pts = cut(routeOf(r)), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - 1, y0 = Math.min(...ys) - 1, w = Math.max(...xs) + 1 - x0, h = Math.max(...ys) + 1 - y0;
  const l = r.l;
  els.push({ id: `l-${l.id}`, type: 'poly', name: `link: ${l.from} ${l.rel} ${l.to}`, x: Math.round(x0 * 10) / 10, y: Math.round(y0 * 10) / 10, w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10,
    pts: pts.map(([px, py]) => [Math.round(((px - x0) / w) * 1e4) / 1e4, Math.round(((py - y0) / h) * 1e4) / 1e4]), open: true, stroke: lineColor(l), strokeWidth: 7, ...(l.status !== 'decided' && { dash: true }) });
}
for (const id of nodes) {
  const { x, y } = box.get(id)!, k = byId.get(id)!, g = `node-${id}`, ic = iconOf(id), own = colorOfTopic(topicOf(id));
  const colors = Array.from(new Set(routes.filter((r) => r.a === id || r.b === id).map((r) => lineColor(r.l))));
  const inter = colors.length > 1;
  els.push({ id: `n-${id}`, type: 'rect', name: `${isThing(id) ? 'thing' : 'kind'}: ${titleOf(id)}`, x, y, w: NW, h: NH, fill: inter ? '#ffffff' : CARD, stroke: inter ? INK : own, strokeWidth: inter ? 4 : 3, radius: 12, group: g });
  if (inter) colors.forEach((c, j) => els.push({ id: `n-${id}.d${j}`, type: 'ellipse', name: `line dot: ${titleOf(id)}`, x: x + NW - 26 - j * 20, y: y - 9, w: 16, h: 16, fill: c, stroke: '#ffffff', strokeWidth: 2, group: g }));
  if (ic) icon(`n-${id}.i`, `icon: ${titleOf(id)}`, ic, x + 10, y + 14, 56, { group: g });
  const tx = x + (ic ? 74 : 16);
  if (isThing(id)) T(`n-${id}.g`, tx, y + 12, 22, 30, '◆', 21, { weight: 700, group: g });
  const ttx = tx + (isThing(id) ? 24 : 0);
  T(`n-${id}.t`, ttx, y + 12, x + NW - 12 - ttx, 30, '', ic ? 19 : 21, { weight: 700, group: g, bind: { kind: id, field: 'title' } });
  const p = parent(id), label = 'of' in k ? `one ${titleOf(k.of)}` : !p || p === root(id) ? root(id) : `${root(id)} · is a ${titleOf(p)}`;
  T(`n-${id}.k`, tx, y + 46, x + NW - 12 - tx, 28, label, ic ? 11 : 13, { weight: 700, color: own, caps: true, group: g });
}
T('links-label', MARGIN, 256, Math.min(1500, W - 2 * MARGIN), 30, staged ? 'Kinds and things, a column per stage of the flow; each line is a link' : 'Kinds and things, a column per topic; each line is a link', 19, { weight: 700, color: MUTED, caps: true });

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
header('The Shape', 'What the project is made of, drawn as a subway map. Each box is a kind (a sort of thing; its “is a” under the name) or a thing (◆, only ever one), framed in its topic’s color. Each line is a link, in the color of the topic of the box its sentence starts from; dashed: not decided yet. A white box with dots is on lines of several colors. The rules the build must hold are on the Guards page. The words here are the data: edit them and bible.json changes.', [['← Overview', 'index'], ['Guards →', 'guards']], W);
const shapeEls = [...laneEls, ...els, ...graphEls];
const keptShapeEls = keptOn(old, OWN);
const far = extent((old?.elements ?? []) as unknown as Record<string, unknown>[]);
const H = Math.max(1080, graphBottom + 40, ...keptShapeEls.map((e) => far(e, 'y', 'h') + 40));
const WIDE = Math.max(W, ...keptShapeEls.map((e) => far(e, 'x', 'w') + MARGIN), ...Array.from(box.values()).map((b) => b.x + NW + MARGIN));

// A page as it will be written, checked; nothing is written until both pages pass
const build = (f: string, prev: DesignPage | null, title: string, kicker: string, size: { width: number; height: number }, elements: El[], own: Mine, background?: string) => {
  const kept = (prev?.elements ?? []).filter((e) => !own(e));
  // an element of the user's with an id this script writes: say which, rather than fail on a duplicate id
  const taken = kept.filter((e) => elements.some((x) => x.id === e.id)).map((e) => e.id);
  if (taken.length) { console.error(`${f}: not written, nor the others: your ${taken.length > 1 ? 'elements' : 'element'} ${taken.join(', ')} ${taken.length > 1 ? 'have ids' : 'has an id'} this script draws. Give ${taken.length > 1 ? 'them' : 'it'} another id, then run again.`); process.exit(1); }
  const page = {
    ...(prev ?? {}), title: prev?.title ?? title, kicker, updated: new Date().toISOString().slice(0, 10),
    background: background ?? prev?.background ?? PAPER, size, drawnBy: 'ai', blocks: [], elements: [...elements.map((e) => ({ ...e, by: 'ai' })), ...kept],
  } as unknown as DesignPage;
  const { errors } = validatePage(page);
  if (errors.length) { console.error(`${f}: not written, nor the others:\n${errors.slice(0, 5).join('\n')}`); process.exit(1); }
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
  const linked = !!pageLink(pid).link, step = after(0, 48, linked);   // each icon clear of the one before's link arrow
  ics.forEach((ic, j) => icon(`gh-${pid}.icon${j || ''}`, `icon: ${on.find((t) => t.icon === ic)!.title}`, ic, x + j * step, y, 48, pageLink(pid)));
  const tx = x + ics.length * step + (ics.length ? 2 : 0);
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

// ── the Glossary (pages/glossary.json): every term, the Shape's words and the ones added by hand (glossaryGroups), a
// card per group laid into the shortest of four columns; each word, meaning and icon bound to the term, so an edit shows
// at once and only a term added or removed needs a redraw. Each meaning gets the lines it needs, measured in the page
// fonts as design:check measures them, and the page grows taller to hold them ──
const guardHeadEls = els;   // the guards page's header, drawn just above
const lfile = path.join(dir, 'pages', 'glossary.json');
const lOld: DesignPage | null = existsSync(lfile) ? JSON.parse(readFileSync(lfile, 'utf8')) : null;
// A Glossary of someone else's with blocks or knowledge (a block page) stops it before any page is written: this script
// draws only elements, so it would lose them
if (lOld && (lOld.blocks?.length || lOld.knowledge?.length)) {
  console.error(`${lfile} has blocks or knowledge this script doesn't draw: nothing written. Rename or move it, then run again; the Glossary is drawn there.`);
  process.exit(1);
}
const LW = 1920, LCOLS = 4, LGAP = 40, LCW = (LW - 2 * MARGIN - (LCOLS - 1) * LGAP) / LCOLS, LI = 48, LTX = LI + 14, LTW = LCW - LTX;
const fonts = pageFontMeasure(pageFaces(path.join(__dirname, '..', 'lib', 'design', 'page-fonts.css')));   // the app's fonts, wherever it runs from
const textH = (text: string, size: number, weight: number, w: number, tail = 0) => {   // the box a text needs: lines × 1.3 em
  const adv = fonts('sans', weight);
  return Math.ceil(lineCount(text, w, (str) => Array.from(str).reduce((a, ch) => a + (adv(ch.codePointAt(0)!) ?? 1) * size, 0), tail * size) * size * 1.3) + 2;
};
els = [];
const lcolY = Array.from({ length: LCOLS }, () => 270);
const groups = glossaryGroups(doc);
groups.forEach((g, gi) => {
  const ci = lcolY.indexOf(Math.min(...lcolY)), x = MARGIN + ci * (LCW + LGAP);
  let y = lcolY[ci];
  T(`gl-head.${gi}`, x, y, LCW, 26, g.title, 15, { weight: 700, color: MUTED, caps: true });
  y += 40;
  for (const t of g.terms) {
    const slug = t.id;
    // its word opens the page that explains it: the term's own `page`, or a Shape word's topic
    const topic = t.from === 'shape' ? groupTopic(t.id) : undefined;
    const to = t.page ?? (topic?.page ? topic.id : undefined);
    const link = to ? (doc.topics.some((x) => x.id === to) ? { link: to } : pageLink(to)) : {};
    // always placed: a term with no icon yet draws its badge, and one given later shows at once
    icon(`gl-${slug}.icon`, `icon: ${t.word}`, t.icon ?? '', x, y, LI, { term: t.id });
    const wordH = textH(t.word, 19, 700, LTW, link.link ? 1.07 : 0);
    T(`gl-${slug}`, x + LTX, y, LTW, wordH, '', 19, { weight: 700, bind: { term: t.id, field: 'word' }, ...link });
    // always placed, a line at least: a meaning written later shows at once (a longer one fits after the next redraw;
    // design:check names it until then)
    const plainH = textH(t.plain || ' ', 15, 400, LTW);
    T(`gl-${slug}.plain`, x + LTX, y + wordH + 2, LTW, plainH, '', 15, { color: MUTED, bind: { term: t.id, field: 'plain' } });
    y += Math.max(LI, wordH + 2 + plainH) + 18;
  }
  lcolY[ci] = y + 30;
});
const glossaryEls = els;
els = [];
header('Glossary', 'Every word the pages use, with its picture and what it means. The Shape’s kinds and things come from the Shape: their words are its titles, their meanings its descriptions. The rest were added by hand in the Legend box. Edit a word or a meaning here and its source changes.', [['← Overview', 'index']], LW);
if (!groups.length) T('glossary-none', MARGIN, 270, 1200, 40, 'No terms yet: the Shape’s kinds and things show up here, and words added in the Legend box.', 20, { color: MUTED });
const LH_ = Math.max(1080, Math.max(...lcolY) + 20);
// An old Glossary (drawn before the mark, its ids g-…) is taken only with --take-old, as the other two pages
const LOWN = ownedBy(lOld, lfile, /^(title|back|summary|rule|glossary-none)$|^gl?-/);

// The same on an unmarked guards page; taking them marks the page as the script's, so it goes into the hand-off PDF
const GOWN = ownedBy(gOld, gfile, /^(title|back|summary|rule|guards-none)$|^(g|gh)-/);
if (asks.length) {
  console.error(`Nothing written: the script doesn't take what it didn't mark without asking.\n${asks.join('\n')}\nLook them over (rename one of yours to keep it), then run again with --take-old.`);
  process.exit(1);
}
const shapePage = build(file, old, 'The Shape', 'Shape', { width: WIDE, height: H }, shapeEls, OWN);
const gfar = extent((gOld?.elements ?? []) as unknown as Record<string, unknown>[]);
const GHH = Math.max(GH_, ...keptOn(gOld, GOWN).map((e) => gfar(e, 'y', 'h') + 40)), GWW = Math.max(GW_, ...keptOn(gOld, GOWN).map((e) => gfar(e, 'x', 'w') + MARGIN));
const guardsPage = build(gfile, gOld, 'The Guards', 'Guards', { width: GWW, height: GHH }, [...guardHeadEls, ...guardEls], GOWN);
const lfar = extent((lOld?.elements ?? []) as unknown as Record<string, unknown>[]);
const LHH = Math.max(LH_, ...keptOn(lOld, LOWN).map((e) => lfar(e, 'y', 'h') + 40));
const glossaryPage = build(lfile, lOld, 'Glossary', 'Glossary', { width: LW, height: LHH }, [...els, ...glossaryEls], LOWN, PAPER);
for (const { f, page } of [shapePage, guardsPage, glossaryPage]) writeFileSync(f, JSON.stringify(page, null, 2) + '\n');
const keptShape = shapePage.kept, keptGuards = guardsPage.kept;
console.log(`${file}: ${nodes.length} boxes (${nodes.filter((n) => !oldBox(n)).length} new) in ${cols.length} columns, ${routes.length} links as lines${keptShape ? `, ${keptShape} of your own elements kept` : ''}${unnamedLinks ? `; ${unnamedLinks} links left out (no id: give each link an id to draw it)` : ''}`);
console.log(`${lfile}: ${groups.reduce((n, g) => n + g.terms.length, 0)} terms in ${groups.length} groups${glossaryPage.kept ? `, ${glossaryPage.kept} of your own elements kept` : ''}`);
console.log(`${gfile}: ${guards.length} guards from ${new Set(guards.map((g) => g.page)).size} pages${keptGuards ? `, ${keptGuards} of your own elements kept` : ''}`);
// Columns that moved since the last draw (a topic or stage before them gained its first box): their boxes went with them
const oldX = new Map((old?.elements ?? []).filter(OWN).map((e) => [e.id, (e as unknown as { x?: number }).x]));
const moved = relayout ? [] : laneEls.filter((e) => e.type === 'text' && oldX.has(e.id) && oldX.get(e.id) !== e.x)
  .map((e) => (e.id === 'lane.none' ? 'No topic' : topicById.get(e.id.slice(5))?.title ?? e.id));
if (moved.length) console.log(`Columns moved since the last draw: ${moved.join(', ')}. Their boxes moved with them and kept their rows.`);
if (unlinked.size) console.log(`Check: no link to ${Array.from(unlinked).join(', ')}: a topic has that id and another page, so a link by that name opens the topic's page. Rename the topic or the page.`);
if (keep.length && !subwayBefore) console.log(`The boxes kept their rows from the page before the subway layout: run again with --relayout to lay them out afresh (it moves boxes you placed by hand too).`);
if (staged && withBoxes.some((t) => t.stage === undefined)) console.log(`No stage: ${withBoxes.filter((t) => t.stage === undefined).map((t) => t.title).join(', ')}, a column each after the stages. Give ${withBoxes.filter((t) => t.stage === undefined).length > 1 ? 'them' : 'it'} a stage in bible.json to place ${withBoxes.filter((t) => t.stage === undefined).length > 1 ? 'them' : 'it'} in the flow.`);
// The user's edits are kept as they are; where one now sits on a box (a shape of theirs, or two boxes they moved onto
// each other), say so and leave it to them
const onPage = Array.from(box);
for (const [id, b] of onPage) for (const d of drawn) {
  if (b.x < d.x + d.w && d.x < b.x + NW && b.y < d.y + d.h && d.y < b.y + NH) console.log(`Check: ${id} sits on your ${d.name}; both left where they are.`);
}
onPage.forEach(([a, p], i) => onPage.slice(i + 1).forEach(([b, q]) => {
  if (p.x < q.x + NW && q.x < p.x + NW && p.y < q.y + NH && q.y < p.y + NH) console.log(`Check: boxes ${a} and ${b} overlap; both left where they are.`);
}));
