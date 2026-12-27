// shape:draw on a scratch bible: boxes go to their topic's column with their icons, a new box never lands on a box
// already on the page, a re-run moves nothing, and the guards go to their own page, grouped by topic.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const repo = path.resolve(__dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'shape-page-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
const dir = path.join(work, 'design', 'mt'), file = path.join(dir, 'pages', 'shape.json'), gfile = path.join(dir, 'pages', 'guards.json');
const draw = (...args: string[]) => execFileSync(path.join(repo, 'node_modules', '.bin', 'jiti'), [path.join(repo, 'scripts', 'shape-page.ts'), 'mt', ...args], { cwd: work, stdio: 'pipe' }).toString();
type E = { id: string; type: string; x: number; y: number; w: number; h: number; asset?: string; link?: string; bind?: Record<string, string> };
const elements = (f = file) => JSON.parse(readFileSync(f, 'utf8')).elements as E[];
const rects = () => elements().filter((e) => e.type === 'rect' && e.id.startsWith('n-'));
const el = (id: string, f = file) => elements(f).find((e) => e.id === id)!;

describe('shape:draw', () => {
  // Topics store (icon db) and read. store: raw → row; read: view (its own icon), and `kept`, on the page already where
  // raw's slot is (the first row of store's column: 80,380), as n-match-change sat on musical-taste when `session` came.
  const kind = (id: string, topic: string, extra: object = {}) => ({ id, title: id, status: 'hypothesis', summary: id, topic, ...extra });
  const topic = (id: string, extra: object = {}) => ({ id, group: 'G', title: id, status: 'decided', summary: '', page: id, ...extra });
  const page = (id: string, knowledge: object[]) => ({ title: id, blocks: [], knowledge });
  mkdirSync(path.join(dir, 'pages'), { recursive: true });
  writeFileSync(path.join(dir, 'bible.json'), JSON.stringify({
    title: 'T', template: 'backend', pitch: '', created: '2026-12-27', topics: [topic('store', { icon: 'db' }), topic('read')],
    kinds: [kind('raw', 'store'), kind('row', 'store'), kind('view', 'read', { icon: 'eye' }), kind('kept', 'store'), kind('lone', 'read'), kind('stray', 'gone')],
    links: [{ id: 'l1', from: 'raw', rel: 'loads', to: 'row', status: 'decided' }, { id: 'l2', from: 'row', rel: 'feeds', to: 'view', status: 'decided' }, { id: 'l3', from: 'view', rel: 'reads', to: 'kept', status: 'decided' }, { id: 'l4', from: 'stray', rel: 'feeds', to: 'raw', status: 'decided' }],
  }));
  writeFileSync(path.join(dir, 'pages', 'store.json'), JSON.stringify(page('store', [
    { id: 'one-row', kind: 'decision', text: 'A raw row loads once.', guard: true, about: ['raw'] },
    { id: 'fast', kind: 'hypothesis', text: 'A load takes under a minute.', guard: true },
    { id: 'note', kind: 'evidence', text: 'not a guard' },
  ])));
  writeFileSync(path.join(dir, 'pages', 'read.json'), JSON.stringify(page('read', [{ id: 'same', kind: 'hypothesis', text: 'Two reads agree.', guard: true }])));
  // An old Shape page: `kept` where it was moved, and a guard line from when guards were drawn here
  writeFileSync(file, JSON.stringify({ title: 'The Shape', blocks: [], elements: [{ id: 'n-kept', type: 'rect', x: 80, y: 380, w: 260, h: 84 }, { id: 'g-store-one-row', type: 'text', x: 0, y: 0, w: 10, h: 10, text: '' }, { id: 'my-note', type: 'text', x: 2600, y: 2000, w: 100, h: 30, text: 'mine' }] }));

  it('puts each new box in its topic column, clear of every box on the page, with its icon', () => {
    const out = draw();
    expect(out).toContain('--relayout');   // a kept box from before the columns: says how to put it in one
    const rs = rects();
    expect(rs.find((r) => r.id === 'n-kept')).toMatchObject({ x: 80, y: 380 });   // kept where it was
    expect(rs.find((r) => r.id === 'n-raw')).toMatchObject({ x: 80, y: 550 });    // its slot was taken: one row down
    expect(rs.find((r) => r.id === "n-view")!.x).toBe(80 + 380);                  // read's column
    const overlaps = rs.flatMap((a, i) => rs.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} on ${b.id}`));
    expect(overlaps).toEqual([]);
    expect(el('n-view-i')).toMatchObject({ type: 'asset', asset: 'eye' });   // a kind's own icon
    expect(el('n-row-i')).toBeUndefined();                                    // no icon of its own, none up its `is`
    expect(el('lane-store-icon')).toMatchObject({ type: 'asset', asset: 'db', link: 'store' });
    expect(el('lane-store')).toMatchObject({ bind: { topic: 'store', field: 'title' }, link: 'store' });
    expect(el('g-store-one-row')).toBeUndefined();   // the guards left this page
    expect(el('my-note')).toBeDefined();             // the user's own element stays, and the page still holds it
    const size = JSON.parse(readFileSync(file, 'utf8')).size;
    expect(size.width).toBeGreaterThanOrEqual(2700);
    expect(size.height).toBeGreaterThanOrEqual(2030);
    expect(el('n-lone').x).toBe(80 + 380);           // a kind with no links is a box too, in its column
    expect(el('n-stray')).toBeDefined();             // its topic isn't in the bible: in the "No topic" column
    expect(el('lane-none')).toBeDefined();
    expect(elements().some((e) => /^(k|t)-/.test(e.id))).toBe(false);   // no kinds list: boxes and arrows only
  });
  it('a new box also stays clear of shapes the user drew, and a kept box on one is questioned, not moved', () => {
    // raw is new again; its row's slot (80,550) is the user's rect. And the user's label put on view's box.
    draw();   // the page as a first run leaves it, whether or not the tests above ran
    const page = JSON.parse(readFileSync(file, 'utf8'));
    page.elements = page.elements.filter((e: { id: string; group?: string }) => e.group !== 'node-raw' && e.id !== 'n-raw');
    page.elements.push({ id: 'my-box', type: 'rect', name: 'my box', x: 80, y: 550, w: 260, h: 84 });
    const view = page.elements.find((e: { id: string }) => e.id === 'n-view');
    page.elements.push({ id: 'my-label', type: 'text', x: view.x + 10, y: view.y + 10, w: 200, h: 40, text: 'note' });
    writeFileSync(file, JSON.stringify(page));
    const out = draw();
    expect(rects().find((r) => r.id === 'n-raw')).toMatchObject({ x: 80, y: 890 });   // its row (550) is the user's rect, 720 is row's
    expect(el('my-box')).toMatchObject({ x: 80, y: 550 });                              // the user's edits stay
    expect(rects().find((r) => r.id === 'n-view')).toMatchObject({ x: view.x, y: view.y });
    expect(out).toContain('Check: view sits on your my-label');
    const after = JSON.parse(readFileSync(file, 'utf8'));   // the shapes go, so the tests after this one start as before
    after.elements = after.elements.filter((e: { id: string }) => e.id !== 'my-box' && e.id !== 'my-label');
    writeFileSync(file, JSON.stringify(after));
  });
  it('a shape turned or laid in a plane is kept clear of by what it covers, and kept boxes on each other are questioned', () => {
    // kept moves out of fresh's slot (1400,540), so only the user's shape is in the way. a6 is moved onto a5.
    const redraw = (mine: Record<string, unknown>) => {
      const page = JSON.parse(readFileSync(file, 'utf8'));
      page.elements = page.elements.filter((e: { id: string }) => !e.id.startsWith('my-') && e.id !== 'n-fresh' && !e.id.startsWith('n-fresh-') && !e.id.includes('-fresh'));
      for (const e of page.elements) if (e.id === 'n-kept') Object.assign(e, { x: 80, y: 1400 }); else if (e.id === 'n-a6') Object.assign(e, { x: 1600, y: 360 });
      page.elements.push({ id: 'my-shape', type: 'rect', x: 0, y: 0, w: 0, h: 0, ...mine });
      writeFileSync(file, JSON.stringify(page));
      return { out: draw().toString(), fresh: rects().find((r) => r.id === 'n-fresh')! };
    };
    // 300×20 at 1380,620 turned 90°: it covers 1520–1540 across, 480–780 down. Unturned it would let fresh in at 740.
    const turned = redraw({ x: 1380, y: 620, w: 300, h: 20, rotate: 90 });
    expect(turned.fresh).toMatchObject({ x: 1400, y: 940 });
    expect(turned.out).toContain('Check: boxes a5 and a6 overlap; both left where they are.');
    // 200×200 at 1700,400 on the floor: a diamond 1500–1900 across, 400–600 down. Flat it would leave fresh's slot free.
    expect(redraw({ x: 1700, y: 400, w: 200, h: 200, plane: 'floor' }).fresh).toMatchObject({ x: 1400, y: 740 });
  });
  it('a re-run with no new boxes moves nothing', () => {
    draw();   // the page as a first run leaves it, whether or not the test above ran
    const before = rects();
    draw();
    expect(rects()).toEqual(before);
  });
  it('--relayout puts every box back in its column, on its row in the flow', () => {
    draw('--relayout');
    const at = (id: string) => rects().find((r) => r.id === `n-${id}`)!;
    expect([at('raw').y, at('row').y, at('kept').y]).toEqual([550, 720, 1060]);   // rows 1, 2, 4: stray feeds raw, raw loads row, row feeds view, view reads kept
    expect(at('kept').x).toBe(80);
  });
  it('draws the guards on their own page, by topic, what must hold apart from what is to try', () => {
    draw();
    const g = elements(gfile), ids = g.map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(['gh-store', 'gh-store-icon', 'gh-store-must', 'gh-store-try', 'g-store-one-row', 'g-store-fast', 'gh-read', 'g-read-same']));
    expect(ids).not.toContain('gh-read-must');    // read has only leanings
    expect(ids).not.toContain('g-store-note');    // not a guard
    expect(el('g-store-one-row', gfile).y).toBeLessThan(el('gh-store-try', gfile).y);   // must hold, then to try
    expect(el('g-store-fast', gfile).bind).toEqual({ page: 'store', knowledge: 'fast', field: 'text' });
  });
  it('when a topic before it gains its first box, kept boxes stay put and the moved columns are named', () => {
    draw('--relayout');
    const before = rects();
    const b = JSON.parse(readFileSync(path.join(dir, 'bible.json'), 'utf8'));
    b.topics.unshift(topic('early', { page: 'read', icon: 'clock' }));   // before store, and sharing read's page
    b.kinds.push(kind('first', 'early'));
    writeFileSync(path.join(dir, 'bible.json'), JSON.stringify(b));
    const out = draw();
    for (const r of before) expect(rects().find((x) => x.id === r.id)).toEqual(r);   // boxes placed by hand stay where they are
    expect(out).toContain('Columns moved since the last draw: store, read');
    // guards go by page: read is shared by early and read, so its head is the page's title, with early's icon
    expect(el('gh-read', gfile).bind).toBeUndefined();
    expect(el('gh-read-icon', gfile)).toMatchObject({ asset: 'clock', link: 'read' });
    expect(el('g-read-same', gfile)).toBeDefined();
  });
  it('leaves a guards page it did not draw alone', () => {
    const mine = { title: 'My guards notes', kicker: 'Notes', blocks: [], elements: [{ id: 'title', type: 'text', x: 0, y: 0, w: 100, h: 30, text: 'mine' }] };
    writeFileSync(gfile, JSON.stringify(mine));
    expect(draw()).toContain('left alone');
    expect(JSON.parse(readFileSync(gfile, 'utf8'))).toEqual(mine);
  });
});
