import type { SettingsSection } from '@kobato/api/floor/settings/sections'

export type SectionChangeHandler = () => void | Promise<void>

const handlers = new Map<SettingsSection, SectionChangeHandler>()

export function registerSectionChangeHandler(section: SettingsSection, handler: SectionChangeHandler): void {
  handlers.set(section, handler)
}

export function sectionChangeHandler(section: SettingsSection): SectionChangeHandler | undefined {
  return handlers.get(section)
}

export async function runAllSectionChangeHandlers(): Promise<void> {
  const ran = new Set<SectionChangeHandler>()
  let failure: { err: unknown } | undefined
  for (const handler of handlers.values()) {
    if (ran.has(handler)) {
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

export function __clearSectionChangeHandlersForTests(): void {
  handlers.clear()
}
