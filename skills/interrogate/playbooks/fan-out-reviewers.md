### Fan out reviewers

Every PR review starts with `review-a-diff.md`. This playbook splits a dimension too
large for one context, or assigns independent angles to a plan or design.

`fan-out-work` owns the mechanics, and its `playbooks/read-fanout.md` is the general shape.

1. Reuse the grounding from `review-a-diff.md` for a PR dimension. For a standalone
   review, package the intent, artifact, pinned code and dependency commits, code location,
   and test commands once. Every angle gets the identical artifact snapshot. Give each
   reviewer only its brief and evidence, not the author's full reasoning or conversation.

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
   Return the combined result to the parent for the next stage in `review-a-diff.md`.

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
   parallel. Keep the plan's ordered passes above serial.
   Use the `adversarial-reviewer` agent, whose narrow-angle and whole-dimension return
   contracts differ. Use `fork_turns: none` where supported, or separate processes/sessions
   with only the packaged brief. A task inheriting the parent's context is not fresh context.

4. Let no reviewer fix anything. A reviewer that edits has taken the change over, and the
   parent can no longer tell the finding from the author's own work.

5. Merge candidates and evidence, preserving their origins and the concrete failure
   scenarios. Mark apparent duplicates without losing the candidate IDs. For a PR
   dimension, return this combined result to `review-a-diff.md`; do not run an intermediate
   verifier. That workflow owns the final verification after all requested dimensions.

   For a standalone plan or design review, use one fresh verifier with
   `verify-candidates.md` after all angles and the gap scan below have returned.

6. Sweep once for gaps. Give a fresh reviewer the candidate list and ask only for what is
   missing, without re-deriving existing candidates. Merge any new candidates into the
   same result so the final verifier checks them too. An empty sweep is a valid result.

7. Say what nobody covered. For a PR, save the dimension assessment and evidence required
   by its canonical brief. An angle's clean result cannot certify its whole dimension,
   and a dimension cannot certify another one. Preserve uncovered paths and unknowns.

8. Apply lead judgment after final verification. Sort into blocking, worth fixing, note,
   and dropped per `SKILL.md`. Rank by the failure's impact; independent agreement is
   supporting evidence, not a severity rule.

**Reply:** the angles and who ran them, the combined candidates and evidence, apparent
duplicates, and what no angle covered. For a standalone review, also return the final
verification results and ranked findings. For a PR dimension, return the combined result
to the parent for the remaining stages and final verification.
