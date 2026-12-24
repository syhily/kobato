import { isRecord } from '@kobato/api/floor/utils/type-guards'
import diagnostics_channel from 'node:diagnostics_channel'

import { isVitest } from '../config'
import { redactBoundValues } from '../db/query-diagnostics'
import { onDevHostDispose } from '../dev-host-state'
import { activeTraceIds, isTraceActive, startSpan } from './facade'
import { recordDbOperation } from './metrics'

const SQLITE_QUERY_CHANNEL = 'sqlite.db.query'

const MAX_STATEMENT_LENGTH = 512

const SQL_OPERATIONS: ReadonlySet<string> = new Set([
  'select',
  'insert',
  'update',
  'delete',
  'replace',
  'with',
  'create',
  'drop',
  'alter',
  'pragma',
  'begin',
  'commit',
  'rollback',
  'savepoint',
  'release',
  'attach',
  'detach',
  'analyze',
  'vacuum',
  'explain',
  'reindex',
  'set',
])

interface SubscriptionState {
  includeRedactedSql: boolean
}

export interface SqliteTraceOptions {
  includeRedactedSql?: boolean
  enabledInTests?: boolean
}

interface SubscriptionSlot {
  subscribed: boolean
  state: SubscriptionState | null
  onQuery?: (message: unknown) => void
}

const SUBSCRIPTION_SLOT = Symbol.for('kobato.server.sqlite-query-trace-subscription')

function isSubscriptionSlot(value: unknown): value is SubscriptionSlot {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'subscribed') === 'boolean'
}

function subscriptionSlot(): SubscriptionSlot {
  const candidate: unknown = Reflect.get(globalThis, SUBSCRIPTION_SLOT)
  const existing = isSubscriptionSlot(candidate) ? candidate : undefined
  if (existing !== undefined) {
    return existing
  }
  const created: SubscriptionSlot = { subscribed: false, state: null }
  Reflect.set(globalThis, SUBSCRIPTION_SLOT, created)
  return created
}

const slot = subscriptionSlot()

export function sqlOperation(sql: string): string {
  const match = /^\s*([A-Za-z]+)/.exec(sql)
  const keyword = match?.[1]?.toLowerCase()
  if (keyword === undefined) {
    return 'other'
  }
  return SQL_OPERATIONS.has(keyword) ? keyword : 'other'
}

function onQuery(message: unknown): void {
  try {
    if (slot.state === null || !isTraceActive() || activeTraceIds() === null) {
      return
    }
    if (!isRecord(message) || typeof message.sql !== 'string' || typeof message.duration !== 'number') {
      return
    }

    const durationMs = Number.isFinite(message.duration) ? Math.max(0, message.duration) / 1e6 : 0
    const endedAt = Date.now()
    const startedAt = endedAt - durationMs
    const operation = sqlOperation(message.sql)

    const span = startSpan('db.sqlite.query', {
      attributes: {
        'db.engine': 'sqlite',
        'db.operation': operation,
      },
      startTime: startedAt,
    })
    if (slot.state.includeRedactedSql) {
      span.setAttribute('db.statement', redactBoundValues(message.sql).slice(0, MAX_STATEMENT_LENGTH))
    }
    span.setStatus('ok')
    span.end(endedAt)

    recordDbOperation('sqlite', operation, durationMs, 'success')
  } catch {}
}

export function startSqliteQueryTrace(options: SqliteTraceOptions = {}): void {
  if (slot.subscribed) {
    return
  }
  if (isVitest() && options.enabledInTests !== true) {
    return
  }
  slot.state = { includeRedactedSql: options.includeRedactedSql === true }
  slot.onQuery ??= onQuery
  diagnostics_channel.subscribe(SQLITE_QUERY_CHANNEL, slot.onQuery)
  slot.subscribed = true
}

export function stopSqliteQueryTrace(): void {
  if (slot.subscribed) {
    if (slot.onQuery !== undefined) {
      diagnostics_channel.unsubscribe(SQLITE_QUERY_CHANNEL, slot.onQuery)
    }
    slot.subscribed = false
  }
  slot.state = null
}

export function isSqliteQueryTraceSubscribed(): boolean {
  return slot.subscribed
}

onDevHostDispose('infra/trace/sqlite', stopSqliteQueryTrace)
