// Design bible — files on disk (design/<bible>/), shared by the agent and the workbench.
//
//   design/<bible>/bible.json        — Bible: template + topic skeleton (status per topic)
//   design/<bible>/pages/<page>.json — DesignPage: knowledge layer + semantic blocks. "index" is the bible's one-pager
//   design/<bible>/assets/*          — images referenced by image blocks
//   design/<bible>/log.md            — per-session handoff (agent-written; not rendered)
//   design/<bible>/.render.json      — fit report written back by the canvas: does each page fit the artboard?
//
// Hand edits go through lib/design/ops.ts; every write (canvas or API) is checked by lib/design/validate.ts,
// and `npm run design:check` runs the same checks from the CLI.
//
// Pages hold MEANING (knowledge) and PRESENTATION separately. Presentation is either blocks (no x/y; the renderer
// lays them out on a 12-column grid inside the fixed artboard) or vector elements (lib/design/vector.ts).

import type { VElement } from './vector';
import type { VLayer } from './layers';

export const ARTBOARD = { width: 1920, height: 1080 } as const;
export const GRID_COLUMNS = 12;
export const SLUG = /^[a-z0-9][a-z0-9-]*$/;
export const BIBLE_TEMPLATES = ['web', 'game', 'brand', 'backend', 'software'] as const;

export type TopicStatus = 'blank' | 'hypothesis' | 'decided';

export interface Topic {
  id:      string;      // slug; also the page id once the topic gets a page
  group:   string;      // e.g. "Vision", "Play" — groups render in first-seen order
  title:   string;
  status:  TopicStatus;
  summary: string;      // one or two lines — the skeleton answer
  page?:   string;      // page id once a topic session has built it
  icon?:   string;      // vault asset id: the topic's icon, on every page that shows the topic (its page's corner, the Shape page's column)
  stage?:  number;      // its place in the data's flow, 1 first: the Shape page's column for its kinds and things (topics with one stage share it)
}

// The project's shape, filled by the design conversation (the template seeds it, topic sessions grow it):
// kinds = the taxonomy (what sorts of things exist, `is` nests them), things = the instances (one named thing of a
// kind: the dragon, the iron sword), links = the ontology (how they relate; either end a kind or a thing).
// The test while asking: could there be two of it? Yes → a kind. Only ever one → a thing.
// Knowledge entries point at kinds with `about` (the knowledge graph); `guard` marks the ones an agent must hold
// as an invariant (the guardrails). The hand-off compiles all of it for agents.
export interface Kind {
  id:       string;      // slug
  title:    string;
  is?:      string;      // parent kind id: a boss is a mob
  topic?:   string;      // the topic that defines it
  status:   TopicStatus;
  summary:  string;      // one line: what it is
  has?:     string[];    // its properties, in words: "armor: extra hits taken first"
  states?:  string[];    // the states it can be in
  icon?:    string;      // vault asset id: one word, one picture, wherever the kind shows (its Shape box, the pages about it)
  stage?:   number;      // only where it differs from its topic's: its own Shape column (its things and subkinds follow it)
  phase?:   Phase;       // in a bible with firstVersion: built in the first version, or later (the hand-off's AGENT.md splits them)
}

export interface Thing {
  id:       string;      // slug, unique across kinds and things
  title:    string;
  of:       string;      // the kind it is one of
  topic?:   string;
  status:   TopicStatus;
  summary:  string;
  has?:     string[];    // its own values: "3 goblins", "+1 damage"
  states?:  string[];
  icon?:    string;      // vault asset id; unset: its kind's icon
  stage?:   number;      // only where it differs from its kind's or topic's (see Kind)
  phase?:   Phase;       // as on a Kind
}

// What a bible's first version builds (bible.json firstVersion) and what waits: on kinds, things and knowledge
export const PHASES = ['first', 'later'] as const;
export type Phase = (typeof PHASES)[number];

export interface Link {
  id?:     string;       // slug: what page text binds to (bind.ts)
  from:    string;       // kind or thing id
  rel:     string;       // a verb phrase: "opens", "carries", "drops into"
  to:      string;       // kind or thing id
  status:  TopicStatus;
  note?:   string;
}

export interface Bible {
  title:    string;
  template: (typeof BIBLE_TEMPLATES)[number];
  source?:  string;     // web bibles from site-survey: the surveyed codebase's path
  accent?:  string;     // the project's color on the header picker (the workspace project: lib/workspace.ts)
  archived?: boolean;   // hidden from the project picker; files kept
  pitch:    string;
  created:  string;     // ISO date
  topics:   Topic[];
  kinds?:   Kind[];     // the shape: taxonomy
  things?:  Thing[];    // the shape: instances
  links?:   Link[];     // the shape: ontology
  terms?:   Term[];     // the term kit: each page's legend and the Glossary (lib/design/terms.ts)
  notTerms?: string[];  // words dismissed from the legend: never suggested again (as terms.ts keys them)
  firstVersion?: string; // what the first version builds, one paragraph: AGENT.md opens with it, and lists only its guards and kinds
}

