import type { AssetsSettings, StorageDriver } from '@kobato/api/floor/settings/types'
import type { Database } from '@kobato/db/sqlite/database'
import type { StorageBackend } from '@kobato/server/infra/storage/backend'

import { runtimeSingleton } from '@kobato/server/infra/dev-host-state'
import {
  createS3BackendFromConfig,
  validateS3Config,
  type S3ValidationResult,
} from '@kobato/server/infra/storage/backends/s3'

export type S3TargetConfig = AssetsSettings['storage']

export interface S3MigrationHooks {
  readonly persistFlippedStorage: (db: Database, storage: AssetsSettings['storage']) => Promise<void>
  readonly flipBrandingDrivers: (db: Database, from: StorageDriver, to: StorageDriver) => Promise<void>
  readonly postSwitchBackfill: (db: Database) => Promise<unknown>
}

export interface S3MigrationRunningHandle {
  cancelRequested: boolean
  promise: Promise<void>
  runId?: number | null
}

export interface S3MigrationRuntimeState {
  running: S3MigrationRunningHandle | null
  targetS3BackendFactory: (storage: S3TargetConfig) => StorageBackend
  sourceS3BackendFactory: (storage: S3TargetConfig) => StorageBackend
  targetValidator: (storage: S3TargetConfig) => Promise<S3ValidationResult>
  hooks: S3MigrationHooks | null
}

function defaultMigrationState(): S3MigrationRuntimeState {
  return {
    running: null,
    targetS3BackendFactory: createS3BackendFromConfig,
    sourceS3BackendFactory: createS3BackendFromConfig,
    targetValidator: validateS3Config,
    hooks: null,
  }
}

function isS3MigrationRuntimeState(value: unknown): value is S3MigrationRuntimeState {
  return (
    typeof value === 'object' &&
    value !== null &&
    'targetS3BackendFactory' in value &&
    typeof value.targetS3BackendFactory === 'function' &&
    'running' in value
  )
}

const state = runtimeSingleton<S3MigrationRuntimeState>(
  'infra.storage.s3-migration-runtime',
  defaultMigrationState,
  isS3MigrationRuntimeState,
)

export function s3MigrationRuntime(): S3MigrationRuntimeState {
  return state
}
