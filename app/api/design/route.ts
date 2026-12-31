// Design bible files — shared by the Ideation canvas (read + hand edits) and the agent (writes files directly).
//
//   GET /api/design                        → BibleSummary[]
//   GET /api/design?bible=x                → bible.json        (x-mtime header)
//   GET /api/design?bible=x&page=y         → pages/y.json      (x-mtime header)
//   GET /api/design?bible=x&knowledge=1    → every page's knowledge, by page id (for text bound to it)
//   GET /api/design?bible=x&terms=1        → words the pages keep using that aren't terms yet (lib/design/terms.ts)
//   GET /api/design?bible=x&termUses=id    → { usedIn: [page id, …] }: pages that draw that term (bound text, its icon)
//   GET /api/design?bible=x&asset=file.png → assets/file.png
//   PUT /api/design?bible=x[&page=y]       → write bible.json / pages/y.json
//       Validated (422 + issues on errors). Send x-base-mtime = the x-mtime you edited from:
//       if the file changed since (the agent wrote it), 409 — reload instead of clobbering.
//   PUT /api/design?bible=x&asset=file.png → store the raw body in assets/ (image types only)
//   PUT /api/design?bible=x&new=1          → a new bible: 409 if design/x/ already has one
//   DELETE /api/design?bible=x             → moves design/x/ to design/.trash/x-<time>/ (a project deleted from the
//       picker); nothing is erased, the folder can be moved back by hand
//   DELETE /api/design?bible=x&page=y      → moves pages/y.json to design/.trash/x-y-<time>.json; 409 + { topics, linkedFrom }
//       when a topic has it as its page or another page links to it, unless &force=1. The overview (index) is refused
//
// Fit reports go to /api/design/fit. Local dev tool only: reads and writes the repo's design/ folder.

import { promises as fs } from 'fs';
import path from 'path';
import { linkTarget, SLUG, type Bible, type BibleSummary, type DesignPage, type Knowledge } from '@/lib/design/types';
import { findCandidates, pageTexts, pageUsesTerm, type Candidate } from '@/lib/design/terms';
import { validateBible, validatePage, type BibleContext } from '@/lib/design/validate';
import { log } from '@/lib/server/log';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ROOT = path.join(process.cwd(), 'design');

const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.svg': 'image/svg+xml',
};

const MAX_ASSET_BYTES = 20 * 1024 * 1024;

const fail = (status: number, error: string, extra?: object) => Response.json({ error, ...extra }, { status });

async function readJson(file: string) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

const mtime = (file: string) => fs.stat(file).then((s) => String(s.mtimeMs), () => null);
const names = (dir: string) => fs.readdir(dir).catch(() => [] as string[]);

// Every page's knowledge, by page id: what text bound to a knowledge entry on another page reads (lib/design/bind.ts)
async function knowledgeIndex(dir: string): Promise<Record<string, Knowledge[]>> {
  const out: Record<string, Knowledge[]> = {};
  for (const f of (await names(path.join(dir, 'pages'))).filter((n) => n.endsWith('.json'))) {
    const page = await readJson(path.join(dir, 'pages', f)).catch(() => null);
    if (Array.isArray(page?.knowledge)) out[f.slice(0, -5)] = page.knowledge.filter((k: unknown) => typeof (k as Knowledge)?.id === 'string');
  }
  return out;
}

// What the Legend box's "look for new words" files: the same scan as npm run terms:scan
async function termCandidates(dir: string): Promise<{ candidates: Candidate[] } | Response> {
  const bible = await readJson(path.join(dir, 'bible.json')).catch(() => null) as Bible | null;
  if (!bible) return fail(404, 'No bible.json');
  const pages: { id: string; page: DesignPage }[] = [];
  for (const f of (await names(path.join(dir, 'pages'))).filter((n) => n.endsWith('.json'))) {
    const page = await readJson(path.join(dir, 'pages', f)).catch(() => null);
    if (page) pages.push({ id: f.slice(0, -5), page });
  }
  const knowledge = Object.fromEntries(pages.map((p) => [p.id, p.page.knowledge ?? []]));
  return { candidates: findCandidates(pages.map((p) => ({ id: p.id, texts: pageTexts(p.page, bible, knowledge, { skipLinks: true, skipBound: true }) })), bible) };
}

