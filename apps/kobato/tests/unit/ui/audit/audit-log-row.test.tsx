// @vitest-environment happy-dom

import type { AuditAction, AuditLogItemDto } from '@kobato/api/contracts/admin/audit'

import { uiMessagesFor } from '@kobato/api/floor/i18n/catalog'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { BlogSettingsProvider } from '@kobato/sdk/document/blog-settings-context'
import { fireEvent, render, screen } from '@testing-library/react'
import { wrapWithI18n } from '@tests/utils/i18n-render'
import { describe, expect, it } from 'vitest'

import { AuditLogRow } from '@/ui/audit/AuditLogRow'
import { AUDIT_ACTION_LABELS } from '@/ui/audit/filter-fields'

const uiMessagesEnUS = uiMessagesFor('en-US')

function makeRow(overrides: Partial<AuditLogItemDto> = {}): AuditLogItemDto {
  return {
    id: '1',
    action: 'login',
    actorId: 'user-1',
    actorName: '雨帆',
    actorRole: 'admin',
    resourceType: 'session',
    resourceId: null,
    details: { note: 'x' },
    detailsHtml: null,
    ipAddressMasked: '203.0.113.*',
    userAgentMasked: null,
    createdAt: '2024-01-15T02:30:00.000Z',
    ...overrides,
  }
}

describe('AuditLogRow details sanitisation', () => {
  it('strips active content from detailsHtml but keeps shiki markup', () => {
    const row = makeRow({
      detailsHtml:
        '<pre><code><span style="color:#f00">const x = 1</span></code></pre>' +
        '<script>alert(1)</script><img src="x" onerror="alert(2)">',
    })
    render(
      wrapWithI18n(
        <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
          <AuditLogRow row={row} />
        </BlogSettingsProvider>,
      ),
    )
    fireEvent.click(screen.getByRole('button'))

    const panel = document.querySelector('[class*="[&>pre]"]')
    expect(panel).not.toBeNull()
    expect(panel!.innerHTML).toContain('<span style="color: #f00">const x = 1</span>')
    expect(panel!.innerHTML).not.toContain('<script')
    expect(panel!.innerHTML).not.toContain('onerror')
    expect(panel!.innerHTML).not.toContain('src=')
  })
})

describe('AuditLogRow localized vocabulary', () => {
  function renderRow(locale: 'zh-CN' | 'en-US', row: AuditLogItemDto) {
    return render(
      wrapWithI18n(
        <BlogSettingsProvider value={TEST_BLOG_SETTINGS_BUNDLE}>
          <AuditLogRow row={row} />
        </BlogSettingsProvider>,
        { locale },
      ),
    )
  }

  it('renders the zh-CN action, resource and expand affordances', () => {
    renderRow('zh-CN', makeRow({ action: 'post_published', resourceType: 'post' }))
    expect(screen.getByText('文章发布')).toBeTruthy()
    expect(screen.getByText('文章')).toBeTruthy()
    expect(screen.getByLabelText('展开详情')).toBeTruthy()
    expect(screen.getByText(/IP:\s*203\.0\.113\.\*/)).toBeTruthy()
  })

  it('renders the en-US action, resource and expand affordances', () => {
    renderRow('en-US', makeRow({ action: 'post_published', resourceType: 'post' }))
    expect(screen.getByText('Post published')).toBeTruthy()
    expect(screen.getByText('Post')).toBeTruthy()
    expect(screen.getByLabelText('Expand details')).toBeTruthy()
    expect(screen.getByText(/IP:\s*203\.0\.113\.\*/)).toBeTruthy()
  })

  it('renders a localized label instead of the raw string for every previously unlabelled action', () => {
    const previouslyUnlabelled: readonly AuditAction[] = [
      'backup_downloaded',
      'comment_delete_request_cancelled',
      'comment_delete_requested',
      'credential_login_failed',
      'notification_admin_recalled',
      'notification_broadcast_created',
      'notification_broadcast_recalled',
      'notification_direct_created',
      'observability_assets_provisioned',
      'observability_connection_tested',
      'observability_provisioning_failed',
      'storage_migration_cancel_requested',
      'storage_migration_cancelled',
      'storage_migration_completed',
      'storage_migration_failed',
      'storage_migration_resumed',
      'storage_migration_started',
      'webmention_verified',
    ]

    for (const action of previouslyUnlabelled) {
      const view = renderRow('en-US', makeRow({ action, resourceType: 'system' }))
      const label = uiMessagesEnUS[AUDIT_ACTION_LABELS[action]]
      expect(label, action).toBeTruthy()
      expect(screen.getByText(label), action).toBeTruthy()
      expect(screen.queryByText(action), action).toBeNull()
      view.unmount()
    }
  })
})
