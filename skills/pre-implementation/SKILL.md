---
name: pre-implementation
description: "Prepares work before any code is written: sorting unknowns into what to observe and what to ask, understanding the code that exists, sketching a prototype to settle a design or a domain question, choosing the metric a performance push is measured by, finding the blast radius of what breaks if you change it, and sequencing the steps across repos. Use when starting a feature, a bug fix, a performance push, or a migration, when CI, a test suite, lint, or a dev loop is too slow, timing out, or eating memory, including a complaint raised in the middle of other work, when reproducing a reported bug or ticket, including one that happens only in production or does not reproduce locally, when checking whether a test suite covers a ticket, when explaining how a shipped feature works or whether existing code can already do something, for plan this out or mock something up, and whenever a request names a solution rather than a problem."
owns: "the phase before the first commit: what to build, what is unknown, and in what order"
see_also: [factory, branch-to-pr, consistency, fan-out-work, working-alongside, experimentation]
---

# Pre-implementation

## Scope

For a symptom to fix, a usability goal, a feature outcome or a readiness
evaluation, start with `factory`. If already in a run, use this skill for
diagnosis and planning and return the evidence to that run.

State the problem independently of the proposed solution. Read code, reproduce
or prototype to settle unknowns. Ask only about choices the evidence cannot
resolve, such as a product tradeoff. Replan when assumptions fail.

If the request specifies the file, symbol and exact change and affects no
outside caller, name the files and proceed.
Across repos, identify affected callers and landing order. Use `branch-to-pr`
for checkout and delivery, `working-alongside` for existing sessions and
`fan-out-work` for independent steps.

If a production symptom stays green locally, compare the triggering events,
runtime state, data age and client against the incident before changing the
environment or model.

## What each kind of work needs

| Work | Preparation |
| --- | --- |
| New feature | resolve unknowns, investigate similar implementations, prototype when there is a design question, blast radius, plan |
| Bug fix | reproduce it first, investigate to the root cause, blast radius |
| Performance | reproduce it, pick a metric, and measure the baseline before changing anything |
| Tuning against a score | frame the objective and its guards, then run the loop in `experimentation` |
| Migration | investigate, blast radius, plan the phases and their order |
| Live testing | decide what you are proving and on which surface, before setting anything up |
| Spanning repos | blast radius and plan, always, because the order the pieces land in is the plan |
| Alongside other sessions | check what is in flight before planning, since it moves the blast radius |

## Playbooks

| Activity | Playbook |
| --- | --- |
| Listing what you do not know, and deciding what to observe versus what to ask | `playbooks/resolve-unknowns.md` |
| Understanding code that already exists, and where the gaps are | `playbooks/investigate.md` |
| Settling a design or a domain question with a throwaway | `playbooks/prototype.md` |
| Finding what a change breaks somewhere else | `playbooks/blast-radius.md` |
| Choosing the number that says whether it worked | `playbooks/pick-a-metric.md` |
| Sequencing the work across steps, repos, and pull requests | `playbooks/plan-the-work.md` |

## Ready to implement

You are ready when you can state all five without hedging:

1. The problem, in terms that do not name the solution.
2. What you do not know, and for each one whether you resolved it, are assuming it, or need
   an answer.
3. What already exists that you are building on or replacing, named by file and symbol, read
   at the relevant revision. Confirm the remote head for live work and cite the snapshot for offline work.
4. What the change touches, including the repos and the callers you do not own.
5. The steps, in order, each ending in something you can check.

Resolve missing items before implementation. Keep the plan proportionate to
the change and throw away exploratory prototypes.
