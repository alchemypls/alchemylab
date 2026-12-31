// `npm run terms:scan -- <bible> [--drop]`: the stored terms that copy a Shape word (lib/design/terms.ts shapeCopies).
// The Shape's kinds and things are terms already, read straight from the Shape (title, icon, summary), so a copy in
// bible.json only hides the Shape's own words. Lists them; with --drop, removes them from bible.json (validated), except
// one a page draws by its own id (a bound word or icon), which would go blank: rebind that page to the Shape word first.
// Other words are added by hand in the Legend box. Relative imports only (runs via jiti).
import { readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { dropTerms, shapeCopies } from '../lib/design/terms';
import { validateBible } from '../lib/design/validate';
import type { Bible, DesignPage } from '../lib/design/types';

const args = process.argv.slice(2);
const bibleId = args.find((a) => !a.startsWith('--'));
if (!bibleId) { console.error('usage: npm run terms:scan -- <bible> [--drop]'); process.exit(2); }

const dir = path.join('design', bibleId);
const bibleFile = path.join(dir, 'bible.json');
const bible = JSON.parse(readFileSync(bibleFile, 'utf8')) as Bible;
const pages = readdirSync(path.join(dir, 'pages')).filter((f) => f.endsWith('.json'))
  .map((f) => ({ id: f.slice(0, -5), page: JSON.parse(readFileSync(path.join(dir, 'pages', f), 'utf8')) as DesignPage }));
const copies = shapeCopies(bible, pages);

if (!copies.length) { console.log('No copies: every stored term is a word the Shape doesn\'t have.'); process.exit(0); }
for (const c of copies) console.log(`${c.term.word.padEnd(28)} copies ${c.of}${c.term.plain ? '  (has plain words of its own)' : ''}${c.drawnBy.length ? `  drawn by id on ${c.drawnBy.join(', ')}` : ''}`);
console.log(`\n${copies.length} stored term${copies.length === 1 ? '' : 's'} copy a Shape word.`);

if (args.includes('--drop')) {
  const go = copies.filter((c) => !c.drawnBy.length);
  const next = dropTerms(bible, go.map((c) => c.term.id));
  const { errors } = validateBible(next);
  if (errors.length) { console.error(`Not dropped: ${errors.join('; ')}`); process.exit(1); }
  writeFileSync(bibleFile, JSON.stringify(next, null, 2) + '\n');
  console.log(`Dropped ${go.length} from ${bibleFile}: the Shape's own words show in their place.`);
  const kept = copies.filter((c) => c.drawnBy.length);
  if (kept.length) console.log(`Kept ${kept.length}: a page draws ${kept.length === 1 ? 'it' : 'them'} by id. Bind ${kept.length === 1 ? 'it' : 'them'} to the Shape word's id, then run again.`);
} else console.log('Run with --drop to remove them.');
