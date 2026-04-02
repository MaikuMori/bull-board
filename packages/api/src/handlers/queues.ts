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

async function getJobsWithSearch(
  queue: BaseAdapter,
  status: JobStatus[],
  searchQuery: string,
  searchEngine: SearchEngine,
  jobsPerPage: number,
  currentPage: number,
  maxScanCount: number
): Promise<{ jobs: AppJob[]; pagination: Pagination; searchMeta: SearchMeta }> {
  const matchingJobs: AppJob[] = [];
  const batchSize = Math.max(jobsPerPage * 3, 50);
  let cursor = 0;
  let scannedCount = 0;
  let totalMatches = 0;
  const skipCount = (currentPage - 1) * jobsPerPage;

  while (scannedCount < maxScanCount) {
    const batch = await queue.getJobs(status, cursor, cursor + batchSize - 1);

    if (!batch || batch.length === 0) break;

    for (const job of batch) {
      if (!job) continue;
      scannedCount++;

      const appJob = formatJob(job, queue);
      if (searchEngine.matches(appJob, searchQuery)) {
        totalMatches++;
        if (totalMatches > skipCount && matchingJobs.length < jobsPerPage) {
          matchingJobs.push(appJob);
        }
      }
    }

    cursor += batchSize;

    // If we filled the page and scanned past what we need for pagination count, stop
    if (matchingJobs.length >= jobsPerPage && totalMatches > skipCount + jobsPerPage) {
      break;
    }

    // End of available jobs
    if (batch.length < batchSize) break;
  }

  const hasMore = scannedCount >= maxScanCount;

  return {
    jobs: matchingJobs,
    pagination: {
      pageCount: Math.max(1, Math.ceil(totalMatches / jobsPerPage)),
      range: { start: skipCount, end: skipCount + matchingJobs.length - 1 },
    },
    searchMeta: {
      query: searchQuery,
      scannedCount,
      hasMore,
    },
  };
}

async function getAppQueues(
  pairs: [string, BaseAdapter][],
  query: Record<string, any>
): Promise<AppQueue[]> {
  const searchQuery = query.search ? String(query.search).trim() : '';
  const searchEngine = searchQuery ? new LiqeSearchEngine() : null;

  return Promise.all(
    pairs.map(async ([queueName, queue]) => {
      const isActiveQueue = decodeURIComponent(query.activeQueue) === queueName;
      const jobsPerPage = +query.jobsPerPage || 10;

      const jobStatuses = queue.getJobStatuses();

      const status =
        !isActiveQueue || query.status === 'latest' ? jobStatuses : [query.status as JobStatus];
      const currentPage = +query.page || 1;

      const counts = await queue.getJobCounts();
      const isPaused = await queue.isPaused();
      const globalConcurrency = await queue.getGlobalConcurrency();

      let jobs: AppJob[];
      let pagination: Pagination;
      let searchMeta: SearchMeta | undefined;

      if (isActiveQueue && searchQuery && searchEngine) {
        const searchResult = await getJobsWithSearch(
          queue,
          status,
          searchQuery,
          searchEngine,
          jobsPerPage,
          currentPage,
          DEFAULT_MAX_SCAN_COUNT
        );
        jobs = searchResult.jobs;
        pagination = searchResult.pagination;
        searchMeta = searchResult.searchMeta;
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
        counts: counts as Record<Status, number>,
        jobs,
        pagination,
        readOnlyMode: queue.readOnlyMode,
        allowRetries: queue.allowRetries,
        allowCompletedRetries: queue.allowCompletedRetries,
        isPaused,
        type: queue.type,
        delimiter: queue.delimiter,
        globalConcurrency,
        searchMeta,
      };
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

  const queues = pairs.length > 0 ? await getAppQueues(pairs, req.query) : [];

  return {
    body: {
      queues,
    },
  };
}
