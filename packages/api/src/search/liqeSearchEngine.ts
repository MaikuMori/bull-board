import { parse, test as liqeTest } from 'liqe';
import type { AppJob } from '../../typings/app';
import { DEFAULT_SEARCHABLE_FIELDS, FIELD_ALIASES, SearchEngine } from './searchEngine';

function isLiqeSyntax(query: string): boolean {
  return /\b(AND|OR|NOT)\b|[:"*()]/.test(query);
}

/**
 * Rewrite field aliases in the query string so users can type e.g.
 * `jobData.olvId:"123"` and it gets mapped to `data.olvId:"123"`,
 * or an `error` term to `failedReason`.
 */
function rewriteAliases(query: string): string {
  // Sort aliases longest-first so "jobData." matches before "jobData"
  const sorted = Object.entries(FIELD_ALIASES).sort(([a], [b]) => b.length - a.length);
  for (const [alias, realField] of sorted) {
    if (alias.endsWith('.')) {
      // Dotted prefix alias: jobData.foo → data.foo
      const pattern = new RegExp(`\\b${alias.slice(0, -1)}\\.`, 'gi');
      query = query.replace(pattern, realField);
    } else {
      // Exact alias: error: → failedReason:
      const pattern = new RegExp(`\\b${alias}:`, 'gi');
      query = query.replace(pattern, `${realField}:`);
    }
  }
  return query;
}

function stringify(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function flattenObject(obj: unknown, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  if (obj === null || obj === undefined) return result;
  if (typeof obj !== 'object') {
    result[prefix] = String(obj);
    return result;
  }
  if (Array.isArray(obj)) {
    result[prefix] = JSON.stringify(obj);
    return result;
  }
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (
      value !== null &&
      value !== undefined &&
      typeof value === 'object' &&
      !Array.isArray(value)
    ) {
      Object.assign(result, flattenObject(value, fullKey));
    } else {
      result[fullKey] = stringify(value);
    }
  }
  return result;
}

function jobToSearchableRecord(job: AppJob, fields: Array<keyof AppJob>): Record<string, string> {
  const record: Record<string, string> = {};
  for (const field of fields) {
    const value = job[field];
    if (value === undefined || value === null) continue;

    if (typeof value === 'object') {
      const flattened = flattenObject(value, field);
      Object.assign(record, flattened);
      // Also keep the top-level field as stringified for unscoped search
      record[field] = stringify(value);
    } else {
      record[field] = String(value);
    }
  }
  return record;
}

function simpleTextMatch(job: AppJob, query: string, fields: Array<keyof AppJob>): boolean {
  const lowerQuery = query.toLowerCase();
  for (const field of fields) {
    const value = job[field];
    if (value === undefined || value === null) continue;
    if (stringify(value).toLowerCase().includes(lowerQuery)) {
      return true;
    }
  }
  return false;
}

export class LiqeSearchEngine implements SearchEngine {
  private fields: Array<keyof AppJob>;

  constructor(fields?: Array<keyof AppJob>) {
    this.fields = fields || DEFAULT_SEARCHABLE_FIELDS;
  }

  matches(job: AppJob, query: string): boolean {
    if (!query || !query.trim()) return true;

    const trimmed = query.trim();

    if (!isLiqeSyntax(trimmed)) {
      return simpleTextMatch(job, trimmed, this.fields);
    }

    try {
      const rewritten = rewriteAliases(trimmed);
      const ast = parse(rewritten);
      const record = jobToSearchableRecord(job, this.fields);
      return liqeTest(ast, record);
    } catch {
      // Parse error — fall back to simple text search
      return simpleTextMatch(job, trimmed, this.fields);
    }
  }
}
