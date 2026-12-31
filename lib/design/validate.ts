// Design bible validation — shared by the API (rejects bad writes) and scripts/design-check.ts (agent self-check).
// Imports stay relative: the CLI runs this outside Next's `@/` alias.
// errors = the renderer would break or the data is wrong; warnings = dangling references, likely mistakes.

import { checkFx } from './fx';
import { ARTBOARD, BIBLE_TEMPLATES, GRID_COLUMNS, PHASES, SLUG, type BlockType, type Phase, type KnowledgeKind, type TopicStatus } from './types';
import { outOfBounds, overlaps, PLANAR, ROTATABLE, visualBounds, type VElement, type VType } from './vector';
import { ASSET_KINDS, FOOTPRINT_MAX, PARTS, type AssetKind, type BlockPart } from './vault';
import { checkStructure } from './structure';
import { checkBind, type TextBind } from './bind';
import { validateLayers } from './layers';
import { termKey } from './terms';

export interface Issues { errors: string[]; warnings: string[] }

// What the cross-file checks need to know about the rest of the bible
// kinds: kind and thing ids; links: link ids; knowledge: page id → its knowledge ids (for binds to other pages)
// A term id a page may name: a stored term, or a kind or thing (the Shape's words are terms: lib/design/terms.ts)
const knownTerm = (ctx: BibleContext, id: string) => !!ctx.terms?.includes(id) || !!ctx.kinds?.includes(id);

// phased: the bible has a firstVersion, so every guard, kind and thing should say its phase
export interface BibleContext { phased?: boolean; pages: string[]; assets: string[]; topics?: string[]; vault?: string[]; kinds?: string[]; links?: string[]; terms?: string[]; knowledge?: Record<string, string[]> }

const STATUSES: TopicStatus[] = ['blank', 'hypothesis', 'decided'];
const KINDS: KnowledgeKind[] = ['decision', 'hypothesis', 'question', 'evidence'];
const TONES = ['pillar', 'note', 'risk'];

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string';
const strArr = (v: unknown) => Array.isArray(v) && v.every(isStr);
const objArr = (v: unknown, keys: string[]) =>
  Array.isArray(v) && v.every((it) => isObj(it) && keys.every((k) => isStr(it[k])));

// Required fields per block type: [field, check, expected-shape description]
const SHAPES: Record<BlockType, [string, (v: unknown) => boolean, string][]> = {
  text:      [['body', isStr, 'string']],
  bullets:   [['items', strArr, 'string[]']],
  callout:   [['text', isStr, 'string']],
  cards:     [['items', (v) => objArr(v, ['title', 'body']), '{title, body}[]']],
  flow:      [['steps', strArr, 'string[]']],
  stats:     [['items', (v) => objArr(v, ['label', 'value']), '{label, value}[]']],
  knowledge: [],
  topics:    [],
  links:     [['items', (v) => objArr(v, ['page', 'label']), '{page, label, note?}[]']],
  image:     [['src', isStr, 'string']],
};

