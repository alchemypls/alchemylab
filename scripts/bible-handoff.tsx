// A finished bible, packed to hand over: for people and for the agent that builds it.
//   npm run bible:handoff -- <bible>   → design/<bible>/handoff/   (the Ideation canvas's Hand off button runs this)
//
//   <bible>.pdf          the vector bible: the overview and the topics' pages (no as-is survey, no Gaps)
//   AGENT.md             start here (an agent): what this is, the order of work, the guards, what each file is for
//   shape.json           with kinds in bible.json: kinds, things, links, and every topic page's knowledge (about, guard)
//   briefs.md            every topic's decisions, leanings, open questions and agent brief, flattened, in topic order
//   stamp.json           which site this was made from: the surveyed commit, the site's commit now, the last intake
//   tokens/              the theme under the site's own names (theme.ship: an @theme block), the mockup-only rest apart, + JSON
//   components/<id>/     how each component was made: its recipe (JSON) and a preview page
//   behaviors/<key>.js   the runtimes those components use (reference)
//   mockup/              the live mockup as plain HTML, for how it should look (Home holds every section in place)
// The way back is bible:intake: the builder's apply log and leanings, from the site's .alchemy/<bible>/.
// Everything is generated from the bible and the workspace project of the same id (projects/<bible>.json); the folder
// is replaced whole each run, and only by a run that finishes: it's built beside it (.handoff-new) and swapped in at the end,
// so a failed run (no Chrome, a page that won't print) leaves the last hand-off as it was. The web parts are left out when the bible has no web project.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { generatePageHTML } from '@/lib/generator/page';
import { BEHAVIORS, behaviorsUsed, fontsHref } from '@/lib/library';
import { pageSections, projectTheme, type PageDef, type ProjectData } from '@/lib/project';
import type { Bible, DesignPage, Phase } from '@/lib/design/types';
import { siteCommit, siteDir } from '@/lib/server/intake';
import { decidedLine, phaseParts, wayBack } from './handoff-agent';

const bible = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (!bible) { console.error('usage: bible:handoff -- <bible>'); process.exit(1); }
const dir = path.join('design', bible), final = path.join(dir, 'handoff'), out = path.join(dir, '.handoff-new'), old = path.join(dir, '.handoff-old'), lock = path.join(dir, '.handoff-lock');
if (!existsSync(path.join(dir, 'bible.json'))) { console.error(`no bible at ${dir}`); process.exit(1); }
const doc = JSON.parse(readFileSync(path.join(dir, 'bible.json'), 'utf8')) as Bible & { pitch?: string; source?: string };
// the site it's handed to: named but not on this machine stops here, before anything is replaced
const site = siteDir(bible, doc.source);
if (site?.error) { console.error(site.error); process.exit(1); }
// one build per bible at a time, from the canvas or the command line: a lock folder (made in one step, so two can't both
// take it). One older than the longest run (the PDF's 10 minutes, and more) is a run that was killed: taken over.
const STALE_MS = 20 * 60_000;
const takeLock = () => { try { mkdirSync(lock); return true; } catch { return false; } };
if (!takeLock()) {
  const age = (() => { try { return Date.now() - statSync(lock).mtimeMs; } catch { return Infinity; } })();
  if (age < STALE_MS) { console.error(`another hand-off build for ${bible} is running (${lock}); try again when it's done`); process.exit(1); }
  rmSync(lock, { recursive: true, force: true });
  if (!takeLock()) { console.error(`another hand-off build for ${bible} just started (${lock})`); process.exit(1); }
}
// built beside the hand-off; a run that stops anywhere before the swap takes its half-built folder with it
let swapped = false;
process.on('exit', () => {
  if (!swapped) rmSync(out, { recursive: true, force: true });
  rmSync(lock, { recursive: true, force: true });
});
// a run killed between the swap's two moves left the last hand-off as .handoff-old: it comes back first
if (!existsSync(final) && existsSync(old)) renameSync(old, final);
rmSync(old, { recursive: true, force: true });
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const put = (rel: string, text: string) => { const f = path.join(out, rel); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, text); };
const made: string[] = [];

// ── the PDF (the export script, in handoff mode) ──
const pdf = spawnSync(process.execPath, ['scripts/run.cjs', 'scripts/bible-export.tsx', bible, '--handoff', '--out', path.join(out, `${bible}.pdf`)], { encoding: 'utf8', timeout: 600_000 });
if (pdf.status !== 0) { console.error(pdf.stderr || pdf.stdout); process.exit(1); }
made.push(`${bible}.pdf`);

