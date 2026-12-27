# Development workflow

Entry point: `python3 scripts/harness.py`. Add `-h` after any command for options.
Check commands and path rules live in [config.json](config.json).
Staging CI runs every required and CI-only check without cached results, one job per lane ([staging.md](staging.md)).
Open task state lives in `docs/tasks/`, one file per task; change it only through the runner.
A new task waits in the shared git folder of this computer until `start` writes its file on the task branch.
Completed records live in the ignored `docs/archive/`.
Logs of checks that did not pass live in the ignored `docs/runs/`; a passed check leaves none.
The runner needs no installed skill.

- `archive/`, `research/` and `spikes/` are optional local files, excluded from Git.
- Keep requirements and decisions in tracked docs so a fresh checkout does not depend on those local files.

## One task at a time

1. `status` gives current state and the next action. `show ID` gives acceptance, refs with the text of each
   referenced PROJECT row, checks and must-not-change paths. Read only those rows and the owning package instructions. If refs are missing, add the relevant
   requirement or decision with `edit ID --ref R-N` before implementation. Use `show ID --history` only to investigate
   earlier notes or check results; dated notes are history, so confirm they still apply. Do not load all of `docs/tasks/`,
   PROJECT.md or the runner source for ordinary task work.
2. For new work, add a requirement in [PROJECT.md](PROJECT.md), then `add "behavior" --type fix --accept "..." --check CHECK --ref R-N --keep "path/*"`.
   Define unclear scope before coding. Split independent changes into tasks. Do not start unrelated queued product work.
3. `start ID` creates the task branch from the latest base. Its name keeps at most 32 characters of the behavior.
   A pull request that waits for the owner does not hold the next task; `status` lists it with its branch.
   A blocked task keeps its record on its branch: commit it there before another `start`.
   On the task branch, run `archive` to move merged and dropped tasks out of the queue; `archive ID ...` selects
   specific tasks. Commit `docs/tasks/`; keep `archive/` local and ignored. Unfinished and unmerged tasks stay in the queue.
   `show ID` reads archived records, `list --all` lists them, and `reopen ID --reason "..."` restores work to the queue.