// A term: a word the pages keep using, with its picture and one line in plain words. bible.json keeps only words the
// Shape doesn't have (jargon, acronyms, added by hand); the Shape's kinds and things are terms too, read straight from
// it (title, icon, summary), never copied. Each page's legend shows the terms its words use (termsOnPage).
export interface Term {
  id:     string;       // slug
  word:   string;       // as the legend and the Glossary show it
  plain:  string;       // one line in plain words ('' until written)
  icon?:  string;       // vault asset id; unset: a badge with its first letters
  also?:  string[];     // other spellings that count as this term on a page ("tables", "run id")
  caps?:  boolean;      // counts only written in capitals (a label: DECIDED), for an everyday word like "open"
  group?: string;       // the Glossary's heading for it
  page?:  string;       // the page or topic that explains it
  state?: 'new';        // found by an older scan, not kept yet; unset = kept
  from?:  'shape';      // never stored: a Shape word shown as a term (terms.ts shapeTerms), edited on the Shape
}

// Where an element's `link` goes: a topic's id opens that topic's page, and goes nowhere until it has one; any other
// id is a page. Without a bible (a vault sheet) a link is taken as it is
export function linkTarget(link: string | undefined, bible: Bible | null | undefined): string | undefined {
  if (!link) return undefined;
  const topic = bible?.topics.find((t) => t.id === link);
  return topic ? topic.page : link;
}

export type KnowledgeKind = 'decision' | 'hypothesis' | 'question' | 'evidence';

export interface Knowledge {
  id:    string;
  kind:  KnowledgeKind;
  text:  string;
  why?:  string;        // rationale / what would change it
  about?: string[];     // kind or thing ids it concerns (bible.kinds, bible.things)
  guard?: boolean;      // an invariant the build must enforce and test: a decision = hard rule, a hypothesis = try it
  phase?: Phase;        // a guard in a bible with firstVersion: built in the first version, or later
}

// Agent-facing recipe: what an agent working on this part of the project must know and obey
export interface AgentBrief {
  brief:  string;
  rules?: string[];
  open?:  string[];
}

interface BlockBase {
  id:     string;
  span?:  number;       // grid columns, 1–12 (default 12)
  rows?:  number;       // grid rows to span (default 1) — for a tall side column
  title?: string;
}

export type Block = BlockBase & (
  | { type: 'text';      body: string }                                     // blank line = new paragraph
  | { type: 'bullets';   items: string[] }
  | { type: 'callout';   text: string; tone?: 'pillar' | 'note' | 'risk' }
  | { type: 'cards';     items: { title: string; body: string }[] }         // pillars, options, characters…
  | { type: 'flow';      steps: string[]; loop?: boolean }                  // core loop, a pipeline, a beat sheet
  | { type: 'stats';     items: { label: string; value: string }[] }
  | { type: 'knowledge'; kinds?: KnowledgeKind[]; ids?: string[] }          // renders entries from page.knowledge
  | { type: 'topics';    groups?: string[]; compact?: boolean }             // the bible skeleton (index page); compact = titles only, summary on hover
  | { type: 'links';     items: { page: string; label: string; note?: string }[] }
  | { type: 'image';     src: string; caption?: string; fit?: 'cover' | 'contain'; height?: number }  // src: file in assets/
);

export type BlockType = Block['type'];

export interface DesignPage {
  title:      string;
  kicker?:    string;   // small label above the title (e.g. topic group)
  topic?:     string;   // topic id this page expands
  updated?:   string;
  knowledge?: Knowledge[];
  agent?:     AgentBrief;
  blocks:     Block[];  // [] on a vector page
  elements?:  VElement[];  // present = vector page: renders full-bleed as SVG, blocks ignored (lib/design/vector.ts)
  background?: string;  // vector page only; default paper
  size?:      { width: number; height: number };  // vector page only; default ARTBOARD. Large for big maps
  grid?:      { cell?: number; flat?: boolean };  // vector page only; placement grid new floor zones land on. Default 32px, isometric
  layers?:    VLayer[];  // vector page only; named layers, bottom to top (lib/design/layers.ts). Default one layer
  legendHide?: string[];  // term ids (Bible.terms) this page's Legend leaves out: hidden here, still terms everywhere else
  drawnBy?:   'ai';      // drawn by a script (shape:draw) that marks its elements `by: "ai"`: on this page only marked ones are its own
}

// A vector page can be larger than the standard artboard. Block pages are always the artboard.
export const pageSize = (p?: Pick<DesignPage, 'size' | 'elements'> | null): { width: number; height: number } =>
  (p?.elements && p.size) || ARTBOARD;

export interface BibleSummary {
  id:    string;
  title: string;
  pages: { id: string; title: string }[];
  template?: Bible['template'];
  accent?:   string;
  archived?: boolean;
  source?:   string;
}

export interface FitReport {
  fits:        boolean;
  overflowPx:  number;
  overflowing: string[];  // block ids that cross the bottom edge
  hash:        string;    // pageHash() of the page that was measured
  inputs?:     string;    // fitInputs() of what else it measured: bound words, placed assets (vector pages)
  at:          string;
}
