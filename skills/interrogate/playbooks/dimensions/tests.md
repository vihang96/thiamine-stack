Check the test coverage, with property and integration tests where needed.

Work only this dimension over the complete pinned diff and its surrounding code. Earlier
reports are evidence to verify and a way to avoid duplicates; they do not limit your search.
Do not certify correctness, organization, or performance.

Assess whether tests prove the behavior the change claims at the right level. Skip only
when there is no behavior change and no test change. Support a skip with the changed paths
and what you inspected.

- Map each changed behavior and material claim to the assertions that prove it. Identify
  claims without an assertion and assertions that observe a stand-in instead of behavior.
- Use property tests where behavior holds across a range of inputs, such as ordering,
  idempotency, round trips, limits, and state machines. Explain the property that examples
  alone fail to establish before reporting the gap.
- Use integration tests where behavior crosses a database, queue, process, network, or
  concurrency boundary. Check whether the test exercises that boundary or mocks it away.
- Example tests fit named regressions and cases the spec calls out. A pile of fixed
  examples does not establish a general property merely because all examples pass.
- Ask whether each relevant test would still pass if the claimed behavior broke. Tests
  asserting a log line, a mock's return value, or only that nothing threw need a link to
  the claim they are meant to prove.
- Where cheap, perform a counterfactual check or temporary mutation in a disposable copy:
  break the claimed behavior and confirm the relevant assertion fails. Do not alter the
  reviewed checkout. If this is impractical, trace the assertion and state the limitation.
- Look for tests left over from an approach the change replaced. Run relevant tests when
  available and record commands, outcomes, and failures to set them up. A pass count or
  "the suite passes" alone is insufficient evidence of coverage.

A coverage finding names the claim, the missing or ineffective assertion, and the broken
behavior that would escape. It must identify the relevant test or the place coverage is
missing, not merely request more tests.

Return an assessment even if clean or skipped. Include the pinned scope, implementation
and test paths checked, the claim-to-assertion mapping, test levels assessed, ranked findings,
and unknowns with what would settle them. Include actual test and counterfactual results,
or say what did not run and why. Separate source inspection from executed evidence. Say
what you did not reach; a clean result still needs that coverage evidence.
