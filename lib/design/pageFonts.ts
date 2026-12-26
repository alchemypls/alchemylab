// The font stacks design pages are drawn in. The faces are lib/design/page-fonts.css (loaded by the app, inlined by
// bible:export, read by design:check to measure text), so every machine wraps a page's text the same. The fallbacks
// after the first family cover what it lacks: Inter has the arrows and symbols Gelasio doesn't, JetBrains Mono the box
// drawing Inter doesn't. The names are the app's own, so a web project's "Inter" never resolves to these (its export
// wouldn't have them). Pure, no imports: the client, scripts and design:check all read it.

export const PAGE_FAMILIES = {
  sans:  ['Alchemy Inter', 'Alchemy JetBrains Mono'],
  serif: ['Alchemy Gelasio', 'Alchemy Inter'],
  mono:  ['Alchemy JetBrains Mono', 'Alchemy Inter'],
} as const;

export type PageFont = keyof typeof PAGE_FAMILIES;

const stack = (f: PageFont, generic: string) => [...PAGE_FAMILIES[f].map((n) => `"${n}"`), generic].join(', ');
export const PAGE_FONT: Record<PageFont, string> = { sans: stack('sans', 'sans-serif'), serif: stack('serif', 'serif'), mono: stack('mono', 'monospace') };
