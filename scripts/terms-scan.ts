// `npm run terms:scan -- <bible> [--file] [--min N]`: the words the bible's pages keep using that aren't terms yet
// (lib/design/terms.ts findCandidates): words and two-word phrases on N+ pages (default 3), and the Shape's kinds and
// things, from vector and block pages. Navigation links and bound text (the Shape, the Guards, the Glossary: the bible's
// own words; a block page's knowledge and topics blocks) don't count.
// Lists them; with --file, files them in bible.json as new terms (validated), for the Legend box on Ideation to keep or
// dismiss. Dismissed words (notTerms) never come back. Relative imports only (runs via jiti).
import { readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { fileCandidates, findCandidates, pageTexts } from '../lib/design/terms';
import { validateBible } from '../lib/design/validate';
import type { KnowledgeIndex } from '../lib/design/bind';
import type { Bible, DesignPage } from '../lib/design/types';

const args = process.argv.slice(2);
const bibleId = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--min');
const minAt = args.indexOf('--min');
const min = minAt >= 0 ? Number(args[minAt + 1]) : 3;
if (!bibleId || !(min >= 1)) { console.error('usage: npm run terms:scan -- <bible> [--file] [--min N]'); process.exit(2); }

const dir = path.join('design', bibleId);
const bibleFile = path.join(dir, 'bible.json');
const bible = JSON.parse(readFileSync(bibleFile, 'utf8')) as Bible;
const pages = readdirSync(path.join(dir, 'pages')).filter((f) => f.endsWith('.json'))
  .map((f) => ({ id: f.slice(0, -5), page: JSON.parse(readFileSync(path.join(dir, 'pages', f), 'utf8')) as DesignPage }));
const knowledge: KnowledgeIndex = Object.fromEntries(pages.map((p) => [p.id, p.page.knowledge ?? []]));
const cands = findCandidates(pages.map((p) => ({ id: p.id, texts: pageTexts(p.page, bible, knowledge, { skipLinks: true, skipBound: true }) })), bible, min);

if (!cands.length) { console.log('No new words: every word on several pages is a term or was dismissed.'); process.exit(0); }
for (const c of cands) console.log(`${c.from === 'shape' ? '◆' : ' '} ${c.word.padEnd(28)} ${String(c.pages.length).padStart(2)} pages${c.icon ? `  icon ${c.icon}` : ''}`);
console.log(`\n${cands.length} new word${cands.length === 1 ? '' : 's'} (◆ = a kind or thing in the Shape).`);

if (args.includes('--file')) {
  const next = fileCandidates(bible, cands);
  const { errors } = validateBible(next);
  if (errors.length) { console.error(`Not filed: ${errors.join('; ')}`); process.exit(1); }
  writeFileSync(bibleFile, JSON.stringify(next, null, 2) + '\n');
  console.log(`Filed in ${bibleFile} as new terms: keep or dismiss them in the Legend box on Ideation.`);
} else console.log('Run with --file to file them as new terms.');
