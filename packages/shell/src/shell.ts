import { createEditor, isAutomated, isLocalUrl, type EditorConfig } from '@osm-editor-kit/maid-core'
import { createFilterSet } from '@osm-editor-kit/maid-filters'
import type { Locale } from '@osm-editor-kit/maid-i18n'
import { connectLenses } from '@osm-editor-kit/maid-module-lenses'
import { MaidEngine, type MapDisplay } from '@osm-editor-kit/maid-renderer'
import {
  getSettings,
  settingsActions,
  type Server,
  type SuggestedFavourite,
} from '@osm-editor-kit/maid-ui'
import { createAuth } from './auth'
import { localizedBrand } from './brand'
import { DEPLOYED, DEV_API, OSM_API, readConfig, type Config } from './config'
import { watchFavourites } from './favourites'
import { createShellJournal } from './journal'
import { migrateIdHash } from './url/id-url'
import { shellUrlParamNames } from './url/params'
import { startShown } from './url/shown'
import { MAID_VERSION } from './version'

/** The central Maid's pinned issue on what its beta means (Tobias, 2026-11-08) */
export const BETA_URL = 'https://github.com/osm-editor-kit/maid/issues/9'

/** The app's name and look, see `AppConfig.brand` */
export type AppBrand = {
  /** The short name, for example "Maid Parking": the tab's title */
  name: string
  /**
   * The long name, for example "Street-side parking": under the name on hover. In English; the apps of this repository
   * have it in every language, by their `id` (brand.ts, texts `brand_detail_*` in packages/i18n).
   */
  detail?: string
  /** URL of the logo (300 x 285), shown at the top left */
  logo?: string
  /** URL of the favicon (square) */
  favicon?: string
}

/** What an app says about itself. `mountEditor(root, app)` is the shell's one entry. */
export type AppConfig = {
  /**
   * Names what the app stores in the browser: the journal's database and the logged-in user
   * (`<id>:scene:small`, `<id>:osm-user:dev`). Default 'maid'. The packages' own stores (settings,
   * notes, lenses, ...) keep fixed names: two apps on one origin would share those.
   */
  id?: string
  /**
   * The language when the URL, the stored choice and the browser name none (before English). Not used under
   * automation, which is always English.
   */
  defaultLocale?: Locale
  /**
   * What the map shows of the data when the link and the stored choice name nothing: `normal` (default), or
   * `wireframe` for an editor whose own drawing is the point (Maid Lanes: the street drawing). Not used under
   * automation, which starts on the normal look.
   */
  defaultDisplay?: MapDisplay
  /**
   * A line-focused editor (Maid Bicycle): every line traffic uses shows its riding direction at rest, two-way ones
   * included (layers.ts `line-two-way`). Other editors show it on hover and selection only (ADR 0017).
   */
  lineFocus?: boolean
  /**
   * Who the app is. The top bar shows the logo; its name and detail appear on hover, as the buttons' labels do.
   * The browser tab shows the favicon and the name.
   * The SVGs are made by `bun run logo-build` into `apps/<app>/src/brand/`; an app imports them, so Vite gives
   * their URLs. Without a logo the top bar shows the name.
   */
  brand?: AppBrand
  /**
   * Where the "Beta" flag next to the logo links: an issue that says what the beta means. Default: the central
   * Maid's pinned issue ([BETA_URL]); `false` hides the flag.
   */
  beta?: string | false
  /**
   * The version in `created_by` (`Maid <version>`) and the account menu. Default: the build's, `<date>-<hash>` of the
   * deployed commit, `dev` without one (`version.ts`, ADR 0024). The apps of this repository leave it out: one
   * version for all of them.
   */
  version?: string
  /** Login to OpenStreetMap and its development server. Without a client id, "Log in" explains what is missing. */
  osm?: {
    /**
     * The OSM servers this editor offers, the first is the default, as iD's `ID_API_CONNECTION`: `['osm']` for
     * production only, `['dev']` for staging only. With one, the server choice does not show. Default: both,
     * OpenStreetMap first.
     */
    servers?: readonly Server[]
    /** OAuth client ids on openstreetmap.org and on the development server; not secrets, read from the app's env file */
    clientId?: string
    devClientId?: string
    /** The origin the OAuth redirect is registered for, for example `http://127.0.0.1:5173` */
    loginOrigin?: string
    /** Named in the message when there is no client id; default `apps/<id>/.env.local` */
    envFile?: string
  }
  /** What the editor is made of: modules, presets, filters. Gets the settings read from the URL. */
  editor: (config: Config) => EditorConfig
  /**
   * Favourites this editor suggests (Tobias, 2026-11-12): taken while the person has no favourites, on the first visit
   * and again after they removed all of theirs; from then on they are the person's own to change. In order, numbered
   * from 4. Not under automation, where the settings start empty for every check.
   */
  favourites?: readonly SuggestedFavourite[]
}