// ── which site it's made from: the surveyed commit, the site now, the last intake ──
const readJson = (f: string) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
const survey = readJson(path.join(dir, 'survey.json')) as { commit?: string; date?: string; committedAs?: string } | null;
const built = readJson(path.join(dir, 'built.json')) as { commit?: string; dirty?: boolean; at?: string; applied?: string[]; answered?: Record<string, string> } | null;
const { none: noCommit, ...now } = site?.dir ? siteCommit(site.dir) : { commit: '', dirty: false, branch: '', none: 'the bible names no site' };
const today = new Date().toISOString().slice(0, 10);
put('stamp.json', JSON.stringify({ bible, made: today, surveyed: survey ? { commit: survey.committedAs ?? survey.commit, asSurveyed: survey.commit, date: survey.date } : null,
  siteAtHandoff: now.commit ? { ...now, source: doc.source } : null, lastIntake: built }, null, 2) + '\n');
made.push('stamp.json');
// A survey of uncommitted work names the commit the site later made of that tree (committedAs): the one to diff against
const surveyedAt = survey?.committedAs ?? survey?.commit;
const surveyedAs = surveyedAt ? `as surveyed at ${surveyedAt}${survey?.date ? `, ${survey.date}` : ''}` : 'as surveyed';

// ── briefs.md: every topic, in the bible's order ──
type K = { id: string; kind: string; text: string; why?: string };
type Agent = { brief?: string; rules?: string[]; open?: string[] };
const pageOf = (id?: string): (DesignPage & { knowledge?: K[]; agent?: Agent }) | null => {
  const f = id ? path.join(dir, 'pages', `${id}.json`) : '';
  return f && existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
};
const list = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');
const STATUS: Record<string, string> = { decided: 'decided', hypothesis: 'leaning, not decided', blank: 'not started' };
const briefs: string[] = [`# ${doc.title}: briefs`, '', `Generated from the design bible (${today}). Every topic in order: what's decided, what's still a leaning, what's open, and the brief for whoever builds it. The PDF draws the same decisions. Several topics can share one page: its decisions are written out once, under the first.`, ''];
let group = '';
const written = new Map<string, string>();   // page → the topic it was written out under
for (const t of doc.topics) {
  if (t.group !== group) { group = t.group; briefs.push(`## ${group}`, ''); }
  briefs.push(`### ${t.title} (${STATUS[t.status] ?? t.status})`, '');
  if (t.summary) briefs.push(t.summary, '');
  if (t.page && written.has(t.page)) { briefs.push(`_Decisions and brief: under ${written.get(t.page)} above._`, ''); continue; }
  if (t.page) written.set(t.page, t.title);
  const p = pageOf(t.page);
  const k = p?.knowledge ?? [];
  const of = (kind: string) => k.filter((x) => x.kind === kind);
  if (of('decision').length) briefs.push('**Decided**', '', of('decision').map((x) => `- ${x.text}${x.why ? `\n  _Why: ${x.why}_` : ''}`).join('\n'), '');
  if (of('hypothesis').length) briefs.push('**Leaning (not decided)**', '', list(of('hypothesis').map((x) => x.text)), '');
  if (of('question').length) briefs.push('**Open questions**', '', list(of('question').map((x) => x.text)), '');
  const fromBuild = (x: K) => x.id.startsWith('build-');
  if (of('evidence').filter((x) => !fromBuild(x)).length) briefs.push(`**Found in the code** (${surveyedAs}; lines may have moved since)`, '', list(of('evidence').filter((x) => !fromBuild(x)).map((x) => x.text)), '');
  if (of('evidence').filter(fromBuild).length) briefs.push('**Built so far** (from the build)', '', list(of('evidence').filter(fromBuild).map((x) => x.text)), '');
  const a = p?.agent;
  if (a?.brief || a?.rules?.length || a?.open?.length) {
    briefs.push('**Brief for the builder**', '');
    if (a.brief) briefs.push(a.brief, '');
    if (a.rules?.length) briefs.push(list(a.rules), '');
    if (a.open?.length) briefs.push('Open:', '', list(a.open), '');
  }
}
put('briefs.md', briefs.join('\n'));
made.push('briefs.md');

