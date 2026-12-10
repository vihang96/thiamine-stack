Review whether the implementation is bounded and performant at production size.

Work only this dimension over the complete pinned diff and its surrounding code. Earlier
reports are evidence to verify and a way to avoid duplicates; they do not limit your search.
Do not certify correctness, organization, or test coverage.

Assess loops, queries, batches, retries, queues, caches, locks or connections held across
waits, payloads sent to models or users, and hot paths. Skip only when none of these changes
or the diff has no runtime effect. Support a skip with the paths and code inspected.

- Name each relevant production bound: maximum items, attempts, bytes, concurrency,
  connection occupancy, or elapsed time. Trace where the implementation enforces it.
  A bound assumed from usual traffic is not an enforced bound.
- Look for limits applied before the ordering that selects the right rows. Check retries
  that multiply across layers, locks or connections held during slow waits, payloads
  truncated before their reader, and work repeated per item that could run once.
- Check query and algorithm costs at the input sizes the system permits, including growth
  across callers and batches. Account for latency, memory, pool exhaustion, and external
  request or model costs where the changed path incurs them.
- Measure when a benchmark, query plan, profile, or representative load test would settle
  a material uncertainty. Record the workload, environment, command, and measured result.
  Distinguish measured results from source-based bounds and estimates.
- Report unknown production sizes, traffic, query plans, or external latency explicitly,
  with what would settle them. Do not claim production performance from a tiny fixture or
  turn missing production access into a clean assessment.

A finding names the input size or traffic, the path that grows the work, and the resulting
latency, exhaustion, or cost. An unbounded operation is a finding once you identify the
reachable input that grows it. A suspicion without that path belongs among unknowns.

Return an assessment even if clean or skipped. Include the pinned scope, files and paths
checked, bounds and load assumptions examined, evidence supporting the assessment, ranked
findings, and unknowns with what would settle them. Include actual measurements and tests,
or explain why static bounds suffice and what remains unmeasured. Say what you did not
reach. A clean result needs that evidence, not just an absence of slow tests.
