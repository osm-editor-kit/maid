# Working in this repo

For coding agents and people; `CLAUDE.md` imports it. Read it before you change anything. How the code is built and where to change it: [ARCHITECTURE.md](ARCHITECTURE.md).

Maid is developed agent-first: every task must be doable, checkable and reportable from the command line. A step that needs a person clicking is a gap in the tooling: fix the tooling or note the gap in [docs/build-out/steps.md](docs/build-out/steps.md).

## Core rules

Not up for trade-offs. If a task seems to need an exception, stop and ask.

### 1. Clear states: automation uses only the fixtures

OSM infrastructure is everything the OSMF and the community run for mappers: the API and the development API, tiles, Nominatim, Overpass, taginfo, the wiki.

- **Automated runs** (tests, benchmarks, CI, agent sessions) send **zero** requests to OSM infrastructure on their own, never sign in and never upload.
- **Tobias asks for it in the chat** (read a wiki page or the forum, open a named way): that is the permission. Do it, read-only and only what he named, without asking again (Tobias, 2026-11-27). Maid, iD and Rapid read the frozen fixtures of the local mock API (`tools/mock-osm-api`), which rejects writes of map data (it keeps user preferences in memory only, for the task progress, [ADR 0013](docs/adr/0013-task-lists-in-user-preferences.md); its upload trial under `/u/<scene>` answers a save, with a conflict on purpose, and stores nothing, [ADR 0020](docs/adr/0020-one-merge-core-for-save-and-osmchange.md)). The benchmark browser blocks every non-localhost request; under automation (`isAutomated()`) Maid always uses the mock.
- **Fixtures** are cut once by a person from a bulk extract (`bun run fixtures-build`), not from the editing API, and committed. Regenerating one is a reviewed change. A person may let the orchestrator cut one from a local extract for a named purpose (Tobias, 2026-10-21: the `indoor` scene).
- **A person** tests against the development server (staging) and OpenStreetMap (production), never an agent. Maid is built to be released for both: `?api=mock|osm|dev` picks the data (the mock is the default in development; a deployed build starts on the editor's first server), and the person logs in to and saves on that server. `osm.servers` in the app's `maid.config.ts` says which servers an editor offers, as iD's `ID_API_CONNECTION`. Decided by Tobias on 2026-10-14.
- **Environment variables** hold only what each fork sets for itself: the client ids (`VITE_OSM_CLIENT_ID`, `VITE_OSM_DEV_CLIENT_ID` in `apps/<app>/.env.local`; repository variables `OSM_CLIENT_ID`, `OSM_DEV_CLIENT_ID`) and the Pages app and path (`deploy.env`). Client ids are public. Maid is a public PKCE client: no client secret, ever. Never copy ids or secrets from the reference editors.

### 2. Automation first

- Every workflow has a `bun run <script>` at the repo root; agents and docs reference only those names.
- Results an agent needs go to a file in a stable format (JSON first, a rendered report second).
- Dev builds and builds with `VITE_BENCH=1` (`bun run bench`, `bun run compare`) expose `window.__bench` and `window.__maid`; a deployed build has none.
- Commands are non-interactive, exit non-zero on failure and print where they wrote their output.

### 3. References

- iD: https://github.com/openstreetmap/iD. Rapid 3: https://github.com/bhousel/Rapid (**never** `facebook/Rapid`). When in doubt, follow iD.
- Read their code in `.reference/id` and `.reference/rapid`: pinned commits from `bun run refs-setup` (git-ignored). This file names no other location on purpose.
- Mapache (https://github.com/oxcar/mapache), a desktop editor in Rust, is read for ideas only, not followed: source in `.reference/mapache`, [docs/research/mapache-comparison.md](docs/research/mapache-comparison.md).
- OSM Simple 3D Editor (https://github.com/FelisPimeja/osm-simple3d-editor), a web editor for 3D buildings and indoor floor plans, is read for ideas only, like Mapache: source in `.reference/simple3d`, [docs/research/simple3d-editor-comparison.md](docs/research/simple3d-editor-comparison.md).
- **Other repositories are read-only**, wherever they are, `.reference/` included: never edit, commit, push, open or comment on issues and pull requests, or change settings there. Changes we want upstream are drafted here (`docs/upstream/`) and handed to a person.

## Skills

Repo skills live in `.agents/skills/` (linked from `.claude/skills`). `maid-task-file`: the task file Maid opens as a private task list (and a plain GeoJSON as a data layer), for example a list of OSM ways to fix that another project made.

## Stack

Skill `tech-stack`; the map with skill `react-map-gl`. Rules for the look of the sidebar are in `docs/design/` (buttons, disclosures): read them before adding a button or a section that folds open. A command without a button goes into the command palette ([docs/design/command-palette.md](docs/design/command-palette.md)). Imperative MapLibre calls needed for performance (for example `GeoJSONSource.updateData`) stay inside the renderer package behind a small API, with a comment saying why.

## Workflow

1. Pick the next open step in [docs/build-out/steps.md](docs/build-out/steps.md): about an hour, ending with one thing for Tobias to test.
2. Stay inside the step. Findings go to `docs/research/`, decisions to `docs/adr/`.
3. For apps or the benchmark, also run the script the step names.
4. Tick the step with its result and the test for Tobias. When users can see, do or notice something new, add a
   changelog entry in the same commit ([changelog/README.md](changelog/README.md)). Then skill `finish-work`.
5. Work on a branch or in a worktree, then merge into `main`, run `bun run changelog-gaps`, and push `main`. No pull
   requests (Tobias, 2026-10-28).

## Releases and the changelog

Every push to `main` is a release ([ADR 0024](docs/adr/0024-every-push-a-release.md), Tobias, 2026-12-19):

- **The version is computed, never committed**: `<day>-<hash>` of the deployed commit, the day in Berlin time
  (`2026-12-19-a1b2c3d`), the same for every app. A dev server says `dev`. Changesets get `created_by=Maid <version>`,
  `theme=<app id>`, `host` and `locale`.
- **The changelog is written by agents**, in English, from the users' view: one file per entry in `changelog/`, in the
  commit of the change. The rules: [changelog/README.md](changelog/README.md). Global skill `user-changelog` (German,
  weekly) does not apply here.

## Working with subagents

Models, effort and the 100k budget: the global model policy (skill `model-policy`). In this repo also:

- **Do the mechanical part yourself, with a script** (`cp`, `sed`), then hand out what remains: "start with `cp`, then delete and edit, do not retype".
- **Measure before you brief**: give the agent the failure list and the command that proves "done".
- **One folder per agent**, nothing outside it: no `package.json`, index files, `bun install` or commits. The orchestrator wires and commits.
- **Stop after three tries**: an agent stops and reports only after three failed tries at the same error.
- **Reports in a fixed shape**: what changed, what was cut and why, final numbers, what is unsure, measured apart from inferred. Treat them as leads: re-run the done-when commands, count tests against the source, grep for skipped tests, and mark unchecked claims in the docs.
- **Parallel agents never run `bun run check`**: its lint fixes rewrite other agents' half-written files. They use read-only commands on their folder (`bun run type-check`, `bunx oxlint --deny-warnings -c oxlint.config.mjs <folder>`, `bun test <folder>`), and the orchestrator runs `bun run check` when nobody edits.
- **Parallel agents never run browser checks**: the dev server reloads on every save and kills them. A check counts only with exit code 0 and the expected number of `ok` lines.

## Scripts

These names are the contract.

| Script                                                 | What it does                                                                                                                                                                                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bun run check`                                        | Compiles the texts, then type-check, lint and format with fixes, the missing-texts check, unit tests. Before every commit.                                                                                                    |
| `bun run check-ci`                                     | The same, read-only.                                                                                                                                                                                                          |
| `bun run pre-push`                                     | `check-ci` on HEAD in a fresh worktree, as CI runs it: no uncommitted files, no stale packages. Git runs it before every push on the pushed commits (`.githooks/pre-push`, set up by `bun install`); log in `reports/pre-push.log`. |
| `bun run i18n-compile`                                 | Paraglide output for the app (`packages/i18n`) and each module with its own `project.inlang` (list in `packages/i18n/scripts/projects.ts`). Runs first in `check`, `type-check`, `dev` and the builds; skips when up to date. |
| `bun run i18n-check`                                   | Keys a language lacks, per project, in `reports/i18n-missing.json`; exits 1 on a missing key or placeholder.                                                                                                                  |
| `bun run dev`                                          | Every app in `apps/` (`maid` on 5173, the others' ports in `tools/ports.ts`) and the mock API (8090, with a made-up MapRoulette under `/maproulette` and a made-up Tasking Manager under `/tasking-manager`). `dev-<app>` starts one (`dev-maid`, `dev-parking`, …), `dev-api` the mock API. |
| `bun run changelog`                                    | Checks the changelog entries (`changelog/*.yaml`) and writes `reports/changelog.json` and `reports/changelog.md`; exits 1 on a wrong entry. |
| `bun run changelog-gaps [range]`                       | Commits (default `origin/main..HEAD`) that users notice and that came without a changelog entry or a `No changelog` line, into `reports/changelog-gaps.json`; exits 1 when there are any. Before every push to `main`. |
| `bun run pages-build`                                  | The GitHub Pages site into `site/`: the apps of `MAID_APP` in `deploy.env`, one at the path or several in folders with a page of links, and the changelog page `changelog/`; the apps get the version of the commit ([docs/deploying.md](docs/deploying.md)).                                              |
| `bun run features-doc`                                 | The feature index `docs/features.md` from `tools/deploy/showcase/features.ts`, the apps' `overview.json` and configs (the same data as the overview page); a test fails when it is out of date. |
| `bun run docs-line-arrows` | The sketches of `docs/design/line-arrows.md` from the renderer's glyph geometry into `docs/design/line-arrows/`; a test fails when one is out of date. `bun run direction-svgs` writes the glyph files of `packages/renderer/assets/direction`. |
| `bun run refs-setup`                                   | Clone and build iD and Rapid at their pinned commits into `.reference/`, copy their sprites; clone the source of Mapache and OSM Simple 3D Editor (`refs-setup-mapache`, `refs-setup-simple3d` alone, no build).                                                                                                                                  |
| `bun run refs-serve`                                   | Serve them: iD on 8081, Rapid on 8082 (`refs-serve-id`, `refs-serve-rapid`).                                                                                                                                                  |
| `bun run compare`                                      | The side-by-side page of Maid, iD and Rapid on http://localhost:5184.                                                                                                                                                         |
| `bun run bench`                                        | All scenarios against all editors into `reports/<run-id>/`; starts its servers. Options: `--editor`, `--scene`, `--repeat`, `--label`, `--variant`, `--maid-query`, `--id-query`, `--app`, `--maid-lens <id>`, `--edit-reps`. |
| `bun run bench-smoke`                                  | One run per editor on the small scene.                                                                                                                                                                                        |
| `bun run bench-report [run-id ...]`                    | Render runs as `report.md` and `report.html`.                                                                                                                                                                                 |
| `bun run bench-budget [run-id ...]`                    | Maid against iD and Rapid in the same run (FAIL) and against `tools/bench/budget.json` (WARN); `--update` rewrites the budget.                                                                                                |
| `bun run bench-edit [scene] [query]`                   | Maid only: change-to-screen time of a node drag. Needs a `VITE_BENCH=1` preview on 5175.                                                                                                                                      |
| `bun run bench-rmgl [--reps 5] [--only ...] [--quick]` | react-map-gl against raw MapLibre with Maid's layers on 5186, into `reports/rmgl-bench*.json` ([docs](docs/research/react-map-gl-performance.md)).                                                                            |
| `bun run bench-model [--runs 5] [--browser chromium]`  | Loading each fixture into the model, into `reports/model-load-<browser>.json`.                                                                                                                                                |
| `bun run bench-routing`                                | The reroute router (`packages/routing`) on the `dense` and `relations` fixtures: graph build and route times, into `reports/routing-bench.json`.                                                                              |
| `bun run bench-route-analysis [--runs 5]`             | The route overview's analysis and layout (`packages/route-analysis`) on generated routes of 100 to 20,000 ways and on the fixtures' routes, into `reports/route-analysis-bench.json`.                                                    |
| `bun run bench-validation`                             | Every validation rule on the dense fixture, into `reports/validation-bench.json`.                                                                                                                                             |
| `bun run tasks-check <file>`                           | A task list file (GeoJSON, `packages/tasks/FORMAT.md`) against the format, into `reports/tasks-check.json`; exits 1 on an error.                                                                                              |
| `bun run tasks-fixture`                                | Regenerate `fixtures/tasks/small.tasks.geojson` (40 tasks on the small scene, fixed seed). A reviewed change.                                                                                                                 |
| `bun run tasks-schema`                                 | Regenerate `packages/tasks/task-file.schema.json` from the Zod schema.                                                                                                                                                        |
| `bun run check-all [--app <app>]` | The browser checks below, one after another, against one app (`maid`, `bicycle`, `parking`, …: `APPS` in `tools/bench/args.ts`); fails on a non-zero exit or too few `ok` lines (table in `tools/checks/check-all.ts`). Writes `reports/check-all-<app>.json`.                                   |
| `bun run sim-measure [--device "iPhone 16"] [--workers 4,2]` | A person on a Mac with Xcode: Maid's load in the iOS simulator's Safari, timed by the page itself (`packages/shell/src/perf-report.ts`), mock data, no background, into `reports/sim-measure-<app>.json`. `--opener playwright` runs it in Chromium. |
| `bun run check-config`                                 | Each app's `maid.config.ts` without a browser: modules set up with no network request, extension points, cleanup, presets, unique ports and ids. Writes `reports/config-check.json`.                                          |
| `bun run check-render <name>`                          | Screenshots and feature counts of all scenes against a reference saved with `check-render-save <name>`.                                                                                                                       |
| `bun run fixtures-build <file.osm.pbf>`                | Cut fixtures from a local extract. A person only (core rule 1).                                                                                                                                                               |
| `bun run fixtures-golf`                                | The made-up scene `golf` (`tools/fixtures/golf.ts`): three holes with tees, fairways, greens, bunkers, water and some mistakes for the golf rules. Not OSM data, no person needed. |
| `bun run fixtures-bicycle`                             | The made-up scene `bicycle` (`tools/fixtures/bicycle.ts`): a way per TILDA category and subcategory, paths and road sides; fails when a case does not give its category. Not OSM data, no person needed. |
| `bun run fixtures-lanes`                              | The made-up scene `lanes` (`tools/fixtures/lanes.ts`): 28 cases of lane drawing, one per cell (roads running on, turn lanes, junctions, a roundabout, forks, bus and cycle lanes, the shapes that made outlines cross themselves), each also in `fixtures/lanes/cases/` in Lane Studio's fixture format, with a catalogue. Not OSM data, no person needed. |
| `bun run lanes-sheet [L08 ...]`                        | The lane cases drawn with the street drawing (module-lanes) into `reports/lanes-cases.html` and `.png`, offline. |
| `bun run street-quality [scene] [--runs 7]`           | The street drawing (module-lanes `streetOf`) of a fixture, `dense` by default, without a browser: how many junction and lane outlines cross themselves, with their way and node ids and places, and the drawing time, into `reports/street-quality.json`. |
| `bun run fixtures-zones`                               | The made-up scene `zones` (`tools/fixtures/zones.ts`): one row per case of the traffic sign zone rules (tempo zones in every way of tagging, bicycle zone, living street, pedestrian and parking zone, assumed, candidate, gaps, not part of the zone, one zone tagged three ways); fails when a case does not get its role. Not OSM data, no person needed. |
| `bun run fixtures-maproulette`                         | The mock's made-up MapRoulette challenges (`tools/fixtures/maproulette.ts`) on the small scene into `fixtures/maproulette/`: footways, a tag fix for service roads, steps. Not OSM data, no person needed. |
| `bun run fixtures-tasking-manager`                     | The mock's made-up HOT Tasking Manager project 4242 (`tools/fixtures/tasking-manager.ts`) on the small scene into `fixtures/tasking-manager/`: 36 tasks on the zoom-17 grid with every status, instructions, a changeset comment. Not TM data, no person needed. |
| `bun run fixtures-climbing`                            | The made-up scene `climbing` (`tools/fixtures/climbing.ts`): a climbing area at the Kampenwand with two crags, routes as lines and as start points, a boulder and a route in no crag. Not OSM data, no person needed. |
| `bun run fixtures-postpass r123 … \| --find "Name"`    | Route previews from Postpass into `fixtures/postpass/route-<id>.json` for the mock, or route relations by exact name into `reports/postpass-find.json`. A person only, one request at a time (core rule 1). |
| `bun run osm2world-fetch`                              | OSM2World's browser build and style into `tools/osm2world-prototype/vendor/` (git-ignored). A person, once.                                                                                                                   |
| `bun run osm2world-prototype`                          | The indoor fixture in 3D with OSM2World and Babylon.js on http://localhost:5190, offline.                                                                                                                                     |
| `bun run logo-build`                                   | The logo and favicon of each app (`apps/<app>/src/brand/`) from the osmberlin OSM logo in `docs/logo/source/`.                                                                                                                |
| `bun run style-generate [iD checkout]`                 | Regenerate the style data from iD's CSS and presets.                                                                                                                                                                          |
| `bun run sprites-subset`                               | Cuts the icon sprites in `packages/shell/public/sprites` to the icons Maid can show (`tools/refs/icon-names.ts`), from iD's full files in `.reference/sprites-full`.                                                          |

The browser checks (`check-interactions`, `check-edit`, … and what each one tests) are listed in [tools/checks/README.md](tools/checks/README.md).

Every editor is driven through `window.__bench` (`tools/refs/bench-api.d.ts`); Maid also has `window.__maid` (map, engine, editor, model). One editor's screenshot: `bun tools/bench/shot.ts maid|id|rapid <scene> [zoom]`.

## Layout

Folders, packages, the config object, modules, extension points, texts and deploying: [ARCHITECTURE.md](ARCHITECTURE.md). Read it before adding an app or a module.
