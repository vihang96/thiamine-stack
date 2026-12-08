### Drive CI to green

**Own the checks until they pass. Do not merge.** For "get it green", "check on the PR",
and after opening a pull request that is ready for review.

Merging is the human's, after approval. This playbook ends at green, not at landed.

1. Read the state across every repo the change touches:

   ```sh
   sh scripts/pr-status.sh <branch> <workspace-root>
   ```

   It names each failing check. A change spanning repos is as green as its worst repo, so
   never report one repo green while another is red.

   For every open pull request at once, rather than one branch, and for the default branch,
   which has no pull request of its own:

   ```sh
   node scripts/watch-checks.mjs <repo-root>          # current state, quiet when green
   node scripts/watch-checks.mjs --new <repo-root>    # only what changed since it last said
   ```

   `--new` is what a cron entry wants, since it stays quiet on a run still red for the reason
   it was red an hour ago. A session start already reports the first failure it finds
   without being asked.

2. Fix the cause, not the symptom. Read the failing job's log before changing anything. A
   check that fails for a reason unrelated to the diff, such as a flaky integration test
   or a missing secret, is still worth naming, but it is not yours to paper over with a
   retry.

   If `gh api` reports that the job log contains terminal escape sequences, a redirected
   file may contain only that guard message. Fetch with `--allow-escape-sequences` and
   strip the escapes before displaying the log. Set `owner`, `repo`, `job`, and `log` from
   the failing check and the local destination:

   ```sh
   set -o pipefail
   gh api --allow-escape-sequences "repos/$owner/$repo/actions/jobs/$job/logs" |
     node --input-type=module -e 'import {readFileSync} from "node:fs"; import {stripVTControlCharacters} from "node:util"; process.stdout.write(stripVTControlCharacters(readFileSync(0, "utf8")))' > "$log"
   ```

   Check that the saved file contains the failing step's output, rather than the guard
   message or an empty response. A successful download command alone does not prove that
   you read the job log.

3. Push a fix as its own commit rather than amending, while the PR is under review. A
   force push invalidates what a reviewer has already read, and rereading a whole diff to
   find your one fix is the most expensive thing you can ask of them.

4. Wait rather than poll hard. Checks take minutes. Re-run the status script on a sensible
   interval rather than in a loop, and say what you are waiting on.

5. Stop when every repo reads green, and say so. Do not enable auto-merge, do not merge,
   and do not approve your own pull request. Green means ready for a human to look at.

**Reply:** the status line per repo, what failed and what you changed for each, what is
still running, and whether any failure was unrelated to this change. When it is green, say
that it is ready for review and stop.
