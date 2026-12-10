# Conditional values (`@osm-editor-kit/maid-conditional`)

The reading and writing of `*:conditional` values (`value @ (condition); value @ (condition)`), one condition's structure (weekdays, times, months, `stay`, `permit holder`) and the state of the compact condition editor (weekday buttons, time ranges, months). Pure TypeScript, no React.

Moved out of `module-parking` (2026-12-07) so that the maxspeed editor reads conditions the same way; `module-parking/src/restriction/` re-exports it, so the parking code is unchanged.

- `./conditional`: `parseConditional`, `formatConditional`, `isCanonicalConditional`, `splitOutsideParens`
- `./condition`: `parseCondition`, `formatCondition`, `conditionText`, the types and the lists `WEEKDAYS`, `MONTHS`, `DAY_NAMES`
- `./condition-editor`: `editorFromCondition`, `conditionFromEditor` and the edits (`toggleDay`, `addRange`, `setRangeEdge`, …)

The reading is exact: a condition the structure cannot write back byte for byte stays `{ raw }`. The tolerant reader that cleans mappers' spellings is in [packages/maxspeed](../maxspeed/README.md).
