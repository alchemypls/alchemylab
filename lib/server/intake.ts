// The way back, read only: what the build wrote in the site's .alchemy/<bible>/ and whether any of it isn't in the
// bible yet. scripts/bible-intake.ts takes it in; GET /api/design/handoff asks pendingIntake (the "take in" dot).
// Relative imports only (the CLI uses this).

import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import type { Knowledge } from '../design/types';

export type FeedbackItem = { id?: string; topic?: string; kind?: string; text?: string; why?: string; commit?: string };

// How one feedback item lands on its topic's page (the build never decides: a "decision" comes in as a leaning)
export const buildId = (id: string) => `build-${id.replace(/[^a-z0-9-]/gi, '-').toLowerCase()}`;
export const buildKind = (kind?: string): Knowledge['kind'] => (kind === 'question' ? 'question' : kind === 'evidence' ? 'evidence' : 'hypothesis');
export const buildText = (text: string, at?: string) => `From the build${at ? ` (${at})` : ''}: ${text}`;
const bodyOf = (text: string) => text.replace(/^From the build(?: \([^)]*\))?: /, '');
// A taken-in build item against the build's copy now. Only the build's words count as a change: its text and why, and
// its kind while the owner hasn't decided it (the build never sends a decision, so a decision there is the owner's).
// What the owner added (about, guard) and the stamp of when it came in stay.
type BuildItem = { kind?: string; text: string; why?: string; commit?: string };
export const buildChanged = (k: Knowledge, it: BuildItem) =>
  bodyOf(k.text) !== it.text || (k.why ?? '') !== (it.why ?? '') || (k.kind !== 'decision' && k.kind !== buildKind(it.kind));
export const buildEntry = (id: string, it: BuildItem, commit: string, prev?: Knowledge): Knowledge => ({
  ...prev,
  why: undefined,   // the why is the build's: it follows the build's copy, gone included
  id,
  kind: prev?.kind === 'decision' ? 'decision' : buildKind(it.kind),
  text: prev && bodyOf(prev.text) === it.text ? prev.text : buildText(it.text, it.commit ?? commit),
  ...(it.why ? { why: it.why } : {}),
});
// (JSON drops the `why: undefined` left when the build sent none)

