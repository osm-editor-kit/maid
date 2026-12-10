/**
 * Speed limits of a way: read the maxspeed keys, clean them, write them back, and lay out the week for a chart.
 * Pure TypeScript without React or Maid packages, so that it can move into the TILDA tagging schema
 * (docs/upstream/maxspeed-in-tilda-schema.md).
 */
export {
  formatSpeedRules,
  normalizeCondition,
  normalizeConditional,
  parseSpeedRules,
  type SpeedRule,
} from './conditional.ts'
export { cleanup, findings, type Finding, type FindingId } from './cleanup.ts'
export {
  DAYS,
  readTimes,
  scheduleOf,
  WEEK,
  type Day,
  type OtherRule,
  type Schedule,
  type ScheduleRow,
  type Segment,
  type TimeReading,
} from './schedule.ts'
export { normalizeSpeed, speedKind, speedKmh, WALK_KMH, type SpeedKind } from './speed.ts'
export {
  conditionalKey,
  diffTags,
  DIRECTIONS,
  effective,
  impliedSpeed,
  isTypeValue,
  MAXSPEED_KEYS,
  normalizeType,
  otherMaxspeedKeys,
  readMaxspeed,
  REASON_DE_KEY,
  REASON_KEY,
  SOURCE_KEY,
  speedKey,
  TYPE_KEY,
  TYPE_SPEEDS,
  typeOf,
  writeMaxspeed,
  type Direction,
  type DirectionSpeeds,
  type MaxspeedModel,
  type TagChanges,
  type Tags,
} from './tags.ts'
