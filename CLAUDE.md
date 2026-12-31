# Alchemy — CLAUDE.md

Codebase guide for Claude Code. Read this before touching anything.

---

## What this project is

Alchemy is a design-to-build workbench: four full-screen canvases, one job each, laid out on a 2×2 grid (Alt + WASD /
arrows moves between them). Design docs and game pieces live as files on disk (design/, vault/, projects/) that the
canvases and the agent both read and write. Web projects are laid out from a component library and export as native
HTML/CSS (or a Next.js page), and the Live canvas runs them for real.

The Workbench is built with React and Tailwind. That has zero bearing on what it outputs. See **Output purity** below.

---

## Canvases

One canvas, one job (`lib/scenes.ts`, grid: Ideation | Fab over Live | Web). Every canvas shares one shell: tool rail left, panel right (pickers, controls, minimap with layer pips left of it, toggles for the box under it).

| Canvas | Job | Status |
|---|---|---|
| **Ideation** (`ideation`) | Design bible pages; the page is the canvas | `workbench/canvases/IdeationCanvas.tsx` |
| **Fab** (`fab`) | One editor at a time makes assets for the other canvases: Visual Identity, Components, Blocks, Structures | `workbench/canvases/FabCanvas.tsx`, same layout as Ideation. Visual Identity edits vault shapes, icons and palettes; Blocks edits vault blocks (game pieces drawn on their footprint tiles, isometric grid with corner snapping; an atom is one shared strip: a wall's faces 6 tiles long, a floor's or roof's tile a 6 × 6 patch; the 1×/2×/3×/6× bar above the state bar shows that much of it, drawn on in place (strip.ts, structure.ts wallStrip; structures and roofs repeat it every 6)); Components saves to the current project (`useCurrentProject`); Structures (`workbench/ui/fab/StructureCanvas.tsx`, its own canvas) builds set pieces Sims style from atoms: the vault is its catalog (a floor/wall pick is the brush, an object pick is armed to place, or drag one onto the sheet), select (move by tiles, Del, a vault pick swaps), floor/wall/roof/erase tools (roofs: click a room or drag a box; shape, pitch, overhang, ridge in the tool menu; `roofs` toggle hides them), wall views while building (C: up / cut, lowered in front of rooms / down), levels on the minimap pips |
| **Web** (`web`) | Test page and app layouts, quick prototypes | `workbench/canvases/WebCanvas.tsx`, same shell as Ideation: one page of a web project at its device size, three layers (wireframe → layout → preview; 1/2/3, Ctrl + mouse wheel, pips on the minimap), the ones under it see-through. The wireframe is a vector page per tier (`PageSketch`), drawn with Ideation's tools (images stay in the browser: `src: idb:<id>`). Panel: page picker, device bar; box under the minimap: **page** (intent, status, head, notes), **routes** (the route tree), **layers** (wireframe). Layout layer: drawn on the export's own grid (`PageGrid`: rows grow with their content, real gutters, slots empty as shipped), so Layout, Preview and Live agree on sizes; pick a component in the **components** box and click the page (or drag it in); a **Group** (top of that box) is a box with its own grid: its columns are its container's (CSS subgrid), its rows its own, and blocks inside name it as `parent` (click inside one to place there, drag blocks in or out; groups nest; deleting one deletes what's in it); drag a block to move it or any edge/corner to resize (it follows the pointer, a ghost shows where it lands with its columns and size, row lines show; blocks in the way move down: `layoutEdit`/`makeRoom` in project.ts; dropped on a block's lower half it lands under that block instead: `landing`); a block that scrolls inside is always one row (resolvePlacement), which grows to what it shows, so it never holds rows it doesn't fill; Ctrl+Z / Ctrl+Shift+Z (or Ctrl+Y) undo and redo layout edits, any page of the project (store: recordLayout / undoLayout, kept in memory, dropped when the page changed elsewhere since), right-click a block for its menu (duplicate Ctrl D, wrap in group Ctrl G, ungroup Ctrl Shift G, move out of group, hide on this tier, inherit, scrolls inside, delete: LayoutMenu, pure ops duplicateBlock/wrapInGroup/ungroupBlock/moveOutOfGroup in project.ts, each one store update) or the empty grid to place a group or a component there; arrows nudge the selected block, Shift + arrows resize (on Tablet/Desktop an edit overrides only what it changed, `withTierGeom`: the rest keeps following the tiers below, moving it back drops the override; a banner names the tier and resets the page's overrides for it), hide per tier, Del deletes; the selected block's fields fill the box; **variants** = alternative layouts. Preview is read-only so far. **code** box: the page's output as plain HTML or a Next.js page (copy, download, open the HTML in a tab) |
| **Live** (`rnd`) | The web project running for real, like browser dev tools | `workbench/canvases/LiveCanvas.tsx`: the page served at `/live/<project>/<route>` (the HTML export + live reload + a console bridge, `lib/live.ts`) in a frame at a device's size. Devices are its layers: one per tier (1/2/3, Ctrl + wheel, pips), DeviceBar in the panel. Boxes: **console** (the page's logs/errors + load numbers), **checks** (`lib/liveChecks.ts`: broken links, overlaps, hidden blocks, missing text/alt), **phone** (Share on this Wi-Fi: a read-only gateway for phones, Live pages only, off after 30 min; same page on a real phone, reloads itself on save). Following a link in the page opens that page on Web too |

`workbench/shell/CanvasPanel.tsx` sits above every canvas (switcher, the **project picker**, vault). A canvas adds its own controls with `CanvasPanelSlot` (`area="below"` for a tall box like properties).

**The workspace project** (`lib/workspace.ts`) is what the header picker switches: one id ties `design/<id>/` (the bible, on Ideation), `projects/<id>.json` (the web project, on Web/Live/Fab Components) and the vault items marked `project: <id>`. Either file can be missing (a game has no web project: Web and Live say so and offer to make one). `store.lastProjectId` is the open one. The picker's menu: the projects (archived ones apart), New project… (an empty bible ± a web project), Project settings… (`workbench/shell/ProjectSettings.tsx`: name, accent, archived in both files; template and source in the bible; the web project's intent/tags/default head; archive; delete, which moves the bible to `design/.trash/` and leaves the project's vault items shared). The vault shows the open project's items and shared ones (no `project`); a search reaches every project's, listed after with their project's name. New vault files take the open project; right-click moves one here or makes it shared.

---

## Stack

| Layer | Tech |
|---|---|
| Framework | Next.js 14 (App Router, `"use client"` for canvas) |
| State | Zustand (`lib/store.ts`) |
| Animation | Framer Motion (canvas slide transitions, small UI motion) |
| Styling | Tailwind CSS v3 |
| Language | TypeScript strict |

---

## Directory map

```
app/
  page.tsx          — root: the active canvas (slide transition), CanvasPanel, SceneNavigator, FileVault; starts project sync
  api/design/route.ts       — design bible files (design/<bible>/): list, bible.json, pages, assets, &knowledge=1 (every page's knowledge, for bound text); PUT writes (validated, x-base-mtime → 409 on conflict; &new=1 → 409 if it exists); DELETE a bible moves its folder to design/.trash/; DELETE &page= moves one page there (409 + the topic and pages still pointing at it unless &force=1; the overview refused): Ideation's "Delete page…" in the page box (a block page: its edit box)
  api/design/watch/route.ts — SSE: one message per changed file under design/ (shared fs.watch)
  api/design/fit/route.ts   — PUT: page fit report (with pageHash) → design/<bible>/.render.json
  api/design/handoff/route.ts — POST: runs bible:handoff for a bible (Ideation's "hand off" button, which saves pending edits first), &step=intake runs bible:intake ("take in"); one run at a time. GET: anything to take in (the button's dot)
  api/vault/route.ts        — vault assets and palettes (?type=palette / ?palette=id): list, PUT (validated, x-base-mtime → 409), DELETE (409 + usedIn unless force), ?uses=id
  api/vault/watch/route.ts  — SSE: one message per changed file under vault/
  api/projects/route.ts     — web projects (projects/<id>.json): list, get, PUT (validated, x-base-mtime → 409), DELETE
  api/projects/watch/route.ts — SSE: one message per changed project file (the Web canvas and every /live page listen)
  api/lan/route.ts          — this machine's LAN addresses; PUT {on} turns phone sharing (lib/server/phoneShare.ts) on/off
middleware.ts       — /api and /live answer only requests addressed to localhost (no DNS rebinding, a deployed copy refuses)
  live/[pid]/[[...path]]/route.ts — a project's page as a browser gets it (lib/live.ts)
  api/pen/route.ts  — pen bridge SSE stream (?source=local|remarkable): spawns scripts/pen-bridge.py per source on first client, kills on last (local dev only)

scripts/
  design-check.ts    — `npm run design:check [-- <bible>]`: validate bibles + page fit: vector pages measured here (textFit.ts, the page
                       fonts' own widths), the canvas's report as a cross-check; block pages from the canvas's report (runs via jiti; relative imports only)
  run.cjs            — runs a TS/TSX script with the app's own imports (`@/`, .tsx components) via Next's SWC + jiti
  parts/             — vault assets as code: kit.ts (helpers in inches: block/shape, disc, box, capsule, poly, ring, upright, wall), one file per
                       part. `npm run parts:build [-- <id>…] [--force]` writes vault/assets/<id>.json, validated; leaves a file alone when it
                       matches, refuses one edited on Fab since its last build (record in .render/parts.json)
  asset-render.tsx   — `npm run asset:render -- <id>… | --all [--view iso|top|both] [--turn N] [--mirror] [--size px]`: PNGs in .render/
                       through the canvas's own PosedAsset (+ .render/sheet.png for several). Needs inkscape + ImageMagick
  page-render.tsx    — `npm run page:render -- <bible> <page> [--crop x,y,w,h] [--width px]`: .render/<bible>-<page>.png through the real
                       VectorArtboard (vault primed from disk; text swapped to plain SVG text, so wrapping is approximate)
  bible-export.tsx   — `npm run bible:export -- <bible> [--html]`: the bible's vector pages as one PDF to share (.render/<bible>.pdf): the real
                       VectorArtboard printed by headless Chrome, each PDF page the artboard's size, topic links jump between pages, images
                       embedded; eraser masks shrunk to their content first (a full-size mask makes Chrome rasterize). Block pages are left out; which pages go in, and the links cut handing off,
                       are export-pages.ts (Guards only when the shape script drew it; the Glossary, a page bound to the terms, always; a link read as the canvas reads it)
  bible-handoff.tsx  — `npm run bible:handoff -- <bible>`: the finished bible packed to hand over, design/<bible>/handoff/ (replaced whole):
                       the PDF (bible:export --handoff: overview + topic pages + the Glossary, no as-is or Gaps), AGENT.md (start here: what the first version builds when bible.json has `firstVersion`, its guards and kinds, the rest under "Later: don't build" by `phase`; which site commit it was
                       surveyed at / handed off at, the order of work, the way back: the site's .alchemy/<bible>/, or Ada on the board when no repo is named; scripts/handoff-agent.ts), stamp.json (the same, as data), briefs.md (every topic's
                       decisions, leanings, questions and agent brief, flattened; a page shared by topics written once), and from projects/<bible>.json:
                       tokens/ (the theme's `ship` tokens as the site's own @theme, the mockup-only rest apart), components/<id>/ (recipe, a preview
                       page), behaviors/*.js (reference), mockup/ (each page as HTML, links between them relinked: for the look only)
  shape-page.ts      — `npm run shape:draw -- <bible>`: pages/shape.json from bible.json's kinds/things/links as a subway map (a column per stage: a topic's `stage`, a box's own where it differs, else a column per topic; the stage's topics at the head with their line colors; each link one line between its boxes in its `from` box's topic color, routed in the gaps, one color from one box a trunk, dashed if not decided; a box on several colors an interchange) and pages/guards.json (every page's guards by page, must hold apart from to try; one it didn't draw stops it) and pages/glossary.json (every term, lib/design/terms.ts glossaryGroups: hand-added words by group, then the Shape's by topic; each meaning measured in the page fonts for its lines, the page taller as needed), every word bound to the data, all three checked before any is written; re-run on a structure change (it redraws only elements marked `by: "ai"`, which a copy on the canvas drops; on a page from before the mark it lists what it would take by its ids, writes nothing and stops until run with `--take-old`; a box keeps its row, its column follows its stage, the user's own elements kept; a new box goes on the mean row of what it links to, clear of every box and every shape the user drew; overlaps with the user's edits are named, not moved; `--relayout` redoes them all; it never writes bible.json)
  bible-intake.ts    — `npm run bible:intake -- <bible>`: the way back. Reads <site>/.alchemy/<bible>/ in the site (siteDir: the machine's gitignored `sources.local.json` `{ "<bible>": "<folder>" }`, else bible.json `source`; a site named but missing stops it): apply.md (the apply log →
                       new entries into log.md) and feedback.json (the build's leanings, questions, facts → knowledge `build-<id>` on the topic's
                       page; a "decision" comes in as a leaning), and records the site's commit (design/<bible>/built.json). Never writes to the site
  terms-scan.ts      — `npm run terms:scan -- <bible> [--drop]`: stored terms that copy a Shape word (lib/design/terms.ts shapeCopies); --drop removes them, except one a page draws by its own id
  asset-info.ts      — `npm run asset:info [-- <id>…]`: assets in inches, one line per asset or per element (read this, not the JSON)
  pen-bridge.py      — pen → JSON lines. `local`: grabs a USB tablet's evdev (EVIOCGRAB). `remarkable`: mirrors a Paper Pro pen over SSH (no grab — keeps inking on paper). Stdlib Python
  udev/70-alchemy-pen.rules — per-device `uaccess` rule so the bridge can read the tablet (never add the user to `input`)

vault/assets/<id>.json — vector assets (shapes, icons, blocks): made on Fab, placed on pages with an `asset` element, so an edit shows everywhere. A shape or icon can place other assets (kit pieces → set pieces; a loop is refused: nestLoop in vault.ts, checked by the API and design:check; drawn 4 deep at most), and a placement's `texts` replace its text elements' words by id. `project` = the workspace project it belongs to (unset = shared). The agent can write them too
vault/palettes/<id>.json — named colors. Every color picker shows the one in use (store.swatchPalette); Components' theme colors pick from it. Picks copy the value
projects/<id>.json — web projects (ProjectData): written by the Web canvas through lib/projectSync.ts, served by /live. The agent can read and edit them (keep the shape; wireframe images stay in the browser as `idb:` refs)

design/<bible>/      — design bibles (agent + user content): bible.json, pages/*.json, assets/, log.md. Written by the
                       design-bible skill (.claude/skills/design-bible/; templates game/web), rendered by the Ideation canvas.
                       An existing codebase: the site-survey skill (survey.json + as-is pages kept apart, then decide, bridge, apply)

lib/
  design/terms.ts    — the term kit (bible.json `terms`, `notTerms`): the Shape's kinds and things are terms read straight from the Shape (shapeTerms: title, summary as plain words, icon; never copied; a stored copy wins until dropped, a dismissed word stays out), bible.json keeps the words the Shape doesn't have (added by hand); allTerms, termsOnPage (a page's legend, from its words: spellings, plural folded, `caps` only in capitals), shapeCopies (stored copies of Shape words, warned by validate.ts), pure edits (keepTerm, dismissTerm, updateTerm, addTerm, dropTerms). Bound text `{term}` by a kind's or thing's id reads and writes the Shape (bind.ts termOf). An `asset` element with `term` draws that term's icon (shapes.tsx)
  design/bind.ts     — text bound to the bible's data: a topic, kind/thing, link (by id), term or knowledge entry on any page (boundText reads, writeBound writes bible.json; Ideation writes knowledge to its page). Ideation provides every page's knowledge + the write through `Bound` (vector/shapes.tsx), so typing into bound text on the canvas edits the data; page:render and bible:export provide it from disk
  design/types.ts    — Bible / Topic / DesignPage / Block (semantic blocks, no x/y) / FitReport; the shape for agents: bible `kinds` (taxonomy, `is` nests) + `things` (instances: one named thing `of` a kind) + `links` (ontology), an `icon` (vault asset id) on a topic, kind or thing (one word, one picture), a `stage` (its place in the flow, the Shape column) on a topic, and on a kind or thing only where it differs, knowledge `about` (kind/thing ids) + `guard` (an invariant the build must hold), checked by validate.ts (errors for broken references, warnings for a thing filed as a kind, an icon not in the vault or a stage a box has anyway); ARTBOARD 1920×1080; linkTarget (a link naming a topic opens its page, and isn't clickable until it has one; what opens a page shows a small arrow icon: after a text's words, on a placed piece's or image's corner)
  design/ops.ts      — pure edit ops (add/update/move/resize/duplicate/remove block, knowledge, topic) — all hand edits go through these
  design/vector.ts   — vector page elements (rect/ellipse(superellipse n, scalloped `lobes` for bushes)/capsule/poly/line/text/image/status/stroke/zone), planes (floor/left/right isometric mapping), solids (`extrusion`: a hull for convex shapes, walls swept edge by edge for dented ones; `roofWalls`: a roof's `walls` dropped from its outline to the floor), geometry, placement grid, pure ops; text + status bind live to bible topics; eraser marks (`erased`, drawn as masks: Fab rubs out anything, Ideation's eraser cuts ink only; the eraser's Line shape places a line and pulls it across the floor (square to it on the ground), rubArea rubs out the band as one `area` mark); groups (`group`: welded elements select and move as one) and the clipboard ops (copyElements/pasteElements: across pages, layers come along)
  design/structure.ts — structures (a block with part 'structure'): set pieces built from atoms, stored as data per level (floors per tile "a,b", walls per grid edge "a,b,a|b", objects) and drawn by composeStructure/builtStructure (each atom's drawing moved into place, back to front; an empty right face mirrors the left). Placed like any block: builtStructure's drawing is what placements measure (useVault's usePlacedVault/placedVault: structures built, cached per vault state; Ideation, gestures, thumbnails, page:render use it), and a turn turns the data and rebuilds (turnStructure, via vault.ts turnedAsset). Pure edits: pieceAt/piecesIn/movePieces/swapPieces/removePieces (the select tool), turnObjects (, and .), mirrorObjects (M: end to end, as a placed block mirrors; a mirrored object draws as the block posed, an `asset` element inside the structure), paintFloors, wallEdges/paintWalls (Shift: a room), placeObject, clearTiles, levels, fitFootprint. jointsOf: walls meeting at a grid corner pick the wall's state layer (end/corner/tee/cross, falling back to simpler ones), drawn at the faces' meeting corner. roomsOf: tiles closed in by walls; a wall drag that closes a room floors it (floorNewRooms)
  design/walls.ts    — a structure level's walls as one solid: slabs `t` thick (wall atom's `wall.t`) merged (polygon-clipping union), the outline swept into the faces toward you + a cap, cut a tile at a time for depth; face colors from the wall atom's base face (faceBase), its other face shapes are details: the face is a strip of 6 tiles (structure.ts stripDetail cuts each wall's tile out of it, counted from the run's near end, repeating)
  design/strip.ts    — an atom's drawing shared by the tiles it's laid on: a wall face's strip (stripDetail), a floor/roof tile's 6 × 6 patch (tileBase repeats on every tile, patchDetail cuts each tile's piece), tileStrip for Blocks' in-place view
  design/roof.ts     — a structure level's roofs over a box of tiles: flat/shed/gable/hip as the lowest of a few sloped planes (ridges and hips fall out), the roof atom's surface tile laid on each slope in a sloped roof plane and cut with eraser areas, eave strips, gable ends filled in the walls' color; the ridge and eave layers' pieces (drawn like a wall face on the tile's front-left edge: the ridge stands on it, the eave hangs from it) laid along a gable's or hip's ridge (ridgeLine) and along the level front eaves (laidAlong): a shape spanning the edge on every tile, the rest a 6-long strip; sloped rakes and back eaves keep a plain strip in the eave's color
  design/carve.ts    — erasing on Fab cuts the shape: a rect/ellipse/capsule/poly's eraser marks are subtracted from its outline (polygon-clipping) and it becomes polygon piece(s), placed so they draw where they did (turned, in a plane); a mark wholly inside stays a hole
  design/layers.ts   — named layers on vector pages and vault assets: draw order, hidden/locked, stamping new elements, ops, validation
  design/palette.ts  — Palette format, BASE_PALETTE fallback, sheet layout, validatePalette
  design/vault.ts    — VaultAsset (a vector page with a kind: shape/icon/block), what part of it places and at what size, a block's part (object / floor / wall / roof: floors, walls, roofs are atoms a structure is built from, drawn on one tile, their layers = states: a wall's Faces (one layer, the plane says left or right face; faceEls) and joints end/corner/tee/cross, picked by name in a state bar in place of the layer pips; partGuides, starter drawings), block's footprint + footing (scaled to the floor's tiles), fitBlocks (placed blocks follow their vault size; Ideation only moves/tints/turns them), turnedAsset/shownBlock/blockPose (a placed block's `turn` + `mirror`: isometric = rebuilt by quarter turns, top-down = any angle; one place says how a posed block draws), blockProjection (iso↔flat: the floor plane maps tile for tile) + projectedElements (top-down, walls squash to their base edge), placeAsset, tint
  server/fileWatch.ts — shared fs.watch → SSE for a folder
  server/intake.ts   — the way back, read only: siteDir (where a bible's site is on this machine, for intake, hand-off and the dot), siteCommit (none, with why, when the folder isn't a git repo: built.json keeps the last), pendingIntake (apply entries and feedback in the site's .alchemy/<bible>/ not in the bible yet, the site moved) for GET /api/design/handoff (Ideation's take in dot), and the helpers bible:intake shares
  server/log.ts      — the dev server's own log, one line per file event under Next's request lines: what a save changed (elements +/−/~ and which fields), why one was refused (409 stale, 422 invalid), deletes, and files changed outside the app (the watcher, minus the server's own writes)
  design/toolStyles.ts — what each drawing tool makes next + favorites: types, defaults, conversion to element fields (saved per browser by useToolStyles)
  design/lifecycle.ts — every tool, action and effect has a stage: lab → stable → retired. Retired leaves the menus, keeps drawing; nothing is deleted automatically
  design/actions.ts  — the action registry: one-shot things done to the selection or page (duplicate, copy/paste, group, front/back, flip, quarter turn, delete), pure. The keys, the right-click menu, the inspector header and the selection bar all read it
  design/transform.ts — flipElements / quarterTurn: a selection as one piece, about its middle (shapes lying in a plane flip in place)
  design/fx/         — effects: an element's `fx` stack (index.ts: FX registry, the drawing pipeline, checkFx). One file per effect (roughen: reshapes the outline; blur: an SVG filter); its params drive the sliders and validation
  design/validate.ts — validatePage/validateBible (API writes + design:check), pageHash; relative imports only
  design/page-fonts.css + pageFonts.ts — the fonts design pages are drawn in (Inter, Gelasio, JetBrains Mono, from their npm packages, pinned):
                       loaded by the app, inlined by bible:export, read by design:check, so a page wraps the same on every machine (a character none of them has falls back to a system font, and the check guesses its width). fontFaces.ts
                       parses the CSS and picks a face as a browser does; fontMetrics.ts reads a WOFF2/TTF's advance widths
  design/textFit.ts  — a vector page's fit from its files: TextBox's wrapping with the page fonts + the artboard check, the canvas's verdict; placed blocks fitted to the vault first, text inside placed assets counted under the placement (posedAsset in vault.ts, what PosedAsset draws); fitInputs: what a canvas report also depended on (bound words, placed assets), so design:check knows when it's stale
  routes.ts          — a project's pages as a route tree (buildRouteTree), normalizePath, nameFromPath
  project.ts         — ProjectData/PageDef/PageHead/PagePlacement types, tier cascade (resolvePlacement), the grid's version (upgradeGrid), groups (`kind: 'group'`, a block with no component: componentOf answers for both; parentOf/childrenOf, nest = the one walk of the block tree that the export, editor and layers share, containerCols, placedAt (kept inside a group's columns), pageRow, reparented, readingOrder, hiddenAt), wireframes per tier; pinned blocks
                       (`pin`: fixed to a screen edge/corner on every tier, `at[tier].pin` moves it, `reserve` keeps the edge clear: pageInsets,
                       pinStyle), `bounded` blocks (scroll inside, screen-high: boundedMax), backdrops (meta/page `backdrop`, safeBackdrop; `live`: a sky (WebGL nebula + stars) or a video over it, liveBackdrop makes it safe, the `backdrop` runtime draws it, the CSS one stays as the fallback),
                       in-place sections (page `sections`: other pages' grids as `<section id>` on it, :target-switched, links → #id, stepped by
                       arrows / PageUp-Down / one wheel gesture / a vertical swipe through the hash (alchemySections in generator/page.ts);
                       a switch rewrites in place where the browser has View Transitions: blocks paired by kind and order keep their place and turn into
                       the new section's as the projection pulse reaches them; between pages, shared pins and (pages without sections) blocks carry over (carryCss);
                       pageSections resolves them, every generator caller passes them)
  projectSync.ts     — keeps store.projects and projects/ on disk in step (load, debounced writes, watch; disk wins a conflict; carries a browser's pre-disk projects over once)
  live.ts            — livePage(): the HTML export + links kept inside /live + live reload + console bridge (posts to the Live canvas)
  liveChecks.ts      — problems across a project's pages, for the Live canvas
  generator/page.ts  — a page's output, two formats from the same parts (pageParts): generatePageTSX (Next.js page: `metadata` export, next/script) and generatePageHTML (one plain HTML file: head tags, inline <style>, behaviors in a <script>). Responsive CSS grid (mobile-first @media per tier)
  store.ts           — Zustand store: projects (working copy; disk via projectSync, not persisted) + project edit actions, and this browser's view (canvas, page, Fab editor, palette, vault window), persisted
  scenes.ts          — the canvas grid and navigation helpers
  assets.ts          — IndexedDB blob store for sketch images (putAsset/useAssetUrl); state keeps only assetId
  devices.ts         — breakpoint tiers (mobile-first: mobile <600, tablet ≥600, desktop ≥1024), tierOf(), DevTools-style device presets
  penCalibration.ts  — per-source pen area calibration + sideways hold (localStorage), boundsFromTrace(), penToSheet()
  sketchErase.ts     — precise (partial) eraser: cuts strokes, converts touched shapes to strokes
  library/           — the component library. Fabricator, the Web canvas and generator/page.ts all use this.
    theme.ts          — Theme = token name → raw CSS value; GLOBAL_THEME; each project owns a COPY (copyTheme); `ship`: the tokens the real build defines under the same names (a hand-off's one set); `shipAs`: what the build writes instead where it differs (a next/font variable for a font the mockup links)
    fonts.ts          — a project's web fonts (`meta.fonts`: family + weights, set in Project settings) → one Google Fonts link in both exports and the previews
    recipe.ts         — Recipe format: anatomy (part tree) + props + variant axes + states + named behavior; ProjectComponent (a project's owned copy, with `origin`)
    css.ts            — recipe + theme → native CSS (tokens → CSS vars, variants → [data-*], states → pseudo-classes); optional selector scope
    markup.ts         — recipe + a placement's props/options → native elements (JSX-compatible, or plain HTML with `html`); shared by exported code and RecipeView
    edit.ts           — pure recipe editing: style layers (base / variant option / state), addOption/removeOption
    sets.ts           — library "box sets": Core (Button, Field, Card), Navigation (Nav Bar + Brand, Nav Link), Carousel (Carousel + Hero Slider, Media Card), Content (Tabs + Accordion), Controls (Orb stick). LIBRARY = all sets' recipes
    recipes/          — recipe files per set. Format supports: list props + `repeat` parts ({item.*}), part-level `states`,
                         option states (`variants[].states[option][state]`: action glows gold, danger ember; after the shared states),
                         `textTransform`, `backdropBlur`, `borderStyle`, corner `ticks`/`tickColor` (a ::before inside the edge);
                         a `transition` turns calm under prefers-reduced-motion (colors/opacity only); lists inside list items
                         (PropDef `lists`, `repeat: "item.tags"`); a link to the page it's on gets aria-current="page" (markup `here`),
                         `responsive` deltas per tier, or from a component width of its own (`"1248"`; widthKeys), all emitted as @container queries — content areas set container-type: inline-size
                         `when: "item.x"` (per-item conditions); scroll tracks (scroll / snapAlign / basis / aspect / objectFit)
    behaviors/        — runtime catalog (BEHAVIORS): self-contained JS per behavior (carousel incl. autoplay, tabs, burst: the press
                         firework, 8 petals in the part's line color or `colors`, clipped, calm = a rim flash; alive: sets data-alive
                         always / while its section shows / while focused, styled by the `alive` state; leader: a 1px line, level or one 45° elbow, from one selector to another (default selected tab → shown panel), drawn in, hidden when stacked or under `leader-min`; orb: the orb stick — zones by where a pointer goes down (stick / tap = button 1 / ring top = button 2 / side), a bubbling cancelable `orb` event per thing that happens, and unless a listener takes it over, the site: the stick dials the in-place sections, button 1 presses the section's lit button or opens the next tab or scrolls, button 2 goes back; backdrop: a page's live backdrop — the WebGL sky, or a muted video loop — paused when hidden, still when calm; projection: the part looks projected from the orb ([data-role="orb"]): scanline rings and a pulse behind its contents, its edge shimmering (shared SVG noise filters, near/mid/far), pulses on a timer, hashchange and `al-projection-pulse`; on appearing and on a section change the pulse draws the page in, each block flickering on as the ring reaches it (replaces the sections' rise-in); still when calm); cori: the site's guide, the butterfly + her plate as one component; on a page (.page-main) she flies, in a component preview she perches on her plate (data-cori-size sm/md/lg, data-cori-alpha); the kit butterfly as projected overlay (rings from the orb across her wings, rim shimmer, the pulse lights her, wing dropouts), sparks out of the orb, lands on top edges of what matters (lit action, selected tab, current link), rests on frame corners, visits the orb, idles every 8–20 s, answers the orb's ? and section changes, each landing a projection pulse, a leader from her plate while she sits; calm: no flight). Recipes NAME a
                         behavior + settings (`behaviors: [{type, params}]`); parts mark roles with data-role; controls use
                         `untilReady` (hidden until the runtime attaches). RecipeView runs the runtime on the preview (its invisible sizing copies, `still`, run only runtimes marked `shapes`: the ones that change layout, carousel and tabs);
                         generator/page.ts embeds the same source (fn.toString) in the export — preview = output

workbench/
  canvases/
    LiveCanvas.tsx               — the project running at /live in a device frame; console, checks, phone
    IdeationCanvas.tsx           — one bible page live from disk, full screen: pan/zoom, tool rail, page controls + map in CanvasPanel. Read is a tool (H)
    FabCanvas.tsx                — editor + file dropdowns; the rail shows each editor's tools. Same shell as Ideation
    WebCanvas.tsx                — a web project's page in layers (wireframe, layout, preview), see-through; route tree + page fields in the panel box
  hooks/
    useCurrentProject.ts   — the open workspace project's web project (lastProjectId), undefined when it has none
    useWorkspace.ts        — every workspace project (bibles on disk + web projects, lib/workspace.ts) and the open one; read/write/trash a bible whole
    useDesignDoc.ts        — loads a bible + page from design/, follows disk over SSE, saves with mtime conflict checks
    useDesignEditor.ts     — useFileDraft (any file: local draft, undo, autosave, conflicts; warn sooner: a version on disk that isn't its own, under unsaved edits, holds the save behind StaleBanner (Take theirs / Keep mine); `version` says what counts as the same copy: the Web wireframe's leaves out the size its device sets, wireVersion) + useDesignEditor (useDesignDoc + draft + fit reports)
    useVault.ts            — vault assets + palettes live from disk, one shared copy and watch; create, save, delete
    useTrace.ts            — tracing image under a sheet: per browser (IndexedDB blob `trace-*` + localStorage settings), never in the file
    useSheetView.ts        — pan/zoom over one sheet, fit, recenter, view keys (shared by full-screen canvases); touch: two fingers pinch and pan (pinchView)
    useViewOnly.ts         — phone mode: a screen under 600 px, or touch with no mouse → the canvases only show and move around (one finger pans, a tap opens a link): rails keep only Read, no tool menus, edit boxes, undo, panel controls, long-press menus, drops, vault, edit keys or New project/settings; Live keeps its read-only boxes
    useVectorTools.ts      — tool in hand, selection, active layer (its `apply` puts new elements on it), tool menu changes, pen, drawing keys, the artboard's `edit` (vt.edit), for any canvas editing a vector page (Ctrl + wheel steps the active layer on Ideation and Fab)
    useToolStyles.ts   — each drawing tool's settings + favorites, in localStorage
    useSheetPen.ts         — tablet pen on the fixed Ideation sheet: source, sideways hold, calibration, off-sheet handling
    usePenBridge.ts        — subscribes to /api/pen while enabled (pen is grabbed only while subscribed)
  ui/
    Slider.tsx        — NotchedSlider: snap-to-notch, pill badges, hover tooltip
    SectionLabel.tsx  — uppercase tracked-out section heading (sm/md sizes)
    Toggle.tsx        — pill switch (sm/md sizes)
    PickList.tsx      — app-drawn dropdown (groups, stays open until a pick); used where a native select closed on release (Fabricator)
    TextInput.tsx     — styled text input with className passthrough
    SketchStroke.tsx  — sketch stroke renderer; per-segment width when the stroke has pen pressures
    DeviceBar.tsx     — DevTools-style viewport bar: grouped device dropdown/Responsive, W×H inputs, rotate, tier badge
    DesignArtboard.tsx — block DesignPage → fixed artboard: blocks flow into a 12-col grid; measures + reports overflow; edit = select + span grip
    DesignInspector.tsx — block page edit panel: page fields, add block, per-type block fields, knowledge layer, topic status
    VectorArtboard.tsx — vector page as SVG: render, link navigation (a placed piece's link arrow drawn after every element, LinkBadges in shapes.tsx, so a nearer piece never covers it), fit report; edit = drawing tools (select/shapes/attached arrows/text/pen/erase; a line end attaches only near a shape's edge or onto a small shape, Ctrl/Alt/Cmd places it free; a moved line moves whole, unsnapped, its attached ends letting go, and a selected line is grabbed anywhere in its box; several picked (a group) get one box whose handles scale them all: scaleElements, corners even, Shift or a side stretches; a drag never selects page text). Its parts in vector/:
    vector/           — gesture.ts (tool + gesture types, geometry helpers), useGestures.ts (the pointer engine), shapes.tsx (how each element draws, PosedAsset), overlays.tsx (selection, handles, footprints, previews), clipboard.ts (Ctrl+C/X/V between any vector sheets, per browser)
    VectorKit.tsx     — the vector tools' UI every vector canvas shares, fed by useVectorTools: VectorRail, VectorToolMenu, VectorBox (layers + properties)
    SheetShell.tsx    — a full-screen canvas's frame: SheetSurface (pan/zoom), Sheet, Banner, EmptyNote, SaveDot
    fab/              — Fab's panel parts: AssetFile (file box, FootprintPicker, DimsInput; a file's kind is fixed, "Copy as" makes a new file of another kind), ComponentFilePicker, EditorPicker, StructureCanvas (the Structures editor), AtomBars (a floor/wall/roof atom's strip-size bar and state bar)
    VectorInspector.tsx — vector page properties panel: geometry, style, text + topic binding, link, z-order
    ToolRail.tsx      — left tool rail: one master tool list, each canvas or editor shows a subset
    SheetPanel.tsx    — CanvasPanel contents for full-screen canvases: dropdowns, control row (PanelIcon: one square icon button size for recenter, grid, hand off, take in; PanelDivider between sets), minimap (layer pips docked outside the panel on its left, MAP_RAIL; `rail` for a canvas's own), panel toggles, box below; TraceFields (tracing image, in the page / file box), TraceMover
    Fabricator.tsx    — Fabricator parts (useFabricator, list, stage, options, styling): Library + project copies, layer style editor, theme editor
    LegendBox.tsx     — Ideation's Legend box (the Legend button beside Vault, store.legendOpen): the page's terms or all of them, each icon + word + plain words; shows only until Edit: then add a word the Shape doesn't have, a stored term's fields (a Shape word is read-only: edited on the Shape) (Delete everywhere: refused while a page draws it, &termUses=id), drop a vault icon on one, Accept or Hide new ones; Hide / Show here change only this page's legend (page `legendHide`, through the page's draft). Writes bible.json
    LayersPanel.tsx   — a vector page's layers in the box under the minimap: active layer, hide, lock, rename, reorder, per-layer element list; right-click a layer for its menu (rename, select all on it, hide, lock, move, delete)
    PaletteEditor.tsx — a palette on Fab: swatch sheet + panel fields (colors, name, use in pickers)
    AssetPicker.tsx   — AssetThumb: a vault asset drawn small, for the Vault panel
    vault/VaultParts.tsx — the vault window's parts: VaultWindow (drag, resize, kept in the store), VaultSearch + flyout chips, VaultTabs, slot grid (useSlotGrid, packSlots, GhostSlot)
    AuxDock.tsx       — auxiliary bars that float outside a panel's edge: Docked (wrapper; side + align + gap), AuxBar (pill shell), AuxButton
    FxFields.tsx      — an effect stack as controls (a card per effect, sliders from its params, + add): the inspector (selection) and the Shapes tool menu (next shape)
    vector/actions.tsx — the action registry on screen: icons (optional, else the glyph), runAction (applies, selects, keeps the clipboard), SelectionBar (the `bar` actions, docked left of the properties box)
    SheetMenu.tsx     — right-click menu on a vector sheet (Ideation, Fab): duplicate, front/back, plane, Edit in Fab, delete; Select all on empty. useRowMenu: the same menu on a right-clicked row in the layers box or the selection list
    ToolMenu.tsx      — tool panel beside the rail: favorites bar + the tool's parameters; Snap to grid (styles.select.free) on select/shape/text
    StyleFields.tsx   — controls shared by ToolMenu and VectorInspector: notched sliders, swatches (palette in use), segmented picks, border fields, transparency
    web/              — the Web canvas's parts: CodeBox (output), PageGrid (the export's grid for the canvas: mainStyle/cellStyle, measured tracks, a group's tracks), WebLayers (sketchPage/pageSketch, WireframeLayer, LayoutLayer, PreviewLayer, PlacementCell, Sizer), LayoutEditor (how blocks draw, + ComponentsBox, VariantsBox), useLayoutDrag (its pointer work: the container under the pointer, placing, move/resize drags, newPlacement), LayoutMenu (the right-click menu + useBlockActions, shared with the keys), BlockFields (BlockInspector), RouteTree, PageFields, NoWebProject (Web/Live when the project has no web project), WebChrome (minimap, layer pips, column bands)
    PageMap.tsx       — Ideation minimap: elements simplified by type (rails and arrows keep their width and bend, opacity kept), viewport box, click to move; a tall page's map is capped in height
    RecipeView.tsx    — renders a recipe live as native elements + RecipeStyles (generated CSS, scoped per project); PageAnchors (from WebCanvas) turns links to in-place sections into #id as the export does
    InstanceControls.tsx — option/prop pickers for ONE use of a component (Fabricator preview, a Web layout block)
  shell/
    SceneNavigator.tsx      — scene grid navigation (arrows + labels)
    CanvasPanel.tsx         — top-right panel above all canvases: switcher, project picker (ProjectPicker.tsx; settings in ProjectSettings.tsx), per-canvas slot (CanvasPanelSlot), vault button
    VaultButton.tsx         — file vault toggle, at the bottom of CanvasPanel (Ideation and Fab only); LegendButton beside it on Ideation
    FileVault.tsx           — the file vault window (vault/ on disk) on Ideation/Fab: search, sort, tabs per kind, slots (long blocks take two), hover card (size, delete), drag to reorder (per browser) or onto an Ideation page to place there (VAULT_DRAG). Ideation picks arm placing (store.vaultArmed) or set the color pickers' palette; Fab picks open the file. Right-click (VaultMenu): place/open, Edit in Fab, Duplicate, Copy as another kind (new files, opened on Fab), delete
    Ask (workbench/ui/Ask.tsx) — the app's own name box / confirm / notice: await askText / askConfirm / tell (AskHost in app/page.tsx). Never window.prompt/confirm/alert: VS Code's browser refuses them
    PopMenu (workbench/ui/PopMenu.tsx) — the frame every right-click menu shares (SheetMenu, VaultMenu): portal, kept on screen, closes on a press elsewhere/wheel/Esc
```

---

## Architecture rules

**Phone mode is view-only** (`useViewOnly`): a new edit path (a tool, box, menu, key) must check it, or go through what already does (ToolRail, useVectorTools.edit, SheetPanel, SheetSurface, useSheetView's keys). The smoke test's phone pass tries to edit every canvas and fails on a write.

**Canvases are full-screen components, not widgets.** Each one renders its sheet with `useSheetView` (pan/zoom), its tool rail, and its panel with `SheetPanel` portaled into `CanvasPanel` (`CanvasPanelSlot`). Only the active canvas is mounted. Layers on a canvas are picked with pips left of the minimap, 1/2/3 and Ctrl + wheel.

**Local only, safe by default.** The API reads and writes this computer's files with no login, so nothing else may reach
it: `npm run dev`/`start` listen on 127.0.0.1, `middleware.ts` refuses requests not addressed to localhost, and phones
get Live pages only through the read-only gateway (`lib/server/phoneShare.ts`: GET /live/… and the reload stream, off
after 30 minutes). Keep it that way: never bind the app to the network or widen the gateway's allow-list.

**Files on disk are the source of truth, shared with the agent.** Design bibles (`design/`), vault assets and palettes (`vault/`), web projects (`projects/`): each has an API route that validates writes and refuses stale ones (`x-base-mtime` → 409), and an SSE watch so the canvases follow edits made elsewhere (the agent, another tab). Browser storage holds only this browser's view (open canvas/page, tool styles, tracing images, vault order).

**Projects.** Everything page-shaped — pages, layouts, wireframes, components, theme, the device — lives per project in `ProjectData`, one file per project in `projects/`. The store keeps the working copy (`store.projects`), so canvases edit through the store's actions as before; `lib/projectSync.ts` writes changes to disk and pulls outside changes in. Web, Live and Fab's Components follow `lastProjectId` (`useCurrentProject`, the workspace project picked in the panel header) and `project.activePath`, so picking a page anywhere switches them together.

**Component library (v2) — copy, don't link.** `lib/library` holds global recipes and the global theme. A project owns copies: `project.components[id]` (`ProjectComponent`, with `origin`) and `project.theme`. Editing a project's copy never reaches the library or another project. Within a project every placement references the project's one copy; a placement carries only its own `options` (variant picks) and `props` (text etc.). To make one use look different: set its options → or add an option to the component → or duplicate the component. Native-first output: real `<button>`/`<input>`/…, CSS variables, `[data-*]` variants, browser pseudo-classes — no runtime dependencies.

**Behaviors — the JSON names, the catalog implements.** Dynamic features never put code in a recipe: `recipe.behaviors` names a runtime from `lib/library/behaviors` with settings, and the runtime is a self-contained function (no imports — its source is copied into exported pages). Progressive enhancement is the rule: the component must work without the script; behavior controls ship `hidden` (`untilReady`). Runtimes use only Baseline-widely-available browser APIs.

**Breakpoints are mobile-first tiers** (`lib/devices.ts`): `mobile` / `tablet` (≥600) / `desktop` (≥1024). Page wireframes are stored per tier (`project.wireframes[path][tier]`, `PageSketch`). Layout placements are mobile-first on a fine grid (8 / 12 / 24 columns, rows at least 32px that grow with their content; `upgradeGrid` carries projects from the old 4 / 8 / 12, 80px grid over on read and write, exactly: two new rows + gutter = one old row): base `col/row/span/hidden` = mobile (8 cols); `at.tablet` / `at.desktop` hold only the fields that tier changed (`withTierGeom`), and `resolvePlacement(p, tier)` cascades upward, scaling inherited geometry to 12 / 24 cols. The device lives on the project (`project.viewport`) for the Web canvas; Live keeps its own per tier. `generator/page.ts` emits the same cascade as mobile-first `@media (min-width)` CSS. Pinned blocks render after `<main>` (its `container-type` would otherwise be the containing block of `position: fixed`), each its own inline-size container; the Web canvas draws them over the first screen and the grid inside the kept-clear edges.


---

## Output purity — the Workbench is not its output

**Recipes and themes store raw web values, never workbench or framework identifiers.** A recipe (`lib/library/recipe.ts`) holds CSS property values, token names, semantic part kinds, variant axes, states and named behaviors; a theme holds token → raw CSS value. No Tailwind classes, React props or JSX patterns.

**The generator is the seam.** `lib/generator/page.ts` turns a page into output; formats are added there, not in the recipe format. Today: plain HTML (`generatePageHTML`, what Live serves) and a Next.js page (`generatePageTSX`), both from the same `pageParts`. The Web preview (`RecipeView`) and the export use the same `css.ts` / `markup.ts`, so what the preview shows is what ships — keep it that way: a recipe field that the preview renders must reach both outputs.

**Test for a new recipe field:** can a plain HTML/CSS output use the value without translation? If not, it belongs in the generator.

---

## Git — pushing and merging are the user's call

**Commit on a branch, never on `main`.** Commits are local and need no go-ahead. For each one:
- On `main`, first `git switch -c <short-name-for-the-work>`.
- Only work the user asked for. Stage files by name, never `git add -A` or `git add .`. Leave out scratch files,
  personal data (`projects/`), anything the user said doesn't ship, and anything that looks like a secret.
- `npx tsc --noEmit`, `npm run lint` and `npm test` pass first. Don't commit around a failure: report it.
- Unrelated work goes in separate commits. A short subject says what changed, the body says why.

**Never push, and never ask or offer to.** The repo is public: a pushed branch is published before anyone reviews it.
The only thing that allows a push is the user running **`/nowyoumaypushdonkey`**. It covers that one run (one branch,
one pull request), then the rule applies again. "Go ahead" on a task means the task, never a push.

**Never merge.** `main` takes changes only through pull requests (GitHub ruleset "main: PRs only", no bypass), and the
user merges them.

---

## Dev commands

```bash
npm run dev      # start dev server on :3000
npm run build    # production build
npm run lint     # ESLint
npm test         # unit tests (Vitest); npm run test:watch while working
npm run parts:build / asset:render / asset:info / page:render / bible:export / bible:handoff / bible:intake / terms:scan   # vault parts as code, pictures of them and of pages, summaries, copied Shape words (see scripts/)
```

`npm test` runs a few tests (Vitest, Node, `*.test.ts` next to the code; `*.test.tsx` run in jsdom: the canvas smoke test (every canvas mounts on the real files, writes refused, fails on a render loop), useFileDraft (warn sooner), and preview = export (lib/generator/preview.test.tsx: RecipeView and the export's markup and CSS, every component and option and every placed block on star-survey; projects/ isn't committed, so where it's missing (CI) the star-survey parts skip)), kept small on purpose: only what's easy to break and costly when it does. The edit ops every tool uses (duplicate, copy/paste, groups, floors carrying pieces, locked layers), the export (escaping, both formats ship the same, the mobile-first cascade), the API's guards on disk (stale saves 409, invalid 422, ids can't leave their folder, vault pieces in use), the phone gateway's allow-list, and every registered action and effect (tools.test.ts: the page still validates; flips and turns undo themselves). CI also runs `design:check` (every content file) and `parts:build -- --check` (each part matches its vault file). Add a test when a bug is fixed (one that failed first) or a new guard appears, not for coverage. Canvas interactions aren't automated: verify UI changes by running dev and exercising the canvas.

---

## Patterns to follow

- **Adding a rail tool:** add it to the master list in `workbench/ui/ToolRail.tsx`, then to the canvas's subset (`toolsFor([...])`); drawing tools get their settings in `lib/design/toolStyles.ts` and a menu in `ToolMenu` (and `MENU_TOOLS` in `VectorKit`); the gesture goes in `vector/useGestures.ts`.
- **Adding a tool: pick its kind, then add one entry.** Every new tool starts at stage `lab` (a sky dot or tag in the UI);
  `stable` once it's earned it; `retired` to take it out of the menus while files that use it keep drawing. Never delete
  one automatically; that's the user's call.
  - *An action* (done once to the selection: flip, align, boolean): a pure op in lib/design, then an entry in `ACTIONS`
    (`lib/design/actions.ts`): label, glyph, keys, `bar` for the selection bar, `when`. Keys, menus and bar pick it up.
  - *An effect* (a lasting look on an element: roughen, blur, shadow): a file in `lib/design/fx/` exporting an `FxDef`
    (params with ranges; `shape` to reshape the outline or `filter` for an SVG filter), listed in `FX`. Sliders, validation,
    the toolbar and solids pick it up.
  - *A rail tool* (a new kind of drag on the sheet): the pattern above.
  `lib/design/tools.test.ts` runs every action and effect on a page with one of everything; new entries are covered.
- **Adding a small menu next to a panel (a hot bar, pips, a picker):** don't squeeze it inside the panel. Wrap the panel in `Docked` (`workbench/ui/AuxDock.tsx`) and give it an `AuxBar` of `AuxButton`s: it floats just outside the panel's edge (left/right/top/bottom) and moves with it. In use: the minimap's layer pips (left), the Shapes tool's favorites (right of the tool menu), the selection bar (left of the properties box).
- **Adding a box under the minimap:** a `PanelToggle` in the canvas's `panels` and its contents in `below` (one box open at a time).
- **Adding a file type on disk:** an API route (validate, mtime check, write + rename) + a watch route (`watchFolder`) + a hook or sync module that follows it over SSE.
- **Adding a library component:** a recipe in `lib/library/recipes/`, added to a set in `sets.ts`; dynamic parts name a behavior from `lib/library/behaviors`.

---

