import type { AuditLogRow } from '@kobato/db/sqlite/schema/config'

import { testFixture } from '@kobato/api/tests/utils/type-fixture'
import { describe, expect, it } from 'vitest'

const { toAuditLogItemDto } = await import('@kobato/server/domains/audit/projection')

describe('audit/projection — toAuditLogItemDto', () => {
  it('maps a row to the item DTO', () => {
    const row = testFixture<AuditLogRow>({
      id: 1,
      action: 'login',
      actorId: 42,
      actorRole: 'admin',
      resourceType: 'session',
      resourceId: 's1',
      details: { ip: '{E}192.168.1.1{/E}' },
      ipAddress: '192.168.1.1',
      userAgent: 'Mozilla/5.0',
      createdAt: new Date('2026-05-20T12:00:00Z'),
    })

    const dto = toAuditLogItemDto(row, 'Alice')
    expect(dto.id).toBe('1')
    expect(dto.action).toBe('login')
    expect(dto.actorId).toBe('42')
    expect(dto.actorName).toBe('Alice')
    expect(dto.actorRole).toBe('admin')
    expect(dto.ipAddressMasked).toBe('192.168.x.x')
    expect(dto.userAgentMasked).toBe('Mozilla/5.0')
    expect(dto.details).toEqual({ ip: '***' })
    expect(dto.detailsHtml).toBeNull()
  })

  it('handles null actorId and missing actorName', () => {
    const row = testFixture<AuditLogRow>({
      id: 2,
      action: 'search',
      actorId: null,
      actorRole: null,
      resourceType: 'search',
      resourceId: null,
      details: null,
      ipAddress: null,
      userAgent: null,
      createdAt: new Date('2026-05-20T12:00:00Z'),
    })

    const dto = toAuditLogItemDto(row, null)
    expect(dto.actorId).toBeNull()
    expect(dto.actorName).toBeNull()
    expect(dto.ipAddressMasked).toBeNull()
  })
})
