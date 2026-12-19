# Release management and changelog for Maid

Research for Tobias, 2026-12-19. **Built** the same day as decided at the end of this file:
[ADR 0024](../adr/0024-every-push-a-release.md). Question: we do not update Maid's version, do we? Every release should
update the changelog and the version. GitHub Releases as Mapache does, or another flow? This file holds the facts,
the options and a recommendation; nothing is built yet.

## Facts: Maid today (origin/main at `722a6e27`)

- **The version never changes.** All ten apps (`apps/*/package.json`) are at `0.1.0`, private. That value came in with
  `066b8d22` on 2026-10-13 ("a changeset names its editor") and has not changed since; `origin/main` has 874
  commits. The 50 packages are private workspace packages at `0.0.0`, which is fine: nothing outside the repo
  installs them.
- **The version is used in one place:** the changeset tag `created_by` = `<brand.name> <version>`
  (`packages/shell/src/shell.ts`, `packages/shell/src/save/save.ts`, `createdByValue` in
  `packages/shell/src/save/osm-change.ts`). So every changeset made with Maid since October says `Maid 0.1.0` or
  `Maid Parking 0.1.0`, whatever the build. The UI shows no version, build date or commit anywhere; the only
  "about" sign is the Beta flag, which links to issue 9 (`BETA_URL`).
- **No tags, no releases, no changelog.** `git ls-remote --tags origin` lists none; there is no `CHANGELOG.md`.
- **Releasing = pushing `main`.** `.github/workflows/pages.yml` builds all apps of `deploy.env` and deploys GitHub
  Pages on every push to `main` (and by hand). The build has no version or commit step (`docs/deploying.md`).
- **Commit messages are already user-facing.** Skill `finish-work`: subject `<Topic>: <what changed>`, body bullets
  "of what users/operators see, do, or get", written to feed skill `user-changelog`. About 80 commits a week land
  (79 since 2026-12-12); the biggest topics are Docs (70), Dev (47), Map (38), Inspector (29). Many commits are docs,
  research and dev work that users never see.
- **Global rule (skill `user-changelog`):** a German, end-user summary in `docs/user-changelog.md`, written from
  commit subjects and bodies, one shared file per monorepo with area prefixes, SHA ranges in the section headings.
  Maid has never run it.

## How the other projects do it

