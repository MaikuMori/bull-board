import type { AppJob } from '../../typings/app';

export interface SearchEngine {
  /** Returns true if the job matches the search query */
  matches(job: AppJob, query: string): boolean;
}

export const DEFAULT_SEARCHABLE_FIELDS: Array<keyof AppJob> = [
  'name',
  'data',
  'returnValue',
  'failedReason',
  'stacktrace',
];

export const DEFAULT_MAX_SCAN_COUNT = 2000;
