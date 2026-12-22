// What the build sent back, taken into the bible: the other half of the hand-off.
//   npm run bible:intake -- <bible>   (the Ideation canvas's "take in" button runs this)
//
// The builder writes, in the site's repo (where siteDir finds it: sources.local.json, else bible.json `source`), under
// .alchemy/<bible>/:
//   apply.md        the apply log: one "## <date> — apply: <topic> …" entry per step built (what changed, what was left
//                   on purpose). Entries not in the bible's log.md yet are added to it, newest first.
//   feedback.json   [{ "id", "topic", "kind": "hypothesis" | "question" | "evidence", "text", "why"?, "commit"? }]:
//                   leanings the build arrived at, questions it can't settle, facts about what was built. Each lands on
//                   its topic's page as knowledge `build-<id>` ("From the build: …"); the build never decides, so a
//                   "decision" comes in as a leaning. Sent again with the same id, it updates.
// Feedback for a topic with no page yet goes into log.md instead (once). A question the workspace has answered is listed
// in built.json `answered` (id → the answer); the build's copy of it is then left alone, not reopened.
// It records the site's commit as it took them in (design/<bible>/built.json), so the next hand-off and the next
// survey start from what was actually built. Never writes to the site.

import { existsSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { validatePage } from '../lib/design/validate';
import { applyEntries, buildChanged, buildEntry, buildId, siteCommit, siteDir, SOURCES_FILE } from '../lib/server/intake';
import type { Knowledge } from '../lib/design/types';

const bible = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!bible) { console.error('usage: bible:intake -- <bible>'); process.exit(1); }
const dir = path.join('design', bible);
const doc = JSON.parse(readFileSync(path.join(dir, 'bible.json'), 'utf8')) as { source?: string; topics: { id: string; title: string; page?: string }[] };
const site = siteDir(bible, doc.source);
if (!site) { console.error(`${bible} has no site: set bible.json "source" or ${SOURCES_FILE} { "${bible}": "<the site's folder>" }`); process.exit(1); }
if (site.dir === undefined) { console.error(site.error); process.exit(1); }
const back = path.join(site.dir, '.alchemy', bible);
if (!existsSync(back)) { console.log(`nothing sent back yet: ${back}/ (apply.md, feedback.json)`); process.exit(0); }
const { commit, dirty, none: noCommit } = siteCommit(site.dir);
const today = new Date().toISOString().slice(0, 10), report: string[] = [];

const builtFile = path.join(dir, 'built.json');
const built = existsSync(builtFile) ? JSON.parse(readFileSync(builtFile, 'utf8')) : {};
const answered: Record<string, string> = built.answered ?? {}, logged: string[] = built.logged ?? [];
const fromBuild = (c?: string) => `from the build${c ? `, site ${c}` : ''}`;

