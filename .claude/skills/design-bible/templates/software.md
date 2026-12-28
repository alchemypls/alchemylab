# Software template

For an app, tool or codebase: what it's made of, where its state lives, and the rules every change must keep.
Usually **survey-first**: the code and its docs (CLAUDE.md, README) already answer most topics. Draft the summaries,
kinds, links and rules from them as `hypothesis` (say where each came from), then interview the user only on what the
code can't say: gaps, conflicts between docs and code, and the *why* behind each rule. A rule the docs state is still
the user's to confirm: ask once for the batch ("can I take CLAUDE.md's rules as decided?"), then one by one only where
the code disagrees.

## Purpose
- `pitch` · Pitch — What is it, for whom, in one sentence?
- `users` · Who works in it — Which people and which agents, doing what?
- `outputs` · Outputs — What does it produce that leaves it (files, exports, builds)?
- `pillars` · Pillars — Which 3 rules settle every argument about a change?

## Architecture
- `surfaces` · Surfaces — Where do people work (screens, canvases, panels, commands)?
- `state` · State — Where does each kind of state live, and which copy wins a conflict?
- `interfaces` · Interfaces — How do parts talk (API routes, streams, scripts, events)?
- `modules` · Core modules — Which pieces does everything else lean on?
- `rendering` · Rendering — What redraws when, and what must stay stable so it doesn't loop?

## Data
- `formats` · File formats — Which files and schemas, and who may write each?
- `validation` · Validation — What is refused on write, and what only warns?

## Rules
- `safety` · Safety — What must never reach the network, the disk or the user unasked?
- `purity` · Output purity — What must never leak from the tool into what it outputs?
- `agents` · Agent work — What may an agent do alone, and what is always the user's call?

## Growth
- `extension` · Extending it — How is a new tool, format or component added, and retired?
- `quality` · Tests & checks — What is tested, what CI checks, what is verified by hand?
- `loops` · Work loops — Which cycles does work go through (design → build → back)?
- `risks` · Risks — What breaks most often, and what would hurt most?

## The shape

Root kinds (`status: "blank"` until drafted). Drop one the codebase doesn't have.

- `actor` · Actor — who acts on it (the owner, agents, a visitor).
- `surface` · Surface — where they act (a canvas, a panel, a command).
- `module` · Module — code everything leans on (a hook, a generator, a validator).
- `store` · Store — where state lives (a file on disk, browser storage, an in-memory copy).
- `interface` · Interface — how parts talk (an API route, a stream, a script).
- `artifact` · Artifact — what it outputs (an export, a PDF, a hand-off).
- `process` · Process — a cycle that runs (autosave, sync, a review loop).

Good guards here are architecture rules a test or a reviewer can check: "the API answers only localhost", "a stale
write is refused with 409", "a recipe never holds a framework class". A rule that spans files is the most valuable
kind: name the links it crosses ("the artboard reports fit to the editor, which sets state in the canvas").

## The hub

Pictures for the overview (SKILL.md, The hub):
1. **The machine** (isometric): its parts as blocks, the data moving between them on belts or pipes; rules as guards on
   the parts they hold.
2. **The app's screens on a desk:** each screen opens its topic, the code behind it shown as a layer below.
3. **A city of modules:** each module a building, its size its weight, roads the calls between them.
4. **A transit map** of the main flows, when the structure matters less than the order.
