// shape:draw on a scratch bible: a new box never lands on a box already on the page, and a re-run moves nothing.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const repo = path.resolve(__dirname, '..');
const work = mkdtempSync(path.join(tmpdir(), 'shape-page-'));
afterAll(() => rmSync(work, { recursive: true, force: true }));
const dir = path.join(work, 'design', 'mt'), file = path.join(dir, 'pages', 'shape.json');
const draw = () => execFileSync(path.join(repo, 'node_modules', '.bin', 'jiti'), [path.join(repo, 'scripts', 'shape-page.ts'), 'mt'], { cwd: work, stdio: 'pipe' });
const rects = () => (JSON.parse(readFileSync(file, 'utf8')).elements as { id: string; type: string; x: number; y: number; w: number; h: number }[])
  .filter((e) => e.type === 'rect' && e.id.startsWith('n-'));

describe('shape:draw', () => {
  // A chain a0 → … → a7 makes 8 columns 220 apart; `fresh` (a5 → fresh) is new, in column 6, second row: 1400,540.
  // The chain is kept 300 apart on the first row, and `kept` at 1340,540: as n-match-change sat on musical-taste
  // when `session` was added there.
  const chain = Array.from({ length: 8 }, (_, i) => `a${i}`);
  const ids = [...chain.slice(0, 7), 'fresh', 'a7', 'kept'];
  const kind = (id: string) => ({ id, title: id, status: 'hypothesis', summary: id });
  const links = [...chain.slice(1).map((to, i) => ({ id: `l${i}`, from: chain[i], rel: 'feeds', to, status: 'decided' })),
    { id: 'lf', from: 'a5', rel: 'makes', to: 'fresh', status: 'decided' }, { id: 'lk', from: 'a0', rel: 'reads', to: 'kept', status: 'decided' }];
  const at: Record<string, [number, number]> = { kept: [1340, 540], ...Object.fromEntries(chain.map((id, i) => [id, [80 + i * 300, 340]])) };
  mkdirSync(path.join(dir, 'pages'), { recursive: true });
  writeFileSync(path.join(dir, 'bible.json'), JSON.stringify({ title: 'T', template: 'game', pitch: '', created: '2026-12-26', topics: [], kinds: ids.map(kind), links }));
  writeFileSync(file, JSON.stringify({ title: 'The Shape', blocks: [], elements: Object.entries(at).map(([id, [x, y]]) => ({ id: `n-${id}`, type: 'rect', x, y, w: 260, h: 84 })) }));

  it('moves a new box down until it clears every box on the page', () => {
    draw();
    const rs = rects();
    for (const [id, [x, y]] of Object.entries(at)) expect(rs.find((r) => r.id === `n-${id}`)).toMatchObject({ x, y });   // kept where they were
    const fresh = rs.find((r) => r.id === 'n-fresh')!;
    expect(fresh.x).toBe(1400);
    const overlaps = rs.flatMap((a, i) => rs.slice(i + 1).filter((b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} on ${b.id}`));
    expect(overlaps).toEqual([]);
  });
  it('a new box also stays clear of shapes the user drew, and a kept box on one is questioned, not moved', () => {
    // The user's rect at 1400,740: the first row below fresh's taken slot. And a kept box (a7) moved onto the user's note.
    const page = JSON.parse(readFileSync(file, 'utf8'));
    page.elements = page.elements.filter((e: { id: string }) => e.id !== 'n-fresh' && !e.id.startsWith('n-fresh-') && !e.id.includes('-fresh'));
    page.elements.push({ id: 'my-box', type: 'rect', name: 'my box', x: 1400, y: 740, w: 260, h: 84 }, { id: 'my-note', type: 'text', x: 2180, y: 340, w: 200, h: 40, text: 'note' });
    writeFileSync(file, JSON.stringify(page));
    const out = draw().toString();
    const fresh = rects().find((r) => r.id === 'n-fresh')!;
    expect(fresh).toMatchObject({ x: 1400, y: 940 });   // past kept (540) and the user's rect (740)
    expect(rects().find((r) => r.id === 'n-a7')).toMatchObject({ x: 2180, y: 340 });   // the user's edit stays
    expect(out).toContain('Check: a7 sits on your my-note');
  });
  it('a re-run with no new boxes moves nothing', () => {
    draw();   // the page as a first run leaves it, whether or not the test above ran
    const before = rects();
    draw();
    expect(rects()).toEqual(before);
  });
});
