import type { UpdateCheckResult } from '@kobato/api/contracts/admin/update'

import { startUpdateJob } from '@kobato/server/domains/update/job'
import { fetchLatestRelease } from '@kobato/server/domains/update/release'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { compareVersionTriples, parseVersionTriple } from '@kobato/server/infra/distribution/layout'
import { evaluateSelfUpdateGate } from '@kobato/server/infra/distribution/self-update-gate'
import { descriptorFor } from '@kobato/server/infra/http/error-descriptor'
import { DomainError } from '@kobato/server/infra/http/errors'

export function isNewerVersion(latest: string, current: string): boolean {
  return compareVersionTriples(parseVersionTriple(latest), parseVersionTriple(current)) > 0
}

export async function checkForUpdate(): Promise<UpdateCheckResult> {
  const gate = evaluateSelfUpdateGate()
  const release = await fetchLatestRelease()
  return {
    currentVersion: APP_VERSION,
    latestVersion: release.tagName.replace(/^v/, ''),
    tagName: release.tagName,
    htmlUrl: release.htmlUrl,
    updateAvailable: isNewerVersion(release.tagName, APP_VERSION),
    canSelfUpdate: gate.canSelfUpdate,
    reasons: gate.reasonDescriptors,
  }
}

export async function applyUpdate(): Promise<{ fromVersion: string; toVersion: string }> {
  const release = await fetchLatestRelease()
  if (!isNewerVersion(release.tagName, APP_VERSION)) {
    throw new DomainError('CONFLICT', descriptorFor('update.error.alreadyLatest'))
  }
  const gate = evaluateSelfUpdateGate()
  if (!gate.canSelfUpdate) {
    throw new DomainError('FORBIDDEN', descriptorFor('update.error.gateBlocked'), gate.reasonDescriptors)
  }
  startUpdateJob(release.tagName, { assetsBaseUrl: release.assetsBaseUrl })
  return { fromVersion: APP_VERSION, toVersion: release.tagName.replace(/^v/, '') }
}
