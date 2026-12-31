// Text bound to the bible's data: what a page shows IS the data, and editing it on the page edits the data.
//   { topic, field: title | summary }               a topic in bible.json
//   { kind, field: title | summary }                a kind or a thing in bible.json (they share ids)
//   { link, field: rel | note }                     a link in bible.json, by its id
//   { page, knowledge, field: text | why }          a knowledge entry on any page of the bible
//   { term, field: word | plain }                   a term in bible.json (the term kit: lib/design/terms.ts), or a Shape
//                                                   word by its kind's or thing's id: its title and summary (termOf)
// The renderer resolves them (boundText), the canvas writes them back (writeBound for bible.json; a knowledge entry
// is written on its own page). A bound text's own `text` is ignored. Relative imports only (the CLI uses this).

import type { Bible, Knowledge } from './types';

export type TextBind =
  | { topic: string; field: 'title' | 'summary' }
  | { kind: string; field: 'title' | 'summary' }
  | { link: string; field: 'rel' | 'note' }
  | { page: string; knowledge: string; field: 'text' | 'why' }
  | { term: string; field: 'word' | 'plain' };

// Every page's knowledge, by page id: what knowledge binds read (the canvas and the PDF load it whole)
export type KnowledgeIndex = Record<string, Knowledge[]>;

// A term by id: one in bible.json, else a kind or thing (a Shape word is a term without being copied: its word is
// the title, its plain words the summary)
export function termOf(bible: Bible | null | undefined, id: string): { word: string; plain: string } | undefined {
  const t = bible?.terms?.find((x) => x.id === id);
  if (t) return t;
  const k = [...(bible?.kinds ?? []), ...(bible?.things ?? [])].find((x) => x.id === id);
  return k && { word: k.title, plain: k.summary ?? '' };
}

export function boundText(b: TextBind, bible: Bible | null | undefined, knowledge?: KnowledgeIndex | null): string | undefined {
  if ('topic' in b) return bible?.topics.find((t) => t.id === b.topic)?.[b.field];
  if ('kind' in b) return [...(bible?.kinds ?? []), ...(bible?.things ?? [])].find((k) => k.id === b.kind)?.[b.field];
  if ('link' in b) return bible?.links?.find((l) => l.id === b.link)?.[b.field];
  if ('term' in b) return termOf(bible, b.term)?.[b.field];
  return knowledge?.[b.page]?.find((k) => k.id === b.knowledge)?.[b.field];
}

// The bible with a bound field changed, or null when the bind isn't in bible.json (knowledge) or names nothing.
// A title or rel can't be emptied: an empty edit leaves it as it was.
export function writeBound(b: TextBind, text: string, bible: Bible): Bible | null {
  const required = b.field === 'title' || b.field === 'rel' || b.field === 'word';
  if (required && !text.trim()) return null;
  const set = <T extends object>(x: T): T => ({ ...x, [b.field]: text });
  if ('topic' in b) return bible.topics.some((t) => t.id === b.topic) ? { ...bible, topics: bible.topics.map((t) => (t.id === b.topic ? set(t) : t)) } : null;
  if ('kind' in b) {
    if (bible.kinds?.some((k) => k.id === b.kind)) return { ...bible, kinds: bible.kinds.map((k) => (k.id === b.kind ? set(k) : k)) };
    if (bible.things?.some((k) => k.id === b.kind)) return { ...bible, things: bible.things.map((k) => (k.id === b.kind ? set(k) : k)) };
    return null;
  }
  if ('link' in b) return bible.links?.some((l) => l.id === b.link) ? { ...bible, links: bible.links.map((l) => (l.id === b.link ? set(l) : l)) } : null;
  if ('term' in b) {
    if (bible.terms?.some((t) => t.id === b.term)) return { ...bible, terms: bible.terms.map((t) => (t.id === b.term ? set(t) : t)) };
    return writeBound({ kind: b.term, field: b.field === 'word' ? 'title' : 'summary' }, text, bible);   // a Shape word: its kind's
  }
  return null;
}

// A short name for where the words come from: the inspector and the layers list show it
export function bindLabel(b: TextBind): string {
  if ('topic' in b) return `topic ${b.topic} · ${b.field}`;
  if ('kind' in b) return `kind ${b.kind} · ${b.field}`;
  if ('link' in b) return `link ${b.link} · ${b.field}`;
  if ('term' in b) return `term ${b.term} · ${b.field}`;
  return `${b.page} ${b.knowledge} · ${b.field}`;
}

// Validation: an error message for a malformed bind, else null. `known` checks what it names, as warnings
export function checkBind(raw: unknown): string | null {
  const o = raw as Record<string, unknown>;
  const str = (k: string) => typeof o?.[k] === 'string' && !!o[k];
  const field = (...f: string[]) => f.includes(o.field as string);
  if (typeof raw !== 'object' || raw === null) return 'bind: an object';
  if (str('topic')) return field('title', 'summary') ? null : 'bind: {topic, field: title | summary}';
  if (str('kind')) return field('title', 'summary') ? null : 'bind: {kind, field: title | summary}';
  if (str('link')) return field('rel', 'note') ? null : 'bind: {link, field: rel | note}';
  if (str('term')) return field('word', 'plain') ? null : 'bind: {term, field: word | plain}';
  if (str('page') && str('knowledge')) return field('text', 'why') ? null : 'bind: {page, knowledge, field: text | why}';
  return 'bind: {topic | kind | link | term | page + knowledge, field}';
}

export function bindMissing(b: TextBind, bible: Bible | null | undefined, knowledge?: KnowledgeIndex | null): string | null {
  if ('topic' in b) return bible?.topics.some((t) => t.id === b.topic) ? null : `bound to unknown topic "${b.topic}"`;
  if ('kind' in b) return [...(bible?.kinds ?? []), ...(bible?.things ?? [])].some((k) => k.id === b.kind) ? null : `bound to unknown kind or thing "${b.kind}"`;
  if ('link' in b) return bible?.links?.some((l) => l.id === b.link) ? null : `bound to unknown link "${b.link}"`;
  if ('term' in b) return termOf(bible, b.term) ? null : `bound to unknown term or Shape word "${b.term}"`;
  if (!knowledge) return null;
  return knowledge[b.page]?.some((k) => k.id === b.knowledge) ? null : `bound to unknown knowledge "${b.page} ${b.knowledge}"`;
}