4. Before creating or moving files, read the owning structure rules: [web/UI](web/structure.md), [backend](backend/rules.md).
   Identify the owner, filename and allowed dependencies; search for existing code before adding another shared helper.
   Reproduce bugs first. Make the smallest fix and run its direct checks. Keep a test only when the rule in
   [Which tests to keep](#which-tests-to-keep) says so; prove a visual change with screenshots in `docs/runs/`.
5. `plan ID` shows selected checks. `verify ID --proof "1=CHECK: evidence" ...` runs explicit task checks plus checks selected by changed paths. Each acceptance line needs a named check.
6. Review is required for tasks added with `--review` and for every task that changes more than docs.
   `done` refuses such a task without a passing review of the current files.
   Outside a git repository the harness can't see what changed, so only `--review` tasks need review.
   A fresh reviewer reads `show ID` and the diff, then runs `review ID --pass|--fail --summary "findings"`.
7. With commit/push/merge authorization, commit the verified files and run `done ID`. It pushes, opens the PR,
   checks the delivery policy ([staging.md](staging.md)) and merges.
   - `done ID --no-merge` stops at the open pull request. The owner merges it, then `done ID` on that branch closes the task.
     - The task keeps that choice, also after `reopen`. `done ID --merge` takes it back and merges.
   - When the owner merged the pull request of an unfinished task by hand, `done ID` closes that task.
     - It records the checks that never passed on the merged files. Run those checks.
     - It refuses while the branch has work that is not in the pull request.
     - The closed record reaches `main` with the next pull request.
   - No GitHub checks run on PRs into `main`, so `done` merges on the recorded local verification.
   - The PR title is the first task commit's subject, cut to 72 characters.
   - The PR summary is the commit bodies. Write them for a reader who has not seen the task.
     - Subject: `type: what changed`, under 70 characters.
     - Body: why and what changed, in plain words.
     - The runner adds a test plan with the check results. Acceptance proof and review notes stay in the task record.
   - Pending CI: repeat `done ID`. Failed CI: fix, verify, review and commit again. Approval or closed PR: ask the owner.
8. Before stopping: `wrapup --note "result; next step"` reports verification status and cleanup without running tests. Resolve failures or report the exact remaining blocker.

## Structure review

Before verification, inspect added and moved paths and their imports against the owning structure rules.
A reviewer checks feature ownership, concrete names, grouped UI families, dependency direction, and whether a
growing file mixes independent responsibilities. No empty scaffolding, catch-all modules, duplicate request
layers or arbitrary file-size limits. Explain any necessary exception in the task proof or review.

In the touched code the reviewer also checks growing folders (flat files that now form a real group), repeated
definitions of one domain concept where the owning type should be reused, and that each added test follows
[Which tests to keep](#which-tests-to-keep).
For web changes, a new screen or control must start from the closest existing one, or come with the research and the
DESIGN.md entry that [web/rules.md](web/rules.md) asks for.
The rules for each are in [web/structure.md](web/structure.md) and [backend/rules.md](backend/rules.md).

For a refactor, acceptance must require unchanged behavior and public contracts, updated imports/exports and
test discovery, and the relevant existing checks. Record unrelated cleanup separately rather than expanding
the task. The structure rules do not authorize adding dependencies or moving code outside the task scope.

`docs-check` checks documentation links, that cited R-/D-/Q-/A- IDs and PROJECT check names exist, and that each
decision is defined once, in PROJECT, under its section. It holds agent docs to 25-word sentences (D-84).
`structure-check` enforces the placement, naming and import rules in `scripts/check-structure.py`.
Ownership, names and when to split a file stay a reviewer's call.

## Evidence and scope

- `plan ID` lists local checks for the task. `plan --paths PATH ...` previews selection without running anything.
- `check` selects checks for changes since HEAD. Named checks run exactly those checks.
- `check --ci` runs every required and CI-only check fresh, regardless of changed paths.
  - `--lane NAME` runs only that lane's checks. Each staging CI job runs one lane.
- Explicit task checks always run, even when path rules would select fewer checks. Choose the smallest checks that prove acceptance.
- Markdown edits run documentation validation. UI wording runs lint, types and browser tests.
- Web behavior runs the build and deterministic browser tests. Shared UI also checks its consuming web application.
- Backend Go edits test changed packages and transitive callers, including test imports. Deleted packages and non-Go backend edits use all backend packages.
- Money, authentication and migration changes also run backend integration tests. Contracts check contracts and backend integration.
- Unknown paths, dependency manifests and root build configuration select the full suite.
- A passing check is reused only when its input contents, command, runner, execution environment, selected packages and tool versions match.
- Ignored package environment files participate in applicable fingerprints. Their values are never written into check records.
- Local results expire after 24 hours. Use `verify ID --fresh` or `check --fresh` to force execution.
- Failed checks are never reused. A failure stops its lane and preserves earlier successful results.
  - Checks in different lanes of the registry run at the same time; a failure stops only its own lane (R-257).
  - Checks without a `lane` run in the `main` lane. `unit`, `contracts`, `backend`, `backend-affected` and `symbolic` share the `unit` lane.
  - `symbolic` cleans the contracts build that `e2e` also reads. Run it alone or with `--lane unit`, as staging CI does.
- Source changes during execution invalidate the result. Changes to task wording require fresh evidence binding, but unchanged checks can be reused.
- Git-injected commit identity and index-location metadata do not invalidate results; execution configuration still does.
- The pre-commit hook runs the selected checks marked `precommit`, with the same cache.
  - Stage the complete change first; the hook refuses unstaged changes.
- The pre-push hook blocks pushes to `main`. `start` installs both hooks; `hook install` does it by hand.
- `wrapup` never executes tests or grants verification. Delivery uses the recorded successful verification and independent review.
- Auth and Privy integration changes must select live tests when deterministic tests cannot prove the behavior.
- Live provider checks are explicit: `check live-e2e` or `bun run --cwd apps/web e2e:live`.
  - `app-live-e2e` leaves out the real testnet sends, for a task that does not touch them.
- Live browser checks require configured test credentials and free application ports. They never reuse local servers or cached results.
- For wording changes, inspect the affected screen. Filename rules cannot establish that a change only alters text.
- Proof names must refer to checks that passed. The description explains relevance; independent review checks that claim.
- `--keep` path globs are enforced. Behavioral constraints need tests and review; prose alone is not a machine check.
- Missing scripts, commands, remotes or required CI results never imply success. Explicitly disabled remote checks
  are reported as not required, not passed. `passing` with pending delivery is not merged.
- Fix failed checks; never weaken them. After three failures without a new approach, `note` attempts and `block ID --reason "..."`.
- `edit` changes task scope; `reopen` resumes completed work; `drop` removes obsolete work with a reason.
  Update affected PROJECT rows and task refs together. `note` records only useful handoff facts.
- Research only when needed, using primary sources. Record decisions in PROJECT; cite external facts where they are used.

## Which tests to keep

Tests are end-to-end (e2e) only. Each test proves that a user finishes a task, or that money is right.

- A task is something a user does and finishes: sign in, pay, send, make or cancel an invoice, export, invite.
  - A user who is refused or sent elsewhere is part of the task.
- Money means amounts, base units, rounding, fees, held money, what counts as paid and payment states.
  - It includes the security of pages that show or move money: framing, security headers and third-party scripts.
- An e2e test drives the product as a user or an API client does.
  - Browser tests go in `apps/web/e2e/`, backend flow tests in `apps/backend/e2e/`.
- Assert the outcome the user gets: a status, an amount, the error after bad input.
- An e2e test doesn't check layout, copy text, titles, headings, colors, screen widths, motion, metadata or axe results.
  - A reviewer judges those, with screenshots in `docs/runs/`.
- A bug a user hit gets one e2e test of that task, named after what broke.
- The web app, the npm packages, the example merchant and the tooling have no unit tests.
- Two places keep their own tests, because e2e tests can't reach their edge cases:
  - `packages/contracts`: Foundry unit, fuzz, invariant and symbolic tests guard funds on chain.
  - `apps/backend`: Go tests prove the ledger, settlement, reorgs, idempotency, auth and webhook signatures.
  - Add one there only when it guards money, auth, data integrity or a trust boundary.
- `structure-check` fails on a test file anywhere else.
- A reviewer fails a task that adds a test this rule forbids.

Checks: `unit` runs the backend and contract tests, so a task doesn't also select `backend` or `contracts`; that
would run them twice. Select `backend-e2e` or a named e2e check only when the change needs
them beyond `unit`.
