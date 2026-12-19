# Deploying to GitHub Pages

The workflow `.github/workflows/pages.yml` builds Maid apps with `bun run pages-build` (`tools/deploy/build-pages.ts`)
and publishes them to GitHub Pages, on every push to `main` and by hand from the Actions tab. No secret is needed.

**`deploy.env`** (repository root) says what to deploy:

- `MAID_APP`: the app folder under `apps/` (for example `maid-parking` or your own), or a comma list of them.
  - One app is served at the path itself, for example `https://osm-editor-kit.github.io/maid/`.
  - Several apps are each served from a folder of their own (`/maid/maid/`, `/maid/maid-bicycle/`, …), so each can be
    tested and used on its own. The path shows a page with a link to each. All of them log in through the `land.html`
    at the path, so the OAuth apps need one redirect URI for all.
  - The page at the path is an overview of the editors (`tools/deploy/showcase/`): a tile per app with its screenshot,
    the strengths, a comparison with iD and Rapid, and thanks. A tile's text and the position its button opens are in
    `apps/<app>/overview.json` (`tagline`, `description`, `highlights`, `open`); its screenshot is
    `tools/deploy/showcase/shots/<app>.webp`. The comparison's Maid columns follow the modules each `maid.config.ts`
    calls, so a new module needs a row in `tools/deploy/showcase/features.ts` (a test says which is missing). After a
    change, `bun run features-doc` writes the same data to `docs/features.md`.
  - This repository deploys all its apps. A fork that names one app keeps the editor at its path.
- `MAID_BASE`: the path the site is served from. Empty means `/<repository name>/`, for example `/maid/`. A fork with its
  own domain sets `/`.

**Repository variables** (Settings, Secrets and variables, Actions, Variables) override `deploy.env` when they are set:

- `MAID_APP`, `MAID_BASE`: as above.
- `OSM_CLIENT_ID`, `OSM_DEV_CLIENT_ID`: the client ids of your OAuth apps on openstreetmap.org and on the development
  server. They are public. Without one, "Log in" on that server says what is missing.
- `MAPILLARY_TOKEN`: optional; without it the shared token in `apps/mapillary-token.ts` is used. A fork should set its own.

Maid is a public OAuth client with PKCE. It has no client secret; never put one in the repository or in a variable.

## Versions and the changelog

Every push to `main` is a release ([ADR 0024](adr/0024-every-push-a-release.md)):

- `pages-build` gives every app the version of the commit it builds, `<day>-<hash>` (`2026-12-19-a1b2c3d`, the day in
  Berlin time; `tools/deploy/version.ts`). The account menu shows it, and each changeset carries
  `created_by=Maid <version>`, `theme=<app id>`, `host` (the page's address, so a fork's changesets name the fork)
  and `locale`.
- It writes `changelog/index.html` from the entries in `changelog/` ([rules](../changelog/README.md)) and stops on a
  wrong entry. The page shows every app; `?app=<folder>` shows one. The account menu links to it with its app, the
  overview page in its top bar and on each tile. A single-app deploy has it at `<path>changelog/` too.
- A fork's changelog starts with ours; it can delete the entries it does not want and add its own.

## Setup for a fork

1. Settings, Pages, Build and deployment: Source "GitHub Actions".
2. Set `deploy.env` and the repository variables.
3. Register an OAuth app on each server you offer: `https://www.openstreetmap.org/oauth2/applications` and
   `https://master.apis.dev.openstreetmap.org/oauth2/applications`. Redirect URI: your Pages address plus `land.html`
   (for example `https://osm-editor-kit.github.io/maid/land.html`; to log in from local development add
   `http://127.0.0.1:<port>/land.html` for each app's port in `tools/ports.ts`, as the login popup hands its result
   only to a tab of the same origin). Not confidential. Scopes `read_prefs` (needed for `user/details`), `write_api`, `write_notes`. Put the client ids in `OSM_CLIENT_ID` and `OSM_DEV_CLIENT_ID`.
4. Push to `main`, or run the workflow by hand.

## This repository's OAuth apps

Registered by Tobias, account `tordans`. The redirect URIs, client ids and scopes are changed there:

- openstreetmap.org: https://www.openstreetmap.org/oauth2/applications/13159
- Development server: https://master.apis.dev.openstreetmap.org/oauth2/applications/1555/edit

Redirect URIs (2026-10-23): `http://127.0.0.1:5173/land.html`, `http://127.0.0.1:5176/land.html`,
`http://127.0.0.1:5177/land.html` and `https://osm-editor-kit.github.io/maid/land.html`. A new app with a port of its
own needs its own line for local login; the ports 5178 to 5183 (indoor, lanes, golf, climbing, buildings,
MapRoulette) are still to be added by Tobias. The deployed apps log in through the shared `land.html` and need nothing
new. Locally the client ids go into `apps/<app>/.env.local` (see `.env.example`).

## What the deployed editor does

- It reads the data of the first server in `osm.servers` of the app's `maid.config.ts` (default: OpenStreetMap, then
  the development server; `['dev']` for staging only, as iD's `ID_API_CONNECTION`). In the account menu, "Server"
  switches between them when there are two; unsaved edits must be saved or undone first.
- "Log in" goes to the server of the data, and edits are saved there. Each server has its own login.
- The static demo data (the fixtures) exist only locally: they come from the mock API of `bun run dev`. Locally,
  `?api=mock` shows them, `?api=osm` OpenStreetMap, `?api=dev` the development server; locally the account menu's
  "Server" offers the three too.

To build the Pages site locally: `bun run pages-build` (into `site/`, git-ignored). The settings stored in the browser
(background, theme and others) are shared between apps on the same address; the unsaved edits are kept per app.
