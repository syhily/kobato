import type { JobRunDto, JobSummaryDto, JobsListDto } from '@kobato/api/contracts/admin/jobs'
import type { StorageMigrationStatus } from '@kobato/api/contracts/admin/storage'

import { JOB_RUN_ERROR_PROCESS_RESTART } from '@kobato/api/contracts/admin/jobs'
import { renderInRouter, renderToHtml, stableHtml } from '@kobato/ui/tests/utils/render'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { RunHistoryRow, RunHistorySheet } from '@/ui/jobs/RunHistorySheet'
import { TaskCard } from '@/ui/jobs/TaskCard'
import { TasksView } from '@/ui/jobs/TasksView'

const queryMocks = typedQueryMocks()

function makeTask(overrides: Partial<JobSummaryDto> = {}): JobSummaryDto {
  return {
    taskKey: 'backup',
    label: 'admin.tasks.task.backup.label',
    description: 'admin.tasks.task.backup.description',
    kind: 'scheduled',
    group: 'system',
    scheduleHint: 'admin.tasks.task.backup.schedule',
    liveState: { suspended: false, nextRunAt: '2026-08-20T20:00:00.000Z', running: false },
    lastRun: null,
    queue: null,
    ...overrides,
  }
}

function makeRun(overrides: Partial<JobRunDto> = {}): JobRunDto {
  return {
    id: 1,
    taskKey: 'backup',
    trigger: 'scheduled',
    status: 'success',
    startedAt: '2026-08-19T20:00:00.000Z',
    finishedAt: '2026-08-19T20:00:01.200Z',
    durationMs: 1200,
    error: null,
    ...overrides,
  }
}

function makeMigration(overrides: Partial<StorageMigrationStatus> = {}): StorageMigrationStatus {
  return {
    phase: 'idle',
    direction: null,
    target: null,
    copiedObjects: 0,
    copiedBytes: 0,
    skippedObjects: 0,
    error: null,
    verification: null,
    startedAt: null,
    updatedAt: null,
    finishedAt: null,
    ...overrides,
  }
}

function makeJobsList(overrides: Partial<JobsListDto> = {}): JobsListDto {
  return {
    tasks: [
      makeTask({ lastRun: makeRun() }),
      makeTask({
        taskKey: 'audit-archive',
        label: 'admin.tasks.task.auditArchive.label',
        kind: 'scheduled',
        scheduleHint: 'admin.tasks.task.auditArchive.schedule',
        liveState: { suspended: true, nextRunAt: null, running: false },
        lastRun: makeRun({ id: 2, taskKey: 'audit-archive', status: 'failed', error: 'S3 连接超时' }),
      }),
      makeTask({
        taskKey: 'storage-migration',
        label: 'admin.tasks.task.storageMigration.label',
        kind: 'on-demand',
        scheduleHint: 'admin.tasks.task.storageMigration.schedule',
        liveState: null,
      }),
      makeTask({
        taskKey: 'scheduled-publish',
        label: 'admin.tasks.task.scheduledPublish.label',
        group: 'content',
        scheduleHint: 'admin.tasks.task.scheduledPublish.schedule',
        liveState: { suspended: true, nextRunAt: null, running: false },
      }),
      makeTask({
        taskKey: 'webmention-outbox',
        label: 'admin.tasks.task.webmentionOutbox.label',
        kind: 'queue',
        group: 'content',
        scheduleHint: 'admin.tasks.task.webmentionOutbox.schedule',
        liveState: { suspended: false, nextRunAt: '2026-08-19T20:05:00.000Z', running: true },
        queue: { depth: 3, nextDueAt: '2026-08-19T20:05:00.000Z', attentionCount: 1 },
      }),
      makeTask({
        taskKey: 'webmention-inbox',
        label: 'admin.tasks.task.webmentionInbox.label',
        kind: 'queue',
        group: 'content',
        scheduleHint: 'admin.tasks.task.webmentionOutbox.schedule',
        liveState: { suspended: true, nextRunAt: null, running: false },
        queue: { depth: 0, nextDueAt: null, attentionCount: 0 },
      }),
      makeTask({
        taskKey: 'token-purge',
        label: 'admin.tasks.task.tokenPurge.label',
        group: 'maintenance',
        scheduleHint: 'admin.tasks.task.tokenPurge.schedule',
        lastRun: makeRun({ id: 3, taskKey: 'token-purge' }),
      }),
    ],
    storageMigration: makeMigration(),
    ...overrides,
  }
}

beforeEach(() => {
  queryMocks.query = {
    data: undefined,
    isLoading: false,
    isPending: false,
    isFetching: false,
    error: null,
    isError: false,
    refetch: vi.fn(),
  }
  queryMocks.infinite = {
    data: { pages: [] },
    isLoading: false,
    isFetching: false,
    isFetchingNextPage: false,
    hasNextPage: false,
    error: null,
    fetchNextPage: vi.fn(),
    isPending: false,
    isError: false,
    isFetchNextPageError: false,
    refetch: vi.fn(),
  }
  queryMocks.mutation = {
    mutate: vi.fn(),
    mutateAsync: vi.fn(),
    isPending: false,
    isError: false,
    isSuccess: false,
    error: null,
  }
  queryMocks.queryClient = {
    invalidateQueries: vi.fn(),
    setQueryData: vi.fn(),
    removeQueries: vi.fn(),
    cancelQueries: vi.fn(),
  }
})

