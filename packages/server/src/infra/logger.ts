import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { isVitest, NODE_ENV, serverConfig, type ServerConfig } from '@kobato/server/infra/config'
import { pushLogLine } from '@kobato/server/infra/logger/sink'
import { registerProductStateReset } from '@kobato/server/infra/test-state'
import { Writable } from 'node:stream'
import pino from 'pino'

type Level = NonNullable<ServerConfig['server']['loggingLevel']>

function resolveLevel(): Level {
  const level = serverConfig.server.loggingLevel
  if (level) {
    return level
  }
  return NODE_ENV === 'production' ? 'info' : 'debug'
}

export const L3_KEYS = new Set([
  'email',
  'ip',
  'clientAddress',
  'remoteAddress',
  'userAgent',
  'phone',
  'authorEmail',
  'authorIp',
  'cookie',
  'deviceId',
  'name',
])

function safeStringify(value: unknown): string {
  try {
    return JSON.stringify(value) ?? ''
  } catch {
    return '[object with circular reference]'
  }
}

function tagL3(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value
  }
  const str = typeof value === 'string' ? value : safeStringify(value)
  return str === '' ? str : `{E}${str}{/E}`
}

function serializeError(err: Error): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: err.name,
    message: err.message,
  }
  if (err.stack) {
    out.stack = err.stack
  }
  const cause: unknown = isRecord(err) && 'cause' in err ? err.cause : undefined
  if (cause !== undefined) {
    out.cause = cause instanceof Error ? serializeError(cause) : cause
  }
  for (const [key, value] of Object.entries(err)) {
    if (key in out) {
      continue
    }
    out[key] = value
  }
  return out
}

function tagArrayElement(item: unknown, keyIsL3: boolean): unknown {
  if (typeof item === 'object' && item !== null && !(item instanceof Error)) {
    return applyPrivacyTagsRecursive(isRecord(item) ? item : {})
  }
  return keyIsL3 ? tagL3(item) : item
}

function applyPrivacyTagsRecursive(context: LogContext): LogContext {
  const tagged: LogContext = {}
  for (const [key, value] of Object.entries(context)) {
    if (value instanceof Error) {
      tagged[key] = serializeError(value)
    } else if (Array.isArray(value)) {
      const keyIsL3 = L3_KEYS.has(key)
      tagged[key] = value.map((item) => tagArrayElement(item, keyIsL3))
    } else if (typeof value === 'object' && value !== null) {
      tagged[key] = applyPrivacyTagsRecursive(isRecord(value) ? value : {})
    } else {
      tagged[key] = L3_KEYS.has(key) ? tagL3(value) : value
    }
  }
  return tagged
}

interface LogContext {
  [key: string]: unknown
}

let forwarding = false
const stdout = new Writable({
  write(chunk, _encoding, cb) {
    const line = String(chunk)
    process.stdout.write(line)
    if (forwarding) {
      cb()
      return
    }
    forwarding = true
    try {
      pushLogLine(line)
      cb()
    } finally {
      forwarding = false
    }
  },
})

export const root = pino(
  {
    level: resolveLevel(),
    formatters: {
      level(label: string) {
        return { level: label }
      },
    },
    timestamp: pino.stdTimeFunctions.isoTime,
    serializers: {
      error: serializeError,
    },
  },
  stdout,
)

export interface Logger {
  debug(message: string, context?: LogContext): void
  info(message: string, context?: LogContext): void
  warn(message: string, context?: LogContext): void
  error(message: string, context?: LogContext): void
  fatal(message: string, context?: LogContext): void
  child(extra: LogContext): Logger
  withScope(scope: string): Logger
}

export interface LogCaptureEntry {
  scope: string
  level: 'debug' | 'info' | 'warn' | 'error' | 'fatal'
  msg: string
  ctx: LogContext
}

const CAPTURE_ENABLED = isVitest()
const CAPTURE_LIMIT = 200
const captureRing: LogCaptureEntry[] = []

export function __logCaptureForTests(): LogCaptureEntry[] {
  return captureRing
}

export function __clearLogCaptureForTests(): void {
  captureRing.length = 0
}

registerProductStateReset(__clearLogCaptureForTests)

function makeLogger(scope: string, base: LogContext = {}): Logger {
  const pinoChild = root.child({ scope, ...base })
  const wrap = (ctx?: LogContext): Record<string, unknown> => (ctx ? applyPrivacyTagsRecursive(ctx) : {})
  const capture = (level: LogCaptureEntry['level'], msg: string, ctx?: LogContext) => {
    if (!CAPTURE_ENABLED) {
      return
    }
    captureRing.push({ scope, level, msg, ctx: ctx ?? {} })
    if (captureRing.length > CAPTURE_LIMIT) {
      captureRing.shift()
    }
  }

  return {
    debug: (msg, ctx) => {
      capture('debug', msg, ctx)
      pinoChild.debug(wrap(ctx), msg)
    },
    info: (msg, ctx) => {
      capture('info', msg, ctx)
      pinoChild.info(wrap(ctx), msg)
    },
    warn: (msg, ctx) => {
      capture('warn', msg, ctx)
      pinoChild.warn(wrap(ctx), msg)
    },
    error: (msg, ctx) => {
      capture('error', msg, ctx)
      pinoChild.error(wrap(ctx), msg)
    },
    fatal: (msg, ctx) => {
      capture('fatal', msg, ctx)
      pinoChild.fatal(wrap(ctx), msg)
    },
    child: (extra) => makeLogger(scope, { ...base, ...extra }),
    withScope: (newScope) => makeLogger(newScope, base),
  }
}

export const logger: Logger = makeLogger('app')

export function getLogger(scope: string): Logger {
  return logger.withScope(scope)
}