export function validatePage(raw: unknown, ctx?: BibleContext): Issues {
  const errors: string[] = [], warnings: string[] = [];
  if (!isObj(raw)) return { errors: ['page is not an object'], warnings };
  if (!isStr(raw.title) || !raw.title.trim()) errors.push('title: required string');
  if (!Array.isArray(raw.blocks)) return { errors: [...errors, 'blocks: required array'], warnings };
  if (raw.drawnBy !== undefined && raw.drawnBy !== 'ai') errors.push('drawnBy: "ai" (drawn by a script) or left out');
  if (raw.legendHide !== undefined) {
    if (!strArr(raw.legendHide)) errors.push('legendHide: term ids hidden from this page\'s legend (an array of strings)');
    else if (ctx?.terms) for (const id of raw.legendHide as string[]) if (!knownTerm(ctx, id)) warnings.push(`legendHide: unknown term "${id}"`);
  }

  const kIds = new Set<string>();
  if (raw.knowledge !== undefined) {
    if (!Array.isArray(raw.knowledge)) errors.push('knowledge: must be an array');
    else raw.knowledge.forEach((k, i) => {
      const at = `knowledge[${i}]`;
      if (!isObj(k)) return errors.push(`${at}: not an object`);
      if (!isStr(k.id)) errors.push(`${at}.id: required string`);
      else if (kIds.has(k.id)) errors.push(`${at}.id: duplicate "${k.id}"`);
      else kIds.add(k.id);
      if (!KINDS.includes(k.kind as KnowledgeKind)) errors.push(`${at}.kind: one of ${KINDS.join(' | ')}`);
      if (!isStr(k.text)) errors.push(`${at}.text: required string`);
      if (k.about !== undefined) {
        if (!strArr(k.about)) errors.push(`${at}.about: kind ids (string[])`);
        else if (ctx?.kinds) for (const a of k.about as string[]) if (!ctx.kinds.includes(a)) warnings.push(`${at}.about: no kind or thing "${a}" in bible.json`);
      }
      if (k.guard !== undefined && typeof k.guard !== 'boolean') errors.push(`${at}.guard: boolean`);
      if (k.guard && k.kind !== 'decision' && k.kind !== 'hypothesis') errors.push(`${at}.guard: only a decision or hypothesis can be a guard`);
      phaseOf(k, at, errors, warnings, !!(ctx?.phased && k.guard), 'guard');
    });
  }

  const ids = new Set<string>();
  raw.blocks.forEach((b, i) => {
    const at = `blocks[${i}]`;
    if (!isObj(b)) return errors.push(`${at}: not an object`);
    const name = isStr(b.id) ? `${at} "${b.id}"` : at;
    if (!isStr(b.id) || !b.id) errors.push(`${at}.id: required string`);
    else if (ids.has(b.id)) errors.push(`${name}: duplicate id`);
    else ids.add(b.id);

    const shape = SHAPES[b.type as BlockType];
    if (!shape) return errors.push(`${name}.type: unknown "${String(b.type)}" (${Object.keys(SHAPES).join(', ')})`);
    for (const [field, ok, desc] of shape) if (!ok(b[field])) errors.push(`${name}.${field}: must be ${desc}`);

    if (b.span !== undefined && !(Number.isInteger(b.span) && (b.span as number) >= 1 && (b.span as number) <= GRID_COLUMNS))
      errors.push(`${name}.span: integer 1–${GRID_COLUMNS}`);
    if (b.rows !== undefined && !(Number.isInteger(b.rows) && (b.rows as number) >= 1)) errors.push(`${name}.rows: integer ≥ 1`);
    if (b.title !== undefined && !isStr(b.title)) errors.push(`${name}.title: must be string`);
    if (b.type === 'callout' && b.tone !== undefined && !TONES.includes(b.tone as string)) errors.push(`${name}.tone: one of ${TONES.join(' | ')}`);

    if (b.type === 'knowledge' && strArr(b.ids)) {
      for (const k of b.ids as string[]) if (!kIds.has(k)) warnings.push(`${name}: knowledge id "${k}" not on this page`);
    }
    if (b.type === 'knowledge' && !kIds.size) warnings.push(`${name}: page has no knowledge entries to show`);
    if (ctx && b.type === 'links' && Array.isArray(b.items)) {
      for (const it of b.items as Obj[]) if (isStr(it.page) && !ctx.pages.includes(it.page)) warnings.push(`${name}: links to unbuilt page "${it.page}"`);
    }
    if (ctx && b.type === 'image' && isStr(b.src) && !ctx.assets.includes(b.src)) warnings.push(`${name}: asset "${b.src}" not in assets/`);
  });
  const pos = (v: unknown) => num(v) && (v as number) > 0;
  const size = isObj(raw.size) && pos(raw.size.width) && pos(raw.size.height) ? raw.size as { width: number; height: number } : null;
  if (raw.size !== undefined && !size) errors.push('size: {width, height}, both positive');
  if (raw.grid !== undefined && !(isObj(raw.grid) && (raw.grid.cell === undefined || pos(raw.grid.cell)))) errors.push('grid: {cell?, flat?}');
  if (raw.elements !== undefined) validateElements(raw.elements, ctx, errors, warnings, size ?? ARTBOARD);
  validateLayers(raw, errors, warnings);
  return { errors, warnings };
}

const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const BOX = ['x', 'y', 'w', 'h'];
const NUMERIC: Record<VType, string[]> = { rect: BOX, ellipse: BOX, capsule: BOX, poly: BOX, text: BOX, image: BOX, line: [], stroke: [], status: ['x', 'y'], zone: ['x', 'y', 'cols', 'rows', 'cell'], asset: BOX };