// apply.md's entries, each starting at a "## " line
export const applyEntries = (md: string) => md.split(/^(?=## )/m).map((e) => e.trim()).filter((e) => e.startsWith('## '));

// Where a bible's site is on this machine. In order: sources.local.json at the Alchemy root (not committed: a fact about
// this machine, { "<bible>": "<folder>" }), then bible.json `source` (absolute, or relative to the Alchemy root). null:
// the bible names no site. A site named but not here is an error, said in words, never "nothing sent back yet".
export const SOURCES_FILE = 'sources.local.json';
export type SiteDir = { dir: string; error?: undefined } | { dir?: undefined; error: string };

export function siteDir(bible: string, source?: string, root = process.cwd()): SiteDir | null {
  let local: Record<string, unknown> = {};
  const file = path.join(root, SOURCES_FILE);
  if (existsSync(file)) {
    try { local = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { return { error: `${SOURCES_FILE} isn't JSON: ${(e as Error).message}` }; }
    if (!local || typeof local !== 'object' || Array.isArray(local)) return { error: `${SOURCES_FILE}: an object, { "<bible>": "<the site's folder>" }` };
  }
  const mapped = typeof local[bible] === 'string' && (local[bible] as string).trim() ? (local[bible] as string).trim() : undefined;
  const named = mapped ?? (source?.trim() || undefined);
  if (!named) return null;
  const dir = path.resolve(root, named);
  if (!existsSync(dir)) {
    return { error: `${bible}'s site folder isn't on this machine (${dir}${mapped ? `, from ${SOURCES_FILE}` : ', from bible.json source'}): set it in ${SOURCES_FILE}, { "${bible}": "<the site's folder>" }` };
  }
  return { dir };
}

// The site's commit, read with git. `none` says why there's none (the folder here isn't a git repository: a window onto
// the site's .alchemy/ only), so a report can say so instead of recording a blank.
export const siteCommit = (dir: string): { commit: string; dirty: boolean; branch: string; none?: string } => {
  const git = (...a: string[]) => { try { return execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
  const commit = git('rev-parse', '--short', 'HEAD');
  if (!commit) return { commit: '', dirty: false, branch: '', none: `no commit could be read: ${dir} isn't a git repository here` };
  return { commit, dirty: !!git('status', '--porcelain'), branch: git('rev-parse', '--abbrev-ref', 'HEAD') };
};

export interface Pending {
  items: number;          // apply entries + feedback not in the bible yet: a reason to take in
  reasons: string[];      // said in words, for the button's tooltip
  site?: string;          // the site moved since the last intake (a weaker reason: only built.json would change)
  error?: string;         // the site is named but can't be read here (siteDir): nothing can be taken in until it's set
}

export function pendingIntake(bible: string, root = process.cwd()): Pending | null {
  const dir = path.join(root, 'design', bible);
  const read = (f: string) => JSON.parse(readFileSync(f, 'utf8'));
  let doc: { source?: string; topics: { id: string; page?: string }[] };
  try { doc = read(path.join(dir, 'bible.json')); } catch { return null; }
  const site = siteDir(bible, doc.source, root);
  if (!site) return null;
  if (site.dir === undefined) return { items: 0, reasons: [], error: site.error };
  const back = path.join(site.dir, '.alchemy', bible);
  const built = existsSync(path.join(dir, 'built.json')) ? read(path.join(dir, 'built.json')) : {};
  const reasons: string[] = [];
  let items = 0;

  const applyFile = path.join(back, 'apply.md'), logFile = path.join(dir, 'log.md');
  if (existsSync(applyFile)) {
    const log = existsSync(logFile) ? readFileSync(logFile, 'utf8') : '';
    const fresh = applyEntries(readFileSync(applyFile, 'utf8')).filter((e) => !log.includes(e.split('\n')[0]));
    if (fresh.length) { items += fresh.length; reasons.push(`${fresh.length} apply ${fresh.length === 1 ? 'entry' : 'entries'} not in the log`); }
  }

  const fbFile = path.join(back, 'feedback.json');
  if (existsSync(fbFile)) {
    let list: FeedbackItem[] = [];
    try { list = read(fbFile); } catch { reasons.push("feedback.json isn't JSON"); items++; }
    const answered: Record<string, string> = built.answered ?? {}, logged: string[] = built.logged ?? [];
    const pages = new Map<string, Knowledge[]>();
    const knowledgeOf = (pid: string) => {
      if (!pages.has(pid)) { try { pages.set(pid, read(path.join(dir, 'pages', `${pid}.json`)).knowledge ?? []); } catch { pages.set(pid, []); } }
      return pages.get(pid)!;
    };
    let fresh = 0;
    for (const it of Array.isArray(list) ? list : []) {
      const t = doc.topics.find((x) => x.id === it.topic);
      if (!it.id || !it.text || !t || answered[it.id]) continue;
      if (!t.page) { if (!logged.includes(it.id)) fresh++; continue; }
      const k = knowledgeOf(t.page).find((x) => x.id === buildId(it.id!));
      if (!k || buildChanged(k, { ...it, text: it.text! })) fresh++;
    }
    if (fresh) { items += fresh; reasons.push(`${fresh} feedback ${fresh === 1 ? 'item' : 'items'} new or changed`); }
  }

  const now = siteCommit(site.dir);
  const moved = now.commit && built.commit && now.commit !== built.commit ? `the site is at ${now.commit}, last taken in at ${built.commit}` : undefined;
  return { items, reasons, ...(moved && { site: moved }) };
}
