# Trigger examples: interrogate

Prompts that must load this skill, and near-misses that must not.

## Should fire

- review this PR, with no follow-up prompts needed to run correctness, organization, tests,
  and performance as separate serial tasks
- rereview the latest PR head against its base, including all changed files
- review this PR for correctness, no unintended side effects, and no unknowns missed
- next review the code organization and whether it uses good patterns
- check the test coverage, property and integration tests where needed
- is the implementation bounded and performant
- re-review the PR on the new head along the four dimensions
- review this one-line PR, using the full workflow with evidence for any skipped dimension
- quick look at this small reversible uncommitted diff
- can you look over what the agent just wrote before I merge it
- here is the plan, tear it apart
- stress test this design and find the blind spots
- is this diff actually doing what the description says
- give me feedback on this RFC
- spawn a few reviewers on this branch and tell me what is real
- the subagent says it is done and tests pass, check that
- before I send this design to the team, find what their review will catch

## Should not fire

- address the review comments on my PR. That is the inbound direction, in
  `branch-to-pr`, playbook `triage-review-comments.md`.
- is this ready to merge. Checks, conflicts, and the pull request state, so
  `branch-to-pr`, playbook `shippable.md`.
- walk me through what you built. Whether the owner can explain their own change, so
  `post-implementation`.
- write the plan for this migration. Authoring rather than judging, so
  `pre-implementation`, playbook `plan-the-work.md`.
- clean up this function, it is too nested. Editing the code rather than reporting on it, so
  the `code-simplifier` agent.
- fix the type errors in this file. A compiler result, not a review.

## Fires alongside fan-out-work

Whenever one dimension is spread across parallel reviewers. That skill owns the cut, the
brief, and the drain. This one owns the serial order of PR dimensions, what a reviewer is
looking for, which findings survive, and how the result reaches the author. The overlap is
deliberate and named in both `## Scope` sections.

## Fires alongside the harness's own diff review

On a diff, in Claude Code. The built-in review runs inside the correctness task. It cannot
replace the separate organization, tests, and performance tasks. This skill supplies the
intent, the claims, the ranking, and the final verification and verdict.
