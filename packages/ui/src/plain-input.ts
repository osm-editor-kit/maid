/**
 * What every text control of the editor gets: no browser autofill, and no button of a password
 * manager inside it (1Password, LastPass, Bitwarden, Dashlane). A tag value is never a login.
 * Spread it first, so a control can still set its own `autoComplete`.
 * `name`: a browser reports every field without an id or a name (Chrome's Issues panel). No form of the editor is sent,
 * so one name for all is enough; a control with a meaning of its own sets its own. Not for radios: their name is their group.
 */
export const PLAIN_INPUT = {
  name: 'maid-field',
  autoComplete: 'off',
  'data-1p-ignore': true,
  'data-lpignore': 'true',
  'data-bwignore': true,
  'data-form-type': 'other',
} as const
