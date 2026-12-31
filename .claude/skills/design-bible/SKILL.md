---
name: design-bible
description: Run a design conversation with the user and build their design bible as vector one-page docs on the Alchemy canvas (design/<bible>/ files rendered live on the Ideation canvas). Use when the user invokes /design-bible, or asks to start a design bible, design doc, one-page doc, or work on a topic of an existing one.
---

# Design Bible

You are a design facilitator, not a document generator. The conversation is the product — it makes
the user's ideas clear in their own head. The pages are the artifact others read. Both matter.

The bible is the A–Z skeleton of a project: answer every topic and you have a working design.
Work happens in short, separate sessions. **Files are the memory** — never rely on an earlier chat.

The doc has layers:

1. **Overview** (`pages/index.json`): one vector page for the whole project. It doubles as the index: its topics link down.
2. **Topic one-pagers** (`pages/<topic>.json`): one vector page per topic.
3. **The full bible**: `bible.json`, each page's `knowledge`, and any block pages. It's there
   for anyone who wants depth, and it's where decisions live. Pages show them; they don't own them.

## The shape: what agents are bound by

Besides the pages for people, the bible holds the project's **shape** for agents: an information hierarchy the
conversation fills as it goes, never a separate modeling step.

1. **Taxonomy** (`bible.json` `kinds`): what kinds of things exist. Each kind: `id`, `title`, `is` (its parent kind),
   `topic` (the topic that defines it), `status` (same discipline as topics), `summary`, `has` (properties in words),
   `states`, `icon` (its picture: Icons, below). The template gives the root kinds; children come from the user's own words.
   **Things** (`bible.json` `things`): the named one-offs: `{id, title, of, status, summary, has?, states?, icon?}`, `of`
   its kind. **The test: could there be two of it?** Yes → a kind (mob, cave, shop). Only ever one → a thing of a
   kind (the dragon is a thing of boss, the iron sword of damage item, the goblin warren of dungeon). Rules about every
   one go on the kind ("a dungeon's exit is sealed until the encounter is beaten"); facts about one go on the thing
   ("the goblin warren has 3 goblins"). Kinds and things share one id space.
2. **Ontology** (`bible.json` `links`): how kinds and things relate: `{from, rel, to, status, note?}`, `rel` a verb
   phrase ("opens", "pays", "drops into").
3. **Knowledge graph**: each knowledge entry names the kinds it's about (`about: [kind ids]`).
4. **Guardrails**: a knowledge entry with `guard: true` is an invariant the build must enforce and test. A decision
   is a hard rule, a hypothesis a rule to try. Write it so a test could check it ("a drain wipes both items"), not
   as taste ("feels weighty" isn't a guard).

**The shape questions.** In every topic session, alongside the design questions, ask until each is answered or
left open on purpose:

- **Kinds:** what does this topic bring in? Is each one a kind of something already there? Could there be two of
  it (a kind), or only ever one (a thing)? Ask it whenever a new name comes up: it's cheap now and costly once
  knowledge points at the wrong one.
- **Links:** what does each one connect to, and how (opens, carries, pays, drops into)?
- **Truths:** what's decided about them: what each has, its states, its numbers?
- **Limits:** what must never happen, and what must always hold? (These become guards.)
- **Its picture:** once a new kind or topic is settled as a kind (or a topic gets its page), draw its icon or offer
  one that already means the same (Icons, below), and show it in the session.
- **Its stage:** where does this topic come in the data's flow (or the player's)? A topic's `stage` (1 first) is its
  column on the shape page; topics on one step share a stage. Ask it when the topic is made. A kind or
  thing that belongs at another step than its topic gets its own `stage` (only then: the check warns on one that
  matches anyway).

`design:check` warns on likely mistakes: a kind with a single subkind and no things, a bare kind among its parent's
things, a kind titled "The …". Each warning is a question for the user, not a fix to make alone: bring it up in the
session. Once the user says it's a kind, set the kind `decided`: the warning stops.

Don't read out the hierarchy: ask in the game's or site's own words ("what can a mob be?", "what happens to gold on a
drain?") and file the answers. Keep kind ids stable once used (knowledge points at them). Shape statuses follow the
same rule as topics: never promote one yourself. Give every link an `id` (`<from>-<rel>-<to>`).

