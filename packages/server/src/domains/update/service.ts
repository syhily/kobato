import type { UpdateCheckResult } from '@kobato/api/contracts/admin/update'

import { productionUpdateJob } from '@kobato/server/domains/update/job'
import { fetchLatestRelease } from '@kobato/server/domains/update/release'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { compareVersionTriples, parseVersionTriple } from '@kobato/server/infra/distribution/layout'
import { evaluateSelfUpdateGate } from '@kobato/server/infra/distribution/self-update-gate'
import { DomainError, descriptorFor } from '@kobato/server/infra/http/errors'

export interface UpdateReleaseInfo {
  tagName: string
  htmlUrl: string
  name?: string | null
  publishedAt?: string | null
  assetsBaseUrl?: string
}

export interface UpdateServicePorts {
  currentVersion: string
  fetchLatestRelease: () => Promise<UpdateReleaseInfo>
  evaluateSelfUpdateGate: () => {
    canSelfUpdate: boolean
    reasonDescriptors: UpdateCheckResult['reasons']
  }
  startUpdateJob: (tagName: string, options: { assetsBaseUrl?: string }) => void
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersionTriples(parseVersionTriple(latest), parseVersionTriple(current)) > 0
}

export interface UpdateService {
  checkForUpdate(): Promise<UpdateCheckResult>
  applyUpdate(): Promise<{ fromVersion: string; toVersion: string }>
}

export function createUpdateService(ports: UpdateServicePorts): UpdateService {
  return {
    async checkForUpdate() {
      const gate = ports.evaluateSelfUpdateGate()
      const release = await ports.fetchLatestRelease()
      return {
        currentVersion: ports.currentVersion,
        latestVersion: release.tagName.replace(/^v/, ''),
        tagName: release.tagName,
        htmlUrl: release.htmlUrl,
        updateAvailable: isNewerVersion(release.tagName, ports.currentVersion),
        canSelfUpdate: gate.canSelfUpdate,
        reasons: gate.reasonDescriptors,
      }
    },
    async applyUpdate() {
      const release = await ports.fetchLatestRelease()
      if (!isNewerVersion(release.tagName, ports.currentVersion)) {
        throw new DomainError('CONFLICT', descriptorFor('update.error.alreadyLatest'))
      }
      const gate = ports.evaluateSelfUpdateGate()
      if (!gate.canSelfUpdate) {
        throw new DomainError('FORBIDDEN', descriptorFor('update.error.gateBlocked'), gate.reasonDescriptors)
      }
      ports.startUpdateJob(release.tagName, { assetsBaseUrl: release.assetsBaseUrl })
      return { fromVersion: ports.currentVersion, toVersion: release.tagName.replace(/^v/, '') }
    },
  }
}

const defaultJob = productionUpdateJob
const defaultService = createUpdateService({
  currentVersion: APP_VERSION,
  fetchLatestRelease: async () => {
    const r = await fetchLatestRelease()
    return { tagName: r.tagName, htmlUrl: r.htmlUrl, assetsBaseUrl: r.assetsBaseUrl }
  },
  evaluateSelfUpdateGate: () => {
    const g = evaluateSelfUpdateGate()
    return { canSelfUpdate: g.canSelfUpdate, reasonDescriptors: g.reasonDescriptors }
  },
  startUpdateJob: (tagName, options) => defaultJob.start(tagName, options),
})

export function defaultUpdateService(): UpdateService {
  return defaultService
}
