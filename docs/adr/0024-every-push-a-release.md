# 0024: Every push is a release, with a version from the commit and an English changelog

Date: 2026-12-19. Asked for by Tobias: the version and the changelog should change with every release. Options and
the other projects we looked at (Mapache, the traffic sign tool, Grenzabgleich, our npm packages, MapComplete):
[docs/research/release-management.md](../research/release-management.md).

## Decision

- **Every push to `main` is a release.** It deploys GitHub Pages as before; there is no separate release step, tag or
  GitHub Release.
- **The version is the commit's day and hash**, `2026-12-19-a1b2c3d`: the commit's time in Berlin (whatever the clock
  of the machine that builds) and its short hash. `pages-build` computes it (`tools/deploy/version.ts`) and hands it
  to the apps as `VITE_MAID_VERSION`; nothing is bumped or committed. A dev server says `dev`. One version for the
  whole repository: every app has the same. `version` in the apps' `package.json` stays `0.0.0`.
- **Changeset tags as MapComplete writes them**: `created_by=Maid <version>` for every app (one editor, as MapComplete
  is one for all its themes), the app in `theme` (its id, for example `maid-parking`), `host` (the page's origin and
  path, which names the deployment and a fork, as iD and Rapid) and `locale`. Before, `created_by` was the app's name
  with a version that never changed (`Maid Parking 0.1.0`).
- **One changelog, in English, from the users' view, written by agents only.** One YAML file per entry in
  `changelog/` (date, kind, apps, text), written in the commit of the change: parallel sessions never conflict, and a
  squash keeps the files (they name no commit). Maintenance is one line a day ("Packages updated."), not a list.
  `bun run changelog-gaps` before every push to `main` lists the commits that should have one.
- **The page is generated**: `pages-build` writes `changelog/` on the site, by day, grouped into Added, Changed and
  Fixed, with app labels and `?app=` to show one app. The account menu shows the version and links to it (new tab);
  the overview page links to it in its top bar and on each app's tile.

## Consequences

- Changesets made with Maid can be told apart by build again, and by app with `theme`.
- A commit users notice brings its entry; `bun run check` rejects a wrong one (`tools/changelog/entries.test.ts`).
- Not built: a "What's new" dialog in the app (a link for now), GitHub Releases.
- The first entries summarise October to December 2026, one day per month, from `docs/build-out/steps.md`.
