// @vitest-environment jsdom
// Preview = output (bible alchemy-lab, k-preview-output; risk: the preview drifts from the export). The Web canvas
// previews a component with RecipeView (React elements, its CSS scoped to the project); the export writes it with
// recipeToMarkup and plain CSS. Two code paths, one promise: what the preview shows is what ships. This renders
// both from the same recipe and use, and compares them as DOM trees, so a field only one path reads fails here.

import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LIBRARY, recipeToCss, recipeToMarkup, rootClass, type OptionPicks, type PropValues, type Recipe } from '@/lib/library';
import { getActivePlacements, componentOf, isGroup, pageSections, projectTheme, type ProjectData } from '@/lib/project';
import { generatePageHTML, generatePageTSX } from '@/lib/generator/page';
import { PageAnchors, RecipeView } from '@/workbench/ui/RecipeView';

const flat = (s: string) => s.replace(/^[ \t]+/gm, '');
const NO_SLOT = () => '';   // as the Web canvas fills slots
type Node = { tag: string; attrs: Record<string, string>; text: string; kids: Node[] };

// An element as data: tag, attributes, its own text (trimmed, joined), children. A slot's inside is the canvas's own
// business (the export leaves a comment), so it's dropped on both sides.
function tree(el: Element): Node {
  const attrs = Object.fromEntries(Array.from(el.attributes).map((a) => [a.name, a.value]));
  const slot = Object.keys(attrs).length > 0 && el.matches('[class*="__"]') && el.childNodes.length > 0 && Array.from(el.childNodes).every((n) => n.nodeType === 8 || (n as Element).tagName === 'SPAN' && !(n as Element).className);
  const text = Array.from(el.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent!.trim()).filter(Boolean).join(' ');
  return { tag: el.tagName.toLowerCase(), attrs, text, kids: slot ? [] : Array.from(el.children).map(tree) };
}
const parse = (html: string) => {
  const d = document.createElement('div');
  d.innerHTML = html;
  return Array.from(d.children).map(tree);
};
// As the Web canvas renders it: the page's section anchors from its PageAnchors provider
const preview = (r: Recipe, props?: PropValues, options?: OptionPicks, here?: string, anchors?: Record<string, string>) =>
  parse(renderToStaticMarkup(createElement(PageAnchors.Provider, { value: anchors }, createElement(RecipeView, { recipe: r, props, options, here, slotContent: NO_SLOT }))));
const exported = (r: Recipe, props?: PropValues, options?: OptionPicks, here?: string, anchors?: Record<string, string>) =>
  parse(recipeToMarkup(r, props, options, '', true, here, anchors));

// Every way to use a recipe the test can name without guessing: as it comes, and each option of each axis
const uses = (r: Recipe): [string, OptionPicks | undefined][] =>
  [['as it comes', undefined], ...(r.variants ?? []).flatMap((v) => Object.keys(v.options).map((o): [string, OptionPicks] => [`${v.name}=${o}`, { [v.name]: o }]))];

// projects/ isn't committed: where star-survey is missing (CI) only the library is checked
const SS = 'projects/star-survey.json';
const project = (existsSync(SS) ? JSON.parse(readFileSync(SS, 'utf8')) : { pages: [], layouts: {}, components: {} }) as ProjectData & { components: NonNullable<ProjectData['components']> };
const recipes = [...LIBRARY.map((r) => ['library', r] as const), ...Object.values(project.components).map((c) => ['star-survey', c.recipe] as const)];

describe('preview = export: markup', () => {
  for (const [from, r] of recipes) {
    it(`${from} ${r.name}: every option`, () => {
      for (const [use, picks] of uses(r)) expect([use, preview(r, undefined, picks)]).toEqual([use, exported(r, undefined, picks)]);
    });
  }

  // The real uses: each block of each page, with its props, options, the page it's on and its in-place sections
  for (const page of project.pages) {
    it(`star-survey ${page.path}: every block as placed`, () => {
      const layout = project.layouts[page.path];
      const sections = pageSections(project, page), anchors = Object.fromEntries(sections.map((s) => [s.path, `#${s.id}`]));
      const html = generatePageHTML(page, layout, project.components, projectTheme(project), project.meta, sections);
      for (const p of layout ? getActivePlacements(layout) : []) {
        const c = componentOf(project.components, p);
        if (isGroup(p) || !c) continue;
        const out = flat(recipeToMarkup(c.recipe, p.props, p.options, '', true, page.path, anchors));
        expect(flat(html), `${p.id}: the export writes what recipeToMarkup makes`).toContain(out);   // pinned and grouped blocks are indented deeper
        expect([p.id, preview(c.recipe, p.props, p.options, page.path, anchors)]).toEqual([p.id, exported(c.recipe, p.props, p.options, page.path, anchors)]);
      }
    });
  }
});

describe('preview = export: CSS', () => {
  const scope = '.al-theme-x';
  for (const [from, r] of recipes) {
    it(`${from} ${r.name}`, () => {
      const scoped = recipeToCss(r, scope), plain = recipeToCss(r);
      expect(scoped.split(`${scope} `).join('')).toBe(plain);   // the same rules, only scoped
      // …and every selector is scoped: an unscoped one would style the whole workbench, or another project's copy
      const selectors = scoped.split('\n').filter((l) => /\{\s*$/.test(l) && !/^\s*@/.test(l)).flatMap((l) => l.replace(/\{\s*$/, '').split(','));
      const loose = selectors.map((s) => s.trim()).filter((s) => s.includes(`.${rootClass(r)}`) && !s.startsWith(scope));
      expect(loose).toEqual([]);
    });
  }

  it('the page ships the CSS of every component it places', () => {
    for (const page of project.pages) {
      const layout = project.layouts[page.path];
      const tsx = generatePageTSX(page, layout, project.components, projectTheme(project), project.meta, pageSections(project, page));
      for (const p of layout ? getActivePlacements(layout) : []) {
        const c = componentOf(project.components, p);
        if (c) expect(tsx, `${page.path} ${p.id}`).toContain(recipeToCss(c.recipe).split('\n').slice(1, 3).join('\n'));
      }
    }
  });
});
