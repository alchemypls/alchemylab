// Validate design bibles on disk — the agent runs this after every write.
//   npm run design:check            → every bible in design/
//   npm run design:check -- <bible> → one bible
// With no bible named, also checks vault/assets/ and vault/palettes/.
// Prints errors/warnings per file plus each page's fit: a vector page is measured here with the page fonts (textFit.ts),
// the canvas's last report kept as a cross-check; a block page has only the canvas's report. Exits 1 on any error or overflow.
// Runs via jiti (a dev dependency), so imports must stay relative.

import { readdirSync, readFileSync, existsSync } from 'fs';
import path from 'path';
import { pageHash, validateAsset, validateBible, validatePage, type BibleContext, type Issues } from '../lib/design/validate';
import { validatePalette } from '../lib/design/palette';
import { hiddenLayers } from '../lib/design/layers';
import { unnamed, type VElement } from '../lib/design/vector';
import { isStructure, nestLoop, placedIn, type VaultAsset } from '../lib/design/vault';
import { builtStructure } from '../lib/design/structure';
import { fitInputs, measurePage } from '../lib/design/textFit';
import { pageFontMeasure } from '../lib/design/fontFaces';
import type { KnowledgeIndex } from '../lib/design/bind';
import type { Bible, DesignPage } from '../lib/design/types';

const ROOT = path.join(process.cwd(), 'design');
const only = process.argv[2];
let failed = false;
const measure = pageFontMeasure();

const ls = (dir: string, ext?: string) =>
  existsSync(dir) ? readdirSync(dir).filter((f) => !ext || f.endsWith(ext)) : [];

function report(file: string, run: () => Issues) {
  let issues: Issues;
  try { issues = run(); } catch (e) { issues = { errors: [`invalid JSON: ${(e as Error).message}`], warnings: [] }; }
  const { errors, warnings } = issues;
  if (errors.length) failed = true;
  console.log(`${errors.length ? '✗' : '✓'} ${file}`);
  errors.forEach((m) => console.log(`    error   ${m}`));
  warnings.forEach((m) => console.log(`    warning ${m}`));
}

// The user hid these layers: they're in the file but not on screen, and the fit report skips them
function hidden(file: string, page: unknown) {
  const h = hiddenLayers(page as Parameters<typeof hiddenLayers>[0]);
  if (h.length) console.log(`    hidden  ${h.map((l) => `"${l.name}" (${l.count})`).join(', ')}: hidden by the user, not shown`);
}

// Not an error, but the user picks pieces from lists on the canvas by these: say what each one is
function names(page: unknown) {
  const u = unnamed((page as { elements?: VElement[] }).elements ?? []);
  if (u.length) console.log(`    unnamed ${u.length}: ${u.slice(0, 8).map((e) => e.id).join(', ')}${u.length > 8 ? ', …' : ''} (give each a "name")`);
}

const VAULT = path.join(process.cwd(), 'vault', 'assets');
const vault = ls(VAULT, '.json').map((f) => f.slice(0, -5));
const vaultRead = new Map<string, { elements?: unknown }>();
for (const id of vault) { try { vaultRead.set(id, JSON.parse(readFileSync(path.join(VAULT, `${id}.json`), 'utf8'))); } catch { /* reported below */ } }
if (!only) for (const id of vault) {
  const file = `vault/assets/${id}.json`;
  let page: unknown;
  report(file, () => {
    const issues = validateAsset(page = JSON.parse(readFileSync(path.join(VAULT, `${id}.json`), 'utf8')), id);
    const loop = nestLoop(id, page as { elements?: unknown }, (x) => vaultRead.get(x));
    if (loop) issues.errors.push(`places itself through ${loop.join(' → ')}`);
    for (const x of placedIn(page as { elements?: unknown })) if (!vaultRead.has(x)) issues.warnings.push(`places "${x}", not in vault/assets/`);
    return issues;
  });
  if (page) hidden(file, page);
}
// The vault as placements see it (structures built from their atoms), as the canvas and the PDF draw it
const placedCache = new Map<string, VaultAsset | undefined>();
const assetOf = (id: string): VaultAsset | undefined => {
  if (!placedCache.has(id)) {
    const a = vaultRead.get(id) as VaultAsset | undefined;
    let out = a;
    try { if (a && isStructure(a)) out = builtStructure(a, (x) => vaultRead.get(x) as VaultAsset | undefined); } catch { out = a; }
    placedCache.set(id, out);
  }
  return placedCache.get(id);
};
const PALETTES = path.join(process.cwd(), 'vault', 'palettes');
if (!only) for (const f of ls(PALETTES, '.json')) report(`vault/palettes/${f}`, () => validatePalette(JSON.parse(readFileSync(path.join(PALETTES, f), 'utf8'))));

