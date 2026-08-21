import {
  AppJob,
  AppQueue,
  BullBoardRequest,
  ControllerHandlerReturnType,
  JobCounts,
  JobStatus,
  Pagination,
  QueueJob,
  SearchMeta,
  Status,
} from '../../typings/app';
import { BaseAdapter } from '../queueAdapters/base';
import { LiqeSearchEngine } from '../search/liqeSearchEngine';
import { DEFAULT_MAX_SCAN_COUNT, SearchEngine } from '../search/searchEngine';

export const formatJob = (job: QueueJob, queue: BaseAdapter): AppJob => {
  const jobProps = job.toJSON();

  const stacktrace = jobProps.stacktrace ? jobProps.stacktrace.filter(Boolean) : [];
  stacktrace.reverse();

  return {
    id: jobProps.id,
    timestamp: jobProps.timestamp,
    processedOn: jobProps.processedOn,
    processedBy: jobProps.processedBy,
    finishedOn: jobProps.finishedOn,
    progress: queue.format('progress', jobProps.progress),
    attempts: jobProps.attemptsMade,
    delay: jobProps.delay,
    failedReason: jobProps.failedReason,
    stacktrace,
    opts: jobProps.opts,
    data: queue.format('data', jobProps.data),
    name: queue.format('name', jobProps, jobProps.name || ''),
    returnValue: queue.format('returnValue', jobProps.returnvalue),
    isFailed: !!jobProps.failedReason || (Array.isArray(stacktrace) && stacktrace.length > 0),
    externalUrl:
      typeof queue.externalJobUrl === 'function' ? queue.externalJobUrl(jobProps) : undefined,
    groupId: jobProps.opts?.group?.id,
  };
};

function getPagination(
  statuses: JobStatus[],
  counts: JobCounts,
  currentPage: number,
  jobsPerPage: number
): Pagination {
  const isLatestStatus = statuses.length > 1;
  const total = isLatestStatus
    ? statuses.reduce((total, status) => total + Math.min(counts[status], jobsPerPage), 0)
    : counts[statuses[0]];

  const start = isLatestStatus ? 0 : (currentPage - 1) * jobsPerPage;
  const pageCount = isLatestStatus ? 1 : Math.ceil(total / jobsPerPage);

  return {
    pageCount,
    range: { start, end: start + jobsPerPage - 1 },
  };
}

/**
 * Scan a single status, count matches, and collect page results.
 */
async function scanStatus(
  queue: BaseAdapter,
  status: JobStatus,
  searchEngine: SearchEngine,
  searchQuery: string,
  maxScanPerStatus: number
): Promise<{ matches: AppJob[]; matchCount: number; scannedCount: number }> {
  const matches: AppJob[] = [];
  const batchSize = 50;
  let cursor = 0;
  let scannedCount = 0;

  while (scannedCount < maxScanPerStatus) {
    const batch = await queue.getJobs([status], cursor, cursor + batchSize - 1);
    if (!batch || batch.length === 0) break;

    for (const job of batch) {
      if (!job) continue;
      scannedCount++;
      const appJob = formatJob(job, queue);
      if (searchEngine.matches(appJob, searchQuery)) {
        matches.push(appJob);
      }
    }

    cursor += batchSize;
    if (batch.length < batchSize) break;
  }

  return { matches, matchCount: matches.length, scannedCount };
}

/**
 * Search across ALL statuses. Returns per-status match counts and
 * paginated results for the currently viewed status (or all for "latest").
 */
async function searchAcrossStatuses(
  queue: BaseAdapter,
  allStatuses: JobStatus[],
  viewStatus: JobStatus[] | 'latest',
  searchEngine: SearchEngine,
  searchQuery: string,
  jobsPerPage: number,
  currentPage: number,
  maxScanCount: number
): Promise<{
  jobs: AppJob[];
  pagination: Pagination;
  searchCounts: Record<string, number>;
  searchMeta: SearchMeta;
}> {
  const maxPerStatus = Math.floor(maxScanCount / allStatuses.length);
  const searchCounts: Record<string, number> = {};
  const matchesByStatus: Record<string, AppJob[]> = {};
  let totalScanned = 0;

  // Scan every status to get match counts
  for (const status of allStatuses) {
    const result = await scanStatus(queue, status, searchEngine, searchQuery, maxPerStatus);
    searchCounts[status] = result.matchCount;
    matchesByStatus[status] = result.matches;
    totalScanned += result.scannedCount;
  }

  // Determine which jobs to show based on selected view
  let viewJobs: AppJob[];
  let totalForView: number;

  if (viewStatus === 'latest') {
    // Combine all matches, take first page worth
    viewJobs = allStatuses.flatMap((s) => matchesByStatus[s] || []);
    totalForView = viewJobs.length;
    viewJobs = viewJobs.slice(0, jobsPerPage);
  } else {
    // Show only the selected status
    const statusKey = viewStatus[0];
    const allMatches = matchesByStatus[statusKey] || [];
    totalForView = allMatches.length;
    const skipCount = (currentPage - 1) * jobsPerPage;
    viewJobs = allMatches.slice(skipCount, skipCount + jobsPerPage);
  }

  const isLatest = viewStatus === 'latest';
  const pageCount = isLatest ? 1 : Math.max(1, Math.ceil(totalForView / jobsPerPage));

  return {
    jobs: viewJobs,
    pagination: {
      pageCount,
      range: { start: 0, end: viewJobs.length - 1 },
    },
    searchCounts,
    searchMeta: {
      query: searchQuery,
      scannedCount: totalScanned,
      hasMore: totalScanned >= maxScanCount,
    },
  };
}

