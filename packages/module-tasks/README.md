# @osm-editor-kit/maid-module-tasks

Private task lists in Maid: the person loads a task file (format: [packages/tasks/FORMAT.md](../tasks/FORMAT.md)), works
through it in the dock, where the list and the current task with its options stand side by side, and the progress stays in this browser
([ADR 0016](../../docs/adr/0016-task-progress-only-in-the-browser.md)).

`tasks()` returns the module. Setup sends no request.

## What it registers

| Point | Id | What |
| --- | --- | --- |
| `dock.view` | `tasks` | The tab "Task lists (n)", always there (the count is of the lists this browser keeps). Without an open list, or with "<" beside its title, the overview: "Load task list…" (a new list, or a new version of a kept one), the kept lists to open or delete. With a list, two columns: the list (a compact head that stays while the rows scroll: title, progress, the counts as a filter with "Show all", a "⋯" menu with "Sort again from here", the ignored export and delete rows, 200 then "Show more", the current one kept in view; "Next open task" follows the order of the rows) and the current task (a heading with "Previous" and "Select its feature" that stays; description, links, options with tag diff and "Apply" on the task's feature even while something else is selected, one undo step; status buttons and "Next open task"). Without a current task: "Next open task". Keys while the tab is shown (`src/keys.ts`): Shift+N the next open task, Shift+A applies an option (again for the next option, 2×Shift+A the second); each button shows its key |
| `inspector.section` | `tasks` | At the top, for a feature named by a task: a quiet hint ("Belongs to a task", "... the current task") with each task's title and status; a click makes it the current task in the dock (Tobias, 2026-11-26). Also for several selected features. It follows the list itself (no `when`), so it comes also when the list opens after the selection |
| `map.content` | `tasks` | Task geometries by status colour, the current task with a halo |
| `map.content` | `tasks-controller` | Opens the last list, fetches `tasks=<url>` (with `editor.fetch`), follows undo and redo |

URL parameter `tasks=<address>`: `https:` (or `http:` on this computer).

## Files

| File | What |
| --- | --- |
| `src/store.ts` | The zustand store; every transition is a pure `with...` function |
| `src/list.ts` | Counts, filter, next open and previous task, ref index (`way/1` to task indexes), bounds, map colours |
| `src/walk.ts` | The order of the list, which "Next open task" follows: from the start point always on to the line that follows, else the nearest task. It depends only on the file and the start, so edits, statuses and map moves never change it |
| `src/local.ts` | The statuses by task id (`moduleStorage`, key `maid:task-progress:<listKey>`, [ADR 0021](../../docs/adr/0021-task-statuses-by-task-id.md)), written only for the tasks that changed; the start point of the list's order (`maid:task-order:<listKey>`, the middle of the map when the list was first opened here, or at "Sort again from here"); the IndexedDB file cache (dexie), whose files the dock's overview lists to open again (`ListOverview.tsx`, `overview.ts`) |
| `src/history.ts` | Undo and redo move the status of an applied task, an upload (history reset) does not |
| `src/legacy-2026-12/` | Migration, to be deleted after 2027-01-15: takes over the progress of versions before 2026-12 and offers to mark tasks done that an upload of those versions reopened |
| `src/status.ts` | The task statuses and the list key |
| `src/open.ts` | Parse, find saved progress, fill the store, remember the file |
| `Markdown` (in `packages/ui`) | The safe Markdown renderer (no raw HTML, https links only), shared with MapRoulette |
| `src/apply.ts` | Applying an option as one undo step |
| `src/keys.ts`, `src/use-task-key.ts` | Shift+A and Shift+N: why Shift (iD's plain letters are all taken), the press count for several options |
| `src/TasksController.tsx`, `TasksView.tsx`, `TaskSection.tsx`, `TaskContent.tsx`, `TasksOnMap.tsx`, `LoadTasksItem.tsx` | The React parts |

Under automation (`isAutomated()`) nothing is stored or cached.

Tests: `bun test packages/module-tasks`. The markdown and component tests render with `react-dom/server` through the
copy in `packages/ui/node_modules` until `react-dom` is a devDependency here.
