// Parts of the hand-off's AGENT.md that depend on what the bible says, pure so they're tested (bible-handoff.tsx writes them).
import type { Bible, Kind, Knowledge, Thing } from '../lib/design/types';

export type Guard = { page: string; k: Pick<Knowledge, 'id' | 'text' | 'about' | 'guard' | 'phase'> & { kind: string } };
const list = (xs: string[]) => xs.map((x) => `- ${x}`).join('\n');
// Later only when marked so: a guard, kind or thing with no phase counts as the first version's, so a missed mark never drops a rule
const later = (x: { phase?: string }) => x.phase === 'later';

// With bible.json firstVersion: what the first version builds (AGENT.md opens with it), the guards to list under the shape
// (only the first version's), and the Later section (the rest: designed, not to be built). Without one: every guard, no sections.
export function phaseParts(doc: Pick<Bible, 'firstVersion' | 'kinds' | 'things'>, guards: Guard[], guardLine: (g: Guard) => string) {
  if (!doc.firstVersion) return { first: [] as string[], guards, later: [] as string[] };
  const shape: (Kind | Thing)[] = [...(doc.kinds ?? []), ...(doc.things ?? [])];
  const nowKinds = shape.filter((k) => !later(k)), laterKinds = shape.filter(later), laterGuards = guards.filter((g) => later(g.k));
  const first = [
    '## The first version: build this', '',
    doc.firstVersion, '',
    'Build only this. Everything under **Later: don\'t build** below is designed, but not to be built yet: leave it out, and don\'t prepare for it beyond what the first version needs.', '',
    ...(nowKinds.length ? [`What it's made of (in \`shape.json\`): ${nowKinds.map((k) => k.title).join(', ')}.`, ''] : []),
  ];
  const laterMd = laterKinds.length || laterGuards.length ? [
    "## Later: don't build", '',
    'Designed, decided or leaning, and kept for a later version. Not part of the first version: no code, tables or tests for these yet.', '',
    ...(laterKinds.length ? [`**Kinds and things:** ${laterKinds.map((k) => k.title).join(', ')}.`, ''] : []),
    ...(laterGuards.length ? ['**Their guards:**', '', list(laterGuards.map(guardLine)), ''] : []),
  ] : [];
  return { first, guards: guards.filter((g) => !later(g.k)), later: laterMd };
}

// How to work's first line: with a first version, a decision under Later waits, decided or not
export const decidedLine = (phased: boolean) =>
  `- Decided means decided: build it as written${phased ? ", unless it's under **Later: don't build**" : ''}. A leaning is a proposal to try and show, not to settle alone. Open questions go back to the person who owns the design.`;

// Where the build sends its questions and leanings: the site's .alchemy/<bible>/ when the bible names its repo, else Ada on the board
export function wayBack(bible: string, hasSite: boolean): { intro: string; files: boolean } {
  if (!hasSite) return {
    intro: `Building makes design decisions too: a tuning number, a rule that doesn't fit, a conflict between two pages. Don't settle them in the code, and don't write them to \`.alchemy/\`: this bible names no repo, so nothing reads it. Send each one to Ada on the board (\`/board\`, a message with \`kind: question\`), with the topic id from \`briefs.md\`, and work on something else while you wait.`,
    files: false,
  };
  return {
    intro: `Building makes design decisions too: a tuning number, a layout that doesn't fit, a conflict between two pages. Don't settle them in the code; write them where the design workspace reads them: \`.alchemy/${bible}/\` at the root of the site's repo. The workspace takes them in (\`bible:intake\`), and the next hand-off and survey start from what was built.`,
    files: true,
  };
}