async function context(dir: string): Promise<BibleContext> {
  const bible = await readJson(path.join(dir, 'bible.json')).catch(() => null);
  const knowledge = await knowledgeIndex(dir);
  // ids from what's on disk, whatever shape it's in: a malformed bible.json must come back as 422s, never a 500
  const ids = (xs: unknown) => (Array.isArray(xs) ? xs : []).map((x) => (x as { id?: unknown })?.id).filter((id): id is string => typeof id === 'string');
  return {
    links:  ids(bible?.links),
    knowledge: Object.fromEntries(Object.entries(knowledge).map(([p, ks]) => [p, ks.map((k) => k.id)])),
    pages:  (await names(path.join(dir, 'pages'))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)),
    assets: await names(path.join(dir, 'assets')),
    topics: Array.isArray(bible?.topics) ? ids(bible.topics) : undefined,
    kinds:  [...ids(bible?.kinds), ...ids(bible?.things)],
    terms:  ids(bible?.terms),
    vault:  (await names(path.join(process.cwd(), 'vault', 'assets'))).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)),
  };
}

async function list(): Promise<BibleSummary[]> {
  const dirs = await fs.readdir(ROOT, { withFileTypes: true }).catch(() => []);
  const out: BibleSummary[] = [];
  for (const d of dirs) {
    if (!d.isDirectory() || !SLUG.test(d.name)) continue;
    const dir = path.join(ROOT, d.name);
    const bible = await readJson(path.join(dir, 'bible.json')).catch(() => null);
    if (!bible) continue;
    const pages = await Promise.all((await context(dir)).pages.map(async (id) => {
      const page = await readJson(path.join(dir, 'pages', `${id}.json`)).catch(() => null);
      return { id, title: page?.title ?? id };
    }));
    pages.sort((a, b) => (a.id === 'index' ? -1 : b.id === 'index' ? 1 : a.title.localeCompare(b.title)));
    out.push({ id: d.name, title: bible.title ?? d.name, pages, template: bible.template, accent: bible.accent, archived: bible.archived || undefined, source: bible.source });
  }
  return out;
}

// bible + optional page from the query → the file they name, or an error response
function target(q: URLSearchParams): { dir: string; file: string; page: string | null } | Response {
  const bible = q.get('bible'), page = q.get('page');
  if (!bible || !SLUG.test(bible)) return fail(400, `Bad bible id "${bible}"`);
  if (page && !SLUG.test(page)) return fail(400, `Bad page id "${page}"`);
  const dir = path.join(ROOT, bible);
  return { dir, page, file: page ? path.join(dir, 'pages', `${page}.json`) : path.join(dir, 'bible.json') };
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (!q.get('bible')) return Response.json(await list());
  const t = target(q);
  if (t instanceof Response) return t;

  if (q.get('knowledge')) return Response.json(await knowledgeIndex(t.dir));
  if (q.get('terms')) { const r = await termCandidates(t.dir); return r instanceof Response ? r : Response.json(r); }
  const termId = q.get('termUses');
  if (termId) {
    const usedIn: string[] = [];
    for (const f of (await names(path.join(t.dir, 'pages'))).filter((n) => n.endsWith('.json'))) {
      const page = await readJson(path.join(t.dir, 'pages', f)).catch(() => null) as DesignPage | null;
      if (page && pageUsesTerm(page, termId)) usedIn.push(f.slice(0, -5));
    }
    return Response.json({ usedIn: usedIn.sort() });
  }

  const asset = q.get('asset');
  if (asset) {
    if (asset !== path.basename(asset)) return fail(400, 'Bad asset name');
    const bytes = await fs.readFile(path.join(t.dir, 'assets', asset)).catch(() => null);
    if (!bytes) return fail(404, `No asset ${asset}`);
    return new Response(bytes, { headers: { 'Content-Type': MIME[path.extname(asset).toLowerCase()] ?? 'application/octet-stream' } });
  }

  try {
    const [body, m] = await Promise.all([readJson(t.file), mtime(t.file)]);
    return Response.json(body, { headers: { 'x-mtime': m ?? '' } });
  } catch (e) {
    const err = e as NodeJS.ErrnoException;
    return err.code === 'ENOENT'
      ? fail(404, t.page ? `Page "${t.page}" not built yet` : `No bible "${q.get('bible')}"`)
      : fail(422, `${path.relative(ROOT, t.file)}: ${err.message}`);  // half-written / invalid JSON
  }
}