function validateElements(raw: unknown, ctx: BibleContext | undefined, errors: string[], warnings: string[], sheet: { width: number; height: number }) {
  if (!Array.isArray(raw)) { errors.push('elements: must be an array'); return; }
  const ids = new Set<string>();
  raw.forEach((e) => { if (isObj(e) && isStr(e.id)) ids.add(e.id); });
  const seen = new Set<string>();
  let shapesOk = true;

  raw.forEach((e, i) => {
    const at = `elements[${i}]`;
    if (!isObj(e)) { shapesOk = false; return errors.push(`${at}: not an object`); }
    const name = isStr(e.id) ? `${at} "${e.id}"` : at;
    const before = errors.length;
    if (!isStr(e.id) || !e.id) errors.push(`${at}.id: required string`);
    else if (seen.has(e.id)) errors.push(`${name}: duplicate id`);
    else seen.add(e.id);

    const fields = NUMERIC[e.type as VType];
    if (!fields) { shapesOk = false; return errors.push(`${name}.type: unknown "${String(e.type)}" (${Object.keys(NUMERIC).join(', ')})`); }
    for (const f of fields) if (!num(e[f])) errors.push(`${name}.${f}: required number`);
    if (e.name !== undefined && !isStr(e.name)) errors.push(`${name}.name: string`);
    if (e.by !== undefined && e.by !== 'ai') errors.push(`${name}.by: "ai" (made by a script) or left out`);
    if (e.rotate !== undefined && !num(e.rotate)) errors.push(`${name}.rotate: number of degrees`);
    else if (e.rotate && !ROTATABLE.includes(e.type as VType)) warnings.push(`${name}.rotate: ${String(e.type)} can't rotate (ignored)`);

    if (e.plane !== undefined) {
      if (!['floor', 'roof', 'left', 'right'].includes(e.plane as string)) errors.push(`${name}.plane: floor | roof | left | right`);
      else if (!PLANAR.includes(e.type as VType)) warnings.push(`${name}.plane: ${String(e.type)} can't lie in a plane (ignored)`);
    }
    if (e.on !== undefined && (typeof e.on !== 'string' || !raw.some((z) => isObj(z) && z.type === 'zone' && z.id === e.on))) warnings.push(`${name}.on: id of a zone on this page`);
    if (e.upright !== undefined && typeof e.upright !== 'boolean') errors.push(`${name}.upright: boolean`);
    if (e.base !== undefined && !num(e.base)) errors.push(`${name}.base: px above the floor`);
    if (e.mirror !== undefined && typeof e.mirror !== 'boolean') errors.push(`${name}.mirror: boolean`);
    if (e.turn !== undefined && !num(e.turn)) errors.push(`${name}.turn: degrees`);
    if (e.height !== undefined && !(num(e.height) && (e.height as number) >= 0)) errors.push(`${name}.height: px of extrusion, 0 or more`);
    else if (e.height && !(['rect', 'ellipse', 'capsule', 'poly'].includes(e.type as string) && (e.plane === 'floor' || e.plane === 'roof'))) warnings.push(`${name}.height: only a rect, ellipse, capsule or polygon on the floor or a roof extrudes (ignored)`);
    if (e.lift !== undefined && !num(e.lift)) errors.push(`${name}.lift: number of px above the floor`);
    if (e.slope !== undefined && !(num(e.slope) && Math.abs(e.slope as number) < 1)) errors.push(`${name}.slope: number between -1 and 1 (rise per px)`);
    if (e.slopeAlong !== undefined && e.slopeAlong !== 'w' && e.slopeAlong !== 'h') errors.push(`${name}.slopeAlong: w | h`);
    if (e.walls !== undefined && typeof e.walls !== 'boolean') errors.push(`${name}.walls: true or false`);
    if (e.type === 'ellipse' && e.n !== undefined && !(num(e.n) && (e.n as number) > 0)) errors.push(`${name}.n: positive number (2 = ellipse)`);
    if (e.type === 'ellipse' && e.lobes !== undefined && !(num(e.lobes) && (e.lobes as number) >= 3 && (e.lobes as number) <= 24)) errors.push(`${name}.lobes: number of bumps, 3–24`);
    if (e.type === 'ellipse' && e.lobeDepth !== undefined && !(num(e.lobeDepth) && (e.lobeDepth as number) > 0 && (e.lobeDepth as number) < 1)) errors.push(`${name}.lobeDepth: 0–1 of the radius`);
    if (e.type === 'poly' && !(Array.isArray(e.pts) && e.pts.length >= 2 && e.pts.every((p) => Array.isArray(p) && num(p[0]) && num(p[1]) && p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1)))
      errors.push(`${name}.pts: at least 2 [x, y] corners, each a fraction 0–1 of the box`);
    if (e.fx !== undefined) checkFx(String(e.type), e.fx, name, errors, warnings);
    if (e.type === 'capsule' && e.taper !== undefined && !(num(e.taper) && (e.taper as number) > 0 && (e.taper as number) <= 1)) errors.push(`${name}.taper: number in (0, 1]`);
    if (e.type === 'text') {
      if (!isStr(e.text)) errors.push(`${name}.text: required string`);
      if (e.bind !== undefined) {
        const bad = checkBind(e.bind);
        if (bad) errors.push(`${name}.${bad}`);
        else {
          const b = e.bind as TextBind;
          const miss = 'topic' in b ? ctx?.topics && !ctx.topics.includes(b.topic) && `topic "${b.topic}"`
            : 'kind' in b ? ctx?.kinds && !ctx.kinds.includes(b.kind) && `kind or thing "${b.kind}"`
            : 'link' in b ? ctx?.links && !ctx.links.includes(b.link) && `link "${b.link}"`
            : 'term' in b ? ctx?.terms && !knownTerm(ctx, b.term) && `term "${b.term}"`
            : ctx?.knowledge && !(ctx.knowledge[b.page] ?? []).includes(b.knowledge) && `knowledge "${b.page} ${b.knowledge}"`;
          if (miss) warnings.push(`${name}: bound to unknown ${miss}`);
        }
      }
    }
    if (e.type === 'image') {
      if (!isStr(e.src)) errors.push(`${name}.src: required string`);
      else if (ctx && !ctx.assets.includes(e.src)) warnings.push(`${name}: asset "${e.src}" not in assets/`);
    }
    if (e.type === 'asset') {
      if (!isStr(e.asset)) errors.push(`${name}.asset: required string`);
      else if (ctx?.vault && !ctx.vault.includes(e.asset) && !(e.term && !e.asset)) warnings.push(`${name}: "${e.asset}" not in vault/assets/`);   // a term's icon with none yet: its badge
      if (e.layers !== undefined && !strArr(e.layers)) errors.push(`${name}.layers: string[] of the asset's layer ids`);
      if (e.texts !== undefined && !(isObj(e.texts) && Object.values(e.texts).every(isStr))) errors.push(`${name}.texts: {<the asset's text id>: string}`);
      if (e.term !== undefined) {
        if (!isStr(e.term)) errors.push(`${name}.term: a term id (its icon is drawn)`);
        else if (ctx?.terms && !knownTerm(ctx, e.term)) warnings.push(`${name}: unknown term "${e.term}"`);
      }
    }
    if (e.type === 'status') {
      if (!isStr(e.topic)) errors.push(`${name}.topic: required string`);
      else if (ctx?.topics && !ctx.topics.includes(e.topic)) warnings.push(`${name}: unknown topic "${e.topic}"`);
    }
    if (e.type === 'stroke' && !(Array.isArray(e.points) && e.points.length > 0 && e.points.every((p) => Array.isArray(p) && num(p[0]) && num(p[1])))) {
      errors.push(`${name}.points: non-empty [x, y][]`);
    }
    if (e.type === 'zone') {
      for (const f of ['cols', 'rows'] as const) if (!(Number.isInteger(e[f]) && (e[f] as number) >= 1)) errors.push(`${name}.${f}: whole number, at least 1`);
      if (!(num(e.cell) && (e.cell as number) > 0)) errors.push(`${name}.cell: positive number`);
    }
    if (e.type === 'line') {
      for (const end of ['from', 'to'] as const) {
        const a = e[end];
        if (isObj(a) && isStr(a.el)) { if (!ids.has(a.el)) warnings.push(`${name}.${end}: attached to missing element "${a.el}"`); }
        else if (!(isObj(a) && num(a.x) && num(a.y))) errors.push(`${name}.${end}: {x, y} or {el}`);
      }
    }
    if (e.link !== undefined) {
      if (!isStr(e.link) || !SLUG.test(e.link)) errors.push(`${name}.link: page id`);
      else if (ctx && !ctx.pages.includes(e.link) && !ctx.topics?.includes(e.link)) warnings.push(`${name}: links to unknown page "${e.link}"`);  // a topic is a page still to come
    }
    if (errors.length > before) shapesOk = false;
  });
  if (!shapesOk) return;

  // Geometry checks stand in for eyes: the agent can't see the page, so report what would look wrong
  const els = raw as VElement[];
  const box = new Map(els.map((e) => [e.id, visualBounds(e, els)]));
  for (const e of els) if (e.type !== 'line' && outOfBounds(box.get(e.id)!, sheet)) warnings.push(`"${e.id}": outside the page`);
  const texts = els.filter((e) => e.type === 'text');
  texts.forEach((a, i) => texts.slice(i + 1).forEach((b) => {
    if (overlaps(box.get(a.id)!, box.get(b.id)!)) warnings.push(`text "${a.id}" overlaps text "${b.id}"`);
  }));
}

