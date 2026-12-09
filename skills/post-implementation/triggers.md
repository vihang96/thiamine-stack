# Trigger examples: post-implementation

Prompts that must load this skill, and near-misses that must not.

## Should fire

- walk me through what you built
- explain this change, I have to defend it in review
- is this what I asked for
- we are adding a new service, the team needs to know
- draft something for the channel about this
- what decisions did you make that I should look at
- explain and give me context so I can make the decisions
- explain what was done so far, simply
- any decisions you need from me?
- get all the PRs from this build review ready

## Should not fire

- is this ready to merge. That is the shippable playbook in branch-to-pr.
- how does the invoice approval flow work. Understanding code you did not just write is
  investigation, in pre-implementation.
- get this PR green. Checks, so branch-to-pr.
- write the API reference for this module. Authoring a document, so technical-writing.
- remember that the team prefers short messages. A durable fact, so continual-learning.

## Fires alongside branch-to-pr

Both run at the end. This one asks whether the person understands and agrees. That one asks
whether the code is ready. Both have to be yes, and green checks on a change nobody can
explain is the case this exists for.
