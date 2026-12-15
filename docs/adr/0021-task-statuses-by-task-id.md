# 0021: Task statuses by task id, and an upload never reopens a task

Date: 2026-12-15. Fix for several people whose task lists lost their "done" tasks after a save. Builds on
[ADR 0016](0016-task-progress-only-in-the-browser.md) (the progress is kept only in the browser).

## What went wrong

1. **The upload reopened applied tasks.** After an upload `packages/shell/src/save/save.ts` calls
   `editor.history.reset()`, which emits `historyjump`. TasksController followed every `historyjump` like an undo:
   a task Apply had made done went back to its status before when its edit was gone. After the reset the graph is
   empty until the map loads again (and the edits are no longer in the history), so every task done by Apply in that
   session went back to open, and the store wrote that to `maid:tasks:<listKey>` at once. Tasks set to done by hand
   were not touched; that is why it looked random. The bug was there since the upload empties the history
   (dce9e866, 2026-10-13).
2. **The statuses were kept by place.** `maid:tasks:<listKey>` held two bits per task in file order, valid only for
   one order hash. Opening a file of the same list in another order, with the IndexedDB copy of the file lost, read
   nothing, opened every task as open and wrote "all open" under the new hash over the old statuses.

## Decision

- **An upload is not an undo.** A new base edit of the history (`reset`) settles the applied tasks: their status stays
  and undo can no longer take it back (`packages/module-tasks/src/history.ts`, `followHistory`).
- **Statuses are kept by list and task id**: `maid:task-progress:<listKey>`, `{ v: 2, t: { <task_id>: 'd'|'i'|'s' } }`;
  open tasks are not stored. A `list_id` must therefore be unique per list (FORMAT.md). Nothing that changes with a save (entity ids, versions, the graph) and
  nothing that changes with a new file (order, count) is part of the key.
- **Only a change writes, and only what changed.** Opening or closing a list writes nothing; a status change writes
  that task's id into what is kept (read, change, write in one synchronous step). Tasks the open file does not have
  keep their status.
- **The migration lives in one folder, to be deleted after 2027-01-15**: `packages/module-tasks/src/legacy-2026-12/`,
  called from three lines marked `legacy-2026-12`. It concerns the few people who used task lists before this fix.
  - At start (every list in the file cache) and when a file is opened (that file and the cached version before),
    `maid:tasks:<listKey>` is read with the file it belongs to and taken over, once per order hash; a status by id
    wins. The old key is never written, so an older Maid in another tab keeps working. The migration's own state is
    `maid:task-progress-legacy:<listKey>` (hashes taken over, the end of the recovery, the tasks it marked).
  - For lists taken over that way, for 30 days, a toast offers to mark open tasks done when one of their `tag` options
    without operations is already in the tags of every feature it names, in the data the server sent. Nothing changes
    without the click, because an option that changes nothing on a feature (a `remove` of a key it never had) also
    counts as "in the data". A task it marked is never marked again.

No server preferences: ADR 0016 removed them on purpose, and this fix does not bring them back.

## What cannot be recovered

- A task done by Apply with an option that has **operations** (Reverse, Square, …), a `create`, `delete` or `none`
  option: its result cannot be read from tags.
- A task whose features are no longer in the data as Maid uploaded them (changed again by someone else since).
- Tasks reset more than 30 days after the person opens this version; and anything of a list whose file is not in
  this browser's cache and is not opened again.
- Tasks that were reset by the old ordering bug (point 2) and not done by Apply: no copy of their status is left.

## Checks

`packages/module-tasks/src/history.test.ts` (upload, many saves, a new session), `local.test.ts` (by task id,
reordered files), `legacy-2026-12/legacy.test.ts` (take-over, recovery offer), `bun run check-tasks-save` against the
mock's upload trial.
