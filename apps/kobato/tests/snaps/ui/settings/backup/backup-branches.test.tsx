import type { BackupLoaderShape } from '@kobato/api/floor/settings/sections/backup'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { typedQueryMocks } from '@tests/utils/query-mocks'
import { renderInRouter, stableHtml } from '@tests/utils/render'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { BackupView } from '@/ui/settings/backup/BackupView'

const queryMocks = typedQueryMocks()

queryMocks.query = {
  data: testFixture<{ primaryDriver: 's3' | 'local' } | undefined>(undefined),
  isPending: true,
  error: null,
  isLoading: false,
  isFetching: false,
  isError: false,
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

const scheduledBackup: BackupLoaderShape = {
  scheduled: { enabled: true, frequency: 'weekly', hour: 3, minute: 30, dayOfWeek: 1 },
  retention: { enabled: true, days: 30 },
  encryption: { enabled: false, password: '' },
  passwordMask: null,
}

const disabledBackup: BackupLoaderShape = {
  scheduled: { enabled: false, frequency: 'daily', hour: 3, minute: 0 },
  retention: { enabled: false, days: 30 },
  encryption: { enabled: false, password: '' },
  passwordMask: null,
}

describe('snapshot: BackupView branches', () => {
  beforeEach(() => {
    queryMocks.query = {
      data: undefined,
      isPending: true,
      error: null,
      isLoading: false,
      isFetching: false,
      isError: false,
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
  })

  it('falls back to FALLBACK_BACKUP when the backup prop is null', () => {
    const html = stableHtml(renderInRouter(<BackupView backup={null} timeZone="Asia/Shanghai" />, '/admin/settings'))

    expect(html).toContain('定时备份')
    expect(html).toContain('启用定时备份')
    expect(html).not.toContain('备份频率')
    expect(html).not.toContain('保留天数')
    expect(html).toContain('备份文件')
    expect(html).toContain('手动还原')
    expect(html).toContain('未选择文件')
  })

  it('renders the enabled schedule form when the status query resolves', () => {
    queryMocks.query = {
      data: { primaryDriver: 's3' },
      isPending: false,
      error: null,
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }

    const html = stableHtml(
      renderInRouter(<BackupView backup={scheduledBackup} timeZone="Asia/Shanghai" />, '/admin/settings'),
    )

    expect(html).toContain('定时备份')
    expect(html).toContain('备份频率')
    expect(html).toContain('备份时间')
    expect(html).toContain('星期')
    expect(html).toContain('保留策略')
    expect(html).toContain('选择文件')
    expect(html).toContain('上传并还原')
    expect(html).not.toContain('未启用 S3 存储')
  })

  it('renders the manual-restore section in its default (no-file-selected) state', () => {
    queryMocks.query = {
      data: undefined,
      isPending: true,
      error: null,
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    }

    const html = stableHtml(
      renderInRouter(<BackupView backup={disabledBackup} timeZone="Asia/Shanghai" />, '/admin/settings'),
    )

    expect(html).toContain('手动还原')
    expect(html).toContain('上传备份文件还原：.db.tar.gz 归档（内容 + 访问统计 + 配置')
    expect(html).toContain('选择文件')
    expect(html).toContain('未选择文件')
    expect(html).toContain('上传并还原')
    expect(html).toContain('disabled')
  })
})
