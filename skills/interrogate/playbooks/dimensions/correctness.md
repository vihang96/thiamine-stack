Review this PR for correctness, no unintended side effects, and no unknowns missed.

Work only this dimension over the complete pinned diff and its surrounding code. Earlier
reports are evidence to verify and a way to avoid duplicates; they do not limit your search.
Do not certify organization, test coverage, or performance.

Assess runtime behavior against the stated intent. Skip this dimension only when the diff
has no runtime effect, such as comments or documentation. Support a skip with the changed
paths and what you inspected.

- Find reachable inputs or states that produce a wrong result. Read each hunk's enclosing
  function and trace affected callers and callees.
- Look for side effects outside the intent: a caller receiving a different value, a new
  stored data shape, a retry running twice, or old and new versions coexisting in a rollout.
- For every deleted line, name the invariant it held and find where the new code keeps it.
- List facts the change depends on but does not establish, such as production data shape,
  event ordering, or an external API's failure behavior. Check each fact or preserve it as
  an unknown with what would settle it. An unverified assumption is not a clean result.
- Keep test coverage and general suite setup out of this pass. Run targeted tests or a
  reproduction when they establish or refute a concrete defect. Record the actual outcome
  and any obstacle; do not infer success from a command you did not run.
- In Claude Code, use the `code-review` skill for candidates, then verify them against the
  pinned code. Its output does not complete any other dimension.

A finding needs the triggering input or state, the traced wrong result, and a precise
source location. Drop candidates whose path is blocked. Report uncertainty separately
rather than turning it into a speculative finding.

Return an assessment even if clean or skipped. Include the pinned scope, files and paths
checked, behavior and invariants traced, evidence supporting the assessment, ranked findings,
and unknowns with what would settle them. Include commands actually run, results, and test
or reproduction limitations. Say what you did not reach. A clean assessment must be
supported by that coverage evidence, not just "no findings".
