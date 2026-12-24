import { isValidTrustedProxyEntry } from '@kobato/api/floor/auth/trusted-proxy'
import { isRecord } from '@kobato/api/floor/utils/type-guards'
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import process from 'node:process'
import z from 'zod'

import { parseConfigArg } from './config-arg'

export const CONFIG_FILE_NAME = 'kobato.config.json'

export interface ConfigEntry {
  path: readonly string[]
  schema: z.ZodType
  fileDefault: unknown
}

const serverHostSchema = z.string().trim().min(1).default('0.0.0.0')
const serverPortSchema = z.coerce.number().int().min(1).max(65535).default(4321)
const serverLoggingLevelSchema = z.enum(['debug', 'info', 'warn', 'error', 'silent']).optional()
// oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a config secret keeps its exact bytes
const sessionSecretSchema = z
  .string()
  .transform((val) => val.split(',').map((s) => s.trim()))
  // oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a config secret keeps its exact bytes
  .pipe(z.array(z.string().min(32)).min(1))
// oxlint-disable-next-line zod/prefer-string-schema-with-trim -- a config secret keeps its exact bytes
const encryptionKeySchema = z
  .string()
  .min(32)
  .refine((val) => new Set(val).size >= 10, {
    error: 'encryptionKey is too weak (needs 10+ distinct characters) — generate one with: openssl rand -hex 32',
  })
const trustedProxiesSchema = z
  .union([
    z
      .string()
      .trim()
      .transform((val) =>
        val
          .split(',')
          .map((s) => s.trim())
          .filter((s) => s.length > 0),
      ),
    z.array(z.string().trim()),
  ])
  .pipe(
    z.array(
      z
        .string()
        .trim()
        .refine(isValidTrustedProxyEntry, {
          error: 'must be an IP address or an IPv4 CIDR (e.g. 172.18.0.0/16)',
        })
        .refine((entry) => entry !== '0.0.0.0/0', {
          error: '0.0.0.0/0 would trust proxy headers from any peer, disabling every per-IP rate limit',
        }),
    ),
  )
  .default([])
const storageDataSchema = z.string().trim().min(1)
const storageDatabaseSchema = z.string().trim().default('')
const storageAnalyticsDatabaseSchema = z.string().trim().default('')
const storageDefaultFontSchema = z.string().trim().min(1).optional()

export const CONFIG_TABLE = [
  { path: ['server', 'host'], schema: serverHostSchema, fileDefault: '0.0.0.0' },
  { path: ['server', 'port'], schema: serverPortSchema, fileDefault: 4321 },
  { path: ['server', 'loggingLevel'], schema: serverLoggingLevelSchema, fileDefault: 'info' },
  { path: ['security', 'sessionSecret'], schema: sessionSecretSchema, fileDefault: '' },
  { path: ['security', 'encryptionKey'], schema: encryptionKeySchema, fileDefault: '' },
  { path: ['security', 'trustedProxies'], schema: trustedProxiesSchema, fileDefault: [] },
  { path: ['storage', 'data'], schema: storageDataSchema, fileDefault: './data' },
  { path: ['storage', 'database'], schema: storageDatabaseSchema, fileDefault: '' },
  { path: ['storage', 'analyticsDatabase'], schema: storageAnalyticsDatabaseSchema, fileDefault: '' },
  { path: ['storage', 'defaultFont'], schema: storageDefaultFontSchema, fileDefault: '' },
] as const satisfies readonly ConfigEntry[]

export function configEnvName(path: readonly string[]): string {
  return path.join('__')
}

function argvConfigPath(argv: string[]): string | null {
  const explicit = parseConfigArg(argv)
  if (explicit === undefined) {
    const flag = argv.find((arg) => arg === '--config' || arg === '-c')
    if (flag !== undefined) {
      fail(`命令行参数 ${flag} 需要一个配置文件路径。`)
    }
    return null
  }
  return resolve(explicit)
}

export interface ConfigCandidateEnv {
  cwd: string
  home: string
  configFile?: string
}

export function configCandidates(argv: string[], env?: ConfigCandidateEnv): string[] {
  const explicit = argvConfigPath(argv)
  const resolvedEnv = env ?? {
    cwd: process.cwd(),
    home: homedir(),
    configFile: process.env.KOBATO_CONFIG_FILE,
  }
  const { cwd, home } = resolvedEnv
  const envConfig = resolvedEnv.configFile === undefined ? null : resolve(cwd, resolvedEnv.configFile)
  const candidates: (string | null)[] = [
    explicit,
    envConfig,
    join(cwd, CONFIG_FILE_NAME),
    join(home, '.config', CONFIG_FILE_NAME),
  ]
  return candidates.filter((candidate): candidate is string => candidate !== null)
}

