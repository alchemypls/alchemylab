---
name: nowyoumaypushdonkey
description: The user's go-ahead to push a branch and open a pull request. Only the user runs this, by typing /nowyoumaypushdonkey. Without it, never push or ask to (CLAUDE.md, "Git").
disable-model-invocation: true
---

# Now you may push

The user has allowed one push for this run: one branch, one pull request. Afterwards the CLAUDE.md rule applies
again: no pushes, no asking. The repo is public, so a push publishes the branch right away, before any merge.

Arguments: `$ARGUMENTS`. Anything in them goes first: which branch, what to leave out, a title.

1. **Find the branch.** The one named, or the current one. If the work is still uncommitted, or sits on `main`, commit
   it on a branch first, by CLAUDE.md's Git rules. If it's unclear which work is meant, ask.
2. **Read everything that would become public.** `git fetch origin`, then `git log origin/main..HEAD` and
   `git diff origin/main...HEAD`. Look in each commit, not only the final diff: a secret added and later removed is
   still published. Stop and report, without pushing, on a secret or token, personal data (`projects/`), anything the
   user said doesn't ship, or work that isn't part of this branch.
3. **Check.** `npx tsc --noEmit`, `npm run lint` and `npm test` must pass. If one fails, stop and report it.
4. **Push and open the PR.** `git push -u origin <branch>`, never `main`, never forced. Then `gh pr create` into
   `main`: the title says what changed; the body says why, what was checked and what was left out, and ends with the
   attribution line from the session's system reminder. If the branch already has an open PR, the push updates it.
   With no GitHub login (the agent box), stop after step 3 and say the branch is ready to push from outside.
5. **Report.** The PR link, its commits, what was left out and why. Then stop. Never merge: that's the user's, on
   GitHub.
