### State and ownership angle

For the correctness lead when changed runtime work moves state or authority across an
asynchronous or concurrent boundary. Pure transformations without such a boundary do not
need this angle; record that conclusion with the inspected paths.

The lead gives this angle to a fresh read-only task, alongside the complete pinned
artifact, original intent, repository guidance, correctness brief, and candidate protocol.
Use `fork_turns: none` where supported. Give evidence, not the lead's verdict. An existing
independent task with this coverage can satisfy the angle. The lead waits for its saved
result, merges candidates without an intermediate verifier, and owns the whole correctness
assessment. The parent can provide the helper when nested tasks are unavailable. An
assigned angle worker performs only the investigation below.

1. Derive relevant legal states, ownership rules, and transitions from types, constructors,
   queries, guards, and callers. Include joint states of the affected actors and resources.
   Name constraints that make combinations unreachable instead of testing impossible data.
2. Compare base and head around each changed wait or handoff. Identify what was selected
   or checked before it, what another actor can change during it, and which effects occur
   before authority or eligibility is checked again.
3. Map existing tests and supplied probes to those states and schedules. Fixture defaults
   and passing examples establish only the conditions they exercise. Inspect uncovered
   legal combinations that could change the result.
4. Establish a source-supported counterexample or the guard blocking its path. Use a
   focused real-boundary probe when needed. Distinguish actual state or authority effects
   from injected counters, and identify seams and untested concurrency guarantees.

**Reply:** a state/transition coverage matrix with source locations, concrete candidates
and their confirmation states, blocked paths, actual probe outcomes, and remaining limits.
Keep the artifact unchanged and use the assigned output directory.
