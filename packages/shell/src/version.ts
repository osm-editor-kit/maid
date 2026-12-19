/**
 * Which build of Maid runs (ADR 0024). Every push to `main` is a release: `bun run pages-build` sets
 * `VITE_MAID_VERSION` to `<date>-<hash>` of the deployed commit (`tools/deploy/version.ts`), the date in Berlin time,
 * for example `2026-12-19-a1b2c3d`. A dev server, a bench build and the tests have none and say `dev`.
 */
export const MAID_VERSION: string = import.meta.env?.VITE_MAID_VERSION || 'dev'

/**
 * The editor's name in the changeset's `created_by`, the same for every app of the repository, as MapComplete writes
 * one name for all its themes; the app is the tag `theme`.
 */
export const PRODUCT_NAME = 'Maid'

/** Where the repository keeps the entries: the link of a build without a changelog page (a dev server) */
const CHANGELOG_SOURCE = 'https://github.com/osm-editor-kit/maid/tree/main/changelog'

/**
 * The changelog page for one app: `changelog/?app=<id>` at the path of the site (`pages-build` writes it next to the
 * apps), so a fork's link goes to its own. A dev server has no such page and links to the entries in the repository.
 */
export function changelogUrl(app: string, version = MAID_VERSION) {
  if (version === 'dev') return CHANGELOG_SOURCE
  const base = import.meta.env?.VITE_LOGIN_BASE || import.meta.env?.BASE_URL || '/'
  return `${base}changelog/?app=${encodeURIComponent(app)}`
}