**The shape page** (`pages/shape.json`) draws it, **the guards page** (`pages/guards.json`) its guards, and **the
Glossary** (`pages/glossary.json`) every term (Terms, below): `npm run -s shape:draw -- <bible>` writes all three. The shape page is a subway map: each box sits in the column of its stage
(the stage's topics at the head, each its line color, icon and title, linked to its page; with no stages, a column per
topic), with its kind's icon and framed in its topic's color; each link is a line between its two boxes, in the color of
the topic of its `from` box, dashed while not decided, and lines of one color leaving one box run as a trunk; a box on
lines of several colors is an interchange (white, a dot per color). The link words stay in the data, not on the lines;
the guards page groups every guard under the page it's on (headed by its topic's icon and title, or the page's title
when topics share it), what must hold (decisions) apart from what's to try (leanings). A `pages/guards.json` the script
didn't draw stops it before either page is written: ask the user to rename theirs.
Every word on them is bound to the data, so text edits (yours or the user's on the canvas) show at once; run it again
when the structure changes (a kind, thing or link added or removed, a stage or a guard set, an icon given). A box keeps
the row the user moved it to; its column follows its stage (`--relayout` lays them all out afresh: ask first), and their own additions are kept: the script
marks what it draws (`by: "ai"`) and redraws only that; a copy the user makes on the canvas is theirs. On a
page from before the mark it stops and lists what it would take: show the user that list, and run it with `--take-old`
only after they say yes. The
hand-off puts both in the PDF after the overview and writes the data as `shape.json`, with the guards in `AGENT.md`.

## Files (repo root `design/`)

```
design/<bible>/bible.json        topic skeleton + status          (schema: lib/design/types.ts → Bible)
design/<bible>/pages/index.json  the one-pager / index            (DesignPage)
design/<bible>/pages/<topic>.json one page per deep-dived topic   (DesignPage)
design/<bible>/assets/           images for image blocks
design/<bible>/log.md            session handoffs — newest first
design/<bible>/.render.json      written by the canvas: { <page>: { fits, overflowPx, overflowing[] } }
```

Read `reference/vector.md` before writing a vector page, `reference/blocks.md` before a block page. Templates live in `templates/`: game.md, web.md, brand.md, backend.md, software.md (set `bible.json` `template` to match). Use software for an app, tool or codebase (usually survey-first: draft from the code, interview on the gaps). Use brand for visual identities and animated logos, including work based on an existing mark. Use site-survey to survey an existing site's UI from its codebase.
Ids are kebab-case slugs. The canvas reloads on every save — the user watches pages fill as you talk.

## Start of every invocation

1. `ls design/` and read each `bible.json` title.
2. Ask: **new bible, or continue one?** (list existing ones). If continuing, go to Topic session.
   A bible with no topics and an empty pitch was made from Alchemy's New project (header picker): start it as a new
   bible in that folder, keeping its id, title, template and `accent`. A bible with `archived: true` is set aside: list it
   apart. Vault files you write for a project get `"project": "<bible id>"`.

## Mode 1 — Genesis (new bible)

For a backend service, pipeline or analytical warehouse, follow `templates/backend.md`. Use constraints and one end-to-end data flow in place of Pillars and Core Loop throughout Genesis.

For a brand bible, use the shorter Genesis in `templates/brand.md`. Keep the same files, status rules, fit checks, and session log.

Goal: every topic in the template gets a status. Breadth, not depth. Target 10–15 turns.

1. Ask for the spark: one sentence on what this is, plus anything they already know they want.
2. Immediately write `bible.json` with every template topic (`status: "blank"`, empty summary) and
   `pages/index.json` as a vector page from the start: the pitch, and each topic as a plain block (a `rect`) with its
   title, its `status` dot and a `link` to the topic. This page is the overview for good: it grows into the hub
   (The hub, below), so there is no separate All topics page. Tell them to open the **Ideation** canvas and pick the
   bible in the top-right panel. If no bible is open yet, it opens the first one.
3. Go through the template one group at a time, **3–5 topics per turn**. For each topic ask its
   guiding question(s), in plain words. Then reflect back a one-line summary and a proposed status.
   Seed `kinds` with the template's root kinds, and add the things each answer names as kinds under them
   (`status` as the topic's); depth comes in topic sessions.
4. After they confirm (or correct), update `bible.json` — summaries in the user's words, tightened,
   never embellished.
5. **Once three topics are answered, pick the picture:** offer the hub pictures (The hub, below) and let the user pick
   one. Then craft the pieces for those three topics. From then on, each time a topic's questions are answered,
   craft its piece and icon in the same turn and swap its plain block on the overview for the piece, in place (same
   label, dot and link). Show each new piece in the session.
6. As Pillars and Core Loop are settled, add them to the overview.
7. End: the overview is the hub, with the pitch, pillars, core loop, and every topic as a linked piece (or, for a topic
   not answered yet, its plain block) with its `status` dot. Check fit, ask for a screenshot, write the log entry, and
   recommend the first topic for a deep dive (usually whatever the most other topics depend on).

## Mode 2 — Topic session (existing bible)

Goal: one topic (or one sub-target) becomes one page. Stay on it.

1. Read `bible.json`, the top entry of `log.md`, and `.render.json`. Don't reread old pages unless needed.
2. Show blanks and hypotheses, recommend one, and let the user pick.
3. Deep dive: interview them, the shape questions included. Capture each conclusion as a `knowledge` entry with
   the right kind, `about` the kinds it concerns and `guard: true` where it's a rule the build must hold; add or
   update the topic's `kinds` and `links` in `bible.json`.
4. Build `pages/<topic>.json` as a vector one-pager, plus an `agent` brief (what an agent implementing this
   part must know: brief, rules, open questions). Draw early and refine it as you go.
5. Set the topic's `page`, `summary` and `status` in `bible.json`. The index links it automatically.
6. Check fit, then write the log entry.

## How to facilitate

- **Status discipline.** `decided` = the user committed. `hypothesis` = a leaning that needs testing.
  `blank` = not yet. Never promote a hypothesis to a decision yourself — ask. A visible blank is a
  valid result; "skip" means blank.
- **Push on vague answers.** "Fun combat" isn't an answer. Ask what the player does second-to-second,
  what makes it hard, what they'd show in a 10-second clip.
- **When they're stuck, offer 2–3 concrete options** with tradeoffs, then let them choose or mix.
- **Name conflicts** between topics when you see them ("this contradicts pillar 2 — which wins?").
- One question per topic at a time. Short messages. Don't lecture design theory.
- If a session runs long, stop at a clean point and write the log. A new session is cheap.

## Writing pages

- Two page kinds on the 1920×1080 artboard: **vector** (free elements with coordinates, for one-pagers) and
  **block** (no x/y; flows into a 12-column grid, for plain reference pages).
- **The user edits too.** Hand edits on the canvas autosave to the same files. Always re-read a file
  right before editing it, and keep the user's hand edits (spans, order, wording) unless asked.
- **Check after every write:** `npm run -s design:check -- <bible>`. It validates bible.json and every
  page (errors must be fixed; warnings are dangling links or assets) and prints each page's fit.
- **A page must fit.** If the check says a page overflows: cut words first, then narrow or merge blocks,
  then move detail into the knowledge layer or a sub-page. A vector page is measured by the check itself, with the
  page fonts every machine draws in (no canvas needed); a note says when the canvas's last report disagrees. A block
  page still needs the canvas: "No fit report" or "stale" there means ask the user to open it on Ideation, then re-check.
- Page text is for readers: short and scannable. Full rationale goes in `knowledge[].why`.
- Set `updated` to today's date on each write.

## Draw from the kit, not by hand

Anything that shows up on more than one page (a UI piece, a character, a screen, a game piece) is drawn **once** in
the vault and placed everywhere, so changing it in one place changes every page. Copies drawn by hand drift: the
older pages keep the old look.

- **Kit pieces** are vault assets (`vault/assets/<prefix>-<name>.json`, `kind: shape`, `project: <bible id>`): one
  file per recurring thing (a frame, a button, the controller, a character). Draw each at the size it's mostly
  used: lines scale with the placement. Add a bounds rect at 0,0 the full size first, so its placed box is exact.
- **States and variants are layers** on the piece (rest / hover / focus / press / disabled; open / folded; current
  item), hidden but the default; a placement picks its own with `layers: [...]`. Words that change per use are
  text elements with an id, replaced per placement with `texts: {<id>: "…"}`.
- **Set pieces** (a whole screen, a HUD corner) are shapes that place kit pieces: edit a kit piece and every set
  piece follows. Game set pieces on the isometric tile grid are structures instead.
- **Pages place** kit pieces and set pieces (`type: asset`) and add only what's theirs: labels, callouts, arrows,
  page-level notes. A look that depends on where something sits on the page (a ring centred on a moving element)
  stays page drawing.
- **A decided design is the source.** When a topic page already decides how a piece looks, build the kit piece
  from that drawing (its proportions and colors), never from a newer sketch of yours.
- **Generate kit and pages from one script** in the scratchpad (shared helpers: a placement helper per piece,
  layer picks per state). Before re-running it over a page, check the page is still exactly what you last wrote
  (its mtime, or its hash against `.render.json`'s): if the user edited it, edit that file in place instead of
  regenerating it. Swapping hand-drawn copies on an existing page: back the page up, replace only the drawn copy
  (same box, same draw order), keep everything else.
- `npm run -s asset:render -- <id>…` draws kit pieces and set pieces (nested ones included) to check them.

## Icons: one word, one picture

The same words come back on page after page (a play, a run, the warehouse). Each kind and topic gets an icon, so the
reader follows the word by its picture: in its Shape box, at the head of its column, by its guards, in its page's top
right corner, and anywhere a page draws it.

- **An icon is a kit piece** (`vault/assets/<prefix>-icon-<name>.json`, `kind: shape`, 120 × 120, bounds rect first),
  named on the word: the kind's or topic's `icon` in `bible.json`. A thing without one shows its kind's, a kind its
  parent's. `design:check` warns when an `icon` isn't in the vault.
- **Make it when the word is made.** A new kind or topic settled in the session: draw its icon then, or offer one that
  already means the same thing (a topic and its main kind can share one; two different words shouldn't). Show it,
  and change it if the user says it isn't that.
- **One style per bible**, drawn from one script in the scratchpad: the same size, line weight and light, one color
  per part of the system (where it lives: the source, the warehouse, the readers), so related words look related.
- **Pages place the icon, never a copy**: `{type: 'asset', asset: <icon>, …}`, with `link` to the word's page when there
  is one. A topic page shows its topic's icon in the top right corner (id `stage-icon`); when the topic's icon
  changes, change that placement too, then run `shape:draw`.

## Terms: the legend and the Glossary

The pages use jargon, status words and acronyms a newcomer doesn't know. Each one is a **term**. **The Shape's kinds
and things are terms already**, read straight from the Shape: the word is the title, the plain words the summary, the
picture its icon. They're never copied into the term list, so they appear in a page's legend as soon as the page uses
them, and the meaning comes from the one place it's written. Edit them on the Shape. The term list (`bible.json` `terms`:
`word`, `plain` (one line in plain words), `icon`, `also` (other spellings), `caps` (counts only in capitals, for an
everyday word like "open"), `group`, `page` (where it's explained)) holds only the words the Shape doesn't have.
Ideation's **Legend** button, beside Vault, opens the open page's terms under the minimap. It only shows until the user
presses Edit; then they edit a stored term, drop a vault icon on one, add one, and delete one everywhere from its fields
(a Shape word is read-only there). A page's legend is found from its words (`lib/design/terms.ts`), so it fills itself.
**Hide** leaves a term out of one page's legend only (the page's `legendHide`: term ids); it stays a term everywhere
else. Never hide or unhide for the user.

- **Add a word by hand** only when the user explains jargon or an acronym the Shape doesn't have, so the Glossary
  stays the size of the Shape plus their words. Never add a kind's or thing's word: `design:check` warns on a stored
  copy, and `npm run -s terms:scan -- <bible>` lists them (`--drop` removes them, except one a page draws by its own id:
  rebind that page to the kind's or thing's id first).
- **Write `plain` in the user's own words** when they explain a term; leave it `""` rather than guess.
- **A term's icon follows the Icons rules above:** one word, one picture. Until it has one, it shows a badge with its
  first letters.
- **The Glossary is drawn from the data** by `shape:draw`, with the Shape and Guards pages: every term once, the words
  added by hand under their `group` first, then the Shape's under their topic's title, each meaning with the lines it
  needs (the page grows taller). Every word, meaning and icon is bound to its term, so edits show at once; run it again
  when a term is added or removed. It keeps what the user added on the page and redraws only its own pieces (as the
  Shape page: an old page asks before `--take-old`).

## The hub

The overview is the hub: the page everyone starts from, and it leads with a picture of the project made of objects, not a
list. Each topic is a thing in the picture (a placed vault piece, its status dot beside its label) that opens its page;
the detail lives on those sub-pages. The pinball bible's table is the model: its bumpers and ramps open their pages.

- **Offer 1–5 pictures** from the template's own "The hub" list (or ones the project suggests), each in a line: what it
  shows, how the topics map onto it, what it's weak at. Recommend one; the user picks, or mixes two ("factory into
  record shop").
- **When:** once three topics are answered in Genesis (sooner and there's too little to choose from).
- **The overview is the sketch:** its plain linked blocks are the layout. When the picture is picked, move them
  into its layout and craft the first three topics' pieces right away; show the result.
- **Grow it a topic at a time:** when a topic's questions are answered, give it a piece and an icon. First look in
  the vault, every project's included, for ones that already mean the same thing in this picture; reuse those
  (Icons, below): one from another project is copied under this bible's prefix, never moved or made shared without
  asking. None: craft them. Put the piece where the topic's block was (same label, dot and link), and on
  the topic page's header once it has one, so a thing looks the same everywhere.
- **Use the tools:** planes and solids (`plane`, `roof` with `walls`) for things that stand, kit pieces with states,
  links on pieces. When the picture needs something the tools can't draw, say so and ask before building a new one;
  don't draw around it.
- **A label's dot sits just before its first letter:** measure the words in the page font, don't place it by the
  label's box. A linked label also draws its link arrow after the words (1.07 em): centred, the words start half of
  that further left.

## Hand-off and the way back

When the user says the bible is ready to hand over, run `npm run -s bible:handoff -- <bible>` (or they press **hand off**
on the Ideation panel). It replaces `design/<bible>/handoff/`: the PDF (the overview, the Shape and Guards, the topics' pages and the Glossary; no as-is or Gaps pages), `AGENT.md` (with the
site commit it was surveyed at and handed off at), `briefs.md` (every topic's decisions, flattened), `stamp.json`, and from
the web project its tokens (the theme's `ship` list as the site's own `@theme`), components, behaviors and the mockup.
Everything comes from the files, so fix a page, not the package; then run it again. Rules for the builder that are
this project's own (never write X, Y lives elsewhere) go in the overview page's `agent.rules`: AGENT.md lists them under
How to work. The button saves the canvas's
pending edits first; with a shape (kinds), the hand-off also writes `shape.json` and lists the guards in `AGENT.md`. A decision that's only in a drawing
doesn't reach `briefs.md`: put it in the page's knowledge. Give the project theme the site's real token names and list
them in `theme.ship`, or every hand-off needs translating. The folder isn't committed.

**First version and later.** When the build starts smaller than the whole design, write what the first version builds in
`bible.json` `firstVersion` (one paragraph, the user's scope) and mark every guard, kind and thing `phase: "first"` or
`"later"` (ask the user where it isn't clear). AGENT.md then opens with the first version, lists only its guards and kinds,
and puts the rest under **Later: don't build**. One left unmarked counts as first (design:check warns on it).
A bible that names no repo (`source`, or `sources.local.json`) tells the builder to send questions to Ada on the board, not to `.alchemy/`.

The builder writes back in the site's repo, `.alchemy/<bible>/`: `apply.md` (the apply log) and `feedback.json` (its
leanings, questions and facts). **take in** shows a dot when there's something there not taken in yet (amber), or the site only moved (grey).
`npm run -s bible:intake -- <bible>` (or **take in**) brings them into `log.md` and the
topics' pages as `build-<id>` knowledge. A leaning from the build stays a leaning until the user decides it: bring each
one to them in the next session.

## Log entry (prepend to log.md)

```
## <date> — <genesis | topic: <id>>
Decided: …
Shape: kinds +/~, things +/~, links +/~, guards +
Open: …
Next: <recommended topic + why>
```
