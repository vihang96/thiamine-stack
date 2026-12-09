# Trigger examples: pre-implementation

Prompts that must load this skill, and near-misses that must not.

## Should fire

- add a retention policy to workspaces
- this endpoint is slow, make it faster
- how does the invoice approval flow work
- can the feature flag be rolled out to a percentage of users
- are uploaded images shareable the same way documents are
- does the feature we launched support weekly reports
- we need to migrate off the old exception schema
- plan this out, it touches three repos
- users are reporting duplicate notifications, figure out why
- what do you need to know before starting this
- mock up a few directions for this settings page
- should this be a state machine or a status field
- what breaks if I change this field to optional
- is this safe to change, it is called from everywhere
- this page takes four seconds to load, fix it
- reduce the memory this worker uses
- CI keeps timing out on the server tests, what can we improve
- why is lint taking this long and using so much memory
- the agent test suite takes hours, that is unacceptable
- how do we reproduce this ticket locally
- it happens in prod but the test passes locally, figure out why
- does the existing suite cover these two bugs

## Should not fire

- fix the typo in this error message. A change with nothing to find out.
- rename this function. Ordinary work, already understood.
- get this PR green. That is branch-to-pr, and the deciding is done.
- review this diff for bugs. The language standards own code review.
- clean up the worktrees. Workspace mechanics, not deciding what to build.

## Fires alongside branch-to-pr

A change that spans repos needs a plan and then worktrees. This skill decides what is being
built and in what order. `branch-to-pr` sets up the worktrees and carries the pull
requests. The handoff is the plan.