const fileSchema = z.strictObject({
  server: z
    .strictObject({
      host: serverHostSchema,
      port: serverPortSchema,
      loggingLevel: serverLoggingLevelSchema,
    })
    .optional(),
  security: z
    .strictObject({
      sessionSecret: sessionSecretSchema.optional(),
      encryptionKey: encryptionKeySchema.optional(),
      trustedProxies: trustedProxiesSchema,
    })
    .optional(),
  storage: z
    .strictObject({
      data: storageDataSchema.optional(),
      database: storageDatabaseSchema,
      analyticsDatabase: storageAnalyticsDatabaseSchema,
      defaultFont: storageDefaultFontSchema,
    })
    .optional(),
})

function ensureChildRecord(parent: Record<string, unknown>, key: string): Record<string, unknown> {
  const existing = parent[key]
  if (isRecord(existing)) {
    return existing
  }
  const child: Record<string, unknown> = {}
  parent[key] = child
  return child
}

function defaultFileContents(): Record<string, unknown> {
  const root: Record<string, unknown> = {}
  for (const entry of CONFIG_TABLE) {
    let node = root
    for (const key of entry.path.slice(0, -1)) {
      node = ensureChildRecord(node, key)
    }
    node[entry.path[entry.path.length - 1]] = entry.fileDefault
  }
  return root
}

function fail(message: string): never {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

function getPath(obj: Record<string, unknown>, path: readonly string[]): unknown {
  let node: unknown = obj
  for (const key of path) {
    if (!isRecord(node)) {
      return undefined
    }
    node = node[key]
  }
  return node
}

function setPath(obj: Record<string, unknown>, path: readonly string[], value: unknown): void {
  let node = obj
  for (const key of path.slice(0, -1)) {
    node = ensureChildRecord(node, key)
  }
  node[path[path.length - 1]] = value
}

function parseEnvValue(entry: ConfigEntry, raw: string): unknown {
  let value: unknown = raw
  if (/^-?\d+(\.\d+)?$/.test(raw)) {
    value = Number(raw)
  } else if (raw === 'true' || raw === 'false') {
    value = raw === 'true'
  }
  if (typeof value !== 'string' && !entry.schema.safeParse(value).success) {
    return raw
  }
  return value
}

function stripEmptyStrings(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripEmptyStrings)
  }
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, v]) => v !== '')
        .map(([k, v]) => [k, stripEmptyStrings(v)]),
    )
  }
  return value
}

const OPERATOR_DIAGNOSTICS = { error: z.locales.en().localeError }

