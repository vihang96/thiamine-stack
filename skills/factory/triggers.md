# Trigger examples: factory

## Should fire

- People see a confusing output card under their records. Fix that.
- On a laptop the phone field looks missing. Make onboarding easier to use.
- Evaluate whether the assistant is ready to skip the confirmation.
- Add downloadable invoices to checkout and make sure existing exports still work.
- Pick up the unfinished fix for duplicate receipts and verify it.
- Run the export fix unattended. Use the independent acceptance suite and allow one repair.
- Discover the regression tests for missing invoice totals and fix it unattended.
- Compare the trial groups and tell me whether the new flow is ready.
- Nobody has a test for this yet. Generate a regression test and fix the missing download option.

## Should not fire

- Explain how the receipt exporter works. Use `pre-implementation`.
- Review this PR. Use `interrogate`.
- Triage this error queue. Use `signal-to-task`.
- Raise extraction accuracy over thirty trials. Use `experimentation`.