/**
 * Whether anything is consuming the queue, for the warning the board shows when nothing is.
 * A queue whose Redis is unreachable reports "unknown" rather than taking the whole board down
 * with it, so one bad connection does not cost every other queue its listing.
 */
async function getHasWorkers(queue: BaseAdapter, showWorkers: boolean): Promise<boolean | null> {
  if (!showWorkers) {
    return null;
  }

  const workers = await queue.getWorkers().catch(() => null);
  return workers && workers.length > 0;
}

async function getAppQueues(
  pairs: [string, BaseAdapter][],
  query: Record<string, any>,
  showWorkers: boolean
): Promise<AppQueue[]> {
  const searchQuery = query.search ? String(query.search).trim() : '';
  const searchEngine = searchQuery ? new LiqeSearchEngine() : null;

  return Promise.all(
    pairs.map(async ([queueName, queue]) => {
      const isActiveQueue = decodeURIComponent(query.activeQueue) === queueName;
      const jobsPerPage = +query.jobsPerPage || 10;

      const jobStatuses = queue.getJobStatuses();

      const isLatest = !isActiveQueue || query.status === 'latest';
      const status = isLatest ? jobStatuses : [query.status as JobStatus];
      const currentPage = +query.page || 1;

      const counts = await queue.getJobCounts();
      const isPaused = await queue.isPaused();
      const globalConcurrency = await queue.getGlobalConcurrency();
      const jobSchedulerCount = await queue.getJobSchedulersCount();
      const hasWorkers = await getHasWorkers(queue, showWorkers);

      let jobs: AppJob[];
      let pagination: Pagination;
      let searchMeta: SearchMeta | undefined;
      let effectiveCounts = counts as Record<Status, number>;

      if (isActiveQueue && searchQuery && searchEngine) {
        const searchResult = await searchAcrossStatuses(
          queue,
          jobStatuses,
          isLatest ? 'latest' : status,
          searchEngine,
          searchQuery,
          jobsPerPage,
          currentPage,
          DEFAULT_MAX_SCAN_COUNT
        );
        jobs = searchResult.jobs;
        pagination = searchResult.pagination;
        searchMeta = searchResult.searchMeta;
        // Override counts with search match counts so tabs reflect results
        effectiveCounts = { ...effectiveCounts, ...searchResult.searchCounts } as Record<
          Status,
          number
        >;
      } else {
        pagination = getPagination(status, counts, currentPage, jobsPerPage);
        const rawJobs = isActiveQueue
          ? await queue.getJobs(status, pagination.range.start, pagination.range.end)
          : [];
        jobs = rawJobs.filter(Boolean).map((job) => formatJob(job, queue));
      }

      return {
        name: queueName,
        displayName: queue.getDisplayName() || undefined,
        description: queue.getDescription() || undefined,
        statuses: queue.getStatuses(),
        counts: effectiveCounts,
        jobs,
        pagination,
        readOnlyMode: queue.readOnlyMode,
        allowRetries: queue.allowRetries,
        allowCompletedRetries: queue.allowCompletedRetries,
        isPaused,
        type: queue.type,
        delimiter: queue.delimiter,
        globalConcurrency,
        jobSchedulerCount,
        hasWorkers,
        searchMeta,
      } satisfies AppQueue;
    })
  );
}

export async function queuesHandler(req: BullBoardRequest): Promise<ControllerHandlerReturnType> {
  const pairs: [string, BaseAdapter][] = [];

  for (const [queueName, queue] of req.queues.entries()) {
    if (await queue.isVisible(req)) {
      pairs.push([queueName, queue]);
    }
  }

  const queues =
    pairs.length > 0
      ? await getAppQueues(pairs, req.query, req.uiConfig?.showWorkers !== false)
      : [];

  return {
    body: {
      queues,
    },
  };
}
