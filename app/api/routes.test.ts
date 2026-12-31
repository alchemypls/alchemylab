// The guards between the canvases, the agent and your files, run against a scratch folder.
// The routes find their folders from process.cwd() when they load, so it points at a temp dir before importing them.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import os from 'os';
import path from 'path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let tmp: string;
let design: typeof import('./design/route');
let vault: typeof import('./vault/route');
let projects: typeof import('./projects/route');

beforeAll(async () => {
  tmp = mkdtempSync(path.join(os.tmpdir(), 'alchemy-api-'));
  vi.spyOn(process, 'cwd').mockReturnValue(tmp);
  vi.resetModules();
  [design, vault, projects] = await Promise.all([import('./design/route'), import('./vault/route'), import('./projects/route')]);
});
afterAll(() => { vi.restoreAllMocks(); rmSync(tmp, { recursive: true, force: true }); });

type Handler = (r: Request) => Promise<Response>;
const call = (fn: Handler, url: string, method = 'GET', json?: unknown, base?: string | null) =>
  fn(new Request(`http://localhost${url}`, { method, body: json === undefined ? undefined : JSON.stringify(json), headers: base ? { 'x-base-mtime': base } : {} }));
const onDisk = (file: string) => JSON.parse(readFileSync(path.join(tmp, file), 'utf8'));

const BIBLE = { title: 'Test', pitch: 'A test.', created: '2026-11-07', template: 'game', topics: [] };

it('creates and lists a brand bible', async () => {
  const brand = { ...BIBLE, title: 'Brand', template: 'brand' };
  expect((await call(design.PUT, '/api/design?bible=brand&new=1', 'PUT', brand)).status).toBe(200);
  const result = await call(design.GET, '/api/design');
  expect(await result.json()).toContainEqual(expect.objectContaining({ id: 'brand', template: 'brand' }));
});
const PAGE = { title: 'Overview', blocks: [], elements: [{ id: 'r', type: 'rect', x: 10, y: 10, w: 100, h: 50 }] };
const ASSET = { title: 'Post', kind: 'block', blocks: [], elements: [] };
const PROJECT = { meta: { id: 'site', name: 'Site' }, pages: [{ path: '/', name: 'Home' }], layouts: {}, wireframes: {} };

