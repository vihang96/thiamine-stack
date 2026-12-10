### Fan out reviewers

**Fresh context is the mechanism, not the parallelism.** Every PR review starts with the
serial dimension workflow in `review-a-diff.md`. This playbook splits a dimension too
large for one context, or assigns independent angles to a plan or design.

Extra angles are optional; the four separate dimension tasks for a PR are not. The short
path in `SKILL.md` applies only to small reversible non-PR diffs.

A reviewer that shares the author's context inherits the author's blind spots. That is the
whole reason to spawn one, and the reason a second pass in the same session is worth less
than a first pass somewhere else. `fan-out-work` owns the mechanics, and its
`playbooks/read-fanout.md` is the general shape; this covers what is specific to reviewing.

1. Package the grounding once. Intent, the complete diff, the pinned head and base commits,
   where the code lives, and how to run the tests. When the change depends on another repo,
   fetch that repo's default
   branch and put its commit in the grounding. A reviewer left to find the dependency on its
   own checks whatever is checked out, and its finding goes stale without anyone noticing.
   Every reviewer gets the identical grounding. For a diff, include the canonical brief
   from `dimensions/` for the current dimension. Give it earlier saved stage reports as evidence to
   verify and to avoid duplicates, not the author's full reasoning or conversation history.
   The diversity comes from the angle you assign, not from different artifact snapshots.

2. Split by angle, never by directory. Lanes given a slice of the same question return
   overlapping halves of one answer. Angles that carry their weight:

   - Line by line through every hunk, plus the enclosing function for each.
   - Removed behaviour: for every deleted line, name the invariant it held and find where
     the new code re-establishes it.
   - Callers and callees of every changed symbol, looking for a broken contract.
   - The pitfalls of this language and framework specifically.
   - The tests: what they assert, and which claimed behaviour nothing covers.
   - Data and migrations: what is already written in the old shape.

   That list is for a diff. On a PR, these angles split only the current dimension from
   `review-a-diff.md`. Most split correctness; the tests angle belongs to the tests task.
   Never fan out correctness, organization, tests, and performance together. Finish and
   save the current dimension's reconciled evidence before starting the next one.

   For a plan or a design, take one angle per concern the design
   raises, and add two angles that its own sections do not suggest: fit with planned work
   (`review-a-plan.md`, step 3), and who the design serves and how it reaches them. Angles
   copied from the design's headings review the design on its own terms, and they cannot
   find what it left out.

   Run those in order, not side by side. First, one reviewer that gets only the doc and the
   default branch, and no summary of the doc and no planned work. Report its findings on
   their own, then run the fit pass over them. When every angle carries the planned-work
   context, the review becomes about fit, and the design's internal defects go unfound.
   That holds even when the request asks for the broader context.

   Security is not on that list on purpose. Where the harness ships a security review, run
   it as its own pass, since it carries a threat model this list does not. Add the angle
   here only when nothing ships one, and give it the rule that keeps it useful: an untrusted
   input traced to the sink it reaches, not a category name.

3. Spawn read-only, one angle per agent. Angles within the current dimension may run in
   parallel; PR dimensions run serially. Keep the plan's ordered passes above serial too.
   Use the `adversarial-reviewer` agent, whose narrow-angle and whole-dimension return
   contracts differ. Use `fork_turns: none` where supported, or separate processes/sessions
   with only the packaged brief. A task inheriting the parent's context is not fresh context.
   Where the harness lets you choose models, put different families on different angles;
   model diversity is a second independent source of blind spots for free.

4. Let no reviewer fix anything. A reviewer that edits has taken the change over, and the
   parent can no longer tell the finding from the author's own work.

5. Dedup, then verify. Candidates pointing at the same line and mechanism collapse to one,
   keeping the most concrete failure scenario. Then put each survivor past one verifier that
   did not raise it, returning confirmed, plausible, or refuted with the line that proves
   it. Keep confirmed and plausible. Refuted needs a quote, not a feeling.

   Three states rather than a confidence score. A score invites a threshold, and a reviewer
   who knows the threshold writes findings that clear it, so the number ends up measuring
   the writing. Each of the three states names what would settle it instead.

6. Weight by independence. Two angles arriving at the same defect without seeing each other
   is the strongest signal this shape produces, and it belongs above the notes. A lone
   finding is not weak, but it needs its trace before it goes out.

7. Apply lead judgment. You have what the reviewers did not: the goal, the constraints,
   what was already tried, which parts are scaffolding. Sort into blocking, worth fixing,
   note, and dropped, per `SKILL.md`. Expect inflation, since a reviewer with nothing
   serious to say fills the space, and a batch that is all nits means the change is fine.

8. Sweep once for gaps. Give a fresh reviewer the verified list and ask only for what is not
   on it. No re-deriving, no re-confirming. An empty sweep is a good result.

9. Say what nobody covered. A gap in a parallel sweep is invisible, because every lane
   reports success at its own slice. For a PR, save the dimension assessment, paths checked,
   evidence, findings, unknowns, and actual test evidence or limitations. An angle's clean
   result cannot certify its whole dimension, and a dimension cannot certify another one.
   After all requested dimensions, run the final verifier in `review-a-diff.md`; it cannot
   replace a missing stage or hide an unknown.

**Reply:** the angles and who ran them, consensus findings first, the ranked list, the
dismissals left visible so they can be overruled, whether the verify pass ran, and what no
angle covered.
