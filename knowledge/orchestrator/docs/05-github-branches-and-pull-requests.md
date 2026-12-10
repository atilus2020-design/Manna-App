# GitHub branches and pull requests (basics)
Source: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-branches  (now redirects to https://docs.github.com/en/pull-requests/reference/branches)
Source: https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/about-pull-requests  (now redirects to https://docs.github.com/en/pull-requests/reference/pull-requests)
Retrieved: 2026-12-10
Fetch note: docs.github.com is blocked by this environment's network proxy (HTTP 403), so both pages were read through the FireCrawl scrape service. Content is GitHub's own page.

## Branches
- A branch is always created from an existing branch, typically the default branch; work there is isolated from others' changes. A branch for a feature is a "feature" or "topic" branch.
- Write access is needed to create a branch, open a PR, or delete/restore branches in a PR.
- **Default branch**: the first branch, shown to visitors and checked out on clone; base for new PRs unless you pick another. New repos name it `main`.
- **Protected branches** can block force pushes or deletion, require status checks, require reviews, require code-owner approval, or require signed commits before merge. Check the merge box at the bottom of the PR's Conversation tab to see if a PR can merge.
- Gotcha: repository admins can merge PRs that don't meet protection requirements unless the protection is set to "Include administrators".

## Diffs in pull requests
- A PR compares the **head** branch against the **base** branch. PRs show a **three-dot** diff (`git diff A...B`: merge base vs. head), i.e. "what the PR introduces". A two-dot diff (`A..B`) compares the current base tip with the head and changes when base moves.
- GitHub recommends merging the base into the topic branch often and merging PRs as soon as possible, which encourages smaller PRs.

## Pull requests
- Tabs: Conversation (description, timeline, reviews), Commits, Checks (tests/builds), Files changed (diff), Findings (automated code review such as code scanning). The merge status in header and merge box shows blockers and missing approvals.
- **Draft PRs** cannot be merged and don't auto-request code owners; "Ready for review" requests code-owner reviews.
- GitHub creates temporary refs for the PR head and a simulated merge result; relevant to CI debugging.
- Two models: fork-and-pull (open source) and **shared repository** (collaborators push topic branches to one repo; common for small teams/private projects). Manna uses the shared repository model.

## Manna application
- Manna's `main` deploys to production via Netlify; a PR gets a Deploy Preview (see `docs/ops/runbook.md`, `docs/06-testing-and-accessibility.md` §3: "`main` is deploy-ready only when all of these pass").
- Agent changes under `.claude/**`, `netlify/**`, `netlify.toml`, `.github/**`, `scripts/**`, `package*.json` are outside the Agent Console allow-list and go through normal git review on a branch + PR (`docs/expert-roster.md` §3).
- Rollback by code is `git revert <bad-sha>` on a branch, PR, check the Deploy Preview, merge (`docs/ops/runbook.md` §3).
- One owner per task and one topic branch per task keeps PRs small and the three-dot diff readable.
