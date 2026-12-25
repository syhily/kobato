import path from 'node:path'

export interface RuntimePaths {
  readonly dataDir: string
  readonly database: string
  readonly analyticsDatabase: string
  readonly cache: string
  readonly storage: string
  readonly uploads: string
  readonly fonts: string
  readonly maxmind: string
  readonly maxmindMeta: string
  readonly auditDeadLetter: string
  readonly analyticsDeadLetter: string
  readonly analyticsEnvDeadLetter: string
}

export interface RuntimePathsInput {
  dataDir: string
  database?: string
  analyticsDatabase?: string
  defaultFont?: string
}

export function resolveRuntimePaths(input: RuntimePathsInput): RuntimePaths {
  const dataDir = path.resolve(input.dataDir)
  return {
    dataDir,
    database: input.database ? path.resolve(input.database) : path.join(dataDir, 'kobato.db'),
    analyticsDatabase: input.analyticsDatabase
      ? path.resolve(input.analyticsDatabase)
      : path.join(dataDir, 'analytics.duckdb'),
    cache: path.join(dataDir, 'cache'),
    storage: path.join(dataDir, 'storage'),
    uploads: path.join(dataDir, 'uploads'),
    fonts: path.join(dataDir, 'fonts'),
    maxmind: path.join(dataDir, 'maxmind', 'GeoLite2-City.mmdb'),
    maxmindMeta: path.join(dataDir, 'maxmind', 'GeoLite2-City.meta.json'),
    auditDeadLetter: path.join(dataDir, 'audit', 'dead-letter.jsonl'),
    analyticsDeadLetter: path.join(dataDir, 'analytics', 'dead-letter.jsonl'),
    analyticsEnvDeadLetter: path.join(dataDir, 'analytics', 'env-dead-letter.jsonl'),
  }
}