// ── apply.md → log.md ──
const applyFile = path.join(back, 'apply.md'), logFile = path.join(dir, 'log.md');
const applied: string[] = [];
if (existsSync(applyFile)) {
  const entries = applyEntries(readFileSync(applyFile, 'utf8'));
  const log = existsSync(logFile) ? readFileSync(logFile, 'utf8') : `# ${bible} — log\n\n`;
  const fresh = entries.filter((e) => !log.includes(e.split('\n')[0]));
  if (fresh.length) {
    const head = log.match(/^# .*\n+/)?.[0] ?? '';
    const block = fresh.reverse().map((e) => `${e.split('\n')[0]} (${fromBuild(commit && `${commit}${dirty ? '+' : ''}`)})\n${e.split('\n').slice(1).join('\n')}`.trim()).join('\n\n');
    writeFileSync(logFile, head + block + '\n\n' + log.slice(head.length));
    applied.push(...fresh.map((e) => e.split('\n')[0].replace(/^## /, '')));
  }
  report.push(`apply.md: ${fresh.length} new of ${entries.length}`);
}

// ── feedback.json → the topics' pages ──
const fbFile = path.join(back, 'feedback.json');
if (existsSync(fbFile)) {
  type Item = { id?: string; topic?: string; kind?: string; text?: string; why?: string; commit?: string };
  let items: Item[] = [];
  try { items = JSON.parse(readFileSync(fbFile, 'utf8')); } catch (e) { console.error(`feedback.json isn't JSON: ${(e as Error).message}`); process.exit(1); }
  if (!Array.isArray(items)) { console.error('feedback.json: an array of { id, topic, kind, text }'); process.exit(1); }
  const byPage = new Map<string, Item[]>(), skipped: string[] = [], toLog: string[] = [], kept: string[] = [];
  for (const it of items) {
    const t = doc.topics.find((x) => x.id === it.topic);
    if (!it.id || !it.text || !t) { skipped.push(`${it.id ?? '?'} (${!t ? `no topic "${it.topic}"` : 'needs id and text'})`); continue; }
    if (answered[it.id]) { kept.push(it.id); continue; }   // answered here: the build's copy doesn't reopen it
    if (!t.page) {   // no page to hold it yet: the log does, once
      if (!logged.includes(it.id)) { toLog.push(`- ${t.title} · ${it.kind ?? 'note'}: ${it.text}${it.why ? ` _(${it.why})_` : ''}`); logged.push(it.id); }
      continue;
    }
    byPage.set(t.page, [...(byPage.get(t.page) ?? []), it]);
  }
  if (toLog.length) {
    const log = existsSync(logFile) ? readFileSync(logFile, 'utf8') : `# ${bible} — log\n\n`, head = log.match(/^# .*\n+/)?.[0] ?? '';
    writeFileSync(logFile, `${head}## ${today} — ${fromBuild(commit)}: for topics with no page yet\n${toLog.join('\n')}\n\n${log.slice(head.length)}`);
  }
  let added = 0, updated = 0;
  for (const [pid, its] of Array.from(byPage)) {
    const f = path.join(dir, 'pages', `${pid}.json`), page = JSON.parse(readFileSync(f, 'utf8'));
    const k: Knowledge[] = page.knowledge ?? [];
    let changed = 0;
    for (const it of its) {
      const id = buildId(it.id!), b = { ...it, text: it.text! }, i = k.findIndex((x) => x.id === id);
      if (i < 0) { k.push(buildEntry(id, b, commit)); added++; changed++; }
      else if (buildChanged(k[i], b)) { k[i] = buildEntry(id, b, commit, k[i]); updated++; changed++; }
    }
    if (!changed) continue;   // nothing new on this page: leave the file (and its updated date) alone
    page.knowledge = k; page.updated = today;
    const { errors } = validatePage(page);
    if (errors.length) { console.error(`${pid}: ${errors[0]}`); process.exit(1); }
    writeFileSync(f, JSON.stringify(page, null, 2) + '\n');
  }
  report.push(`feedback.json: ${added} added, ${updated} updated${toLog.length ? `, ${toLog.length} into the log (no page yet)` : ''}${kept.length ? `, ${kept.length} already answered here (${kept.join(', ')})` : ''}${skipped.length ? `, left out: ${skipped.join('; ')}` : ''}`);
}

// ── what the site was at ──
// No commit readable here (the folder isn't a git repository): the last one recorded stays, with its date, not a blank
const at = commit ? { commit, dirty, at: today } : { commit: built.commit ?? '', dirty: built.dirty ?? false, at: built.at ?? today };
writeFileSync(builtFile, JSON.stringify({ ...at, applied: [...applied, ...(built.applied ?? [])], answered, logged }, null, 2) + '\n');
console.log(`${back}/ → ${dir}\n${report.map((r) => `- ${r}`).join('\n')}\n- ${commit ? `site at ${commit}${dirty ? ' (with uncommitted changes)' : ''}` : `site commit: ${noCommit}, so none is recorded${built.commit ? ` (built.json keeps ${built.commit}, from ${built.at})` : ''}`}`);