// A vault asset is a vector page with a kind. It can't hold anything that needs a bible. A shape or icon can place other
// assets (a set piece from kit pieces; a loop through the vault is checked where the vault is at hand: nestLoop); a
// block can't, since it's posed, projected and built into structures piece by piece.
const NOT_IN_ASSET: VType[] = ['image', 'status'];

export function validateAsset(raw: unknown, id?: string): Issues {
  const { errors, warnings } = validatePage(raw);
  if (!isObj(raw)) return { errors, warnings };
  if (!ASSET_KINDS.includes(raw.kind as AssetKind)) errors.push(`kind: one of ${ASSET_KINDS.join(' | ')}`);
  const tiles = (v: unknown) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= FOOTPRINT_MAX;
  if (raw.footprint !== undefined && !(isObj(raw.footprint) && tiles(raw.footprint.cols) && tiles(raw.footprint.rows)))
    errors.push(`footprint: {cols, rows}, whole numbers 1–${FOOTPRINT_MAX}`);
  if (raw.part !== undefined) {
    if (![...PARTS, 'structure'].includes(raw.part as BlockPart)) errors.push(`part: one of ${PARTS.join(' | ')} | structure`);
    else if (raw.kind !== 'block') errors.push('part: only a block has a part');
    else if (raw.part !== 'object' && raw.part !== 'structure' && isObj(raw.footprint) && (raw.footprint.cols !== 1 || raw.footprint.rows !== 1)) errors.push(`footprint: a ${raw.part} is drawn on one tile`);
  }
  if (raw.part === 'structure') checkStructure(raw.structure, errors);
  else if (raw.structure !== undefined) errors.push('structure: only on a structure');
  if (raw.wall !== undefined && !(raw.part === 'wall' && isObj(raw.wall) && num(raw.wall.h) && (raw.wall.h as number) > 0 && (raw.wall.t === undefined || (num(raw.wall.t) && (raw.wall.t as number) > 0 && (raw.wall.t as number) <= 1))))
    errors.push('wall: {h: tiles tall, > 0; t?: tiles thick, 0–1}, on a wall part');
  if (raw.dims !== undefined) {
    const d = raw.dims, list = (v: unknown) => Array.isArray(v) && v.length >= 1 && v.length <= 3 && v.every((n) => num(n) && n > 0);
    if (!isObj(d) || !list(d.in) || (d.mm !== undefined && !list(d.mm)) || (d.estimated !== undefined && typeof d.estimated !== 'boolean') || (d.note !== undefined && !isStr(d.note)))
      errors.push('dims: {in: [l, w?, h?], mm?: [...], estimated?: boolean, note?: string}, positive numbers');
  }
  if (!Array.isArray(raw.elements)) errors.push('elements: required array');
  else raw.elements.forEach((e, i) => {
    if (isObj(e) && NOT_IN_ASSET.includes(e.type as VType)) errors.push(`elements[${i}]: a vault asset can't contain "${String(e.type)}"`);
    if (isObj(e) && e.type === 'asset') {
      if (raw.kind === 'block') errors.push(`elements[${i}]: a block can't place another asset (a shape or icon can)`);
      else if (id !== undefined && e.asset === id) errors.push(`elements[${i}]: an asset can't place itself`);
    }
    if (isObj(e) && e.type === 'text' && e.bind !== undefined) errors.push(`elements[${i}].bind: a vault asset isn't part of a bible`);
    if (isObj(e) && e.link !== undefined) errors.push(`elements[${i}].link: a vault asset can't link to a page`);
  });
  return { errors, warnings };
}

