import { resolveStoragePath } from '@kobato/db/sqlite/database'
import { serverConfig } from '@kobato/server/infra/config'
import { RELEASE_LAYOUT, releaseResource } from '@kobato/server/infra/distribution/layout'

let testPaths: { database: string; analytics: string } | null = null

export function setEnginePathsOverride(paths: { database: string; analytics: string } | null): void {
  testPaths = paths
}

function resolveEnginePath(configured: string, fallbackName: string): string {
  return resolveStoragePath(configured, fallbackName, serverConfig.storage.data)
}

export function enginePathsOverride(): { database: string; analytics: string } | null {
  return testPaths
}

export function resolveDatabasePath(): string {
  return testPaths?.database ?? resolveEnginePath(serverConfig.storage.database, 'kobato.db')
}

export function resolveAnalyticsPath(): string {
  return testPaths?.analytics ?? resolveEnginePath(serverConfig.storage.analyticsDatabase, 'analytics.duckdb')
}

export function resolveMigrationsRoot(): string | null {
  return releaseResource(RELEASE_LAYOUT.drizzle)
}