const bibles = ls(ROOT).filter((d) => existsSync(path.join(ROOT, d, 'bible.json')) && (!only || d === only));
if (!bibles.length) {
  console.log(only ? `No bible "${only}" in design/` : 'No bibles in design/');
  process.exit(only || failed ? 1 : 0);
}

for (const id of bibles) {
  const dir = path.join(ROOT, id);
  const read = (f: string) => JSON.parse(readFileSync(path.join(dir, f), 'utf8'));
  const ctx: BibleContext = {
    pages:  ls(path.join(dir, 'pages'), '.json').map((f) => f.slice(0, -5)),
    assets: ls(path.join(dir, 'assets')),
    vault,
  };
  try { const b = read('bible.json'); ctx.topics = b.topics.map((t: { id: string }) => t.id); ctx.kinds = [...(b.kinds ?? []), ...(b.things ?? [])].map((k: { id: string }) => k.id); ctx.links = (b.links ?? []).map((l: { id?: string }) => l.id).filter(Boolean); ctx.terms = (b.terms ?? []).map((t: { id?: string }) => t.id).filter(Boolean); ctx.phased = typeof b.firstVersion === 'string'; } catch { /* reported below */ }
  ctx.knowledge = {};
  for (const p of ctx.pages) { try { ctx.knowledge[p] = (read(`pages/${p}.json`).knowledge ?? []).map((k: { id: string }) => k.id); } catch { /* reported below */ } }
  report(`${id}/bible.json`, () => validateBible(read('bible.json'), ctx));
  for (const p of ctx.pages) {
    let page: unknown;
    report(`${id}/pages/${p}.json`, () => validatePage(page = read(`pages/${p}.json`), ctx));
    if (page) { hidden(p, page); names(page); }
  }

  const fit = existsSync(path.join(dir, '.render.json')) ? read('.render.json') : {};
  const parsed: Record<string, DesignPage> = {};
  for (const p of ctx.pages) { try { parsed[p] = read(`pages/${p}.json`); } catch { /* invalid JSON — already reported above */ } }
  let doc: Bible | null = null;
  try { doc = read('bible.json'); } catch { /* reported above */ }
  const knowledge: KnowledgeIndex = Object.fromEntries(Object.entries(parsed).map(([p, page]) => [p, page.knowledge ?? []]));
  for (const p of ctx.pages) {
    const page = parsed[p], r = fit[p];
    if (!page) continue;
    const fresh = r && r.hash === pageHash(page) ? r : null;
    if (page.elements?.length) {
      // The canvas's report counts only if it measured this page with the same bound words and placed assets
      const current = fresh && fresh.inputs === fitInputs(page, doc, knowledge, assetOf) ? fresh : null;
      let m;
      try { m = measurePage(page, doc, knowledge, (f, w, cp) => measure(f, w)(cp), assetOf); } catch (e) {
        failed = true; console.log(`  ✗ ${p}: couldn't measure (${(e as Error).message})`); continue;
      }
      // Either measure saying it clips fails the check: the estimate here, or the canvas's own report on this version
      const canvasOver = current && !current.fits;
      if (!m.fits || canvasOver) failed = true;
      if (!m.fits) console.log(`  ✗ ${p}: overflows by ${m.overflowPx}px — ${m.overflowing.join(', ')}`);
      else if (canvasOver) console.log(`  ✗ ${p}: the canvas measured it overflowing by ${Math.round(current!.overflowPx)}px — ${current!.overflowing.join(', ')} (the estimate here says it fits)`);
      else console.log(`  ✓ ${p}: fits`);
      if (m.unknown.length) console.log(`    note    no page font has ${m.unknown.join(' ')}: measured wide, the browser borrows a system font`);
      if (current && current.fits && !m.fits) console.log(`    note    the canvas measured this version fitting`);
      continue;
    }
    if (!r) console.log(`  · ${p}: no fit report (open it on the Ideation canvas)`);
    else if (!fresh) console.log(`  · ${p}: fit report is stale — page changed since measured (open it on the Ideation canvas)`);
    else if (!r.fits) { failed = true; console.log(`  ✗ ${p}: overflows by ${Math.round(r.overflowPx)}px — ${r.overflowing.join(', ')}`); }
    else console.log(`  ✓ ${p}: fits`);
  }
}
process.exit(failed ? 1 : 0);
