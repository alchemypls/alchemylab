// `npm run terms:scan -- <bible> [--file]`: the Shape's kinds and things that aren't terms yet (lib/design/terms.ts
// findCandidates), each with the pages that use it (vector and block pages; navigation links and bound text don't count).
// Other words are added by hand in the Legend box.
// Lists them; with --file, files them in bible.json as new terms (validated), for the Legend box on Ideation to keep or
// dismiss. Dismissed words (notTerms) never come back. Relative imports only (runs via jiti).
import { readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { fileCandidates, findCandidates, pageTexts } from '../lib/design/terms';
import { validateBible } from '../lib/design/validate';
import type { KnowledgeIndex } from '../lib/design/bind';
import type { Bible, DesignPage } from '../lib/design/types';

const args = process.argv.slice(2);
const bibleId = args.find((a) => !a.startsWith('--'));
if (!bibleId) { console.error('usage: npm run terms:scan -- <bible> [--file]'); process.exit(2); }

const dir = path.join('design', bibleId);
const bibleFile = path.join(dir, 'bible.json');
const bible = JSON.parse(readFileSync(bibleFile, 'utf8')) as Bible;
const pages = readdirSync(path.join(dir, 'pages')).filter((f) => f.endsWith('.json'))
  .map((f) => ({ id: f.slice(0, -5), page: JSON.parse(readFileSync(path.join(dir, 'pages', f), 'utf8')) as DesignPage }));
const knowledge: KnowledgeIndex = Object.fromEntries(pages.map((p) => [p.id, p.page.knowledge ?? []]));
const cands = findCandidates(pages.map((p) => ({ id: p.id, texts: pageTexts(p.page, bible, knowledge, { skipLinks: true, skipBound: true }) })), bible);

if (!cands.length) { console.log('No new words: every kind and thing in the Shape is a term or was dismissed.'); process.exit(0); }
for (const c of cands) console.log(`${c.word.padEnd(28)} ${String(c.pages.length).padStart(2)} pages${c.icon ? `  icon ${c.icon}` : ''}`);
console.log(`\n${cands.length} new word${cands.length === 1 ? '' : 's'} from the Shape.`);

if (args.includes('--file')) {
  const next = fileCandidates(bible, cands);
  const { errors } = validateBible(next);
  if (errors.length) { console.error(`Not filed: ${errors.join('; ')}`); process.exit(1); }
  writeFileSync(bibleFile, JSON.stringify(next, null, 2) + '\n');
  console.log(`Filed in ${bibleFile} as new terms: keep or dismiss them in the Legend box on Ideation.`);
} else console.log('Run with --file to file them as new terms.');
