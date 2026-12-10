Review the code organization and whether this PR uses good patterns from the codebase.

Work only this dimension over the complete pinned diff and its surrounding code. Earlier
reports are evidence to verify and a way to avoid duplicates; they do not limit your search.
Do not certify correctness, test coverage, or performance.

Assess whether the implementation fits the codebase's existing patterns and ownership
boundaries. Skip only when there is no new or moved module, abstraction, public function,
or substantial new logic, such as a small fix inside one existing function. Support a skip
with the changed paths and what you inspected.

- Search for the answer the codebase already has before judging a new one. The
  `consistency` skill owns that search. Compare representative existing implementations
  and cite their paths and relevant code, not just a pattern's name.
- Check logic placed in the wrong layer, a helper duplicating an existing one, and code
  paths that must now stay in sync by hand. Trace the callers and ownership boundaries
  needed to establish the cost.
- Look for scaffolding, dead branches, and names describing history instead of behavior.
- Apply the `unslop-*` skill for the diff's language. A convention finding quotes the
  applicable rule or established implementation.
- Name the cost of each finding: a change this makes hard, state it lets drift, or a caller
  it will surprise. A different preferred design without a demonstrated cost is not a
  finding. Do not propose a rewrite merely because you would have chosen another shape.

Return an assessment even if clean or skipped. Include the pinned scope, files and paths
checked, existing patterns compared, evidence supporting the assessment, ranked findings,
and unknowns with what would settle them. Include any commands or tests actually run and
their results, or explain why source comparison was sufficient and what it could not prove.
Say what you did not reach. A clean assessment must be supported by that coverage evidence,
not just "no findings".
