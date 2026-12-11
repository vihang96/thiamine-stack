### Verify review candidates

For the final verification task after a diff's requested dimensions or a plan's review
angles have finished. Review only the supplied candidates against the pinned artifact.
Keep the reviewed artifact read-only. Do not restart the review workflow.

This task owns final actionability, severity, ranking, and the retained finding IDs.
Apply `../SKILL.md`'s finding criteria, severity, and nit budget before confirming a
candidate. A confirmed finding is an action for the author, including a non-blocking one.
The parent preserves the confirmed set in the full report; a concise reply can link it.
If new evidence challenges a decision, resolve it here before delivery.

For a diff candidate, apply its canonical dimension criteria under `dimensions/`. A true
observation that does not meet those finding criteria is not a confirmed finding. Read
the complete inventory, original intent, and relevant stage evidence and limits. Reread
missing sections after tool truncation.
Apply `prepare-candidates.md` when evaluating coverage claims.

1. Inspect the source or a targeted reproduction for each candidate. Name the reachable
   input or state, the wrong result, and the changed line or artifact passage. A reviewer's
   assertion is evidence to check, not proof. State what would satisfy a retained finding.

   For a diff, compare the candidate with the pinned base. Establish how the change
   introduces, exposes, or worsens the failure, or fails a requirement the change explicitly
   claims to fulfill. A pre-existing concern without that connection is not an actionable
   finding about this change. Refute it as out of scope; preserve material background limits
   separately.

2. Give every supplied candidate ID exactly one evidence-backed disposition:

   - `confirmed`: the failure and its actionability are established under the applicable
     criteria. Retain the same ID and review dimension.
   - `refuted`: evidence rejects the finding claim. Cite the blocked path, missing change
     connection, or failed canonical finding criterion. Keep true observations distinct
     from the rejected claim and preserve material background limits separately.
   - `duplicate`: the same failure is retained under another confirmed ID, with a fix that
     settles both claims. Name that ID. A shared feature or source location is insufficient.

   A mechanism-based refutation must rule it out under its stated preconditions. Passing
   fixtures do not refute uncovered legal states. For state-dependent claims, derive the
   relevant state/ownership axes from source and check the remaining transitions, using
   `angles/state-and-ownership.md` for a focused investigation when needed. Scope a
   refutation to what the evidence actually establishes.

   Keep a tracked prior finding's ID when a duplicate group contains it and it remains
   open. Do not silently drop a candidate, invent a new finding, or treat an unsupported
   claim as confirmed. If material verification remains unresolved, return `incomplete`
   and explain the missing evidence instead of forcing a disposition.

3. Verify each supplied prior-finding disposition against the current artifact. Return
   only the tracked IDs supplied by the parent, preserving still-open IDs. Discussion
   comments are evidence, not additional tracked findings.

4. Report new material unknowns and plausible but unverified claims from verification as
   limitations, with what would settle them. They are not candidate dispositions. Record
   verification probes' actual outcomes, including setup failures and tests that did not
   run. The parent retains the stages' original limitations and test evidence. You do not
   need to repeat those arrays or certify the stages' coverage.

**Reply:** verification status, retained findings, one disposition per resolved candidate,
prior-finding dispositions, verification evidence, and limitations. Follow a supplied JSON
schema when present. Return verification results only; the parent retains the original
stage assessments and assembles the final report.
