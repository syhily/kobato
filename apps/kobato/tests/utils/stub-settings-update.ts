import type { SecretMasks } from '@kobato/api/floor/settings/secret-masks'
import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { StubHandler, StubRoute } from '@kobato/sdk/testing/stub-kobato'

import { SETTINGS_SECTIONS } from '@kobato/api/floor/settings/sections'
import { SECTION_REGISTRY } from '@kobato/api/floor/settings/sections/registry'
import { isMemberOf, isRecord } from '@kobato/api/floor/utils/type-guards'
import { TEST_BLOG_SETTINGS_BUNDLE } from '@kobato/api/tests/utils/blog-settings'
import { mergeSectionPatch } from '@kobato/server/domains/settings/merge-section-patch'
import { ORPCError } from '@orpc/server'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'

export interface SettingsCommitCall {
  section: SettingsSection
  payload: Record<string, unknown>
}

interface RawSectionAnswer {
  warnings: string[]
  section: unknown
}

export type SettingsUpdateAnswer = (call: SettingsCommitCall) => RawSectionAnswer | Promise<RawSectionAnswer>

export interface SettingsUpdateStub extends StubbedKobato {
  commits: SettingsCommitCall[]
  respond(answer: SettingsUpdateAnswer): void
}

export interface SettingsUpdateStubOptions {
  answer?: SettingsUpdateAnswer
  base?: Record<string, unknown>
  handlers?: Partial<Record<StubRoute, StubHandler>>
  masks?: SecretMasks
}

export function settingsUpdateFailure(message = '设置保存失败'): never {
  throw new ORPCError('BAD_REQUEST', {
    message,
    data: { descriptor: { messageKey: 'error.api.badRequest', fallbackMessage: message } },
  })
}

function defaultSectionBase(section: SettingsSection): Record<string, unknown> | null {
  const key = SECTION_REGISTRY[section].key
  for (const candidateKey of Object.keys(TEST_BLOG_SETTINGS_BUNDLE)) {
    if (candidateKey === key) {
      const value: unknown = Reflect.get(TEST_BLOG_SETTINGS_BUNDLE, key)
      return isRecord(value) ? value : null
    }
  }
  return null
}

const DEFAULT_STUB_MASKS = {
  mailSmtpPassMask: null,
  mailMailgunApiKeyMask: null,
  assetsSecretAccessKeyMask: null,
  commentsGithubTokenMask: null,
  backupEncryptionPasswordMask: null,
  observabilityPasswordMask: null,
  observabilityRumClientTokenMask: null,
}

export function installSettingsUpdateStub(options: SettingsUpdateStubOptions = {}): SettingsUpdateStub {
  const stubMasks = options.masks ?? DEFAULT_STUB_MASKS
  const fallback: SettingsUpdateAnswer = (call) => {
    const base = options.base ?? defaultSectionBase(call.section) ?? {}
    return { warnings: [], section: mergeSectionPatch(base, call.payload) }
  }
  let answer = options.answer ?? fallback
  const commits: SettingsCommitCall[] = []
  const stub = installStubKobato({
    'admin.settings.update': async (input: unknown) => {
      if (!isRecord(input) || !isMemberOf(SETTINGS_SECTIONS, input.section) || !isRecord(input.payload)) {
        throw new Error('invalid settings update stub input')
      }
      const call: SettingsCommitCall = { section: input.section, payload: input.payload }
      commits.push(call)
      const raw = await answer(call)
      const sectionPatch = isRecord(raw.section) ? raw.section : {}
      const base = options.base ?? defaultSectionBase(call.section) ?? {}
      const value = mergeSectionPatch(base, sectionPatch)
      return { section: call.section, value, masks: stubMasks, warnings: raw.warnings }
    },
    ...options.handlers,
  })
  return {
    ...stub,
    commits,
    respond(next: SettingsUpdateAnswer) {
      answer = next
    },
  }
}
