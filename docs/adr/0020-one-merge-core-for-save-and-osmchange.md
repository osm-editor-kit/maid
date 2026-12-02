# 0020: One merge core for the save and osmChange files

Date: 2026-12-02. Asked for by Tobias after the Mapache comparison (idea 4).

## Context

A save that met a conflict (409 "Version mismatch") ended with the server's sentence. Maid had a three-way merge, but
only for osmChange files in module-osmchange, where the save could not use it (modules are not imported by the shell).
Mapache merges on upload, part by part, with existence as a part and "all mine" / "all theirs"
([research](../research/save-conflicts.md)).

## Decision

- **`packages/merge`** (`@osm-editor-kit/maid-merge`) holds the three-way merge of one element in the OSM API's JSON
  shape: per tag key, a node's position (3 m tolerance), a way's nodes (diff3), a relation's members (one part) and
  **existence** (deleted on one side: taken when the other side is unchanged, a question when it was edited). Answers
  are `mine` / `theirs` by a question id; `chooseAll` gives "all mine" / "all theirs". Pure, no React, no network.
- **module-osmchange** uses it through an adapter and keeps its file rules (creates, the delete question with `usedBy`,
  skipping a change of what the server deleted). Its tests did not change.
- **The save** (`packages/shell/src/save/conflicts.ts`) catches the 409, reads the current versions of everything it
  changes or deletes (multi fetch), merges, asks the remaining questions in the save flyout, writes everything as one
  undo step with the server's versions, and uploads again, leaving out what the server has already. With no question
  it uploads again by itself, once.
- **The unsure-upload guard**: an upload without an answer blocks saving until the mapper says they checked their
  changesets.
- **The mock's upload trial** under `/u/<scene>` (`?mockUpload=1`, mock only) answers uploads with a conflict on
  purpose and stores nothing, so the flow is checked end to end without a server (core rule 1 holds: the map data
  stays frozen). A made-up mapper is logged in there.

## Consequences

- One set of merge rules to test (37 cases in `packages/merge`), used by two flows.
- The save sends one multi fetch per 150 changed elements after a conflict, never before an upload.
- `check-save-conflict` (15 ok) drives the flow in a browser against the trial.
- Open: the guard by comparison as Mapache (needs the changeset id from `osm-api`), chunked uploads, showing a
  question's element on the map.