function formatIssues(issues: readonly z.core.$ZodIssue[]): string {
  return issues.map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`).join('\n')
}

function writeConfigFile(filePath: string, data: Record<string, unknown>): void {
  mkdirSync(dirname(filePath), { recursive: true })
  const tempPath = `${filePath}.${process.pid}.tmp`
  writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 })
  chmodSync(tempPath, 0o600)
  renameSync(tempPath, filePath)
}

export function migrateLegacyKeys(data: Record<string, unknown>): { migrated: boolean; notes: string[] } {
  const notes: string[] = []
  const taken = (value: unknown): boolean => value !== undefined && value !== ''

  const moveKey = (
    source: Record<string, unknown>,
    sourceKey: string,
    target: Record<string, unknown>,
    targetKey: string,
    label: string,
  ): void => {
    if (taken(target[targetKey])) {
      notes.push(`${label}(目标已存在,丢弃旧值)`)
    } else {
      target[targetKey] = source[sourceKey]
      notes.push(label)
    }
    delete source[sourceKey]
  }

  const auth = data.auth
  if (isRecord(auth)) {
    const hadSecret = typeof auth.sessionSecret === 'string'
    if (hadSecret) {
      const security: Record<string, unknown> = isRecord(data.security) ? data.security : {}
      data.security = security
      moveKey(auth, 'sessionSecret', security, 'sessionSecret', 'auth.sessionSecret → security.sessionSecret')
    }
    if (Object.keys(auth).length === 0) {
      delete data.auth
      if (!hadSecret) {
        notes.push('auth(已删除)')
      }
    }
  }

  const paths = data.paths
  if (isRecord(paths)) {
    if (Object.keys(paths).length > 0) {
      const storage: Record<string, unknown> = isRecord(data.storage) ? data.storage : {}
      data.storage = storage
      for (const key of Object.keys(paths)) {
        moveKey(paths, key, storage, key, `paths.${key} → storage.${key}`)
      }
    } else {
      notes.push('paths(已删除)')
    }
    delete data.paths
  }

  const logging = data.logging
  if (isRecord(logging)) {
    const hadLevel = typeof logging.level === 'string'
    if (hadLevel) {
      const server: Record<string, unknown> = isRecord(data.server) ? data.server : {}
      data.server = server
      moveKey(logging, 'level', server, 'loggingLevel', 'logging.level → server.loggingLevel')
    }
    if (Object.keys(logging).length === 0) {
      delete data.logging
      if (!hadLevel) {
        notes.push('logging(已删除)')
      }
    }
  }

  if ('redis' in data) {
    delete data.redis
    notes.push('redis(已删除)')
  }

  if ('database' in data) {
    delete data.database
    notes.push('database(已删除)')
  }

  return { migrated: notes.length > 0, notes }
}

export type ConfigFileErrorKind = 'json' | 'shape' | 'schema'

export class ConfigFileError extends Error {
  constructor(
    readonly kind: ConfigFileErrorKind,
    message: string,
  ) {
    super(message)
    this.name = 'ConfigFileError'
  }
}

export interface ParsedConfigFile {
  data: Record<string, unknown>
  migrated: boolean
  notes: string[]
}

export function parseConfigFileJson(raw: string): ParsedConfigFile {
  let parsedJson: unknown
  try {
    parsedJson = JSON.parse(raw)
  } catch (error) {
    throw new ConfigFileError('json', `不是合法的 JSON:${error instanceof Error ? error.message : String(error)}`)
  }
  if (!isRecord(parsedJson)) {
    throw new ConfigFileError('shape', '的顶层必须是一个 JSON 对象。')
  }
  const { migrated, notes } = migrateLegacyKeys(parsedJson)
  const stripped = stripEmptyStrings(parsedJson)
  const result = fileSchema.safeParse(stripped, OPERATOR_DIAGNOSTICS)
  if (!result.success) {
    throw new ConfigFileError('schema', `包含无效内容:\n${formatIssues(result.error.issues)}`)
  }
  if (!isRecord(stripped)) {
    throw new ConfigFileError('schema', '配置文件根节点必须是 JSON 对象')
  }
  return { data: stripped, migrated, notes }
}

export function parseRestorableConfigJson(raw: string): ParsedConfigFile {
  const parsed = parseConfigFileJson(raw)
  const issues: string[] = []
  for (const entry of CONFIG_TABLE) {
    const key = entry.path.join('.')
    const value = process.env[configEnvName(entry.path)] ?? getPath(parsed.data, entry.path)
    const result = entry.schema.safeParse(value === '' ? undefined : value, OPERATOR_DIAGNOSTICS)
    if (!result.success) {
      for (const issue of result.error.issues) {
        issues.push(`  - ${key}: ${issue.message}`)
      }
    }
  }
  if (issues.length > 0) {
    throw new ConfigFileError('schema', `无法通过启动等价校验:\n${issues.join('\n')}`)
  }
  return parsed
}

export function resolveConfigFilePath(): string | null {
  const explicit = argvConfigPath(process.argv.slice(2))
  const envConfig = process.env.KOBATO_CONFIG_FILE
  if (process.env.VITEST === 'true' && explicit === null && envConfig === undefined) {
    return null
  }
  const candidates = configCandidates(process.argv.slice(2))
  return (
    explicit ??
    (envConfig === undefined ? null : resolve(envConfig)) ??
    candidates.find((candidate) => existsSync(candidate)) ??
    candidates[0]
  )
}

export function loadConfig(): Record<string, unknown> {
  const filePath = resolveConfigFilePath()
  if (filePath === null) {
    return Object.fromEntries(
      CONFIG_TABLE.map((entry) => [entry.path.join('.'), process.env[configEnvName(entry.path)]]),
    )
  }

  let fileData: Record<string, unknown>
  if (!existsSync(filePath)) {
    fileData = defaultFileContents()
    writeConfigFile(filePath, fileData)
    process.stderr.write(`已创建默认配置文件:${filePath}\n`)
  } else {
    let raw: string
    try {
      raw = readFileSync(filePath, 'utf-8')
    } catch (error) {
      fail(`无法读取配置文件 ${filePath}:${error instanceof Error ? error.message : String(error)}`)
    }
    let parsed: ParsedConfigFile
    try {
      parsed = parseConfigFileJson(raw)
    } catch (error) {
      if (error instanceof ConfigFileError) {
        fail(`配置文件 ${filePath} ${error.message}`)
      }
      throw error
    }
    const { migrated, notes } = parsed
    if (migrated) {
      try {
        writeConfigFile(filePath, parsed.data)
      } catch (error) {
        process.stderr.write(
          `警告:无法将迁移后的配置写回配置文件 ${filePath}(${error instanceof Error ? error.message : String(error)}),本次以内存中的生效值继续。\n`,
        )
      }
      process.stderr.write(`已迁移配置文件 ${filePath} 中的旧配置项:${notes.join(', ')}\n`)
    }
    fileData = parsed.data
  }

  const runtimeEnv: Record<string, unknown> = {}
  const overrides: { path: readonly string[]; value: unknown }[] = []
  for (const entry of CONFIG_TABLE) {
    const envRaw = process.env[configEnvName(entry.path)]
    const fileValue = getPath(fileData, entry.path)
    runtimeEnv[entry.path.join('.')] = envRaw ?? fileValue
    if (envRaw !== undefined && envRaw !== fileValue) {
      overrides.push({ path: entry.path, value: parseEnvValue(entry, envRaw) })
    }
  }

  if (overrides.length > 0) {
    const next = structuredClone(fileData)
    for (const override of overrides) {
      setPath(next, override.path, override.value)
    }
    try {
      writeConfigFile(filePath, next)
    } catch (error) {
      process.stderr.write(
        `警告:无法将环境变量覆盖写回配置文件 ${filePath}(${error instanceof Error ? error.message : String(error)}),本次以内存中的生效值继续。\n`,
      )
    }
  }

  return runtimeEnv
}

export interface ServerConfig {
  server: {
    host: string
    port: number
    loggingLevel?: 'debug' | 'info' | 'warn' | 'error' | 'silent' | undefined
  }
  security: {
    sessionSecret: string[]
    encryptionKey: string
    trustedProxies: string[]
  }
  storage: {
    data: string
    database: string
    analyticsDatabase: string
    defaultFont?: string | undefined
  }
}

function isServerConfig(value: unknown): value is ServerConfig {
  if (!isRecord(value) || !isRecord(value.server) || !isRecord(value.security) || !isRecord(value.storage)) {
    return false
  }
  const { server, security, storage } = value
  const loggingLevel = server.loggingLevel
  return (
    typeof server.host === 'string' &&
    typeof server.port === 'number' &&
    (loggingLevel === undefined ||
      loggingLevel === 'debug' ||
      loggingLevel === 'info' ||
      loggingLevel === 'warn' ||
      loggingLevel === 'error' ||
      loggingLevel === 'silent') &&
    Array.isArray(security.sessionSecret) &&
    security.sessionSecret.every((s) => typeof s === 'string') &&
    typeof security.encryptionKey === 'string' &&
    Array.isArray(security.trustedProxies) &&
    security.trustedProxies.every((s) => typeof s === 'string') &&
    typeof storage.data === 'string' &&
    typeof storage.database === 'string' &&
    typeof storage.analyticsDatabase === 'string' &&
    (storage.defaultFont === undefined || typeof storage.defaultFont === 'string')
  )
}

export function loadServerConfig(): ServerConfig {
  const raw = loadConfig()
  const config: Record<string, unknown> = {}
  const issues: string[] = []
  for (const entry of CONFIG_TABLE) {
    const key = entry.path.join('.')
    const value = raw[key] === '' ? undefined : raw[key]
    try {
      setPath(config, entry.path, entry.schema.parse(value, OPERATOR_DIAGNOSTICS))
    } catch (error) {
      if (error instanceof z.ZodError) {
        for (const issue of error.issues) {
          issues.push(`  - ${key}: ${issue.message}`)
        }
      } else {
        issues.push(`  - ${key}: ${String(error)}`)
      }
    }
  }
  if (issues.length > 0) {
    process.stderr.write(
      [
        'Environment validation failed:',
        issues.join('\n'),
        '',
        'Please ensure the following values are set in kobato.config.json',
        '(or passed as `__`-style environment variables):',
        '',
        '    storage.database         — SQLite database file path (default: <storage.data>/kobato.db)',
        '    security.sessionSecret   — Session signing secret',
        '    security.encryptionKey   - The encryption key for sensitive content',
        '    storage.data             - Root directory for all local filesystem data',
        '',
      ].join('\n'),
    )
    process.exit(1)
  }
  if (!isServerConfig(config)) {
    fail('配置结构校验失败：解析后的配置字段不完整。')
  }
  return config
}

export const serverConfig: ServerConfig = loadServerConfig()

export const NODE_ENV = z.enum(['development', 'production', 'test']).default('production').parse(process.env.NODE_ENV)

export function isVitest(): boolean {
  return process.env.VITEST === 'true'
}
