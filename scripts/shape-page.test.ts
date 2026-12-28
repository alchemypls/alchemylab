// shape:draw on a scratch bible: boxes go to their topic's column with their icons, a new box never lands on a box
// already on the page, a re-run moves nothing, and the guards go to their own page, grouped by page.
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
  // raw's slot is (store's column, raw's row: 80,550), as n-match-change sat on musical-taste when `session` came.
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
  writeFileSync(file, JSON.stringify({ title: 'The Shape', blocks: [], elements: [{ id: 'n-kept', type: 'rect', x: 80, y: 550, w: 260, h: 84 }, { id: 'g-store-one-row', type: 'text', x: 0, y: 0, w: 10, h: 10, text: '' }, { id: 'my-note', type: 'text', x: 2600, y: 2000, w: 100, h: 30, text: 'mine' }, { id: 'my-pen', type: 'stroke', points: [[3000, 500], [3010, 520]] }] }));

  it('on a page it never marked, it lists what it would take and writes nothing until told to', () => {
    const before = readFileSync(file, 'utf8');
    let err = '';
    try { draw(); } catch (e) { err = String((e as { stderr?: Buffer }).stderr); }
    expect(err).toContain('Nothing written');
    expect(err).toMatch(/takes these 2 as its own[^]*n-kept[^]*g-store-one-row[^]*keeps these 2 as yours[^]*my-note/);
    expect(readFileSync(file, 'utf8')).toBe(before);
  });
  it('puts each new box in its topic column, clear of every box on the page, with its icon', () => {
    const out = draw('--take-old');
    expect(out).toContain('--relayout');   // a kept box from before the columns: says how to put it in one
    const rs = rects();
    expect(rs.find((r) => r.id === 'n-kept')).toMatchObject({ x: 80, y: 550 });   // kept where it was
    expect(rs.find((r) => r.id === 'n-raw')).toMatchObject({ x: 80, y: 720 });    // its slot (550) was kept's: one row down
    expect(rs.find((r) => r.id === 'n-row')).toMatchObject({ x: 80, y: 890 });    // and row's (720) is raw's now
    expect(rs.find((r) => r.id === "n-view")!.x).toBe(80 + 380);                  // read's column
    const overlaps = rs.flatMap((a, i) => rs.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} on ${b.id}`));
    expect(overlaps).toEqual([]);
    expect(el('n-view.i')).toMatchObject({ type: 'asset', asset: 'eye' });   // a kind's own icon
    expect(el('n-row.i')).toBeUndefined();                                    // no icon of its own, none up its `is`
    expect(el('lane-store.icon')).toMatchObject({ type: 'asset', asset: 'db', link: 'store' });
    expect(el('lane-store')).toMatchObject({ bind: { topic: 'store', field: 'title' }, link: 'store' });
    expect(el('g-store-one-row')).toBeUndefined();   // the guards left this page
    expect(el('my-note')).toBeDefined();             // the user's own element stays, and the page still holds it
    const size = JSON.parse(readFileSync(file, 'utf8')).size;
    expect(size.width).toBeGreaterThanOrEqual(3010 + 56);   // the user's pen stroke, by its points
    expect(size.height).toBeGreaterThanOrEqual(2030);
    expect(el('n-lone').x).toBe(80 + 380);           // a kind with no links is a box too, in its column
    expect(el('n-stray')).toBeDefined();             // its topic isn't in the bible: in the "No topic" column
    expect(el('lane.none')).toBeDefined();
    expect(elements().some((e) => /^(k|t)-/.test(e.id))).toBe(false);   // no kinds list: boxes and arrows only
  });
  it('a new box also stays clear of shapes the user drew, and a kept box on one is questioned, not moved', () => {
    // raw is new again; its first free slot (80,720) is the user's rect now. And the user's label put on view's box.
    draw();   // the page as a first run leaves it, whether or not the tests above ran
    const page = JSON.parse(readFileSync(file, 'utf8'));
    page.elements = page.elements.filter((e: { id: string; group?: string }) => e.group !== 'node-raw' && e.id !== 'n-raw');
    page.elements.push({ id: 'my-box', type: 'rect', name: 'my box', x: 80, y: 720, w: 260, h: 84 });
    const view = page.elements.find((e: { id: string }) => e.id === 'n-view');
    page.elements.push({ id: 'my-label', type: 'text', x: view.x + 10, y: view.y + 10, w: 200, h: 40, text: 'note' });
    writeFileSync(file, JSON.stringify(page));
    const out = draw();
    expect(rects().find((r) => r.id === 'n-raw')).toMatchObject({ x: 80, y: 1060 });   // 550 is kept's, 720 the user's rect, 890 row's
    expect(el('my-box')).toMatchObject({ x: 80, y: 720 });                              // the user's edits stay
    expect(rects().find((r) => r.id === 'n-view')).toMatchObject({ x: view.x, y: view.y });
    expect(out).toContain('Check: view sits on your my-label');
    const after = JSON.parse(readFileSync(file, 'utf8'));   // the shapes go, so the tests after this one start as before
    after.elements = after.elements.filter((e: { id: string }) => e.id !== 'my-box' && e.id !== 'my-label');
    writeFileSync(file, JSON.stringify(after));
  });
  it('a shape turned or laid in a plane is kept clear of by what it covers, and kept boxes on each other are questioned', () => {
    // stray is new again, in the No topic column (840), row 0 (380); the user's shape is over its slot. lone is moved onto view.
    draw();
    const redraw = (mine: Record<string, unknown>) => {
      const page = JSON.parse(readFileSync(file, 'utf8'));
      page.elements = page.elements.filter((e: { id: string; group?: string }) => e.id !== 'my-shape' && e.group !== 'node-stray' && e.id !== 'n-stray');
      const view = page.elements.find((e: { id: string }) => e.id === 'n-view');
      for (const e of page.elements) if (e.id === 'n-lone') Object.assign(e, { x: view.x + 20, y: view.y + 20 });
      page.elements.push({ id: 'my-shape', type: 'rect', ...mine });
      writeFileSync(file, JSON.stringify(page));
      return { out: draw(), stray: rects().find((r) => r.id === 'n-stray')! };
    };
    // 300×20 at 820,440 turned 90°: it covers 960–980 across, 300–600 down. Unturned it would let stray in at 550.
    const turned = redraw({ x: 820, y: 440, w: 300, h: 20, rotate: 90 });
    expect(turned.stray).toMatchObject({ x: 840, y: 720 });
    expect(turned.out).toContain('Check: boxes view and lone overlap; both left where they are.');
    // 200×200 at 1130,330 on the floor: a diamond 930–1330 across, 330–530 down. Flat it would leave stray's slot free.
    expect(redraw({ x: 1130, y: 330, w: 200, h: 200, plane: 'floor' }).stray).toMatchObject({ x: 840, y: 550 });
    const after = JSON.parse(readFileSync(file, 'utf8'));
    after.elements = after.elements.filter((e: { id: string }) => e.id !== 'my-shape');
    writeFileSync(file, JSON.stringify(after));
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
  it('draws the guards on their own page, by page, what must hold apart from what is to try', () => {
    draw();
    const g = elements(gfile), ids = g.map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(['gh-store', 'gh-store.icon', 'gh-store.must', 'gh-store.try', 'g-store.1', 'g-store.2', 'gh-read', 'g-read.1']));
    expect(ids).not.toContain('gh-read.must');    // read has only leanings
    expect(ids).not.toContain('g-store.3');       // the note isn't a guard
    expect(el('g-store.1', gfile)).toMatchObject({ bind: { page: 'store', knowledge: 'one-row', field: 'text' } });
    expect(el('g-store.1', gfile).y).toBeLessThan(el('gh-store.try', gfile).y);   // must hold, then to try
    expect(el('g-store.2', gfile).bind).toEqual({ page: 'store', knowledge: 'fast', field: 'text' });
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
    expect(el('gh-read.icon', gfile)).toMatchObject({ asset: 'clock', link: 'read' });
    expect(el('g-read.1', gfile)).toBeDefined();
  });
  it('a guards page it did not draw stops it before either page is written', () => {
    const before = { shape: readFileSync(file, 'utf8'), bible: readFileSync(path.join(dir, 'bible.json'), 'utf8') };
    const b = JSON.parse(before.bible);
    b.kinds.push(kind('later', 'store'));   // a change that would redraw Shape
    writeFileSync(path.join(dir, 'bible.json'), JSON.stringify(b));
    const pages = [
      { title: 'My guards notes', kicker: 'Notes', blocks: [], elements: [{ id: 'title', type: 'text', x: 0, y: 0, w: 100, h: 30, text: 'mine' }] },
      { title: 'Guards', kicker: 'Guards', blocks: [{ id: 'b1', type: 'text', text: 'my notes' }], elements: [{ id: 'gh-x', type: 'text', x: 0, y: 0, w: 100, h: 30, text: 'mine' }] },   // a Guards kicker, but blocks of its own
    ];
    for (const mine of pages) {
      writeFileSync(gfile, JSON.stringify(mine));
      expect(() => draw()).toThrow(/didn't draw: nothing written/);
      expect(JSON.parse(readFileSync(gfile, 'utf8'))).toEqual(mine);
      expect(readFileSync(file, 'utf8')).toBe(before.shape);   // Shape untouched too
    }
    rmSync(gfile);
    writeFileSync(path.join(dir, 'bible.json'), before.bible);
  });
  it('only what it marked is its own: the user\'s elements stay, whatever their ids, and a clash is named', () => {
    draw();
    expect(elements().filter((e) => e.id.startsWith('n-')).every((e) => (e as { by?: string }).by === 'ai')).toBe(true);
    expect((el('my-note') as { by?: string }).by).toBeUndefined();   // marked on the first redraw: the user's stays unmarked
    const page = JSON.parse(readFileSync(file, 'utf8')), guardsPage = JSON.parse(readFileSync(gfile, 'utf8'));
    page.elements.push({ id: 'lane-notes', type: 'rect', x: 2200, y: 380, w: 200, h: 100 }, { id: 'n-copy', type: 'rect', x: 2200, y: 600, w: 260, h: 84 });
    guardsPage.elements.push({ id: 'gh-notes', type: 'text', x: 56, y: 2000, w: 300, h: 40, text: 'my heading' }, { id: 'my-title', type: 'text', x: 56, y: 2100, w: 300, h: 40, text: 'title' });
    writeFileSync(file, JSON.stringify(page)); writeFileSync(gfile, JSON.stringify(guardsPage));
    draw();
    expect(el('lane-notes')).toMatchObject({ x: 2200, y: 380 });   // named like the script's, but the user's
    expect(el('n-copy')).toMatchObject({ x: 2200, y: 600 });
    expect(el('gh-notes', gfile)).toMatchObject({ text: 'my heading' });
    expect(el('my-title', gfile)).toBeDefined();
    const clash = JSON.parse(readFileSync(file, 'utf8')), shapeBefore = readFileSync(file, 'utf8');
    clash.elements.push({ id: 'n-raw.t', type: 'text', x: 0, y: 0, w: 10, h: 10, text: 'mine' });   // unmarked, with an id the script draws
    writeFileSync(file, JSON.stringify(clash));
    const clashed = JSON.stringify(clash);
    expect(() => draw()).toThrow(/your element n-raw\.t has an id this script draws/);
    expect(readFileSync(file, 'utf8')).toBe(clashed);   // nothing written
    writeFileSync(file, shapeBefore);
    const after = JSON.parse(shapeBefore), gAfter = JSON.parse(readFileSync(gfile, 'utf8'));
    after.elements = after.elements.filter((e: { id: string }) => e.id !== 'lane-notes' && e.id !== 'n-copy');
    gAfter.elements = gAfter.elements.filter((e: { id: string }) => e.id !== 'gh-notes' && e.id !== 'my-title');
    writeFileSync(file, JSON.stringify(after)); writeFileSync(gfile, JSON.stringify(gAfter));
  });
  it('names count once: a marked page with every mark deleted keeps what is left; Shape\'s own guards get a card', () => {
    draw();
    const save = { shape: readFileSync(file, 'utf8'), guards: readFileSync(gfile, 'utf8') };
    const shape = JSON.parse(save.shape), guards = JSON.parse(save.guards);
    expect([shape.drawnBy, guards.drawnBy]).toEqual(['ai', 'ai']);
    shape.elements = [{ id: 'lane-notes', type: 'rect', x: 2200, y: 380, w: 200, h: 100 }];   // the user deleted everything the script drew
    shape.knowledge = [{ id: 'on-shape', kind: 'decision', text: 'A rule kept on Shape.', guard: true }];
    guards.elements = [{ id: 'gh-notes', type: 'text', x: 56, y: 2000, w: 300, h: 40, text: 'my heading' }];
    writeFileSync(file, JSON.stringify(shape)); writeFileSync(gfile, JSON.stringify(guards));
    draw();
    expect(el('lane-notes')).toMatchObject({ x: 2200, y: 380 });
    expect(el('gh-notes', gfile)).toMatchObject({ text: 'my heading' });
    expect(el('g-shape.1', gfile)).toMatchObject({ bind: { page: 'shape', knowledge: 'on-shape', field: 'text' } });
    writeFileSync(file, save.shape); writeFileSync(gfile, save.guards);
  });
  it('on a page from before the mark, it shows every name it would take; taken, a label named like a box is not taken for one', () => {
    const save = { shape: readFileSync(file, 'utf8'), guards: readFileSync(gfile, 'utf8'), bible: readFileSync(path.join(dir, 'bible.json'), 'utf8') };
    const b = JSON.parse(save.bible);
    b.kinds.push(kind('raw-t', 'store'));   // a new kind whose box id is an old page's title label for raw
    writeFileSync(path.join(dir, 'bible.json'), JSON.stringify(b));
    writeFileSync(file, JSON.stringify({ title: 'The Shape', blocks: [], elements: [{ id: 'n-raw', type: 'rect', x: 80, y: 550, w: 260, h: 84 }, { id: 'n-raw-t', type: 'text', x: 96, y: 562, w: 228, h: 30, text: '' }, { id: 'n.notes', type: 'text', x: 2600, y: 2400, w: 200, h: 30, text: 'mine' }, { id: 'n-my.notes', type: 'text', x: 2600, y: 2500, w: 200, h: 30, text: 'mine too' }] }));
    writeFileSync(gfile, JSON.stringify({ title: 'The Guards', kicker: 'Guards', blocks: [], elements: [{ id: 'gh-store', type: 'text', x: 56, y: 300, w: 300, h: 40, text: '' }, { id: 'gh-my.notes', type: 'text', x: 56, y: 3000, w: 300, h: 40, text: 'my heading' }] }));
    let err = '';
    try { draw(); } catch (e) { err = String((e as { stderr?: Buffer }).stderr); }
    for (const id of ['n.notes', 'n-my.notes', 'gh-my.notes']) expect(err).toContain(`    ${id}`);   // shown before it takes them
    draw('--take-old');
    expect(JSON.parse(readFileSync(gfile, 'utf8')).drawnBy).toBe('ai');
    const rs = rects(), raw = rs.find((r) => r.id === 'n-raw')!, rawT = rs.find((r) => r.id === 'n-raw-t')!;
    expect(raw).toMatchObject({ x: 80, y: 550 });
    expect(rawT.x < raw.x + raw.w && raw.x < rawT.x + rawT.w && rawT.y < raw.y + raw.h && raw.y < rawT.y + rawT.h).toBe(false);
    writeFileSync(file, save.shape); writeFileSync(gfile, save.guards); writeFileSync(path.join(dir, 'bible.json'), save.bible);
  });
  it('links open the page they name, even when a topic has that name; a turned drawing counts in the page size', () => {
    const before = readFileSync(path.join(dir, 'bible.json'), 'utf8'), b = JSON.parse(before);
    b.topics.push(topic('guards', { page: 'read' }), topic('later', { page: 'store' }));   // "guards" opens read; store has two topics
    writeFileSync(path.join(dir, 'bible.json'), JSON.stringify(b));
    const page = JSON.parse(readFileSync(file, 'utf8'));
    page.elements.push({ id: 'my-tall', type: 'rect', x: 1000, y: 2400, w: 400, h: 40, rotate: 90 });   // turned, it reaches 2600
    writeFileSync(file, JSON.stringify(page));
    const out = draw();
    expect(el('guards-link').link).toBeUndefined();   // "guards" would open read: no link, and said so
    expect(out).toContain('Check: no link to guards');
    expect(el('lane-store').link).toBe('store');      // the topic that is the page's own
    expect(el('gh-read', gfile).link).toBe('read');
    expect(JSON.parse(readFileSync(file, 'utf8')).size.height).toBeGreaterThanOrEqual(2600 + 40);
    writeFileSync(path.join(dir, 'bible.json'), before);
    const after = JSON.parse(readFileSync(file, 'utf8'));
    after.elements = after.elements.filter((e: { id: string }) => e.id !== 'my-tall');
    writeFileSync(file, JSON.stringify(after));
    draw();
  });
  it('names that look like another’s part draw: a topic "none", a topic "store-icon", a page "store-must"', () => {
    const b = JSON.parse(readFileSync(path.join(dir, 'bible.json'), 'utf8'));
    b.topics.push(topic('none'), topic('store-icon', { icon: 'db' }), topic('store-must'));
    b.kinds.push(kind('nk', 'none'), kind('sk', 'store-icon'), kind('mk', 'store-must'));
    writeFileSync(path.join(dir, 'bible.json'), JSON.stringify(b));
    writeFileSync(path.join(dir, 'pages', 'store-must.json'), JSON.stringify(page('store-must', [{ id: 'm', kind: 'decision', text: 'A rule.', guard: true }])));
    writeFileSync(path.join(dir, 'pages', 'store-icon.json'), JSON.stringify(page('store-icon', [{ id: 'one-row', kind: 'decision', text: 'Same id, other page.', guard: true }])));
    draw();
    expect(el('lane-none')).toMatchObject({ bind: { topic: 'none', field: 'title' } });
    expect(el('lane.none')).toBeDefined();                                   // stray's column, apart from topic "none"
    expect(el('lane-store-icon')).toMatchObject({ bind: { topic: 'store-icon', field: 'title' } });
    expect(el('lane-store.icon')).toMatchObject({ asset: 'db' });
    expect(el('gh-store-must', gfile)).toBeDefined();
    expect(el('gh-store.must', gfile)).toBeDefined();
  });
});
