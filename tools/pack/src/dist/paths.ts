import { REPO_ROOT } from '@kobato/test/repo-root'
import { join } from 'node:path'

export const DIST_DIR = join(REPO_ROOT, 'dist')

export const OBSERVABILITY_SOURCE_ASSETS_DIR = 'packages/server/src/domains/observability/assets'

const STAGE_DIR = 'stage'
const WORKSPACE_CLIENT_BUILD_DIR = 'apps/kobato/build/workspace/client'
const DRIZZLE_SOURCE_DIR = 'packages/db/drizzle'
const DEPLOYMENT_MANUAL = 'docs/manual/Deployment.md'

export function distStageDir(app: string): string {
  return join(DIST_DIR, STAGE_DIR, app)
}

export function distTarballPath(app: string, target: string): string {
  return join(DIST_DIR, `${app}-${target}.tar.gz`)
}

export function distSha256Path(tarballPath: string): string {
  return `${tarballPath}.sha256`
}

export function observabilitySourceAssetsDir(): string {
  return join(REPO_ROOT, OBSERVABILITY_SOURCE_ASSETS_DIR)
}

export function workspaceClientBuildDir(): string {
  return join(REPO_ROOT, WORKSPACE_CLIENT_BUILD_DIR)
}

export function drizzleSourceDir(): string {
  return join(REPO_ROOT, DRIZZLE_SOURCE_DIR)
}

export function deploymentManualPath(): string {
  return join(REPO_ROOT, DEPLOYMENT_MANUAL)
}

export const RELEASE_APPS = ['kobato', 'sayaka'] as const

export type ReleaseApp = (typeof RELEASE_APPS)[number]

export const APP_DIRS: Record<ReleaseApp, string> = { kobato: 'apps/kobato', sayaka: 'apps/sayaka' }