describe('saving to disk', () => {
  it('refuses a save made from an older copy (the agent or another tab saved first), for bibles and projects', async () => {
    await call(design.PUT, '/api/design?bible=test', 'PUT', BIBLE);
    const m1 = (await call(design.PUT, '/api/design?bible=test&page=index', 'PUT', PAGE)).headers.get('x-mtime');
    expect((await call(design.PUT, '/api/design?bible=test&page=index', 'PUT', { ...PAGE, title: 'Agent' }, m1)).status).toBe(200);
    expect((await call(design.PUT, '/api/design?bible=test&page=index', 'PUT', { ...PAGE, title: 'Me' }, m1)).status).toBe(409);
    expect(onDisk('design/test/pages/index.json').title).toBe('Agent');

    const p1 = (await call(projects.PUT, '/api/projects?id=site', 'PUT', PROJECT)).headers.get('x-mtime');
    await call(projects.PUT, '/api/projects?id=site', 'PUT', { ...PROJECT, meta: { ...PROJECT.meta, name: 'B' } }, p1);
    expect((await call(projects.PUT, '/api/projects?id=site', 'PUT', PROJECT, p1)).status).toBe(409);
    expect(onDisk('projects/site.json').meta.name).toBe('B');
  });

  it('refuses invalid files with the reason, and writes nothing', async () => {
    const r = await call(design.PUT, '/api/design?bible=test&page=broken', 'PUT', { title: 'x', blocks: [], elements: [{ id: 'a', type: 'blob' }] });
    expect(r.status).toBe(422);
    expect((await r.json()).errors[0]).toMatch(/unknown "blob"/);
    expect(existsSync(path.join(tmp, 'design/test/pages/broken.json'))).toBe(false);
    expect((await call(vault.PUT, '/api/vault?asset=bad', 'PUT', { ...ASSET, kind: 'thing' })).status).toBe(422);
    expect((await call(projects.PUT, '/api/projects?id=bad', 'PUT', { meta: {} })).status).toBe(422);
  });

  it('a malformed bible.json on disk (the agent wrote it by hand) still answers saves with a reason, never a 500', async () => {
    mkdirSync(path.join(tmp, 'design/hand'), { recursive: true });
    writeFileSync(path.join(tmp, 'design/hand/bible.json'), JSON.stringify({ ...BIBLE, kinds: {}, things: [null], links: 'x' }));
    expect((await call(design.PUT, '/api/design?bible=hand&page=index', 'PUT', PAGE)).status).toBe(200);
    const fix = await call(design.PUT, '/api/design?bible=hand', 'PUT', { ...BIBLE, kinds: {} });
    expect(fix.status).toBe(422);   // the shape is refused with its reason…
    expect((await call(design.PUT, '/api/design?bible=hand', 'PUT', BIBLE)).status).toBe(200);   // …and a fixed one goes through
  });

  it("won't read or write outside its folders, whatever the id", async () => {
    const get = (fn: Handler, url: string) => call(fn, url), put = (fn: Handler, url: string) => call(fn, url, 'PUT', PAGE);
    for (const r of [
      get(design.GET, '/api/design?bible=..%2Fetc'), put(design.PUT, '/api/design?bible=test&page=..%2Fbible'),
      get(design.GET, '/api/design?bible=test&asset=..%2F..%2Fbible.json'), put(design.PUT, '/api/design?bible=test&asset=run.sh'),
      put(vault.PUT, '/api/vault?asset=..%2Fx'), put(projects.PUT, '/api/projects?id=..%2Fescape'),
    ]) expect((await r).status).toBe(400);
    expect(readdirSync(tmp).sort()).toEqual(['design', 'projects']);
  });
});

describe('projects (bibles) made and deleted from the picker', () => {
  it("never overwrites a bible with a 'new' one, and a delete moves the folder to design/.trash, never erases it", async () => {
    expect((await call(design.PUT, '/api/design?bible=gone&new=1', 'PUT', BIBLE)).status).toBe(200);
    expect((await call(design.PUT, '/api/design?bible=gone&new=1', 'PUT', { ...BIBLE, title: 'Other' })).status).toBe(409);
    await call(design.PUT, '/api/design?bible=gone&page=index', 'PUT', PAGE);
    expect((await call(design.DELETE, '/api/design?bible=gone&page=index', 'DELETE')).status).toBe(400);
    expect((await call(design.DELETE, '/api/design?bible=..%2Fprojects', 'DELETE')).status).toBe(400);
    const r = await call(design.DELETE, '/api/design?bible=gone', 'DELETE');
    expect(r.status).toBe(200);
    const moved = (await r.json()).movedTo as string;
    expect(existsSync(path.join(tmp, 'design/gone'))).toBe(false);
    expect(onDisk(`${moved}/pages/index.json`).title).toBe('Overview');
    expect((await (await call(design.GET, '/api/design')).json()).map((b: { id: string }) => b.id)).not.toContain('gone');
  });
});