describe('snapshot: TasksView', () => {
  it('renders the loading skeleton before the first poll resolves', () => {
    queryMocks.query = {
      ...queryMocks.query,
      isLoading: true,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<TasksView />, '/admin/tasks'))
    expect(html).toContain('任务管理')
    expect(html).not.toContain('定时备份')
  })

  it('renders the three catalog groups with status badges and per-task actions', () => {
    queryMocks.query = {
      ...queryMocks.query,
      data: makeJobsList(),
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      error: null,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<TasksView />, '/admin/tasks'))

    expect(html).toContain('系统')
    expect(html).toContain('内容')
    expect(html).toContain('维护')

    expect(html).toContain('正常')
    expect(html).toContain('已挂起')
    expect(html).toContain('最近失败')
    expect(html).toContain('运行中')
    expect(html).toContain('空闲')
    expect(html).toContain('下次运行 2026-08-21 04:00:00')
    expect(html).toContain('上次运行 2026-08-20 04:00:00 · 成功 · 耗时 1.2秒钟')
    expect(html).toContain('S3 连接超时')

    expect(html).toContain('待处理 3 条')
    expect(html).toContain('需关注 1 条')
    expect(html).toContain('下一批 2026-08-20 04:05:00')

    expect(html).toContain('立即备份')
    expect(html).toContain('href="/admin/webmentions?tab=outbox"')
    expect(html).toContain('去审核')
    expect(html).toContain('发起新迁移')
    expect(html).toContain('href="/admin/settings"')
    expect(html.match(/执行历史/g)).toHaveLength(5)
    expect(html).not.toContain('取消迁移')
    expect(html).not.toContain('从断点继续')
  })

  it('renders an inline error when the poll fails', () => {
    queryMocks.query = {
      ...queryMocks.query,
      error: new Error('boom'),
      isLoading: false,
      isPending: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }
    const html = stableHtml(renderInRouter(<TasksView />, '/admin/tasks'))
    expect(html).toContain('加载任务状态失败')
  })
})

describe('snapshot: TaskCard migration phases', () => {
  const migrationTask = makeTask({
    taskKey: 'storage-migration',
    label: 'admin.tasks.task.storageMigration.label',
    kind: 'on-demand',
    scheduleHint: 'admin.tasks.task.storageMigration.schedule',
    liveState: null,
  })

  it('offers 取消迁移 while a migration is in flight', () => {
    const html = stableHtml(
      renderInRouter(
        <TaskCard
          task={migrationTask}
          migration={makeMigration({ phase: 'copying', copiedObjects: 12, copiedBytes: 2048, skippedObjects: 1 })}
        />,
        '/admin/tasks',
      ),
    )
    expect(html).toContain('运行中')
    expect(html).toContain('正在复制对象')
    expect(html).toContain('已复制 12 个对象（2.0 kB），跳过 1 个')
    expect(html).toContain('取消迁移')
    expect(html).not.toContain('从断点继续')
    expect(html).not.toContain('发起新迁移')
  })

  it('offers 从断点继续 on an interrupted migration', () => {
    const html = stableHtml(
      renderInRouter(
        <TaskCard task={migrationTask} migration={makeMigration({ phase: 'interrupted' })} />,
        '/admin/tasks',
      ),
    )
    expect(html).toContain('已中断')
    expect(html).toContain('从断点继续')
    expect(html).not.toContain('取消迁移')
    expect(html).not.toContain('发起新迁移')
  })
})

describe('snapshot: RunHistorySheet', () => {
  it('renders only the trigger on SSR; the sheet body is client-only', () => {
    const html = stableHtml(renderInRouter(<RunHistorySheet taskKey="backup" taskLabel="定时备份" />, '/admin/tasks'))
    expect(html).toContain('执行历史')
    expect(html).not.toContain('暂无执行记录')
  })
})

describe('snapshot: RunHistoryRow', () => {
  it('renders a successful scheduled run', () => {
    const html = stableHtml(renderToHtml(<RunHistoryRow run={makeRun()} />))
    expect(html).toContain('成功')
    expect(html).toContain('定时触发')
    expect(html).toContain('2026-08-20 04:00:00')
    expect(html).toContain('耗时 1.2秒钟')
  })

  it('translates the process-restart machine code and keeps legacy errors raw', () => {
    const coded = stableHtml(
      renderToHtml(<RunHistoryRow run={makeRun({ status: 'failed', error: JOB_RUN_ERROR_PROCESS_RESTART })} />),
    )
    expect(coded).toContain('进程重启中断')

    const legacy = stableHtml(
      renderToHtml(<RunHistoryRow run={makeRun({ status: 'failed', error: '备份单飞冲突' })} />),
    )
    expect(legacy).toContain('备份单飞冲突')
  })

  it('renders a failed manual run with its error', () => {
    const html = stableHtml(
      renderToHtml(
        <RunHistoryRow
          run={makeRun({ trigger: 'manual', status: 'failed', durationMs: 300, error: '备份单飞冲突' })}
        />,
      ),
    )
    expect(html).toContain('失败')
    expect(html).toContain('手动触发')
    expect(html).toContain('耗时 300毫秒')
    expect(html).toContain('备份单飞冲突')
  })
})