export function validateBible(raw: unknown, ctx?: BibleContext): Issues {
  const errors: string[] = [], warnings: string[] = [];
  if (!isObj(raw)) return { errors: ['bible is not an object'], warnings };
  for (const f of ['title', 'pitch', 'created'] as const) if (!isStr(raw[f])) errors.push(`${f}: required string`);
  if (!BIBLE_TEMPLATES.some((template) => template === raw.template)) {
    errors.push(`template: ${BIBLE_TEMPLATES.join(', ')}`);
  }
  if (!Array.isArray(raw.topics)) return { errors: [...errors, 'topics: required array'], warnings };

  const ids = new Set<string>();
  raw.topics.forEach((t, i) => {
    const at = `topics[${i}]`;
    if (!isObj(t)) return errors.push(`${at}: not an object`);
    const name = isStr(t.id) ? `${at} "${t.id}"` : at;
    if (!isStr(t.id) || !SLUG.test(t.id)) errors.push(`${at}.id: kebab-case slug`);
    else if (ids.has(t.id)) errors.push(`${name}: duplicate id`);
    else ids.add(t.id);
    for (const f of ['group', 'title', 'summary'] as const) if (!isStr(t[f])) errors.push(`${name}.${f}: required string`);
    if (!STATUSES.includes(t.status as TopicStatus)) errors.push(`${name}.status: one of ${STATUSES.join(' | ')}`);
    iconOf(t, name, ctx, errors, warnings);
    stageOf(t, name, errors);
    if (t.page !== undefined && t.page !== null) {
      if (!isStr(t.page) || !SLUG.test(t.page)) errors.push(`${name}.page: slug`);
      else if (ctx && !ctx.pages.includes(t.page)) warnings.push(`${name}: page "${t.page}" not built`);
    }
  });
  if (ctx && !ctx.pages.includes('index')) warnings.push('no pages/index.json yet');
  if (raw.firstVersion !== undefined && !isStr(raw.firstVersion)) errors.push('firstVersion: string (what the first version builds)');
  checkShape(raw, ids, errors, warnings, ctx);
  checkTerms(raw, errors, warnings, ctx);
  return { errors, warnings };
}

