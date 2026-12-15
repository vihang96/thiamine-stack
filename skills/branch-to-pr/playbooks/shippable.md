### Shippable

**Decide whether a human can approve and merge this without doing your work again.** For
"is this ready", "make sure it is shippable", and before asking anyone to review.

A human merges after approving. This playbook produces the evidence that approval can rest
on, and stops there.

1. Check the state is actually green, in every repo:

   ```sh
   sh scripts/pr-status.sh <branch> <workspace-root>
   ```

   Green in one repo and red in another is not green. Neither is a stale run from before
   the last push, so confirm the checks describe the current head rather than an earlier
   commit.

   For each check that covers the change, confirm that it ran, not only that it is green. A
   skipped job, or a passing command whose tests were skipped, proves nothing about those
   paths. Read the workflow's trigger conditions and the job's prerequisites. Then run the
   skipped check yourself, or trigger a run that executes it. Name each deliberate skip and
   say why it does not apply.

2. Confirm nothing is outstanding. No unresolved review threads, no thread resolved
   without a reply, and no comment you deferred without saying so.

3. Read the diff as a reviewer would, not as its author. Ask what a reader who has not
   seen the last four hours would need. Delete the debugging leftovers, the commented-out
   attempt, and the comment that narrates what the code plainly does. The `rules/RULES.md`
   scaffolding and comment rules apply here, and this is the last point where applying
   them is cheap.

   **For a code diff, delegate that read.** Hand the diff to `code-simplifier`, reproduce
   whatever it reports without fixing, and treat that list as review findings rather than as
   suggestions. Its non-edits are the valuable half.

   Delegate it because your own eyes do not find the defects that matter here: a guard that
   misses the case it was written for, a test that passes on a branch it never reaches, two
   files that disagree about a word. A green suite hides all three, and so does the author's
   own read.

   Run `code-simplifier` first and `unslop-prose` second, over the prose that survived it. A
   comment polished and then deleted costs two passes and buys nothing.

4. Check the description still describes the diff. Several rounds of review move code, and
   a `## Verification` section listing what you ran three pushes ago is worse than none,
   because it looks like evidence.

5. Verify the claim yourself, on the real surface. Run the tests, exercise the behavior the
   change is for, and say what you observed. Passing checks say the code did not break what
   was already tested. They do not say the change works, and no reviewer can tell the
   difference from the outside.

   If completion or cancellation deletes the test environment or its records, inspect that
   cleanup before starting. Choose a location that survives both test teardown and workspace
   cleanup. Save timestamped status transitions and relevant diagnostics there as the run
   progresses. A final query after cleanup cannot recover deleted rows, and overwriting the
   latest snapshot loses earlier attempts. Capture the terminal result before teardown when
   possible. After cleanup, open the saved history and confirm it still explains failures and
   retries, then link it with the verification result.

6. Say what you are not sure about. A reviewer who knows where you are uncertain reviews
   that part properly. One who is told everything is fine reviews nothing properly.

7. Check the other half. This playbook says the code is ready. It does not say the person
   whose name is on it can explain it, which is the `post-implementation` skill. Green checks
   on a change nobody can defend fails in review at best.

8. Stop. Do not merge, do not enable auto-merge, and do not approve it yourself. Hand over
   with the evidence and let the human decide.

**Reply:** the status line per repo, the verification you ran and what it reported, what
you cleaned up in the final pass, anything still uncertain, and a plain statement that it
is ready for approval. Never report ready for a repo you did not check.
