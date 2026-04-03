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

/** User-friendly aliases mapped to actual AppJob field names */
export const FIELD_ALIASES: Record<string, keyof AppJob> = {
  error: 'failedReason',
  err: 'failedReason',
  result: 'returnValue',
  return: 'returnValue',
  stack: 'stacktrace',
};

export const DEFAULT_MAX_SCAN_COUNT = 2000;