// ── the web project: tokens, components, behaviors, the mockup ──
const projFile = path.join('projects', `${bible}.json`);
const project = existsSync(projFile) ? JSON.parse(readFileSync(projFile, 'utf8')) as ProjectData : null;
let web: string[] = [];
if (project) {
  const theme = projectTheme(project), comps = project.components ?? {};
  const fonts = fontsHref(project.meta.fonts);
  // One set of names: the site's own (theme.ship), as the @theme block it defines; the mockup's other tokens apart
  // No ship list: the site hasn't named its own yet, so every token is its to define (as before ship existed)
  const shipped = theme.ship ?? Object.keys(theme.tokens);
  const ship = new Set(shipped), cssName = (k: string) => `--${k.replace(/\./g, '-')}`;
  const site = shipped.filter((k) => k in theme.tokens).map((k) => [k, theme.shipAs?.[k] ?? theme.tokens[k]] as const), rest = Object.entries(theme.tokens).filter(([k]) => !ship.has(k));
  put('tokens/theme.css', [
    `/* ${doc.title}: design tokens. The @theme block is the site's own set: these names, these values. */`,
    `@theme {`, ...site.map(([k, v]) => `  ${cssName(k)}: ${v};`), `}`, '',
    ...(rest.length ? [
      `/* The mockup's own (alpha mixes like void/35, library defaults): reference only. In the site write them from the tokens above (bg-void/35, …). */`,
      `:root {`, ...rest.map(([k, v]) => `  ${cssName(k)}: ${v};`), `}`, ''] : []),
  ].join('\n'));
  put('tokens/theme.json', JSON.stringify({ site: Object.fromEntries(site.map(([k, v]) => [cssName(k), v])), mockupOnly: Object.fromEntries(rest.map(([k, v]) => [cssName(k), v])), fonts: project.meta.fonts ?? [], fontsHref: fonts }, null, 2) + '\n');
  // Components: the recipe, the CSS it makes, a page with one of it (its defaults, the theme, its behaviors)
  const ids = Object.keys(comps);
  for (const id of ids) {
    const r = comps[id].recipe;
    put(`components/${id}/recipe.json`, JSON.stringify(r, null, 2) + '\n');
    const page = { path: `/${id}`, name: r.name } as PageDef;
    put(`components/${id}/preview.html`, generatePageHTML(page, { placements: [{ id: 'sample', componentId: id, col: 0, row: 0, colSpan: 8, rowSpan: 2 }] }, comps, theme, project.meta));
  }
  const keys = behaviorsUsed(ids.map((id) => comps[id].recipe));
  for (const k of keys) put(`behaviors/${k}.js`, `// ${BEHAVIORS[k].name} — reference: the runtime the mockup ships (self-contained, no imports)\n// Support: ${BEHAVIORS[k].support}\nexport const ${k} = ${BEHAVIORS[k].attach.toString()};\n`);
  // The mockup: every page as HTML, for how it should look
  const routes: string[] = [];
  const fileOf = (p: string) => (p === '/' ? 'index' : p.replace(/^\//, '').replace(/\//g, '-'));
  // Opened from disk, a link to a page of the site goes to its file (href="/work" → work.html)
  const paths = new Set(project.pages.map((p) => p.path));
  const relink = (html: string) => html.replace(/href="(\/[^"#?]*)([#?][^"]*)?"/g, (m, p: string, rest = '') => (paths.has(p) ? `href="${fileOf(p)}.html${rest}"` : m));
  for (const page of project.pages) {
    const layout = project.layouts[page.path];
    if (!layout) continue;
    const name = fileOf(page.path);
    const secs = pageSections(project, page);
    put(`mockup/${name}.html`, relink(generatePageHTML(page, layout, comps, theme, project.meta, secs)));
    routes.push(`${page.path} → mockup/${name}.html${secs.length ? ` (with ${secs.length} sections in place)` : ''}`);
  }
  web = [
    '## The web side (reference, not code to copy)', '',
    "The mockup was built in Alchemy from the bible's decisions. Use it to see and check the intended result: layout per screen size, components, states, behaviors. Build the site in its own stack and conventions; don't paste the mockup's `al-*` classes, `data-behavior` attributes or generated CSS into it.", '',
    `- \`tokens/\`: one set of names, the site's own. \`theme.css\` opens with the \`@theme\` block the site defines (${site.length} tokens, the same names \`briefs.md\` uses)${rest.length ? `; the mockup's other ${rest.length} (alpha mixes, library defaults) follow apart, for reference` : ''}. \`theme.json\` has both, and the fonts${fonts ? ` (${fonts})` : ''}.`,
    `- \`components/<id>/\`: how each of the ${ids.length} components was made (${ids.map((i) => comps[i].recipe.name).join(', ')}): \`recipe.json\` (its parts, props, variants, states, per-screen changes and behaviors, as data) and \`preview.html\` (one of it, open in a browser).`,
    `- \`behaviors/\`: the runtimes those components use (${keys.join(', ')}): plain, self-contained browser JS. Reference for the behavior and its timings; the site writes its own.`,
    `- \`mockup/\`: the live mockup, for how it should look and nothing more; opened straight from disk${routes.some((r) => r.includes('in place')) ? '. A page marked "sections in place" shows those pages as sections of itself' : ''}:`, '',
    list(routes), '',
  ];
  made.push('tokens/', 'components/', 'behaviors/', 'mockup/');
}

// ── shape.json: the project's shape for agents, as data: kinds (taxonomy), things (the one-offs), links (ontology), and
// every topic page's knowledge with what it's about (the knowledge graph) and whether it's a guard (the rules) ──
type KG = K & { about?: string[]; guard?: boolean; phase?: Phase };
const shaped = !!(doc.kinds?.length || doc.things?.length);
const guards: { page: string; k: KG }[] = [];
// Every page's knowledge, the topics' pages in the bible's order, then the rest (the overview, others no topic names)
const knowledge: (KG & { page: string; topics: string[] })[] = [];
{
  const topicPages = doc.topics.map((t) => t.page).filter((x): x is string => !!x);
  const others = readdirSync(path.join(dir, 'pages')).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5)).sort();
  for (const pid of Array.from(new Set([...topicPages, ...others]))) {
    for (const k of (pageOf(pid)?.knowledge ?? []) as KG[]) {
      knowledge.push({ page: pid, topics: doc.topics.filter((x) => x.page === pid).map((x) => x.id), ...k });
      if (k.guard) guards.push({ page: pid, k });
    }
  }
}
if (shaped) {
  put('shape.json', JSON.stringify({ bible, made: today, ...(doc.firstVersion && { firstVersion: doc.firstVersion }), kinds: doc.kinds ?? [], things: doc.things ?? [], links: doc.links ?? [], knowledge }, null, 2) + '\n');
  made.push('shape.json');
}
const nameOf = (id: string) => [...(doc.kinds ?? []), ...(doc.things ?? [])].find((k) => k.id === id)?.title ?? id;
const guardLine = ({ page, k }: { page: string; k: KG }) => `${k.text}${k.about?.length ? ` _(${k.about.map(nameOf).join(', ')}; ${page} ${k.id})_` : ` _(${page} ${k.id})_`}`;
// With a firstVersion: AGENT.md opens with it, the shape lists only its guards, and the rest go under Later: don't build
const phased = phaseParts(doc, guards, guardLine), shownGuards = phased.guards;
const shapeMd = shaped || guards.length ? [
  shaped ? '## The shape: what you may build, and the rules' : '## The rules', '',
  ...(shaped ? [`\`shape.json\` is the project as data: the **kinds** of things it has (\`is\` nests them), the **things** (one named thing \`of\` a kind), the **links** between them, and every decision, leaning, question and fact with what it's \`about\`. Name things in the code as they're named there. Something the build needs that isn't in it is a question for the owner (send it back), not a new kind to invent.`, ''] : []),
  ...(shownGuards.some((g) => g.k.kind === 'decision') ? [`**Guards${doc.firstVersion ? ' of the first version' : ''}: hold these, and test them.** Each is a rule the build must enforce; a test that fails is a bug, not a design change.`, '', list(shownGuards.filter((g) => g.k.kind === 'decision').map(guardLine)), ''] : []),
  ...(shownGuards.some((g) => g.k.kind === 'hypothesis') ? ['**To try:** rules still leaning. Build them so they can change, and report how they play.', '', list(shownGuards.filter((g) => g.k.kind === 'hypothesis').map(guardLine)), ''] : []),
  ...phased.later,
] : [];

// ── AGENT.md: start here ──
const back = wayBack(bible, !!site?.dir);
const scope = pageOf(doc.topics.find((t) => t.id === 'scope')?.page);
const overview = pageOf('index');
const order = scope?.knowledge?.find((k) => k.id === 'k-order');
const counts = doc.topics.reduce((c, t) => ({ ...c, [t.status]: (c[t.status] ?? 0) + 1 }), {} as Record<string, number>);
put('AGENT.md', [
  `# ${doc.title}: hand-off`, '',
  doc.pitch ?? '', '',
  `This folder is the finished design, generated from its design bible (${today}): ${counts.decided ?? 0} topics decided, ${counts.hypothesis ?? 0} leaning, ${counts.blank ?? 0} not started.`, '',
  ...phased.first,
  '## Which site it was made from', '',
  list([
    ...(surveyedAt ? [`Surveyed: the site at \`${surveyedAt}\`${survey?.committedAs ? ` (the tree surveyed as ${survey.commit}, committed as the baseline)` : ''}${survey?.date ? `, ${survey.date}` : ''}. The "found in the code" notes in \`briefs.md\` describe that code.`] : []),
    ...(now.commit ? [`At hand-off: the site at \`${now.commit}\`${now.dirty ? ' with uncommitted changes' : ''}${now.branch ? ` on ${now.branch}` : ''}. Diff it against your HEAD to see what changed since; \`stamp.json\` has the same.`]
      : [`At hand-off: no site commit could be read where this was made (${noCommit}). Go by the date above and the last intake below.`]),
    built?.commit ? `Last taken back in: the site at \`${built.commit}\` (${built.at}); applied so far: ${(built.applied ?? []).length ? (built.applied ?? []).join(' · ') : 'nothing yet'}.` : 'Nothing taken back in yet: no apply log so far.',
  ]), '',
  ...(Object.keys(built?.answered ?? {}).length ? ['## Answered: your questions', '', "Questions the build sent back, answered here (\`feedback.json\` ids). They stay closed; you can drop them from \`feedback.json\`.", '',
    list(Object.entries(built!.answered!).map(([id, a]) => `\`${id}\`: ${a}`)), ''] : []),
  '## Read in this order', '',
  `1. \`${bible}.pdf\`: the design, page by page (the overview first). Pictures and the decisions on them.`,
  '2. `briefs.md`: the same decisions as text, every topic in order, with the brief for whoever builds it: rules, file names, open questions.',
  ...(shaped ? ['3. `shape.json` and **The shape** below: what the project is made of and the rules to hold.'] : guards.length ? ['3. **The rules** below: what the build must hold.'] : []),
  ...(project ? [`${shaped || guards.length ? 4 : 3}. The web side below: tokens, components, behaviors and a working mockup, all reference.`] : []), '',
  ...shapeMd,
  '## How to work from it', '',
  decidedLine(!!doc.firstVersion),
  '- When two things disagree, the decision in `briefs.md` wins over a drawing; ask if it matters.',
  "- Never invent copy, links or URLs the briefs don't give: those come from the owner.",
  ...(overview?.agent?.rules ?? []).map((r) => `- ${r}`),   // this project's own, from the overview page's agent brief
  ...(order ? ['', '## The order of work', '', order.text, ...(order.why ? ['', `_Why: ${order.why}_`] : []), ...(scope?.agent?.rules?.length ? ['', list(scope.agent.rules)] : [])] : []), '',
  ...web,
  '## Sending things back', '',
  back.intro, '',
  ...(back.files ? [list([
    `\`apply.md\`: the apply log, newest last, one entry per step: \`## <date> — apply: <topic> — N raw → tokens\`, then what changed and what was left on purpose (and why). Write it as each step lands.`,
    `\`feedback.json\`: an array of \`{ "id": "short-slug", "topic": "<topic id from briefs.md>", "kind": "hypothesis" | "question" | "evidence", "text": "…", "why": "…" }\`. A **hypothesis** is a leaning from the build (try it, show it); a **question** is something you can't settle; **evidence** is a fact about what's now built. Same id again = an update. There's no "decision": those are the owner's.`,
  ]), ''] : []),
  'Topic ids: ' + doc.topics.map((t) => `\`${t.id}\``).join(', ') + '.', '',
  '## Files', '',
  list(['AGENT.md (this file)', ...made]), '',
].join('\n'));

// every file written: the new folder takes the old one's place; if that move fails, the old one goes back
if (existsSync(final)) renameSync(final, old);
try { renameSync(out, final); } catch (e) { if (existsSync(old)) renameSync(old, final); throw e; }
swapped = true;
rmSync(old, { recursive: true, force: true });

console.log(`${final}/\n${list(['AGENT.md', ...made])}`);
if (noCommit) console.log(`site commit: ${noCommit}, so stamp.json has none (siteAtHandoff: null)`);
