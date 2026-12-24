import type { Role } from '@kobato/api/floor/auth/roles'
import type { Database } from '@kobato/db/sqlite/database'
import type { SessionRow } from '@kobato/db/sqlite/types'

import {
  deleteSessionsOfUser,
  findLiveSessionRow,
  listLiveSessionRows,
  listLiveSessionRowsByUser,
  recordSessionActivity as persistSessionActivity,
  recordSessionLogin as persistSessionLogin,
} from '@kobato/db/sqlite/operations/identity/session'
import { findUsersByIds } from '@kobato/db/sqlite/operations/identity/user'

import { resolveSessionMaxAge } from '../session-storage'

const USER_AGENT_MAX_LENGTH = 512
const MAX_SESSIONS_LISTED = 10_000

export interface SessionMeta {
  sid: string
  userId: number
  userAgent: string
  platformHint: string | null
  ip: string
  loginAt: Date
  lastActiveAt: Date
  expiresAt: Date
}

export interface SessionWithUser extends SessionMeta {
  userName: string
  userEmail: string
  userRole: Role | null
}

export interface RecordLoginInput {
  sid: string
  userId: number
  userAgent: string | null
  platformHint?: string | null
  ip: string
  loginAt?: Date
}

function truncateUserAgent(ua: string | null): string {
  if (!ua) {
    return ''
  }
  return ua.length > USER_AGENT_MAX_LENGTH ? ua.slice(0, USER_AGENT_MAX_LENGTH) : ua
}

export async function recordSessionLogin(db: Database, input: RecordLoginInput): Promise<void> {
  const now = input.loginAt ?? new Date()
  await persistSessionLogin(db, {
    sid: input.sid,
    userAgent: truncateUserAgent(input.userAgent),
    platformHint: input.platformHint ?? null,
    ip: input.ip,
    loginAt: now,
    lastActiveAt: now,
  })
}

export function recordSessionActivity(db: Database, sid: string): void {
  const now = new Date()
  const expiresAt = new Date(now.getTime() + resolveSessionMaxAge() * 1000)
  persistSessionActivity(db, sid, now, expiresAt)
}

function sessionRowToMeta(row: SessionRow | null | undefined): SessionMeta | null {
  if (!row || row.userId === null || row.loginAt === null || row.lastActiveAt === null) {
    return null
  }
  return {
    sid: row.id,
    userId: row.userId,
    userAgent: row.userAgent ?? '',
    platformHint: row.platformHint,
    ip: row.ip ?? '',
    loginAt: row.loginAt,
    lastActiveAt: row.lastActiveAt,
    expiresAt: row.expiresAt,
  }
}

export async function findSessionMeta(db: Database, sid: string): Promise<SessionMeta | null> {
  return sessionRowToMeta(await findLiveSessionRow(db, sid))
}

export async function revokeAllSessionsOfUser(db: Database, userId: number, exceptSessionId?: string): Promise<number> {
  return deleteSessionsOfUser(db, userId, exceptSessionId)
}

export async function listSessionsByUser(db: Database, userId: number): Promise<SessionMeta[]> {
  const rows = await listLiveSessionRowsByUser(db, userId)
  return rows.map(sessionRowToMeta).filter((meta): meta is SessionMeta => meta !== null)
}

export async function listAllSessions(db: Database): Promise<SessionWithUser[]> {
  const rows = await listLiveSessionRows(db, MAX_SESSIONS_LISTED)
  const metas = rows.map(sessionRowToMeta).filter((meta): meta is SessionMeta => meta !== null)
  if (metas.length === 0) {
    return []
  }
  const uniqueIds = Array.from(new Set(metas.map((m) => m.userId)))
  const users = await findUsersByIds(db, uniqueIds)
  const userById = new Map(users.map((u) => [u.id.toString(), u]))
  return metas.map((meta) => {
    const u = userById.get(meta.userId.toString())
    return {
      sid: meta.sid,
      userId: meta.userId,
      userAgent: meta.userAgent,
      platformHint: meta.platformHint,
      ip: meta.ip,
      loginAt: meta.loginAt,
      lastActiveAt: meta.lastActiveAt,
      expiresAt: meta.expiresAt,
      userName: u?.name ?? '',
      userEmail: u?.email ?? '',
      userRole: u?.role ?? null,
    }
  })
}