// The term kit (lib/design/terms.ts): each term an id, a word and its plain words; spellings a list; an icon in the vault
function checkTerms(raw: Obj, errors: string[], warnings: string[], ctx?: BibleContext) {
  if (raw.notTerms !== undefined && !strArr(raw.notTerms)) errors.push('notTerms: string[] (dismissed words)');
  if (raw.terms === undefined) return;
  if (!Array.isArray(raw.terms)) return errors.push('terms: must be an array');
  const ids = new Set<string>();
  const shapeWords = new Set([...(Array.isArray(raw.kinds) ? raw.kinds : []), ...(Array.isArray(raw.things) ? raw.things : [])]
    .map((k) => (isObj(k) && isStr(k.title) ? termKey(k.title) : '')).filter(Boolean));
  raw.terms.forEach((t, i) => {
    const at = `terms[${i}]`;
    if (!isObj(t)) return errors.push(`${at}: not an object`);
    const name = isStr(t.id) ? `${at} "${t.id}"` : at;
    if (!isStr(t.id) || !SLUG.test(t.id)) errors.push(`${at}.id: kebab-case slug`);
    else if (ids.has(t.id)) errors.push(`${name}: duplicate id`);
    else ids.add(t.id);
    if (!isStr(t.word) || !t.word.trim()) errors.push(`${name}.word: required string`);
    if (!isStr(t.plain)) errors.push(`${name}.plain: required string ('' until written)`);
    if (t.also !== undefined && !strArr(t.also)) errors.push(`${name}.also: string[]`);
    for (const f of ['group', 'page'] as const) if (t[f] !== undefined && !isStr(t[f])) errors.push(`${name}.${f}: string`);
    if (t.caps !== undefined && typeof t.caps !== 'boolean') errors.push(`${name}.caps: boolean`);
    if (t.state !== undefined && t.state !== 'new') errors.push(`${name}.state: "new" or unset (kept)`);
    if (isStr(t.page) && ctx && !ctx.pages.includes(t.page) && !(ctx.topics ?? []).includes(t.page)) warnings.push(`${name}.page: no page or topic "${t.page}"`);
    iconOf(t, name, ctx, errors, warnings);
    if (isStr(t.word) && shapeWords.has(termKey(t.word)))
      warnings.push(`${name}: copies a word the Shape has (its kinds and things are terms already): npm run terms:scan -- <bible> --drop`);
    else if (strArr(t.also) && t.also.some((w) => shapeWords.has(termKey(w))))
      warnings.push(`${name}.also: a spelling the Shape has, which hides the Shape's own word: take it out of the other spellings`);
  });
}

