import type { SettingsSection } from '@kobato/api/floor/settings/sections'
import type { SectionChangeHandler, SectionChangeTable } from '@kobato/server/infra/runtime'

import { getActiveRuntime } from '@kobato/server/infra/active-runtime'
import { clearLocalizedOutputs } from '@kobato/server/infra/cache/registry'

function rescheduleJob(jobName: string): SectionChangeHandler {
  return () => {
    getActiveRuntime()?.jobs.reschedule(jobName)
  }
}

const reclaimLocalizedOutputs: SectionChangeHandler = () => {
  clearLocalizedOutputs()
}

export const SECTION_CHANGE_HANDLERS: SectionChangeTable = {
  general: reclaimLocalizedOutputs,
  content: reclaimLocalizedOutputs,
  assets: reclaimLocalizedOutputs,
  sidebar: reclaimLocalizedOutputs,
  fonts: reclaimLocalizedOutputs,
  backup: rescheduleJob('backup.scheduler'),
  limits: rescheduleJob('audit.scheduler'),
  mail: rescheduleJob('kv.maintenance'),
  analytics: rescheduleJob('analytics.geoip-scheduler'),
}

export function sectionChangeHandler(section: SettingsSection): SectionChangeHandler | undefined {
  const table = getActiveRuntime()?.integrations.sectionChanges
  return table?.[section] ?? SECTION_CHANGE_HANDLERS[section]
}

export function resolveSectionChangeTable(): SectionChangeTable {
  const active = getActiveRuntime()?.integrations.sectionChanges
  return active === undefined ? SECTION_CHANGE_HANDLERS : { ...SECTION_CHANGE_HANDLERS, ...active }
}

export async function runSectionChangeHandlersFor(sections: readonly SettingsSection[]): Promise<void> {
  const table = resolveSectionChangeTable()
  await runHandlers(sections.map((s) => table[s]))
}

export async function runAllSectionChangeHandlers(): Promise<void> {
  const table = resolveSectionChangeTable()
  await runHandlers(Object.values(table))
}

async function runHandlers(handlers: readonly (SectionChangeHandler | undefined)[]): Promise<void> {
  const ran = new Set<SectionChangeHandler>()
  let failure: { err: unknown } | undefined
  for (const handler of handlers) {
    if (handler === undefined || ran.has(handler)) {
      continue
    }
    ran.add(handler)
    try {
      await handler()
    } catch (err) {
      failure ??= { err }
    }
  }
  if (failure !== undefined) {
    throw failure.err
  }
}
