# Unattended acceptance

Use an isolated checkout with reviewed executables outside it and a fresh
output path. The controller supplies no sandbox. Restrict worker writes and
isolate test execution, especially generated code, from credentials, network
and external effects. Protect runner configuration, dependencies and external
checks. Test names and failures reach the worker and journal.

## Select evidence

```sh
D="$(dirname "$F")/drive.mjs"
node "$D" "$OUTPUT" 2 "$WORKER" "$RUNNER" --search 4 < "$GOAL_FILE"
node "$D" "$OUTPUT" 2 "$WORKER" "$RUNNER" --author "$AUTHOR" --accept "$CHECKER" < "$GOAL_FILE"
node "$D" "$OUTPUT" 2 "$WORKER" "$CHECKER" < "$GOAL_FILE"
```

Choose one command. Two attempts allow one repair.

- Existing regression likely. Use `--search 4` for up to four ranked files
  individually or `--suite 2` for both top files together. Use a suite whose
  assertions fit the goal. Resolve obsolete expectations before dispatch.
- Missing coverage. On a clean checkout, `--author` sends a design request
  to a separate read-only session. It returns JSON with `file` and `source`
  for one new test. The test remains for review, including after rejection.
- Add `--accept` to any suite for an independent veto. Use the checker alone
  for changed contracts, browser measurements or other formats. Calibrate it
  on a known failure and a valid solution.

## Adapter contracts

The worker reads stdin, edits the checkout and prints its answer. The checker
reads that answer, inspects the work independently and prints e.g.
`{"accepted":false,"evidence":"Missing total"}`. Exit nonzero on infrastructure
failure. Keep diagnostics on stderr.

The runner takes test paths as arguments and emits Jest-compatible JSON.
For a reviewed Vitest checkout, an example executable is

```sh
#!/bin/sh
exec node node_modules/vitest/vitest.mjs run --reporter=json --maxWorkers=1 "$@"
```

Use `THIAMINE_ATTEMPT` to distinguish baseline zero from repairs. Report
the first verdict, unavailable checks, repairs and final evidence from
`events.jsonl`. A generated suite without an independent checker returns a provisional result (exit 3).
