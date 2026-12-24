import type { ErrorMessageDescriptor } from '@kobato/api/contracts/primitives'
import type { UiMessageId } from '@kobato/api/floor/i18n/messages/ui/en-US'

import { uiMessagesEnUS } from '@kobato/api/floor/i18n/messages/ui/en-US'
import { APP_VERSION } from '@kobato/server/infra/app-identity'
import { releaseDir } from '@kobato/server/infra/distribution/layout'
import { managedInstall } from '@kobato/server/infra/distribution/release-store'
import { accessSync, constants, existsSync, readFileSync } from 'node:fs'

export const SELF_UPDATE_GATE_REASON_KEYS = [
  'update.gate.notDistribution',
  'update.gate.notManaged',
  'update.gate.platform',
  'update.gate.containerized',
  'update.gate.unwritable',
  'update.gate.devBuild',
] as const satisfies readonly UiMessageId[]

export type SelfUpdateGateReasonKey = (typeof SELF_UPDATE_GATE_REASON_KEYS)[number]

export interface SelfUpdateGateResult {
  canSelfUpdate: boolean
  reasons: string[]
  reasonDescriptors: ErrorMessageDescriptor[]
}

const SUPPORTED_ARCHES = new Set(['x64', 'arm64'])
const CONTAINER_CGROUP_PATTERN = /docker|kubepods|containerd|podman/

export interface SelfUpdateGateEnvironment {
  releaseDir: string | null
  releasesDir: string | null
  installRoot: string | null
  platform: NodeJS.Platform
  arch: string
  dockerEnvPath: string
  cgroupPath: string
  appVersion: string
}

function defaultEnvironment(): SelfUpdateGateEnvironment {
  const managed = managedInstall()
  return {
    releaseDir: managed?.releaseDir ?? releaseDir(),
    releasesDir: managed?.store.releasesDir ?? null,
    installRoot: managed?.store.root ?? null,
    platform: process.platform,
    arch: process.arch,
    dockerEnvPath: '/.dockerenv',
    cgroupPath: '/proc/1/cgroup',
    appVersion: APP_VERSION,
  }
}

function isContainerized(env: SelfUpdateGateEnvironment): boolean {
  if (existsSync(env.dockerEnvPath)) {
    return true
  }
  try {
    return CONTAINER_CGROUP_PATTERN.test(readFileSync(env.cgroupPath, 'utf8'))
  } catch {
    return false
  }
}

function writable(path: string): boolean {
  try {
    accessSync(path, constants.W_OK)
    return true
  } catch {
    return false
  }
}

export function evaluateSelfUpdateGate(environment: Partial<SelfUpdateGateEnvironment> = {}): SelfUpdateGateResult {
  const env: SelfUpdateGateEnvironment = { ...defaultEnvironment(), ...environment }
  const reasonDescriptors: ErrorMessageDescriptor[] = []
  const add = (messageKey: SelfUpdateGateReasonKey): void => {
    reasonDescriptors.push({ messageKey, fallbackMessage: uiMessagesEnUS[messageKey] })
  }

  if (env.releaseDir === null) {
    add('update.gate.notDistribution')
  } else if (env.releasesDir === null || env.installRoot === null) {
    add('update.gate.notManaged')
  }
  if (env.platform !== 'linux' || !SUPPORTED_ARCHES.has(env.arch)) {
    add('update.gate.platform')
  }
  if (isContainerized(env)) {
    add('update.gate.containerized')
  }
  if (
    env.releasesDir !== null &&
    env.installRoot !== null &&
    !(writable(env.releasesDir) && writable(env.installRoot))
  ) {
    add('update.gate.unwritable')
  }
  if (env.appVersion.includes('-dev')) {
    add('update.gate.devBuild')
  }

  return {
    canSelfUpdate: reasonDescriptors.length === 0,
    reasons: reasonDescriptors.map((reason) => reason.fallbackMessage),
    reasonDescriptors,
  }
}
