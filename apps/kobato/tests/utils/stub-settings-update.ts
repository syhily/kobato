import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { StubHandler, StubRoute } from '@kobato/sdk/testing/stub-kobato'

import { unsafeCast } from '@kobato/api/floor/utils/unsafe-cast'
import { mergeSectionPatch } from '@kobato/server/domains/settings/services/merge-section-patch'
import { ORPCError } from '@orpc/server'
import { installStubKobato, type StubbedKobato } from '@tests/utils/stub-kobato'

export interface SettingsCommitCall {
  section: SettingsSection
  payload: Record<string, unknown>
}

export type SettingsUpdateAnswer = (call: SettingsCommitCall) => unknown

export interface SettingsUpdateStub extends StubbedKobato {
  commits: SettingsCommitCall[]
  respond(answer: SettingsUpdateAnswer): void
}

export interface SettingsUpdateStubOptions {
  answer?: SettingsUpdateAnswer
  base?: object
  handlers?: Partial<Record<StubRoute, StubHandler>>
}

export function settingsUpdateFailure(message = '设置保存失败'): never {
  throw new ORPCError('BAD_REQUEST', {
    message,
    data: { descriptor: { messageKey: 'error.api.badRequest', fallbackMessage: message } },
  })
}

function patchEchoAnswer(call: SettingsCommitCall) {
  return { warnings: [], section: call.payload }
}

function storedSectionAnswer(base: object): SettingsUpdateAnswer {
  return (call) => ({ warnings: [], section: mergeSectionPatch(base, call.payload) })
}

export function installSettingsUpdateStub(options: SettingsUpdateStubOptions = {}): SettingsUpdateStub {
  const fallback = options.base === undefined ? patchEchoAnswer : storedSectionAnswer(options.base)
  let answer = options.answer ?? fallback
  const commits: SettingsCommitCall[] = []
  const stub = installStubKobato({
    'admin.settings.update': (input) => {
      const call: SettingsCommitCall = {
        section: unsafeCast<SettingsSection>(input.section),
        payload: unsafeCast<Record<string, unknown>>(input.payload),
      }
      commits.push(call)
      return answer(call)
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
