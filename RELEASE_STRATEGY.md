# Release Strategy

This project uses **Git Flow** branching + **manual Semantic Versioning**, published to npm via **OIDC Trusted Publishing** (no long-lived npm token, ever). This document is the single source of truth for how a change goes from an idea to a published version.

A Claude Code slash command, `/release <patch|minor|major|alpha|beta|rc> [hotfix]` (see `.claude/commands/release.md`), automates Workflow B/C/D below with confirmation gates before every merge/push/publish/tag. It defers to this document if the two ever disagree.

## Versioning (SemVer)

`MAJOR.MINOR.PATCH` — e.g. `1.2.3`

| Bump    | When                                                                                        | Example commit types that justify it        |
| ------- | ------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `PATCH` | Bug fix, no new features, no breaking changes                                               | `fix`, `security`                           |
| `MINOR` | New backward-compatible feature                                                             | `feat`, `component`, `hook`                 |
| `MAJOR` | Breaking change (removed/renamed CLI flag, changed generated output in an incompatible way) | any commit with a `BREAKING CHANGE:` footer |

Version bumps are **manual** — you decide the bump type, run one command, everything else (tagging, publishing, GitHub Release) follows automatically from there. This is intentional: automated tools like `semantic-release`/`changesets` pay off with many contributors and high commit volume; for a solo-maintained, low-traffic package they're unnecessary overhead. If that ever changes, `changesets` is the better fit of the two for this project (PR-based, "intentional" releases rather than cutting a release on every qualifying merge) — see Future Options below.

## How publishing actually works: OIDC Trusted Publishing, not a token

`release.yml` publishes to npm using **npm Trusted Publishing** — GitHub Actions proves its identity to npm via a short-lived OIDC token scoped to this exact repo and workflow file, instead of a stored `NPM_TOKEN` secret. There is no npm secret anywhere in this project, and none needs rotating, ever.

- **`.github/workflows/ci.yml`** — runs on every PR into `main`/`develop`, and on every push to `develop` or any `release/**` branch (so iterating on a release branch while testing alpha/beta builds still gets validated). Lints, typechecks, builds. Never touches npm or version numbers. Pure quality gate.
- **`.github/workflows/release.yml`** — runs **only** when a tag matching `v*` is pushed. Builds, then `npm publish --provenance` — authenticated via OIDC, no token. Automatically detects pre-release tags (`-alpha`, `-beta`, `-rc` in the tag name) and publishes under the matching npm dist-tag instead of `latest`, and flags the GitHub Release as a pre-release accordingly — see Workflow D. On success, its final step auto-creates the GitHub Release.

`npm version patch|minor|major` bumps `package.json`'s version, commits that bump, and creates the matching `vX.Y.Z` git tag. Pushing that tag is what triggers `release.yml`.

## Forgetting to update CHANGELOG.md is not possible for stable releases — it's a hard gate, not a reminder

`package.json`'s `version` lifecycle hook runs `scripts/verify-changelog-entry.js` every time `npm version` runs (any bump type, any of the `publish:*`/`version:*` scripts, or the raw command). It reads the _new_ version (already written to `package.json` by the time this hook fires) and checks `CHANGELOG.md` for a matching `## [vX.Y.Z]` heading:

