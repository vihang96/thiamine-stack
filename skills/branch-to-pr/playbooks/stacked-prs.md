### Stacked PRs

**Each pull request targets its parent's branch, and the stack lands bottom first.** For a
change too large to review in one piece, and for a follow-up that depends on work still in
review.

**Name what the split buys before making it.** A separate rollback boundary or deploy window
is worth a second pull request only if it is real. Check that the pieces deploy apart, and
check how the migration runner applies pending migrations. Do not assume either.
A small follow-up whose risk the repo has already accepted elsewhere belongs in the parent.
Generated files, such as a migration's schema snapshot, repeat in every piece, and the
reviewer reads each copy. When the case is close, propose one pull request and offer the split.

Check for the tool before doing this by hand:

```sh
gh extension list | grep -q gh-stack && echo "use gh stack"
```

With `gh stack` the tool owns the base wiring and the restacking. Without it, the same
stack is a branch off a branch and `gh pr create --base <parent>`. The rules below hold
either way, because they are properties of how GitHub treats a chain of branches rather
than of any tool.

`gh stack` is per repository. A change spanning repos has one stack in each, and nothing
ties them together but the branch names and your description.

## With gh stack

```sh
gh stack init                 # start a stack on the current branch, targeting trunk
gh stack add feat/next        # add a branch on top of the current one
gh stack submit --open        # push and create or update the PRs, ready for review
gh stack view --short         # the chain, bottom first
gh stack rebase               # restack after the bottom moves
```

**Pass `--open` to submit.** The flag exists to mark pull requests ready for review, so
without it they stay drafts, and a draft requests review from nobody and sits. Confirm with
`gh pr view` rather than assuming the flag worked.

**Never run `gh stack merge`.** It merges the whole stack, and `--yes --squash` does it
without prompting. Merging is the human's after approval, and this is the single command
that would take that decision away.

## By hand

```sh
gh pr create --base feat/parent --head feat/child --title "..." --body "..."
git rebase --onto feat/parent <old-parent-sha> feat/child
git push --force-with-lease
```

Use `--force-with-lease`, never `--force`. The lease is what stops you overwriting a commit
someone pushed while you were rebasing.

A pull request opened against the default branch by mistake shows every commit from every
ancestor. An enormous diff on the third pull request in a chain is that mistake, not a
large change.

## When a parent is squash-merged

A squash merge puts the parent's content on the default branch as one new commit that
shares no history with the parent's commits. Every child still carries those commits, so
GitHub reports the child as conflicting even where the content is identical, and the next
parent to land does it again one level up. "All mergeable" holds only until the next
squash.

Re-sync each child after every parent lands, without a force push:

```sh
git merge <parent-tip>                         # the child must hold the parent's final commits
git diff --quiet <parent-tip> <squash-commit>  # the squash added nothing the parent tip lacked
git merge -s ours <squash-commit>              # record it as merged, since the child has it
git merge origin/<default>                     # then whatever landed after it
```

If the `git diff` reports a difference, the parent changed during merge, so merge the squash
commit normally and resolve the conflicts by hand.

## Rules that hold either way

1. **Keep each piece landable on its own.** The bottom merges first and lives with whatever
   is above it unfinished, so it cannot depend on a later piece to be correct. If the bottom
   only makes sense once the top exists, the change is split at the wrong seam.

   Split at rollback boundaries: each piece is something you would revert on its own. One
   piece per lane, per ticket, or per build step is a different cut, and it produces upper
   pull requests that rewrite the lower ones, migrations repeated across the stack, and
   more pull requests than the reviewers can get through. Every extra piece adds another
   review, another merge gate, and another squash re-sync.

   Cut completed work from the final implementation rather than replaying development
   history. Read each child diff against its parent and compare it with the final tree. If
   a child replaces or deletes code just added below it, move the final version into the
   owning pull request or combine the pieces. Keep an intermediate form only when it has an
   independent purpose, and state that purpose in its description.

2. **Say what the stack is, in every description.** Number them and link the parent. A
   reviewer looking at the third pull request cannot tell what is already reviewed below it.

3. **Treat a rebase as invalidating review above it.** Rewriting the parent rewrites every
   SHA above, so an approval now points at commits that no longer exist while still reading
   as an approval. Nothing on GitHub marks this. Say which pull requests were rebased and
   ask for another look.

4. **Never enable auto-merge on a stack.** Every pull request except the bottom targets an
   unprotected parent branch and reads as mergeable immediately, so auto-merge collapses the
   stack into itself in the wrong order.

5. **Land bottom first, one at a time.** GitHub retargets a child's base when its parent
   merges. Confirm the retarget landed before touching the child rather than assuming it.

6. **Close a child before folding it into its parent.** Pushing the child's commits onto the
   parent's branch makes GitHub mark the child merged, not closed, and its branch may be
   deleted with it. `gh pr close` then fails, and the list shows a merge that never reached
   the default branch on its own. Close it with a comment pointing at the parent, then
   fast-forward or cherry-pick.

**Reply:** the stack bottom first, from `gh stack view --short` or
`sh scripts/pr-status.sh --stack <top-branch>`, whichever the repo supports. Name the
lowest pull request that is not ready, because that one blocks everything above it. Say
whether the pull requests are drafts.
