# Save conflicts: one merge core for the save and osmChange files

Date: 2026-12-02. Idea 4 of the [Mapache comparison](mapache-comparison.md): Maid ended a save conflict with the
server's message, while Mapache offers a three-way merge. Maid already had a three-way merge for osmChange files
(`packages/module-osmchange`, [research](osmchange-upload/README.md)). Decision: [ADR 0020](../adr/0020-one-merge-core-for-save-and-osmchange.md).

## What a save conflict is

Someone changed an element on the server after Maid loaded it. The upload sends the loaded version number, and the
OSM API answers `409 Conflict` with `Version mismatch: Provided 3, server had: 4 of Node 123`. It names only the
first such element. `osm-api` throws an `Error` with the server's text and the status as `cause`, and leaves the
changeset it opened (it closes after an hour by itself).

Until now Maid showed that sentence in the save flyout. The edits stayed, but the mapper could do nothing but reload
and edit again.

## Three merges compared

| | Maid's osmChange merge (before) | Mapache `crates/editor/src/conflict.rs` | iD `actionMergeRemoteChanges` |
| --- | --- | --- | --- |
| Base | the version the file was made from (read from the history API) | the version the edit started from (`base` data set) | the base graph |
| Tags | per key | per key | per key |
| Node position | one part; both moved less than 3 m apart → the file's, with a note | one part, exact | one part, exact |
| Way nodes | diff3, a question only where the changes overlap | the whole list is one part | diff3 |
| Relation members | the whole list is one part | the whole list is one part | the whole list |
| Deleted on the server, edited here | skipped with a note (a file's edit of something gone) | a question ("existence") | a conflict message, no choice |
| Deleted here, edited there | a question that starts on "keep" (`usedBy` too: still used by ways the file keeps) | a question | — |
| Deleted here, unchanged there | deleted | deleted (the server's version) | — |
| Only the version went up | merged, no question | merged, no question | merged |
| Answers | per question, "file" or "current" | per part, mine or theirs; "all mine" / "all theirs" in the panel | per element: "keep mine" / "use theirs" |
| Result | written as one undo step per decision | rebased onto the server version as one undo step | written into the graph |
| After an upload without an answer | — | the "unsure upload" guard: compares what was sent with the changeset and blocks further uploads until resolved | — |

### What Mapache does better

1. **The save itself merges.** Maid had the merge only for files; a normal save gave up.
2. **Existence is a part like the others.** Deleted on one side and edited on the other is a question, never dropped
   quietly. Deleted on one side and unchanged on the other takes the deletion.
3. **"All mine" / "all theirs".** One click for many questions.
4. **One undo step** for the whole rebase.
5. **The unsure-upload guard.** After a lost answer, uploading again could make the edits twice.

### What stays Maid's

- **diff3 on way nodes** (iD): two mappers who add nodes in different places of a long way get no question. Mapache
  asks for any change of the node list on both sides.
- **The 3 m tolerance** for a node moved on both sides (Tobias, 2026-10-23): two mappers nudging the same point is not
  worth a question.
- **Members stay one part**, as in Mapache and iD: in a route the order carries meaning, and a reorder plus an
  insertion cannot be merged safely. A diff3 of members was considered and left out.

## What changed

### One merge core: `packages/merge`

`mergeElement({ key, base, mine, theirs }, choices)` merges one element in the OSM API's JSON shape. Pure: no React,
no map, no network. A deleted state is `{ deleted: true, version? }`. It returns the questions (`tag`, `position`,
`nodes`, `members`, `existence`, each with a stable id such as `n1:tag:wheelchair`), notes for what it did by itself
(codes, the caller makes the sentence), the result (an element, `'deleted'`, or undefined while a question is open),
`same` (nothing of mine left) and the server's version. `chooseAll(conflicts, side, before)` gives "all mine" and "all
theirs" and keeps the answers given before.

module-osmchange's `mergeChange` is now an adapter: it keeps what belongs to a file (creates, the delete question with
`usedBy` and its "keep" default, skipping a change of what the server deleted, the notes about a missing base) and
hands tags and geometry to the core, translating "file"/"current" to mine/theirs. All of its tests stay unchanged and
green.

### The save: `packages/shell/src/save/conflicts.ts`

1. The upload fails with a 409 version mismatch (`isVersionConflict`).
2. The save reads the current versions of **every** element it changes or deletes, with the API's multi fetch
   (`/nodes.json?nodes=…`, 150 ids per request as iD), which answers a deleted element with `visible: false`. The 409
   names only the first conflict; reading all of them asks every question at once. The nodes of the server's ways that
   the editor lacks are loaded into the base, as when the map loads (no edit).
3. Each element whose server version differs from the loaded one is merged: base = the history's base graph, mine =
   the editor now, theirs = the server.
4. With no question, the result is written and the upload goes again by itself, once. Otherwise the save flyout shows
   what was merged by itself and asks the questions, with "Mine" / "Server" per question and "All mine" / "All from the
   server". The upload button waits until every question has an answer.
5. "Merge and upload" writes everything as **one undo step** ("Merged with the server's changes"): each element gets
   the merged tags and geometry and the server's version, so the next upload is accepted. An element deleted on the
   server is also taken out of the ways and relations that hold it (as Mapache's `detach`).
6. The upload leaves out what the server has already (`adjustForServer`): an element merged to exactly the server's
   state, a deletion of what the server deleted. A deletion of an element the server has at a newer, otherwise
   unchanged version carries that version.

If the mapper edits while the questions are open, the merge is computed again from the editor as it is (the answers
keep their ids). An undo of the merge step puts the old versions back; the next upload meets the conflict again.

### The unsure-upload guard

`osm-api` keeps the changeset id to itself, so Maid cannot compare what was sent with the changeset as Mapache does.
The guard is simpler: an upload that fails without an answer of the server (no HTTP status: the network dropped)
blocks saving with a sentence and a link to the mapper's changesets, until they press "I checked: they are not there".
An upload that goes through clears it. Kept in memory only: a reload forgets it, while the journal
can restore the edits (open, below).

### The mock

Core rule 1: no request to OSM infrastructure, and the mock rejects writes of map data. The mock now has an **upload
trial** under `/u/<scene>` (the app's `?mockUpload=1`, only with the mock): the reads of `/s/<scene>`, except that
single and multi fetches answer the newer versions of `tools/mock-osm-api/conflicts/<scene>.json` (hand-written, like
`history/`). `/map` still gives the fixture, so the editor loads the old version. An upload of an old version is
answered 409 as the API words it; an upload at the server versions gets a diffResult. Nothing is stored. `/uploads`
lists what the trial received, for the check. A made-up mapper is logged in, without a token.

## Not done, and open

- **The guard does not survive a reload.** The journal restores the unsaved edits, the guard is gone: after a lost
  answer, a reload and an upload could create new elements twice. The mark belongs into the journal.
- **Not tried on a real server**: the flow ran against the mock only. That the multi fetch answers deleted elements
  with `visible: false` is taken from iD's code.
- **The unsure-upload guard by comparison** (Mapache's `recover`): needs the changeset id from `osm-api`
  (`uploadChangeset` creates and closes it inside). A follow-up could ask the user's open changesets
  (`/changesets?user=…&open=true`) and compare the download.
- **Chunked uploads** (more than 10 000 elements, `osm-api` splits them): a conflict in the second chunk after the
  first went through. The merge then sees the first chunk's own edits as "theirs" equal to mine and leaves them out,
  but new elements of the first chunk would be created again.
- **A way left with one node** after a node deleted on the server was taken out: Mapache deletes it, Maid leaves it to
  validation.
- **The questions on the map**: the flyout names the element; it does not select or zoom to it yet.
- **osmChange files** still skip a change of an element the server deleted (Tobias, 2026-10-23); the save asks. Worth
  deciding whether a file should ask too.