- **Stable version** (no `-alpha`/`-beta`/`-rc` suffix) with no matching entry → the script exits non-zero, which **aborts `npm version` entirely** — no commit, no tag, nothing. You get a clear error telling you to add the entry first.
- **Pre-release version** (contains a hyphen) → skipped intentionally, matching the Consistency Rule below (pre-releases don't get CHANGELOG entries).

This was tested directly (not just written and assumed): confirmed it passes for a version with a matching entry, blocks with a clear error for one without, and correctly skips for a pre-release version — using temporary, non-destructive edits to `package.json`'s version field, immediately reverted, not real `npm version` runs.

## GitHub Release notes are drafted from CHANGELOG.md, not just auto-generated

`release.yml`'s "Prepare release notes" step extracts the exact `## [vX.Y.Z]` section from `CHANGELOG.md` for the version being released (for stable releases only — pre-releases fall back to a short placeholder, since they have no CHANGELOG entry) and passes it as the GitHub Release's `body_path`. `generate_release_notes: true` is _also_ still set — `softprops/action-gh-release` concatenates them: your curated CHANGELOG content appears first, then GitHub's auto-generated commit/PR list is appended below it. You get both: the human-written summary and the mechanical detail, in one Release description, automatically, no manual copy-paste needed.

## One-time setup (already required before this works — check with the user if unsure whether it's done)

This must be configured on npmjs.com by the package owner — cannot be done from a workflow file or by Claude:

1. Go to the package's settings on npmjs.com → **Trusted Publishers** → add one.
2. Fill in exactly (all fields case-sensitive): **Organization/user** = `Meet5555`, **Repository** = `create-latest-react-boilerplate`, **Workflow filename** = `release.yml` (filename only, not the full path), **Allowed actions** = `npm publish`.
3. Confirm the runner requirements are met (already true in `release.yml`): Node.js ≥ 22.14.0, npm CLI ≥ 11.5.1 (the workflow force-upgrades npm via `npm install -g npm@latest` to guarantee this regardless of what Node's bundled npm version is).
4. No GitHub secret is needed — do **not** add an `NPM_TOKEN` secret; if one exists from an earlier setup attempt, it's unused dead weight (safe to delete, not required to).

## Branch roles (Git Flow)

- `main` — production only. Every commit here is a tagged, published version. PR required to merge **for everyone except the repo admin** — branch protection has `enforce_admins: false`, so the owner can push/merge directly. This is intentional: it's exactly how Workflow B/C below merge `release/*`/`hotfix/*` into `main` and push without opening a PR. If admin enforcement is ever turned on, those steps would need to go through a PR instead.
- `develop` — integration branch, default branch. Direct pushes currently allowed (relaxed while solo-maintained); force-push/delete blocked.
- `feature/CLRB-<n>-<name>` — cut from `develop`, merged back into `develop`.
- `release/<x.y.z>` — cut from `develop` to prepare a version bump.
- `hotfix/CLRB-<n>-<name>` — cut from `main` for urgent production fixes.

**Naming rule**: `feature/`, `fix/`, and `hotfix/` branches must embed the Jira ticket key they correspond to (e.g. `feature/CLRB-12-add-tailwind-react-support`) — this keeps branch, commit, and PR traceable to the same ticket via the GitHub-for-Jira integration. `release/x.y.z` branches are the exception, since a release isn't tied to a single ticket.

## Workflow A — Normal feature/fix (no release yet)

1. `git checkout develop && git pull`
2. `git checkout -b feature/CLRB-<n>-<short-name>` (or `fix/CLRB-<n>-<short-name>`) — the ticket key is mandatory, see the naming rule above
3. Make changes, commit using Conventional Commits (`feat: ...`, `fix: ...`, etc. — see `commitlint.config.js` for the full allowed type list), including the ticket key in the message, e.g. `fix: await generateFolderStructure (CLRB-12)`.
4. Push the branch, open a PR into `develop` (or push directly to `develop` if working solo and skipping the PR).
5. `ci.yml` runs lint/typecheck/build on the PR. Fix anything red before merging.
6. Merge into `develop`. **No version bump, no tag, no publish happens here.**

## Workflow B — Cutting a new release (patch/minor/major, planned)

1. `git checkout develop && git pull`
2. `git checkout -b release/x.y.z`
3. Update `CHANGELOG.md` — add a new `## [vX.Y.Z] - YYYY-MM-DD` section following the existing format/guidelines already in that file.
4. Do **only** release-prep fixes on this branch (typo fixes, last-minute doc updates) — no new features.
5. Commit the changelog update: `docs: update changelog for vX.Y.Z`
6. Bump the version (no publish yet, this only bumps + commits + tags locally) — always prefix with `npm run clean-check &&`: `npm run clean-check && npm version patch` (or `minor`/`major` in place of `patch`) as appropriate. Use `patch` here for routine accumulated fixes that don't need a `hotfix/*` branch; reserve Workflow C for urgent production-only fixes cut directly from `main`.
7. Merge `release/x.y.z` into `main`: `git checkout main && git merge --no-ff release/x.y.z`
8. Push `main` and the exact tag by name (not `--tags`, which would push _every_ local tag, including any stray un-pushed ones) — already on `main` from step 7, no need to check out again: `git push origin main && git push origin vX.Y.Z` — the tag push is what triggers `release.yml`, which builds, publishes to npm via Trusted Publishing, and creates the GitHub Release automatically. Wait for the Actions run to go green before continuing.
9. Merge `release/x.y.z` back into `develop` too, so `develop` doesn't drift behind `main`: `git checkout develop && git merge --no-ff release/x.y.z`, then push `develop`.
10. Delete the `release/x.y.z` branch (local + remote).
11. Run the audit from the Consistency Rule section below before declaring the release done.

## Workflow C — Hotfix (urgent production bug)

1. `git checkout main && git pull`
2. `git checkout -b hotfix/CLRB-<n>-<short-name>` — ticket key mandatory, same naming rule as Workflow A
3. Fix the bug, commit as `fix: ... (CLRB-<n>)`
4. Update `CHANGELOG.md` with a new patch version entry, commit it.
5. `npm run clean-check && npm version patch`
6. Merge into `main`: `git checkout main && git merge --no-ff hotfix/CLRB-<n>-<short-name>`
7. Push `main` and the exact tag by name (not `--tags`, same reasoning as Workflow B step 8): `git push origin main && git push origin vX.Y.Z` — triggers `release.yml` (publish + GitHub Release, automatic).
8. Merge back into `develop`: `git checkout develop && git merge --no-ff hotfix/CLRB-<n>-<short-name>`, then push.
9. Delete the `hotfix/CLRB-<n>-<short-name>` branch.
10. Run the same consistency audit as Workflow B step 11.

## Workflow D — Alpha / Beta / RC pre-releases

Use this when you want people (including yourself) to be able to `npm install create-latest-react-boilerplate@beta` (or `@alpha`/`@rc`) to try unreleased work, **without it becoming what `npm install create-latest-react-boilerplate` installs by default**. Pre-releases never touch `main`, never get a `CHANGELOG.md` entry (the CHANGELOG only documents stable releases — the git tag and pre-release-flagged GitHub Release are the record for these), and can be repeated as many times as needed before you commit to a final version.

**Starting a new pre-release cycle** (the first pre-release bump on this `release/x.y.z` branch, cut per Workflow B steps 1-2) — **this step needs the exact npm command below, not the `npm run version:*` scripts** (explained after):

Run `npm run clean-check` first (same safety check the canned scripts do) — these raw commands don't include it automatically:

- For a pre-release of an upcoming **minor** version (most common): `npm run clean-check && npm version preminor --preid=beta` (or `--preid=alpha`/`--preid=rc`) → e.g. `1.0.0` → `1.1.0-beta.0`
- For a pre-release of an upcoming **major** version: `npm run clean-check && npm version premajor --preid=beta` → e.g. `1.0.0` → `2.0.0-beta.0`
- For a pre-release of an upcoming **patch**: `npm run clean-check && npm version prepatch --preid=beta` → e.g. `1.0.0` → `1.0.1-beta.0`

**Why not the canned scripts here**: `npm run version:alpha`/`version:beta`/`version:rc` run `npm version prerelease --preid=<channel>`, and npm's `prerelease` release type has a specific, easy-to-miss behavior — starting from a _stable_ version like `1.0.0`, it always produces a **patch-level** pre-release (`1.0.1-beta.0`), regardless of whether you actually intend a minor or major release. Verified directly: `npx semver -i prerelease --preid beta 1.0.0` → `1.0.1-beta.0`, but `npx semver -i preminor --preid beta 1.0.0` → `1.1.0-beta.0`. Using the wrong one silently ships the wrong version number.

**Continuing an already-started pre-release cycle** (you're iterating, current version is already something like `1.1.0-beta.0`) — **now** the canned scripts are correct, since `prerelease` on an existing pre-release version just increments its counter without changing the base version:

1. `npm run version:alpha` / `npm run version:beta` / `npm run version:rc` — increments e.g. `1.1.0-beta.0` → `1.1.0-beta.1`. Verified this also handles switching channels mid-cycle correctly on its own (e.g. current `1.1.0-alpha.0`, run `npm run version:beta` → `1.1.0-beta.0`, base version preserved, counter reset) — no special-case command needed for that.
2. Push the branch and the exact tag by name (not `--tags`): `git push origin release/x.y.z && git push origin vX.Y.Z-<channel>.N` — this triggers `release.yml`, which detects the pre-release identifier, publishes under the matching dist-tag (not `latest`), and creates a GitHub Release flagged as "Pre-release."
3. Test it for real: `npm install create-latest-react-boilerplate@beta` (or `@alpha`/`@rc`) in a scratch project, or `npx create-latest-react-boilerplate@beta`.
4. Repeat as many times as needed (more fixes → bump the pre-release again via step 1 above).

**Finalizing into a stable release** once you're confident, from the same `release/x.y.z` branch:

- **Do not** run `npm version patch|minor|major` directly from a pre-release version like `1.1.0-beta.2` — npm's semver bump logic on top of an existing pre-release identifier is inconsistent and easy to get wrong (e.g. it may not land on the version you expect).
- Instead, set the exact final version explicitly: `npm run clean-check && npm version 1.1.0` (replace with your actual target version — no `patch`/`minor`/`major` keyword). This cleanly drops the pre-release suffix and lands on precisely the version you intended.
- Then continue with Workflow B from step 3 onward (CHANGELOG entry, merge into `main`, push, etc.) — the pre-release cycle was just extra validation before the real release, it doesn't skip any of the normal stable-release steps.

## Fallback: publishing locally (rare — only if CI/Trusted Publishing is broken)

`package.json` still has `publish:patch`/`publish:minor`/`publish:major` scripts (`clean-check` → `npm version <bump>` → `npm publish`) for this scenario. Two things to know if you ever use them:

- This requires `npm login` locally, since Trusted Publishing only authorizes the specific GitHub Actions workflow, not your machine.
- After a local publish, you must **manually create the GitHub Release** — `gh release create vX.Y.Z --title "vX.Y.Z" --notes-from-tag` (or the equivalent `mcp__github__*` tool) — since `release.yml` will still fire on the tag push (via the `postpublish: git push --tags` hook) and fail harmlessly at the `npm publish` step (version already live), never reaching its GitHub-Release-creation step. This is exactly what happened to `v1.0.0` before this doc's Trusted Publishing setup existed.
- Prefer the CI path (Workflow B/C above) whenever possible — it's why Trusted Publishing was set up at all.

## Consistency rule — non-negotiable for every **stable** release

**Every published stable npm version must have exactly three things, always, no exceptions: a `CHANGELOG.md` entry, a git tag (`vX.Y.Z`), and a GitHub Release.** If any one of these is missing for a version that's live on npm, that release is incomplete — fix it before moving on, don't let it accumulate. This rule does **not** apply to alpha/beta/rc pre-releases (Workflow D) — those intentionally skip the `CHANGELOG.md` entry, since they're not the documented release history; they still get a tag and a pre-release-flagged GitHub Release.

To audit whether this is currently true for any given **stable** version:

- `npm view create-latest-react-boilerplate versions` — versions actually published
- `git tag -l` — tags that exist locally (`git ls-remote --tags origin` for remote)
- `gh release list` (or `mcp__github__list_...` equivalent) — Releases that actually exist
- Check `CHANGELOG.md` has a matching `## [vX.Y.Z]` section

All four should have exactly the same set of versions. If they don't, backfill the missing piece rather than starting the next release with a gap already present.

## Before cutting a stable release (checklist)

- `CHANGELOG.md` entry drafted (the `/release` command does this, but double-check it reads well)
- `README.md` still accurate if usage/flags changed
- Working directory clean (`clean-check` script enforces this automatically) — note its actual check, `git diff-index --quiet HEAD`, only detects uncommitted changes to _tracked_ files, not untracked ones sitting in the directory. Not a functional problem (`npm version`'s commit only ever touches `package.json`/`package-lock.json` regardless), just worth knowing the name promises slightly more than the check does

## Post-release verification

- **npm**: `npm view create-latest-react-boilerplate version` should show the new version within a minute or two of publish (for pre-releases, check `npm view create-latest-react-boilerplate dist-tags` instead — the `latest` tag should be unchanged)
- **GitHub**: tag and Release should appear at https://github.com/Meet5555/create-latest-react-boilerplate/releases (pre-releases should show the "Pre-release" badge, not appear as "Latest")
- **Smoke test**: in a scratch directory, `npx create-latest-react-boilerplate@latest` (stable) or `@alpha`/`@beta`/`@rc` (pre-release) and confirm it installs the version you expect
- Announce it wherever relevant (not currently applicable — no public channel/Slack for this project yet)

## Troubleshooting

- **`release.yml` fails with an OIDC/authentication error**: almost always a mismatch between the Trusted Publisher config on npmjs.com and reality — double-check organization/user, repository name, and workflow filename are exact, case-sensitive matches (a rename of `release.yml` or a repo transfer will break this silently until reconfigured)
- **"Version already exists"**: someone (or a previous run) already published that exact version — bump again, don't reuse a version number
- **A pre-release accidentally became the `latest` dist-tag**: only happens if the tag name didn't contain `-alpha`/`-beta`/`-rc` (the channel-detection step in `release.yml` matches on the tag string) — fix in one step, `npm dist-tag add` reassigns the pointer directly, no need to remove anything first: `npm dist-tag add create-latest-react-boilerplate@<last-good-stable-version> latest`. If the mistaken pre-release should also be reachable under its intended channel, additionally run `npm dist-tag add create-latest-react-boilerplate@<pre-release-version> <correct-channel>`
- **Old `NPM_TOKEN` secret still present**: harmless if unused, but delete it once Trusted Publishing is confirmed working, to remove the temptation/risk of a stale long-lived credential sitting around
- **Considering using the local-publish fallback often**: that's a signal something's wrong with the CI path — fix that instead of normalizing the fallback, since npm itself recommends eventually disabling non-Trusted-Publishing publish paths entirely at the account level for maximum security (not done here yet, since the local fallback is still occasionally useful)

## Operational quirks (expected, not bugs)

`package.json` has `prepublishOnly: npm run build`, which causes `release.yml` to build twice per run (once via its own explicit `Build` step, once again automatically right before `npm publish`). Wastes a few seconds, not a problem, not worth removing either step (the explicit one gives a cleaner failure point if the build itself is broken).

## Future option (not implemented): automated versioning

If this project grows contributors or commit volume, revisit adopting `changesets` (preferred over `semantic-release` for this project's style — PR-based "intentional" releases rather than a release on every qualifying merge, and changesets doesn't require an OIDC re-think since it still just runs `npm publish` at the point you choose) to compute version bumps and CHANGELOG entries automatically from Conventional Commits. Not worth the added config complexity for the current solo-maintainer, low-traffic state.