describe('a page deleted on Ideation', () => {
  it('names what still uses it first, then moves it to design/.trash, never erases it; the overview stays', async () => {
    await call(design.PUT, '/api/design?bible=pg&new=1', 'PUT', { ...BIBLE, topics: [{ id: 'map', title: 'Map', group: 'G', status: 'blank', summary: '', page: 'old' }] });
    await call(design.PUT, '/api/design?bible=pg&page=index', 'PUT', { ...PAGE, elements: [{ id: 'l', type: 'text', x: 0, y: 0, w: 100, h: 20, text: 'Map', link: 'map' }] });
    await call(design.PUT, '/api/design?bible=pg&page=old', 'PUT', { ...PAGE, title: 'Old map' });
    await call(design.PUT, '/api/design?bible=pg&page=notes', 'PUT', { title: 'Notes', blocks: [{ id: 'b', type: 'links', items: [{ page: 'loose', label: 'Loose' }] }] });
    await call(design.PUT, '/api/design?bible=pg&page=loose', 'PUT', { ...PAGE, title: 'Loose' });
    const block = await call(design.DELETE, '/api/design?bible=pg&page=loose', 'DELETE');   // only a block page's links block points at it
    expect(block.status).toBe(409);
    expect(await block.json()).toMatchObject({ topics: [], linkedFrom: ['Notes'] });
    expect((await call(design.DELETE, '/api/design?bible=pg&page=index', 'DELETE')).status).toBe(400);
    expect((await call(design.DELETE, '/api/design?bible=pg&page=..%2Fbible', 'DELETE')).status).toBe(400);
    expect((await call(design.DELETE, '/api/design?bible=pg&page=none', 'DELETE')).status).toBe(404);
    const used = await call(design.DELETE, '/api/design?bible=pg&page=old', 'DELETE');
    expect(used.status).toBe(409);
    expect(await used.json()).toMatchObject({ topics: ['Map'], linkedFrom: ['Overview'] });   // a link naming the topic opens its page
    const r = await call(design.DELETE, '/api/design?bible=pg&page=old&force=1', 'DELETE');
    expect(r.status).toBe(200);
    expect(existsSync(path.join(tmp, 'design/pg/pages/old.json'))).toBe(false);
    expect(onDisk((await r.json()).movedTo).title).toBe('Old map');
    expect(existsSync(path.join(tmp, 'design/pg/pages/index.json'))).toBe(true);
  });
});

describe('the vault', () => {
  it("never overwrites with a 'new' piece, and won't delete one a page uses unless forced", async () => {
    expect((await call(vault.PUT, '/api/vault?asset=post&new=1', 'PUT', ASSET)).status).toBe(200);
    expect((await call(vault.PUT, '/api/vault?asset=post&new=1', 'PUT', { ...ASSET, title: 'Other' })).status).toBe(409);
    await call(design.PUT, '/api/design?bible=test&page=uses', 'PUT', { ...PAGE, elements: [{ id: 'a', type: 'asset', asset: 'post', x: 0, y: 0, w: 10, h: 10 }] });
    const r = await call(vault.DELETE, '/api/vault?asset=post', 'DELETE');
    expect([r.status, (await r.json()).usedIn]).toEqual([409, ['test/uses']]);
    expect(onDisk('vault/assets/post.json').title).toBe('Post');
    expect((await call(vault.DELETE, '/api/vault?asset=post&force=1', 'DELETE')).status).toBe(200);
  });

  it("an asset placed inside another is in use too, and a save can't make a loop", async () => {
    const SHAPE = { title: 'S', kind: 'shape', blocks: [] }, place = (a: string) => ({ ...SHAPE, elements: [{ id: 'p', type: 'asset', asset: a, x: 0, y: 0, w: 10, h: 10 }] });
    await call(vault.PUT, '/api/vault?asset=kit', 'PUT', { ...SHAPE, elements: [] });
    expect((await call(vault.PUT, '/api/vault?asset=screen', 'PUT', place('kit'))).status).toBe(200);
    const r = await call(vault.DELETE, '/api/vault?asset=kit', 'DELETE');
    expect([r.status, (await r.json()).usedIn]).toEqual([409, ['vault/screen']]);
    const loop = await call(vault.PUT, '/api/vault?asset=kit', 'PUT', place('screen'));
    expect([loop.status, (await loop.json()).error]).toEqual([422, 'places itself through kit → screen → kit']);
    expect(onDisk('vault/assets/kit.json').elements).toEqual([]);
  });
});
