### Prepare candidates for verification

For a dimension reviewer and the parent accepting its report. The candidate inventory is
the verifier's work queue, before ranking or publication.

Give each concrete scenario a stable ID when the report identifies either:

- a triggering input or state, a changed operation, and a potential wrong result; or
- a changed behavior or claim, a missing or ineffective assertion, and broken behavior
  that would escape it.

A coverage candidate concerns what the assertions fail to detect; the current implementation
can be correct. Give the broken-behavior counterfactual rather than requiring a presently
observed production defect or treating every missing example as a separate gap.

Keep its origin passage, dimension, source location, evidence, confirmation state, and
exact unresolved question. Source inspection can establish a failure or coverage gap;
production measurements are needed only for conclusions that depend on them. Unverified
candidates stay in the queue without becoming confirmed findings.

The parent checks every report section, including assessments, unranked candidates, and
unknowns. Give any qualifying scenario an ID before verification. General production
facts, unsupported worries, and unknowns without a concrete failure path remain limitations.
Do not invent candidates to fill a quota.

Keep distinct claims and fix conditions separate until verification. Sharing a boundary
does not establish duplication. `verify-candidates.md` owns final actionability and ranking;
give it the complete inventory, including candidates a lead left unranked.
Unresolved material verification prevents completion; missing external facts can remain
disclosed limitations.

**Reply:** the complete inventory with confirmation states and unresolved questions,
plus limitations that do not qualify as candidates. Follow the supplied format.
