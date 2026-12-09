### Review a diff

**Intent, then reviewability, then one dimension at a time.** For a pull request, a branch,
a range of commits, or uncommitted work somebody hands you.

Check the floor in `SKILL.md` first. A small, reversible, one-concern diff gets steps 1 and
3 and a two-sentence answer, and none of the rest.

1. Fix the scope, and say what it is. `git diff origin/HEAD...HEAD` for a branch,
   `gh pr diff <n>` for a pull request, `git diff HEAD` when the work is uncommitted. If
   both a range diff and a working tree exist, review both and say so, because the half you
   skip is where the unfinished part lives.

2. Take a focus if you were given one. "Check the error handling in the new API", "look at
   the payment flow". A focus raises the depth on that area and lowers it everywhere else.
   It does not narrow the scope, because a blocking defect outside the focus still blocks.
   Say in the review which parts got the deep pass and which got the light one, or the
   author reads a focused review as a full one.

3. State the intent in one paragraph, and say where you got it: the description, the commit
   bodies, the linked issue, the conversation. If none of them say, ask. A diff reviewed
   with no intent produces design opinions, which is the least useful review shape there
   is.

4. Judge reviewability before content. Is it one concern, or a refactor and a feature
   travelling together? Does the description describe this change? Are generated files
   mixed in with hand-written ones? Is it small enough that a careful read is possible? When
   the answer is no, that is the review. Say what to split and stop, because findings from
   inside an unreviewable diff will be re-litigated after the split anyway.

5. Pick the dimensions. A pull request is reviewed on up to four dimensions, defined below:
   correctness, code organization, test coverage, and performance. Read the diff and choose
   the ones it needs, using each dimension's "Review it when" line. State the choice and one
   reason for each dimension you skip, before you start. The user can then add one back. If
   the user named the dimensions, use theirs.

6. Review the chosen dimensions one at a time, in the order below. Finish one before you
   start the next, and report its findings under its own heading. One question per pass
   keeps a pass from drifting into the others. A reviewer asked about everything at once
   returns mostly style, because style is the easiest thing to see. Correctness goes first
   because its findings change the code that the other dimensions judge.

   For a large or high-risk diff, one pass can still be too much for one context. Split
   that dimension into angles per `playbooks/fan-out-reviewers.md`, then finish with a gap
   sweep before the next dimension starts.

7. Add the checks that belong to no single dimension. Name what is in the diff that the
   intent does not need. Run `playbooks/audit-the-claims.md` over the description and any
   report. For agent-authored work, also check the list in `SKILL.md` under "Reviewing work
   an agent produced".

8. Verify before reporting, and before dismissing. Read the enclosing function, grep the
   callers, run the touched test. Reproduce a finding on the real code path when you can,
   and label one you could not reproduce. Dismissal needs the same evidence as a finding,
   since a confidently wrong dismissal is how a real defect gets closed.

9. Rank, cut, and deliver per `playbooks/deliver-the-review.md`. Open with one table that
   has a row for every dimension, chosen or skipped:

   | Dimension | Assessment |
   | --- | --- |
   | Correctness | one or two sentences: what you checked and what you found |
   | Code organization | skipped: a one-line fix in an existing function |

10. Remove any checkout you made for the review, and the local branch you fetched into it.
    A `git worktree add` from a session's scratchpad is registered in the author's repo and
    outlives the session, and a later cleanup reads it as somebody's work in review.

    ```sh
    git -C "$repo" worktree remove --force "$checkout" && git -C "$repo" branch -D "pr-$n"
    ```

## The four dimensions

### Correctness

Does the change do what it says, with no unintended side effects and no unknowns missed?

- **Review it when** the change alters runtime behavior. Skip it only for a diff with no
  runtime effect, such as comments or docs.
- **Look for** a reachable input or state that produces a wrong result. Look for a side
  effect outside the intent: a caller that now gets a different value, state or stored
  data written in a new shape, a retry that now runs twice, and an old and a new version
  running side by side during a rollout. For every deleted line, name the invariant it held
  and find where the new code keeps it.
- **Unknowns.** List each fact the change depends on but does not establish, such as the
  shape of production data, the ordering of two events, or how an external API behaves on
  failure. Check each one, or report it as an unknown with what would settle it.
- **Leave out** test coverage, which is its own dimension. Do run the tests that exercise a
  finding.
- In Claude Code, run the `code-review` skill here. Its output is this dimension's
  candidate list, not the review.

### Code organization

Does the implementation use the patterns this codebase already uses, in clean, organized
code?

- **Review it when** the change adds or moves a module, an abstraction, a public function,
  or more than a few lines of new logic. Skip it for a fix inside one existing function.
- **Look for** a second answer to a question the codebase already answers. Quote the
  existing pattern and where it lives. The `consistency` skill owns that search. Look for logic in
  the wrong layer, a helper that duplicates one that exists, and two code paths that must
  now stay in sync by hand. Look for scaffolding, dead branches, and names that describe
  history instead of behavior.
- **A finding names its cost.** That cost is the change it makes hard, the state it lets
  drift, or the caller it will surprise. Without a cost it is a preference, and `SKILL.md` drops those.
- Load the `unslop-*` skill for the diff's language. Its rules are the standard here.

### Test coverage

Do the tests prove the behavior the change claims, at the right level?

- **Review it when** the change alters behavior or adds tests. Skip it for a diff with no
  behavior change and no test change.
- **Property tests** belong where behavior holds across a range of inputs: ordering,
  idempotency, round trips, limits, and state machines.
- **Integration tests** belong where the change crosses a boundary: a database, a queue,
  another process, a network call, or concurrent work.
- **Example tests** belong only where one case is worth naming, such as a regression or a
  case the spec calls out. A pile of fixed examples where a property was needed is a
  finding, because it covers the cases somebody thought of and nothing else.
- **Look for** claimed behavior that no test covers. Look for a test that would still pass
  if the behavior broke: one that asserts a log line, a mock's return value, or only that
  nothing threw. Where it is cheap, break the code and confirm the test fails. Look for
  tests left over from an approach the change replaced.

### Performance

Is the implementation bounded and fast enough at production size?

- **Review it when** the change adds or alters a loop, a query, a batch, a retry, a queue,
  a cache, a lock or connection held across a wait, a payload sent to a model or a user, or
  code on a hot path. Skip it otherwise.
- **Name the bound** for each of those: the most items, attempts, bytes, or seconds it can
  take. An unbounded one is a finding once you name the input that grows it.
- **Look for** a limit applied before the ordering that picks the right rows. Look for
  retries that multiply when two layers both retry. Look for a connection or lock held
  while awaiting something slow, which starves a pool. Look for a payload truncated before
  it reaches its reader, and for work repeated per item that could run once.
- **A finding names the load and the result.** The load is the input size or traffic. The
  result is the latency, exhaustion, or cost that follows.

## Rereview a new head

On every rereview, fetch the current head and base, and review the whole PR diff against
that base, across every chosen dimension. The diff since the last reviewed head shows where
to look first. It does not replace the full review, because a fix can break code it never
touched.

- Choose the dimensions again. A new head that adds a query or a module can need a
  dimension the first review skipped.
- Give every earlier finding a disposition with current evidence: fixed, still open, or no
  longer applicable. Trace or run the path for each one marked fixed.
- Look for defects beyond the fixes.
- Open with the head and base you reviewed and the dimension table, for example: "Reviewed
  `<head>` against `<base>` across all four dimensions."

**Reply:** the scope you reviewed, the intent and where it came from, the dimension table,
then for each chosen dimension its findings in rank order. Then what you dismissed and why,
and what you did not reach.
