# Alchemy Lab — log

## 2026-12-22 — decided: commits are free on a branch, pushes are the owner's
Decided: agents commit on branches without asking; only /nowyoumaypushdonkey (was /nowyoumaycommitdonkey) allows a push, which opens a PR; the owner merges (agents k-commits).
Why: main takes pull requests only, so the merge is the review; the repo is public, so a push publishes before it.

## 2026-12-14 — pre-commit review: 7 fixed
Fixed (code review, high): hand-off tokens with no ship list ship them all; guards reach AGENT.md without kinds and from any page (overview included), in shape:draw too; take-in keeps the owner's decision/about/guard on build items and doesn't re-stamp or rewrite unchanged ones (intake.test.ts); a malformed bible.json gets 422s, not 500s (routes.test.ts, failed first); shape:draw stops on a broken bible instead of looping.
Open: 3 lint errors already committed (ProjectSettings unused _, Ask expression).

## 2026-12-14 — shape: four kinds confirmed
Decided: recipe, runtime, export, hook are kinds (there are many of each), answering design:check's kind-or-thing questions.
Open: the rest of The Shape and topic summaries as the user reads them.

## 2026-12-14 — fixed: hand-off text per bible; kind-or-thing warnings
Fixed: AGENT.md had star-survey's lines (Cori, the moth, Home's sections) in every bible's hand-off; now generic, and a bible's own rules come from its overview page's agent.rules (star-survey's moved there).
Changed: "kind or thing?" warnings stop once the kind is decided (validate.ts; shape.test.ts). build-agent set decided (the user's answer, 12-14).
Open: recipe, runtime, export, hook still ask "kind or thing?": for the user's read of The Shape.

## 2026-12-14 — decided: speed and gestures by hand
Decided: render speed and canvas clicks/drags are the owner's to check by hand, against budgets (quality k-by-hand): frame < 10 ms, click/key < 100 ms (never > 200), open < 1 s, long jobs < 10 s with progress.
Open: The Shape and topic summaries wait on the user's read.
Next: AGENT.md's "How to work" per bible (it hardcodes star-survey); tune the "sits among things" warning.

## 2026-12-14 — built: preview = export test (risk 4)
Built: lib/generator/preview.test.tsx (k-preview-output now checked): markup of every component and option, every placed block on star-survey, compared as DOM trees; the export contains it; the CSS matches and stays scoped. Fails first: tried with the fix out, and with an attribute dropped.
Found: section links drifted (purity e-anchor-drift): #id in the export, /path in the preview. Fixed with PageAnchors (RecipeView, provided by WebCanvas).
Open: an image part with no src is a placeholder div in the preview on purpose (none in use now; the test would flag one). Risk 3 (canvas UI by hand) and render speed are left. The shape still waits on the user's read.
Next: the user's read of The Shape.

## 2026-12-14 — built: the Web wireframe warns too (q-web-wire closed)
Found: the round trip was exact already; a device change (least page height) was what would look like someone else's edit.
Built: useFileDraft takes a `version` (what makes two copies the same); the Web wireframe's leaves out size (wireVersion, WebLayers.tsx). The opt-out is gone: every canvas that edits a file warns. Test: useFileDraft.test.tsx, Web case (fails with whole-page versions and with the check off).
Open: topic summaries and the shape still drafts, waiting on the user's read.
Next: the user's read of The Shape; then risk 4 (preview drifting from export).

## 2026-12-14 — built: warn sooner (k-warn-sooner)
Built: useFileDraft holds the save and shows a banner (Take theirs / Keep mine) when a version on disk that isn't its own arrives under unsaved edits: Ideation, Fab (files, palettes), Structures. Test: workbench/hooks/useFileDraft.test.tsx (fails with the check off).
Found: the silent clobber it fixes (state e-clobber): the watch moved the base mtime on, so autosave overwrote the agent's write. Risk 1 was happening, unseen.
Open: the Web wireframe draft opts out (q-web-wire). Topic summaries and the shape still drafts, waiting on the user's read.
Next: the user's read of The Shape; then q-web-wire or risk 4 (preview drifting from export).

## 2026-12-14 — built: canvas smoke test (k-smoke)
Decided: atomic writes and intake read-only (both guards). Risks: agent vs hand edits, render loops and slow canvases, canvas UI checked only by hand, preview drifting from the export. Build first: the smoke test.
Built: workbench/canvases/canvas.smoke.test.tsx (jsdom, a dev dependency now): all four canvases mount on real files, writes refused. Failed first: with the 12-14 bug put back it fails with the same error the user saw.
Shape: all 24 guards decided (the 19 from CLAUDE.md + k-stable-deps, k-smoke, k-warn-sooner, k-atomic, k-intake-readonly).
Open: topic summaries, kinds, things and links: the user reads The Shape and the index, fixes by typing on the page, then says what to promote. k-warn-sooner is decided, not built.
Next: promote the shape when the user has looked; then build k-warn-sooner (risk 1: agent vs hand edits).

## 2026-12-14 — confirming the draft
Decided: the 19 guards drafted from CLAUDE.md, as written (k-disk-wins reworded for warn-sooner). Build agent stays a kind (one per build). The artboard's stable-deps rule, with a canvas smoke test for render loops (k-smoke). Two tabs: warn as soon as the open page changes under unsaved edits (k-warn-sooner).
Shape: build-agent decided; guards 22 → 24, 21 decided.
Built: nothing yet. k-smoke and k-warn-sooner are decided, not implemented.
Open: the code-drafted guards (atomic writes, intake read-only); topic summaries and the shape's kinds/links; risks.
Next: confirm the rest of the draft, then build k-smoke (the check that would have caught the loop).

## 2026-12-14 — genesis (survey-first draft)
Decided: nothing yet. Drafted from CLAUDE.md and the code: 17 topic summaries (risks blank), all hypotheses.
Shape: kinds + 28, things + 15, links + 25, guards + 22 (all to confirm) on state, rendering, safety, purity, agents, extension, quality.
Open: whether CLAUDE.md's rules count as decided; two tabs on one page; a canvas smoke test for render loops; risks.
Next: confirm the draft with the user (the batch question first), then the rendering topic: the newest guard.
