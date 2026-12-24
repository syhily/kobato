import { isRecord } from '@kobato/api/floor/utils/type-guards'
import diagnostics_channel from 'node:diagnostics_channel'

import { isVitest } from '../config'
import { onDevHostDispose } from '../dev-host-state'
import { getLogger, root } from '../logger'

const log = getLogger('db.query')

const SQLITE_QUERY_CHANNEL = 'sqlite.db.query'

export function redactBoundValues(expanded: string): string {
  let out = ''
  let segment = ''
  const flushSegment = () => {
    out += segment.replace(/\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, '?')
    segment = ''
  }
  let i = 0
  while (i < expanded.length) {
    const ch = expanded[i]
    if (ch === "'") {
      flushSegment()
      i++
      while (i < expanded.length) {
        if (expanded[i] === "'") {
          if (expanded[i + 1] === "'") {
            i += 2
            continue
          }
          i++
          break
        }
        i++
      }
      out += '?'
      continue
    }
    if (ch === '"') {
      flushSegment()
      let end = i + 1
      while (end < expanded.length) {
        if (expanded[end] === '"') {
          if (expanded[end + 1] === '"') {
            end += 2
            continue
          }
          end++
          break
        }
        end++
      }
      out += expanded.slice(i, end)
      i = end
      continue
    }
    if ((ch === 'x' || ch === 'X') && expanded[i + 1] === "'") {
      i++
      continue
    }
    segment += ch
    i++
  }
  flushSegment()
  return out
}

function onQuery(message: unknown): void {
  try {
    if (!isRecord(message) || typeof message.sql !== 'string' || typeof message.duration !== 'number') {
      return
    }
    log.debug('sqlite query', {
      sql: redactBoundValues(message.sql),
      durationMs: Math.round(message.duration / 1e3) / 1e3,
    })
  } catch {}
}

interface QueryDiagnosticsSubscription {
  subscribed: boolean
  onQuery?: (message: unknown) => void
}

const SUBSCRIPTION_SLOT = Symbol.for('kobato.server.query-diagnostics-subscription')

function isSubscriptionSlot(value: unknown): value is QueryDiagnosticsSubscription {
  return typeof value === 'object' && value !== null && typeof Reflect.get(value, 'subscribed') === 'boolean'
}

function subscriptionSlot(): QueryDiagnosticsSubscription {
  const candidate: unknown = Reflect.get(globalThis, SUBSCRIPTION_SLOT)
  const existing = isSubscriptionSlot(candidate) ? candidate : undefined
  if (existing !== undefined) {
    return existing
  }
  const created: QueryDiagnosticsSubscription = { subscribed: false }
  Reflect.set(globalThis, SUBSCRIPTION_SLOT, created)
  return created
}

const slot = subscriptionSlot()

export function startQueryDiagnostics(options?: { enabledInTests?: boolean }): void {
  if (slot.subscribed) {
    return
  }
  const forced = options?.enabledInTests === true
  if (isVitest() && !forced) {
    return
  }
  if (!forced && !root.isLevelEnabled('debug')) {
    return
  }
  slot.onQuery ??= onQuery
  diagnostics_channel.subscribe(SQLITE_QUERY_CHANNEL, slot.onQuery)
  slot.subscribed = true
}

export function stopQueryDiagnostics(): void {
  if (slot.onQuery !== undefined) {
    diagnostics_channel.unsubscribe(SQLITE_QUERY_CHANNEL, slot.onQuery)
  }
  slot.subscribed = false
}

onDevHostDispose('infra/db/query-diagnostics', stopQueryDiagnostics)
