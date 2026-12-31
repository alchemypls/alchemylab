// Which pages bible:export prints, and (handing off) what's cut from them. Pure, so it's tested without Chrome.
import { linkTarget, type Bible, type DesignPage } from '../lib/design/types';

// Order: the index, the shape (kinds, links) and its guards when the script drew them, then pages in topic order, then the
// Glossary (any page whose text is bound to the bible's terms), then (not handing off) any page no topic names. A guards.json the script didn't draw (no drawnBy) is never handed off, even
// when a topic names it as its page: it's the user's own, and the plain export prints it with the rest.
export function exportOrder(doc: Bible, files: string[], read: (id: string) => DesignPage, handoff: boolean): string[] {
  const drew = files.includes('guards') && read('guards').drawnBy === 'ai';
  const topicPages = ['index', 'shape', ...(drew ? ['guards'] : []), ...doc.topics.map((t) => t.page).filter((p): p is string => !!p && (drew || !handoff || p !== 'guards'))];
  const glossary = files.filter((f) => (drew || !handoff || f !== 'guards')   // the user's own guards.json stays out, bound terms or not
    && (read(f).elements ?? []).some((e) => !!(e as { bind?: { term?: string } }).bind?.term));
  return Array.from(new Set([...topicPages, ...glossary, ...(handoff ? [] : files)])).filter((p) => files.includes(p));
}

// Handing off: a link to a page that isn't in it goes, and so does the rest of its group (a list of as-is links, its heading).
// A link is read as the canvas reads it: one naming a topic opens that topic's page (linkTarget).
export function trimLinks(page: DesignPage, doc: Bible, leftOut: Set<string>): DesignPage {
  if (!page.elements) return page;
  const dead = (e: { link?: string }) => { const to = linkTarget(e.link, doc); return !!to && leftOut.has(to); };
  const groups = new Set(page.elements.filter((e) => dead(e as { link?: string }) && (e as { group?: string }).group).map((e) => (e as { group?: string }).group));
  return { ...page, elements: page.elements.filter((e) => !dead(e as { link?: string }) && !groups.has((e as { group?: string }).group)) };
}
