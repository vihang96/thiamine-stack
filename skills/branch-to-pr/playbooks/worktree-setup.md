### Worktree setup

**Create one worktree per repo the change touches, all on the same branch.** For starting
a change that spans services, and for adding a repo to a change already in progress.

1. Name the branch once. It is used verbatim in every repo, so pick it before touching any
   of them. The directory is the branch with slashes turned into dashes, so
   `feat/search-success-rate` lands at `tree/feat-search-success-rate`.

2. Decide which repos are in. Ask what the change actually edits rather than adding every
   repo that might be related. A service and the repo holding its published contract
   usually move together, and the contract has to land first, since the service depends on
   what it declares. A worktree in a repo you never edit is noise in every future audit.

3. For each repo, fetch and branch from the remote default rather than from whatever the
   local checkout happens to be on:

   ```sh
   git -C "$repo" fetch origin
   git -C "$repo" worktree add -b "$branch" "$repo/tree/$dir" origin/HEAD
   ```

   If git refuses because the branch already exists, it names the worktree that holds it.
   Use that one. Do not create a second.

   That start point leaves the new branch tracking the default branch. So a check for "does
   this branch have an upstream" reads true on a branch that has never been pushed, and a bare
   `git push` aims at the default branch. Push with `-u` at the first opportunity.

   When you write a check about unlanded work, test three cases: no upstream, an upstream that
   is gone, and an upstream that is the default branch.

4. Copy in what the repo needs and does not track. A fresh worktree has no gitignored
   build output, no generated code, and no `.env`. A pre-push hook that runs a formatter
   over generated sources will fail in a worktree and pass in the main checkout, which
   reads as a problem with your change. Check the repo's own notes before assuming the
   worktree is ready.

   Install dependencies in the worktree. Do not link or copy another checkout's. A package
   manager's workspace links are relative, so a borrowed `node_modules` resolves the repo's
   own packages to the other checkout's code, and nested installs are missing. A worktree
   with no install at all fails just as quietly: module lookup walks up out of `tree/` into
   the main checkout and finds its stale build. Both pass a type check against the wrong
   code. If the install needs credentials you do not have, say so rather than borrowing.

5. Check that the pieces will agree. A change spanning repos has to answer any shared
   question the same way on both sides, such as how an error is shaped or what a field is
   called. Use the `consistency` skill before writing either half, because a disagreement
   found after both are written is a rewrite of one of them.

6. Verify before starting work. Build or run the tests once in each new worktree, so a
   failure later belongs to your change rather than to the setup.

   Run that command inside the worktree, and scope anything you run from the main checkout.
   A worktree here is a directory inside the repo, so a recursive glob or a hand-rolled walk
   rooted at the repo top also walks the other branches. A test run counted that way passes
   partly on a branch nobody is working on. Do not assume `tree/` is ignored. Confirm that
   `.gitignore` lists it, and that each linter, formatter, and test runner excludes it. Ask
   each tool with its own ignore query, because several read their own config instead of
   `.gitignore`.
   A linter run from the main checkout that walks every worktree runs out of memory, and
   nobody measuring inside a worktree sees it. `node --test`, `find`, and anything you write
   ignore nothing. Anchor the pattern per source directory, and check the count is the one
   you expect.

**Reply:** the branch name, each repo and its worktree path, what you copied in, and the
result of the verification in each. If a repo was considered and left out, say which and
why, because that is the decision most likely to be wrong.
