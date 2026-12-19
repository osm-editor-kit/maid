# Changelog entries

What changed for mappers, one YAML file per entry ([ADR 0024](../docs/adr/0024-every-push-a-release.md)).
`bun run pages-build` makes the page `changelog/` of the site from them; the account menu and the overview page link
to it. `bun run changelog` checks them and writes `reports/changelog.md`.

```yaml
# changelog/2026-12-20-parking-rows.yaml
date: 2026-12-20 # the day it goes live, Berlin time; the file name starts with it
kind: added # added | changed | fixed | maintenance
apps: [maid-parking] # optional: app folders under apps/; left out, it is in every app
text: >-
  Parking spaces can be divided into rows and columns.
```

## Rules for writing

- **Agents write the entries**, in the commit that makes the change, when users can see, do or notice something
  different. Docs, research, tests, refactors, benchmarks and tooling get none.
- **English, from the users' view**: what they can now see or do, in one or two sentences. Active voice, plain words.
  No commit hashes, issue numbers, package or file names, no comparisons with other editors.
- **Fixes** (`kind: fixed`) say what was wrong for the user: "Saving no longer fails when …".
- **One entry per thing a user notices.** Further work on the same feature on the same day edits that day's entry
  instead of adding another.
- **Maintenance** (dependency and security updates): `kind: maintenance` without `text`. The page folds a day's
  maintenance into one line, "Packages updated."
- **Inline Markdown only**: `code` for tags such as `maxspeed=30`, **bold** sparingly, a [link](https://…) rarely.
- **Before pushing `main`**, `bun run changelog-gaps` lists the commits that should have brought an entry. Write the
  missing ones, or add the line `No changelog` to the body of a commit users do not notice.