export async function PUT(req: Request) {
  const q = new URL(req.url).searchParams;
  const t = target(q);
  if (t instanceof Response) return t;

  const asset = q.get('asset');
  if (asset) {
    if (asset !== path.basename(asset) || asset.startsWith('.') || !MIME[path.extname(asset).toLowerCase()]) return fail(400, `Bad image name "${asset}"`);
    const bytes = Buffer.from(await req.arrayBuffer());
    if (bytes.length > MAX_ASSET_BYTES) return fail(413, 'Image is over 20 MB');
    await fs.mkdir(path.join(t.dir, 'assets'), { recursive: true });
    await fs.writeFile(path.join(t.dir, 'assets', asset), bytes);
    log.uploaded(path.join(t.dir, 'assets', asset), bytes.length);
    return Response.json({ src: asset });
  }

  const body = await req.json().catch(() => undefined);
  const ctx = await context(t.dir);
  const issues = t.page ? validatePage(body, ctx) : validateBible(body, ctx);
  if (issues.errors.length) { log.refused(t.file, 422, issues.errors[0], issues.errors); return fail(422, issues.errors[0], issues); }

  const base = req.headers.get('x-base-mtime');
  const current = await mtime(t.file);
  if (q.get('new') && current !== null) return fail(409, `"${q.get('bible')}" already exists`);
  if (base !== null && current !== null && base !== current) { log.stale(t.file, base, current); return fail(409, 'Changed on disk since you loaded it'); }
  const before = current === null ? undefined : await readJson(t.file).catch(() => null);

  await fs.mkdir(path.dirname(t.file), { recursive: true });
  const tmp = `${t.file}.${process.pid}.tmp`;   // write + rename: readers never see a half-written file
  await fs.writeFile(tmp, JSON.stringify(body, null, 2) + '\n');
  await fs.rename(tmp, t.file);
  log.saved(t.file, before, body, issues.warnings);
  return Response.json({ warnings: issues.warnings }, { headers: { 'x-mtime': (await mtime(t.file)) ?? '' } });
}

export async function DELETE(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.get('asset')) return fail(400, 'Assets are not deleted here');
  const t = target(q);
  if (t instanceof Response) return t;
  if (t.page) return deletePage(t.dir, t.page, t.file, q.get('force') === '1');
  if (!(await mtime(t.file))) return fail(404, `No bible "${q.get('bible')}"`);
  const to = path.join(ROOT, '.trash', `${q.get('bible')}-${Date.now()}`);
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.rename(t.dir, to);
  log.deleted(t.dir, `(moved to ${path.relative(ROOT, to)})`);
  return Response.json({ movedTo: path.relative(process.cwd(), to) });
}

// Does this page open that one? A vector element's link (read as the canvas reads it: one naming a topic opens that topic's
// page), a block page's links block, or its topics block (each topic opens its page).
function linksTo(p: DesignPage, page: string, bible: Bible | null) {
  if (p.elements?.some((e) => linkTarget((e as { link?: string }).link, bible) === page)) return true;
  return (p.blocks ?? []).some((b) => (b.type === 'links' && b.items.some((it) => linkTarget(it.page, bible) === page))
    || (b.type === 'topics' && (bible?.topics ?? []).some((t) => t.page === page)));
}

// A page goes to the trash, never erased. What still points at it is named first: the topic that has it as its page, the
// pages that link to it (as the canvas reads a link: one naming a topic opens that topic's page). Those links stay as they are.
async function deletePage(dir: string, page: string, file: string, force: boolean) {
  if (page === 'index') return fail(400, 'The overview (index) is the bible\'s first page and can\'t be deleted');
  if (!(await mtime(file))) return fail(404, `No page "${page}"`);
  const bible = await readJson(path.join(dir, 'bible.json')).catch(() => null) as Bible | null;
  if (!force) {
    const topics = (bible?.topics ?? []).filter((t) => t.page === page).map((t) => t.title);
    const linkedFrom: string[] = [];
    for (const f of (await names(path.join(dir, 'pages'))).filter((n) => n.endsWith('.json') && n !== `${page}.json`)) {
      const other = await readJson(path.join(dir, 'pages', f)).catch(() => null) as DesignPage | null;
      if (other && linksTo(other, page, bible)) linkedFrom.push(other.title || f.slice(0, -5));
    }
    if (topics.length || linkedFrom.length) return fail(409, `"${page}" is still in use`, { topics, linkedFrom: linkedFrom.sort() });
  }
  const to = path.join(ROOT, '.trash', `${path.basename(dir)}-${page}-${Date.now()}.json`);
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.rename(file, to);
  log.deleted(file, `(moved to ${path.relative(ROOT, to)})`);
  return Response.json({ movedTo: path.relative(process.cwd(), to) });
}