// A topic's, kind's or thing's stage: its place in the flow, a whole number from 1
function stageOf(o: Obj, name: string, errors: string[]) {
  if (o.stage !== undefined && !(Number.isInteger(o.stage) && (o.stage as number) >= 1)) errors.push(`${name}.stage: a whole number from 1 (its place in the flow)`);
}

// A topic's, kind's or thing's icon: a vault asset id (warned, as a page's placed asset is, when the vault doesn't have it)
// A phase: 'first' or 'later'. Once a bible says what its first version is, one left unset is listed under the first
// version by the hand-off, so a missed mark never drops a rule: warned, so it gets a mark.
function phaseOf(o: Obj, name: string, errors: string[], warnings: string[], wanted: boolean, what: string) {
  if (o.phase !== undefined && !PHASES.includes(o.phase as Phase)) errors.push(`${name}.phase: one of ${PHASES.join(' | ')}`);
  else if (o.phase === undefined && wanted) warnings.push(`${name}: a ${what} with no phase (first | later); the hand-off lists it under the first version`);
}
function iconOf(o: Obj, name: string, ctx: BibleContext | undefined, errors: string[], warnings: string[]) {
  if (o.icon === undefined) return;
  if (!isStr(o.icon) || !SLUG.test(o.icon)) errors.push(`${name}.icon: a vault asset id`);
  else if (ctx?.vault && !ctx.vault.includes(o.icon)) warnings.push(`${name}.icon: "${o.icon}" not in vault/assets/`);
}

