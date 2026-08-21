import type { AppJob } from '../../typings/app';

export interface SearchEngine {
  /** Returns true if the job matches the search query */
  matches(job: AppJob, query: string): boolean;
}

export const DEFAULT_SEARCHABLE_FIELDS: Array<keyof AppJob> = [
  'id',
  'name',
  'data',
  'returnValue',
  'failedReason',
  'stacktrace',
];

/** User-friendly aliases mapped to actual AppJob field names.
 *  These match the labels shown in the bull-board UI. */
const ALIAS_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['jobData', 'data'],
  ['jobData.', 'data.'],
  ['error', 'failedReason'],
  ['err', 'failedReason'],
  ['result', 'returnValue'],
  ['return', 'returnValue'],
  ['stack', 'stacktrace'],
];

export const FIELD_ALIASES: Record<string, string> = Object.fromEntries(ALIAS_PAIRS);

export const DEFAULT_MAX_SCAN_COUNT = 2000;
