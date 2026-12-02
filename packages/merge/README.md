# merge

The three-way merge of one OSM element: mine (the edit made here), theirs (the server's current state) and the base
(the version mine was made from). Each part on its own: every tag key, a node's position, a way's nodes (diff3), a
relation's members, and whether the element exists. A part changed on one side takes that side; changed on both
differently, it is a question for the mapper. Pure TypeScript: no React, no map, no network.

Used by the save, when an upload meets a conflict (`packages/shell/src/save/conflicts.ts`), and by module-osmchange,
when a file meets a newer server. Rules and the comparison with Mapache: [save-conflicts](../../docs/research/save-conflicts.md),
[ADR 0020](../../docs/adr/0020-one-merge-core-for-save-and-osmchange.md).

```ts
import { chooseAll, mergeElement } from '@osm-editor-kit/maid-merge'

const merged = mergeElement({ key: 'n1', base, mine, theirs }, {})
merged.conflicts // the questions, e.g. { id: 'n1:tag:wheelchair', kind: 'tag', base, mine, theirs }
mergeElement({ key: 'n1', base, mine, theirs }, chooseAll(merged.conflicts, 'mine')).result
```

Tests: `bun test packages/merge`.