// kinds (taxonomy) + things (instances) + links (ontology). Kinds and things share one id space (`about` and links
// name either). Errors: broken references. Warnings: likely mis-modeling, caught while the conversation is still going:
// a thing filed as a kind (alone under its parent, beside things, or named like one), a kind with a single subkind.
function checkShape(raw: Obj, topics: Set<string>, errors: string[], warnings: string[], ctx?: BibleContext) {
  const kinds = new Map<string, Obj>(), things = new Map<string, Obj>();
  const entries = (field: 'kinds' | 'things', into: Map<string, Obj>) => {
    const list = raw[field];
    if (list === undefined) return;
    if (!Array.isArray(list)) return errors.push(`${field}: must be an array`);
    list.forEach((k, i) => {
      const at = `${field}[${i}]`;
      if (!isObj(k)) return errors.push(`${at}: not an object`);
      const name = isStr(k.id) ? `${at} "${k.id}"` : at;
      if (!isStr(k.id) || !SLUG.test(k.id)) errors.push(`${at}.id: kebab-case slug`);
      else if (kinds.has(k.id) || things.has(k.id)) errors.push(`${name}: duplicate id (kinds and things share ids)`);
      else into.set(k.id, k);
      for (const f of ['title', 'summary'] as const) if (!isStr(k[f])) errors.push(`${name}.${f}: required string`);
      if (!STATUSES.includes(k.status as TopicStatus)) errors.push(`${name}.status: one of ${STATUSES.join(' | ')}`);
      for (const f of ['has', 'states'] as const) if (k[f] !== undefined && !strArr(k[f])) errors.push(`${name}.${f}: string[]`);
      if (k.topic !== undefined && (!isStr(k.topic) || !topics.has(k.topic))) warnings.push(`${name}.topic: no topic "${String(k.topic)}"`);
      iconOf(k, name, ctx, errors, warnings);
      stageOf(k, name, errors);
      phaseOf(k, name, errors, warnings, isStr(raw.firstVersion), field === 'kinds' ? 'kind' : 'thing');
    });
  };
  entries('kinds', kinds);
  entries('things', things);

  const subkinds = new Map<string, string[]>(), thingsOf = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v]);
  for (const [id, k] of Array.from(kinds)) {
    if (k.is === undefined) continue;
    if (!isStr(k.is) || !kinds.has(k.is)) {
      errors.push(things.has(k.is as string) ? `kind "${id}".is: "${k.is}" is a thing; a kind can only be a kind of a kind` : `kind "${id}".is: no kind "${String(k.is)}"`);
      continue;
    }
    push(subkinds, k.is, id);
    const seen = new Set([id]);
    for (let p: unknown = k.is; isStr(p); p = kinds.get(p)?.is) {
      if (seen.has(p)) { errors.push(`kind "${id}".is: loops through "${p}"`); break; }
      seen.add(p);
    }
  }
  for (const [id, t] of Array.from(things)) {
    if (!isStr(t.of) || !kinds.has(t.of)) errors.push(things.has(t.of as string) ? `thing "${id}".of: "${t.of}" is a thing; name its kind` : `thing "${id}".of: no kind "${String(t.of)}"`);
    else push(thingsOf, t.of, id);
  }

  const ONE = 'if there can only ever be one, it\'s a thing';
  for (const [id, k] of Array.from(kinds)) {
    const subs = subkinds.get(id) ?? [], own = thingsOf.get(id) ?? [];
    if (isStr(k.title) && /^the\s/i.test(k.title)) warnings.push(`kind "${id}": "${k.title}" names one thing; make it a thing`);
    // the two "kind or thing?" questions are for kinds not decided yet: a decided kind is the user's answer
    const settled = (x: string) => kinds.get(x)?.status === 'decided';
    if (subs.length === 1 && !own.length && !settled(subs[0])) warnings.push(`kind "${id}" has one subkind ("${subs[0]}") and no things: is "${subs[0]}" a kind, or one ${id}? (${ONE})`);
    // a bare kind among its parent's children when most of them are things: likely one more of those
    const sibs = isStr(k.is) ? thingsOf.get(k.is) ?? [] : [];
    const bare = (subkinds.get(k.is as string) ?? []).filter((s) => !subkinds.has(s) && !thingsOf.has(s));
    if (!subs.length && !own.length && sibs.length > bare.length && !settled(id)) warnings.push(`kind "${id}" sits among things of "${k.is}" (${sibs.join(', ')}): ${ONE} of "${k.is}"`);
  }

  // A kind's or thing's own stage that is the one it would get anyway (its kind's or parent's, else its topic's) does nothing
  const topicStage = new Map((Array.isArray(raw.topics) ? raw.topics : []).filter(isObj).map((t) => [t.id, t.stage]));
  const up = (k: Obj) => (isStr(k.of) ? k.of : k.is);
  const inherited = (k: Obj) => {
    let topic: unknown = k.topic;
    for (let p = up(k), seen = new Set<unknown>(); isStr(p) && !seen.has(p); seen.add(p), p = up(kinds.get(p) ?? {})) {
      const q = kinds.get(p);
      if (!q) break;
      if (q.stage !== undefined) return q.stage;
      topic ??= q.topic;
    }
    return topicStage.get(topic);
  };
  for (const [id, k] of [...Array.from(kinds), ...Array.from(things)]) {
    if (k.stage !== undefined && k.stage === inherited(k)) warnings.push(`"${id}".stage: ${k.stage} is the stage it has anyway; drop it`);
  }

  const linkIds = new Set<string>();
  if (raw.links !== undefined) {
    if (!Array.isArray(raw.links)) errors.push('links: must be an array');
    else raw.links.forEach((l, i) => {
      const at = `links[${i}]`;
      if (!isObj(l)) return errors.push(`${at}: not an object`);
      if (l.id !== undefined && (!isStr(l.id) || !SLUG.test(l.id))) errors.push(`${at}.id: kebab-case slug`);
      else if (isStr(l.id)) { if (linkIds.has(l.id)) errors.push(`${at}.id: duplicate "${l.id}"`); linkIds.add(l.id); }
      for (const f of ['from', 'to'] as const) if (!isStr(l[f]) || !(kinds.has(l[f] as string) || things.has(l[f] as string))) errors.push(`${at}.${f}: no kind or thing "${String(l[f])}"`);
      if (!isStr(l.rel) || !l.rel.trim()) errors.push(`${at}.rel: required verb phrase`);
      if (!STATUSES.includes(l.status as TopicStatus)) errors.push(`${at}.status: one of ${STATUSES.join(' | ')}`);
    });
  }
}

// Content fingerprint (FNV-1a over the JSON) — ties a fit report to the exact page it measured,
// so a report for an older version of the page can't pass as current.
export function pageHash(page: unknown): string {
  const s = JSON.stringify(page);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
