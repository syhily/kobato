import type { AssetsSettings, StorageDriver } from '@kobato/api/floor/settings/types'
import type { StorageBackend } from '@kobato/server/infra/storage/backend'

import { typedEntries } from '@kobato/api/floor/utils/type-guards'
import { createLocalBackend } from '@kobato/server/infra/storage/backends/local'
import { createS3Backend } from '@kobato/server/infra/storage/backends/s3'

export interface StorageRegistryDeps {
  getStorageDir: () => string
  getS3Config: () => AssetsSettings['storage'] | undefined
  backends?: Partial<Record<StorageDriver, StorageBackend>>
}

export class StorageRegistry {
  private readonly backends: Record<StorageDriver, StorageBackend>
  private readonly factories: { s3: () => StorageBackend; local: () => StorageBackend }

  constructor(deps: StorageRegistryDeps) {
    this.factories = {
      s3: () => createS3Backend(deps.getS3Config),
      local: () => createLocalBackend(deps.getStorageDir),
    }
    this.backends = { s3: this.factories.s3(), local: this.factories.local(), ...deps.backends }
  }

  setBackend(driver: StorageDriver, backend: StorageBackend): void {
    this.backends[driver] = backend
  }

  resetBackends(): void {
    this.backends.s3 = this.factories.s3()
    this.backends.local = this.factories.local()
  }

  backendFor(driver: StorageDriver): StorageBackend {
    return this.backends[driver]
  }

  activeBackend(): { backend: StorageBackend; driver: StorageDriver } {
    try {
      if (this.backends.s3.isAvailable()) {
        return { backend: this.backends.s3, driver: 's3' }
      }
    } catch {}
    return { backend: this.backends.local, driver: 'local' }
  }

  allBackends(): { driver: StorageDriver; backend: StorageBackend }[] {
    return typedEntries(this.backends).map(([driver, backend]) => ({ driver, backend }))
  }

  isS3Primary(): boolean {
    return this.activeBackend().driver === 's3'
  }
}

import { storageDir } from '@kobato/server/infra/data-paths'
import { getSettingsReader } from '@kobato/server/infra/settings-holder'

export const defaultStorageRegistry = new StorageRegistry({
  getStorageDir: () => storageDir(),
  getS3Config: () => getSettingsReader().bundle()?.assets?.storage,
})

export function backendFor(driver: StorageDriver): StorageBackend {
  return defaultStorageRegistry.backendFor(driver)
}

export function activeBackend(): { backend: StorageBackend; driver: StorageDriver } {
  return defaultStorageRegistry.activeBackend()
}

export function allBackends(): { driver: StorageDriver; backend: StorageBackend }[] {
  return defaultStorageRegistry.allBackends()
}

export function isS3Primary(): boolean {
  return defaultStorageRegistry.isS3Primary()
}

export function setStorageBackend(driver: StorageDriver, backend: StorageBackend): void {
  defaultStorageRegistry.setBackend(driver, backend)
}

export function resetStorageBackends(): void {
  defaultStorageRegistry.resetBackends()
}