/**
 * The parts of one running editor. The shell makes them in `createShell`, `mountEditor` puts them
 * in a context and components read them with `useShell()`. One editor per page: the packages'
 * stores are singletons.
 */
export type Shell = ReturnType<typeof createShell>

export function createShell(app: AppConfig) {
  const id = app.id ?? 'maid'

  // iD-style hash links become Maid query parameters before anything reads the URL (the shell's own names;
  // what no rule knows yet waits in the hash for the second pass, below)
  migrateIdHash(window.location, window.history)

  const config = readConfig(window.location, {
    stored: getSettings().server,
    deployed: DEPLOYED,
    servers: app.osm?.servers,
    // the person's last W or G (stored by chooseDisplay), so a reload keeps it
    shown: getSettings().shown.display,
    ...(app.defaultDisplay ? { defaultDisplay: app.defaultDisplay } : {}),
    ...(app.lineFocus ? { lineFocus: true } : {}),
  })

  /** The editor's data and modules. What this editor is comes from the app's config. */
  // the shell's own URL parameters are taken: a module that declares one of them fails at setup
  const editor = createEditor({ ...app.editor(config), reservedUrlParams: shellUrlParamNames() })
  if (app.favourites && !isAutomated()) settingsActions.suggestFavourites(app.favourites)
  // the rest of the iD hash: the names the modules declared (background, overlays, ...) become query parameters now
  migrateIdHash(window.location, window.history, editor.urlParams.list(), { final: true })

  // The OSM API is a service of its own: its requests wait in the 'osm' gate, and a pause on it is its own.
  // A local API (the mock, on localhost) is not claimed: it stays with the 'local' gate, as hosts that no
  // service claims do, so the mock is never paused or limited as the real API is.
  const apiUrl = new URL(config.apiUrl)
  if (!isLocalUrl(apiUrl)) editor.services.register('osm', apiUrl.host)

  /** The filter states in the URL's notation, as the editor writes them: the same states are one value */
  const normalizeFilters = (param: string) => createFilterSet(editor.filters, param).toParam()

  /**
   * The filter states the session starts with: the URL's if it has any, else the person's stored
   * choice, else the editor's own. '' means every filter as the editor defines it. A value from the
   * URL is not written to storage (docs/adr/0009-decisions-of-2026-10-13.md).
   */
  const filtersStart = startShown(
    { url: config.filters, stored: getSettings().shown.filters, fallback: '' },
    normalizeFilters,
  )

  const engine = new MaidEngine({
    editor,
    apiUrl: config.apiUrl,
    minDataZoom: config.minDataZoom,
    filters: filtersStart.value,
    display: config.display,
    // the editor's fetch: gated per service, time-limited, paused on a rate limit
    fetch: editor.fetch,
  })

  // the lens the person chose restyles what the engine builds
  connectLenses(engine)
  watchFavourites(engine)

  const auth = createAuth({
    id,
    envFile: app.osm?.envFile ?? `apps/${id}/.env.local`,
    server: config.loginServer,
    // the mock's upload trial saves to the mock, as a made-up mapper (config.mockUpload)
    apiUrl: config.mockUpload ? config.apiUrl : config.loginServer === 'osm' ? OSM_API : DEV_API,
    ...(config.mockUpload ? { pretendUser: 'Mock mapper' } : {}),
    clientId:
      (config.loginServer === 'osm' ? app.osm?.clientId : app.osm?.devClientId) || undefined,
    // a deployed build logs in from the origin it is served from (its redirect is origin + base + land.html);
    // the app's loginOrigin pins local development to 127.0.0.1
    loginOrigin: config.deployed ? undefined : app.osm?.loginOrigin,
  })

  return {
    id,
    brand: localizedBrand(id, app.brand ?? { name: 'Maid', detail: 'MapLibre iD Editor' }),
    beta: app.beta === false ? undefined : (app.beta ?? BETA_URL),
    version: app.version ?? MAID_VERSION,
    config,
    editor,
    engine,
    normalizeFilters,
    filtersStart,
    auth,
    journal: createShellJournal(id, config, editor),
  }
}
