### Converge and prune

Run `node scripts/prune.mjs <run-dir>` for one objective at a time.
Keep separate logs for different units. Investigate missing measurements,
breaches and backwards steps before relying on the result.

1. Record exhausted categories with the attempt IDs the audit flagged.
   Rank remaining ideas by the share of failures they address and their
   mechanism. Use prior accuracy to order experiments. Rejecting ideas
   by intuition alone hides the cost of false negatives.
2. Drop a variant when another improves the objective without worsening a
   guard. Keep a lower score only for a specific guard benefit. Surface that
   tradeoff to the user.
3. For noisy results, increase the sample and remeasure recent rejects within
   budget. If the gap is resolvable, regroup failures, try an untouched
   category or combine near misses with different causes.
4. Check held-out data only at checkpoints. If gains disappear, inspect the
   mechanism and widen the sample. Keep the held-out cases out of tuning.
   Compare ten examples with the original complaint and test the shortcut
   identified in the run card.
5. Stop on a held-out win after the attempt floor, exhausted budget, or
   remaining ideas whose marginal value you can bound. A stochastic win
   requires the interval to clear the target. If the budget cannot resolve
   the gap, report uncertainty and the value of more observations.
6. For a new objective, preserve the achieved level as a guard, update the
   card and measure a new baseline. Retain useful harnesses and remove
   disposable scaffolding.

Report both sets, guard margins, kept and rejected attempts, pruning
decisions, the stopping reason and the best untried mechanism.