| Project | Version | Changelog | Release step | What users see |
| --- | --- | --- | --- | --- |
| **Mapache** (desktop app, Rust) | CalVer `2026.12.18` in `Cargo.toml`, a letter for more than one release a day (`2026.12.18b`, in `build/release-version`) | No file: the notes of each GitHub Release, sections Added / Changed / Fixed, English and Spanish | Build workflow by hand (`workflow_dispatch`), binaries attached to a GitHub Release `v2026.12.18b`; 30 releases so far, several a day | The release page; the download is the release |
| **Traffic sign tool** (`osm-traffic-sign-tools`, web app plus npm packages) | Changesets, also for the private app (`privatePackages.version: true`): app `3.2.0` | `apps/traffic-sign-tool/CHANGELOG.md` from the changesets, per package | A changeset file in every commit (pre-push hook checks it); `bun run release` (shared `release.ts` from `osm-editor-kit/.github`) versions, checks, publishes to npm, tags, pushes. The app itself deploys to Pages on every push to `main` | Footer link "Changelog" to the file on GitHub |
| **Grenzabgleich** (`osm-boundary-checker-germany`, website) | None | `changelog.registry.yaml`: one entry per commit (German `descriptionMd` or `hide: true`), `@tordans/changelog-kit` generates `CHANGELOG.md` (by month) and `report/public/changelog.gen.json` | No release: the pre-push hook validates and generates; a `post-rewrite` hook remaps SHAs after a rebase | A changelog page on the site (the kit's `ChangelogList` component) |
| **Our npm packages** (`street-imagery`, osm-editor-kit) | SemVer with changesets | `CHANGELOG.md` per package | `bun run release` in a terminal (npm 2FA), on Tobias' request | npm and the changelog file |

What fits Maid from these: Mapache's date versions (an app nobody depends on as a library), the traffic sign tool's
"one command releases, on Tobias' request, with `--dry-run`", and Grenzabgleich's changelog page inside the product.
What does not fit: a changeset or registry entry per commit at Maid's 80 commits a week, most of them invisible to
users.

## Best practice, in short

- **Keep a Changelog** ([keepachangelog.com 1.1.0](https://keepachangelog.com/en/1.1.0/)): changelogs are for
  humans, not a dump of commits; newest first; one section per version with its date; group by Added, Changed,
  Deprecated, Removed, Fixed, Security; keep an `Unreleased` section at the top.
- **SemVer** ([semver.org](https://semver.org/)) is defined for a public API: MAJOR means breaking it. An end-user
  web app has no such API, so its numbers carry little meaning, and choosing minor or patch is extra work each time.
- **CalVer** ([calver.org](https://calver.org/)) suits projects whose releases are time-based and whose users care
  about recency, for example Ubuntu (`YY.MM`) or pip (`YY.MINOR`). `YYYY.MM.DD` style is still valid SemVer syntax
  when the parts have no leading zero (`2026.12.9`, not `2026.12.09`), so `package.json` accepts it.
- **GitHub Releases** ([About releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases))
  are a page per tag with notes and optional files; people can watch a repository for releases only, and each
  repository has a feed at `/releases.atom`. GitHub can draft notes from merged pull requests
  ([automatically generated release notes](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes)),
  which does not help Maid: it has no pull requests.
- **Changesets** ([changesets/changesets](https://github.com/changesets/changesets)): a file per change with the bump
  type, collected into versions and changelogs per package; built for packages that others install.
- **release-please** ([googleapis/release-please](https://github.com/googleapis/release-please)) reads
  [Conventional Commits](https://www.conventionalcommits.org/) and keeps a release pull request open; merging it
  tags and releases.

## Options for Maid

Maid has ten apps in one repository, deploys continuously, and is driven by agents (core rule 2 in `AGENTS.md`:
every workflow a non-interactive `bun run` script).

| | (a) CalVer per deploy, generated changelog | (b) SemVer with changesets | (c) GitHub Releases with tags (as Mapache) | (d) release-please or similar bot | (e) Own `bun run release` script |
| --- | --- | --- | --- | --- | --- |
| **Effort per release** | None: every push is a version | A changeset in every commit (~80 a week), choose patch/minor per package, then `bun run release` | Write notes, create tag and release; by hand unless scripted | Merge the bot's pull request | One agent turn drafts the notes from commit bodies, Tobias reads, one command |
| **Fits "push to main = deploy"** | Yes, but every deploy is a "release", so versions say nothing more than the commit | Deploys continue; versions move only at release | Deploys continue; the tag marks a point | Needs pull requests, which Maid does not use (Tobias, 2026-10-28) | Deploys continue; the release commit and tag mark a point |
| **One changelog or per app** | Generated per deploy: a commit log, not a changelog | Per package, so per app; shared packages (shell, renderer) get their own logs that users never read | One set of notes per release | Per package or one, configurable | One file, with app prefixes where a change is app-specific |
| **What users see in the app** | A version that changes all the time, nothing else | Only what we build in addition | Nothing in the app; a page on GitHub | Only what we build | A version in the app and a "What's new" view from the same file |
| **Automation-first** | Fully automatic, but the text is the commit log | Script exists (shared `release.ts`), but writing a changeset per commit is a per-commit chore | `gh release create` can be scripted | Runs in GitHub Actions; text from commit subjects | Fully a `bun run` script; the only non-mechanical step is writing the notes, which an agent does |
| **Risks** | No human summary; dozens of versions a week | Heavy for an app; changesets for 50 private packages; partial notes when someone forgets one | Notes on GitHub only, not in the repository or the app; extra place to keep in sync | Needs Conventional Commits and pull requests: changes two decided rules | Notes depend on good commit bodies (we have them); a script to maintain |

Grenzabgleich's registry (`@tordans/changelog-kit`) sits between (a) and (e): the text is written per commit, right
when the context is fresh, and checked on push. For Maid it means ~80 entries a week, most of them `hide: true`, SHA
remapping after rebases, and a new dependency. Worth it on a site with few, mostly visible commits; too much churn here.


The first draft recommended a deliberate `bun run release` with CalVer `YYYY.M.D`, a GitHub Release copy and a
"What's new" dialog. Tobias' answers of 2026-12-19 change that; the decisions and the revised proposal follow.

## Decisions (Tobias, 2026-12-19)

1. **Version from the date, separated by hyphens**, not dots: `2026-12-19`.
2. **One version per repository**: all apps share it, also when we later take over work from forks.
3. **The changelog is in English only.**
4. **Every push to `main` goes live and is a release**: every change updates the version (the date and the commit's
   hash). No separate release step.
5. **No GitHub Releases**: few people would subscribe.
6. **No "What's new" dialog for now**: a link opens the changelog in a new tab. The changelog is written from the
   users' view and filled by agents only. Several changes on one day are summarised, not listed one by one;
   dependency and security updates are one line such as "Packages updated", not a list.
7. **Where it starts**: aggregate what we already logged (see below). Question back: keep the changelog as Markdown,
   or structured with the Markdown generated in the build?

## Revised proposal

### Version: computed in the build, never committed

- The version is `<date>-<short hash>` of the deployed commit, for example `2026-12-19-a1b2c3d`: the commit date in
  Europe/Berlin, then the hash. `pages-build` computes it from git (`GITHUB_SHA` in the workflow, `git rev-parse`
  locally) and hands it to the apps as a Vite define; a dev server says `dev`.
- So every push gets its own version with no commit, no bump script and no merge conflict. Two deploys on one day
  differ by the hash and share the date.
- `created_by` becomes `Maid 2026-12-19-a1b2c3d` (or `Maid Parking …`): every changeset names the exact build.
- `version` in `apps/*/package.json` goes back to `0.0.0` like the packages (a hyphenated date is not a valid SemVer
  string, and nothing reads that field once the build sets the version).
- The UI shows the version in the account or help menu, next to the link "Changelog ↗".

### Changelog: structured entries, the page generated in the build

Markdown or structured? **Structured**, for three reasons:

- **Merge conflicts.** Many sessions work in parallel worktrees and merge into `main`. A single `CHANGELOG.md` that
  every change edits at the top conflicts on nearly every merge. One small file per entry never conflicts.
- **Summarising by day and kind** is then the build's job: it groups the entries of a day under Added, Changed and
  Fixed, and folds all maintenance entries of the day into one line. Writers do not have to edit each other's text.
- **Validation**: `bun run check` can reject an entry with a missing date, an unknown kind or an unknown app.

The shape:

```yaml
# changelog/2026-12-19-field-side-line.yaml
date: 2026-12-19
kind: changed # added | changed | fixed | maintenance
apps: [maid, maid-bicycle] # optional; without it, all apps
text: >-
  The side of a left/right field shows as a dashed line with arrows on the map, also when the way is reversed.
```

- `kind: maintenance` may leave out `text`; the day then gets one line "Packages updated."
- Parsed with `Bun.YAML` (built into Bun 1.4), so no new dependency.
- `pages-build` writes `changelog/index.html` on the site (newest day first, one heading per day, an app label on
  app-specific lines, `?app=maid-parking` to show one app's lines and the shared ones). The app's link opens it in a
  new tab. No `CHANGELOG.md` is committed: it would only bring back the conflicts; `bun run changelog` writes one
  into `reports/` for reading in the terminal.

Who writes the entries, agents only:

- **At the commit**, in the Maid step of `finish-work` (`AGENTS.md`, Workflow): when the change is something users
  see, do or notice, the agent adds an entry or, for the same feature on the same day, edits its entry instead of
  adding another. Docs, research, tests, refactors and benchmarks get none. The rules of skill `user-changelog`
  apply, in English: the user's view, no package names or SHAs, fixes say what was wrong for the user.
- **A daily summary** (`bun run changelog-tidy`, an agent turn): merges the entries of a past day that describe the
  same thing into one. Optional; the page is readable without it.
- A missing entry is not caught by a check (a per-commit coverage check as in Grenzabgleich would be ~80 decisions a
  week). Instead `bun run changelog-gaps` lists the user-facing topics (`Map:`, `Inspector:`, …) of commits since a
  date that have no entry that day, for an agent to fill.

### The start: aggregate what we already log

The log Tobias means is [`docs/build-out/steps.md`](../build-out/steps.md): 165 ticked steps since 2026-10-12, each
with a dated result and a test for Tobias. It is written for developers ("1540 tests pass", benchmark numbers), so it
is not copied; an agent reads it with `git log` and writes **one entry per month** (October, November and December
2026 up to the first day of the new flow), each a short list of what users got. `docs/features.md` (the feature
index) helps to name things the way the overview page does. `steps.md` stays the build-out log.

### Steps to build it

1. **Version in the build**: version and hash into the Vite define in `pages-build` and the dev server; `created_by`
   and the menu line read it; `package.json` back to `0.0.0`; tests for the string.
2. **Entries and page**: Zod schema and `Bun.YAML` loader in `tools/changelog/`, the page in `pages-build`, the
   check in `bun run check`, `bun run changelog`, the link in the menu (texts in `packages/i18n`).
3. **Writing rules**: the step in `AGENTS.md` (and the script table), `changelog-gaps`, `changelog-tidy`.
4. **The first entries** from `steps.md`, one per month.

## Decisions, second round (Tobias, 2026-12-19)

1. **`created_by` carries the full version.** Tobias asked whether the repository owner should go in too, so that a
   fork's work is visible, or whether `created_by` stays plain and a separate tag carries the details. See below.
2. **The date: Berlin time preferred**, UTC considered for builds elsewhere. See below.
3. **One file per entry or per day**: left to the agent. Decided: one file per entry.
4. **When entries are written**: left to the agent, keeping in mind that commits are often squashed. Decided below.
5. **App labels with a filter**: yes.
6. **The link**: Maid has no help menu, so the link goes in the account menu and on the overview page.

### Changeset tags: what other editors do

The PBF extracts (`~/Development/_osm-pbfs`) cannot answer this. They hold the tags of elements, not those of
changesets. The reference editors' source can:

| Editor | `created_by` | Other tags about the editor |
| --- | --- | --- |
| iD (`modules/ui/commit.js`) | `iD 2.x.y` | `host`: the page's origin and path (`location.origin + location.pathname`, `utilDetect`); `locale` |
| Rapid (`modules/ui/UiCommit.ts`) | `Rapid 2.x.y` | `host`, `locale`, as iD |
| StreetComplete (`OpenChangesetsManager.kt`) | `StreetComplete <version>` | `locale`; `StreetComplete:quest_type` in its own namespace |
| Maid today (`changesetTags`) | `Maid 0.1.0` | none: no `host`, no `locale` |

So the convention is: `created_by` is only "name version", and everything else goes in tags of its own. Tools
(OSMCha's editor filter, statistics by editor) read `created_by` as name and version; an owner inside it would split
one editor into many values. The `host` tag already shows a fork: `https://someone.github.io/maid/maid-parking/`
instead of `https://osm-editor-kit.github.io/maid/maid-parking/`.

**Proposal:**

- `created_by=Maid Parking 2026-12-19-a1b2c3d`: name and full version, nothing else.
- `host`: the page's origin and path, as iD and Rapid. This names the deployment, a fork included.
- `locale`: the UI language, as iD and Rapid.
- `maid:repository=osm-editor-kit/maid`: the repository the build came from (`GITHUB_REPOSITORY` in the workflow,
  left out in a local build). It names a fork even when it runs on its own domain, where `host` alone does not tell.

### The date: Berlin time, fixed in the script

The version is a label, not a timestamp; what matters is that one commit always gets the same version. The build
reads the commit's own time from git and converts it to `Europe/Berlin` explicitly, not to the clock of the machine
it runs on. So a build in the USA or on GitHub's runners (UTC) gives the same version as one in Berlin. The changelog's
days are Berlin days too, so a version's date and the changelog day that lists its change match. UTC would only
matter if a fork in another time zone wanted its own days; a fork can change the one constant.

### Entries: one file each, written with the change

- **One file per entry** (`changelog/<date>-<slug>.yaml`): parallel sessions never conflict, and a squash keeps the
  files as they are.
- **Written in the commit that makes the change**, by the agent in its `finish-work` step, while it knows what users
  will notice. Entries name no commit SHA, so squashing, rebasing and amending do not break them (the weak point of a
  registry keyed by SHA, which in Grenzabgleich needs a `post-rewrite` hook).
- **Checked before the push to `main`**: the agent that merges runs `bun run changelog-gaps`, which lists the
  user-facing commits since the last push that came without an entry, and fills them. That is the safety net for a
  forgotten entry, at the one moment every change passes.

### Where the link sits

- In the **account menu**: a line with the version, `Maid 2026-12-19-a1b2c3d`, and "Changelog ↗" (new tab).
- On the **overview page** at the path (`tools/deploy/showcase`): a "Changelog" link to `changelog/`, and on each
  app's tile a link to `changelog/?app=<app>`.

## Decisions, third round (Tobias, 2026-12-19)

- **No `maid:repository`.** `host` and `locale` are added.
- Tobias pointed to **MapComplete** as the closer model: one editor with many themes, as Maid is one editor with many
  apps.

### MapComplete's changeset tags

From its generated `Docs/ChangesetMeta.md` and `src/Logic/Osm/ChangesetHandler.ts` (branch `develop`, read on
GitHub):

| Key | Value |
| --- | --- |
| `created_by` | `MapComplete <version>`, the same for every theme; `MapComplete <version> (Android)` in the app shell |
| `theme` | the theme's id: which of the many editors made the change (required: it refuses to upload without it) |
| `host` | `location.origin + location.pathname`, e.g. `https://mapcomplete.org/<theme>`: the instance, a fork included |
| `locale` | the UI language |
| `imagery` | the background's id from the editor layer index |
| `source=survey`, `change_within_<distance>`, `answer`, `add-image`, … | how the change was made, counted per kind |

So MapComplete keeps the product in `created_by` and the theme in a tag of its own, and the instance in `host`.

### Proposal for Maid, revised

- `created_by=Maid 2026-12-19-a1b2c3d` for **every** app: one product, one version per repository (decision 2 of the
  first round). Statistics by editor then count Maid as one editor, as they count MapComplete.
- **The app in a tag of its own**: `maid:app=parking` (the app's id). Namespaced like `StreetComplete:quest_type`,
  so it cannot clash with another editor's key; MapComplete's plain `theme` is taken by MapComplete's meaning.
- `host`: origin and path, which names the app's folder and the instance (a fork included).
- `locale`: the UI language.
- `imagery_used` stays as iD writes it.

This changes today's `created_by=Maid Parking 0.1.0`: the app's name moves out of `created_by` into `maid:app`.

## Final decisions (Tobias, 2026-12-19)

The MapComplete proposal is taken, with MapComplete's key `theme` instead of `maid:app`. "Theme" is not Maid's own
word, but it says the same thing: a thematic version of one editor. A shared key also lets anyone who studies
multi-theme editors ask one question (`theme=*`) of both. The value is the app's folder name, which is unique and
equals the folder in `host`, so it cannot be mistaken for a MapComplete theme even when read without `created_by`.

Every changeset made with Maid then carries:

| Key | Example | Source |
| --- | --- | --- |
| `created_by` | `Maid 2026-12-19-a1b2c3d` | the build: commit date in Berlin time, short hash; `dev` locally |
| `theme` | `maid-parking` (the central editor: `maid`) | the app's folder name |
| `host` | `https://osm-editor-kit.github.io/maid/maid-parking/` | `location.origin + location.pathname`, as iD, Rapid and MapComplete |
| `locale` | `de` | the UI language |
| `comment`, `hashtags`, `source`, `imagery_used` | as today | the save dialog |

The whole flow, decided:

1. **Every push to `main` is a release.** The version `<YYYY-MM-DD>-<hash>` is computed in the build from the
   commit's time in Europe/Berlin and never committed; `version` in `apps/*/package.json` goes back to `0.0.0`. One
   version for the whole repository.
2. **No GitHub Releases, no "What's new" dialog.**
3. **The changelog is in English, from the users' view, written by agents only**: one YAML file per entry in
   `changelog/`, written in the commit of the change, safe across squashes; `bun run changelog-gaps` before every
   push to `main`; maintenance folded into one line a day; entries name their apps.
4. **The page is generated by `pages-build`** at `changelog/` with an app filter (`?app=`). Links: the account menu
   (version line and "Changelog ↗", new tab) and the overview page (whole changelog; each tile its app's part).
5. **The start**: one entry per month (October to December 2026), written from `docs/build-out/steps.md`.

Steps to build (each about an hour):

1. Version in the build and the changeset tags above, with tests (`created_by`, `theme`, `host`, `locale`).
2. Entry schema, loader (`Bun.YAML`), the page in `pages-build`, the check in `bun run check`, `bun run changelog`.
3. Links in the account menu and on the overview page, texts in `packages/i18n`, a browser check.
4. Writing rules in `AGENTS.md` (workflow and script table), `changelog-gaps`, the first entries from `steps.md`.
